import {readFileSync} from 'node:fs';
import {expect, it, vi} from 'vitest';
import {validationCache, groupedIssueReport} from '../src/logic/validation';
import {indexFieldValues} from '../src/logic/field-values';

const script = readFileSync('scripts/weekly-qc-report.js', 'utf8');
const field = (name: string, type = 'singleLineText') => ({name, id: name, type});
const dep = field('Department');
const cost = field('Actual Cost');
const checks = ['formula', 'multipleLookupValues', 'rollup'].map((type, i) => field('Check ' + i, type));
const out = ['Department', 'Field with issue', 'Issue', 'Number of rows with problem', 'Snapshot ID', 'Snapshot run']
  .map((n, i) => field(n, i === 3 || i === 4 ? 'number' : 'singleLineText'));
type Values = Record<string, unknown>;
function record(values: Values, index: number) {
  function read(f: string | {id: string}) { return values[typeof f === 'string' ? f : f.id] ?? null; }
  return {id: 'rec' + index, getCellValue: read, getCellValueAsString: (f: string) => String(read(f) ?? '')};
}
function fixture(rows: Values[], history: Values[] = []) {
  const records = rows.map(record);
  const fields = [dep, cost, field('Hidden'), ...checks];
  const src = {id: 'src', name: 'Cost Items', fields, getField: (n: string) => fields.find(f => f.name === n)!,
    selectRecordsAsync: vi.fn(async () => ({records}))};
  const dst = {id: 'dst', name: 'Report destination', getField: (n: string) => out.find(f => f.name === n)!,
    selectRecordsAsync: async () => ({records: history.map(record)}),
    createRecordsAsync: vi.fn(async (batch: {fields: Values}[]) => {
      expect(batch.length).toBeLessThanOrEqual(50);
      history.push(...batch.map(r => r.fields));
    })};
  const getTable = vi.fn((name: string) => {
    if (name === 'Cost Items') return src;
    if (name === 'YOUR REPORT TABLE') return dst;
    throw Error('Unexpected table: ' + name);
  });
  const configured = script.replace('"YOUR VALIDATION 1", "YOUR VALIDATION 2", "YOUR VALIDATION 3"',
    checks.map(f => JSON.stringify(f.name)).join(', ')).replace('gridColumns: null', 'gridColumns: ["Actual Cost"]');
  const log = vi.fn();
  const request = vi.fn(async () => ({ok: true}));
  const secret: Record<string, string> = {};
  async function run(withMarker = false, mappingsOnly = false, sourceView = '', previewOnly = false) {
    const mode = configured.replace('sourceView: ""', 'sourceView: ' + JSON.stringify(sourceView))
      .replace('previewOnly: false', 'previewOnly: ' + previewOnly)
      .replace('CHECK_MAPPINGS_ONLY = false', 'CHECK_MAPPINGS_ONLY = ' + mappingsOnly);
    await new Function('base', 'input', 'console', 'fetch', 'return (async () => {' +
      (withMarker ? mode.replace('runKey: ""', 'runKey: "Snapshot run"') : mode) + '})();')(
      {id: 'base1', getTable},
      {config: () => ({scheduledAt: '2026-03-03T06:00:00Z'}), secret}, {log}, request);
  }
  return {records, src, dst, history, run, log, request, secret, getTable};
}

it('writes the same five values per record as the unfiltered grouped interface report', async () => {
  const north = {id: 'n', name: 'North'}, south = {id: 's', name: 'South'};
  const rows = [
    {Department: [north, north, south], 'Check 0': '⚠️ [actual cost] Missing\nRow warning',
      'Check 1': [{value: '[Actual Cost] Missing'}, {value: '[hidden] Mismatch'}],
      'Check 2': 'Rollup only'},
    {Department: [north], 'Check 0': '[Actual Cost] Missing', 'Check 1': {value: '[Unmapped]'}, 'Check 2': '⚠'},
    {Department: [south], 'Check 2': '[Row issue] Example\nExample', 'Check 0': '[Actual Cost] Missing'},
  ];
  const {run, records, history, src} = fixture(rows, [{'Snapshot ID': 8}]);
  await run();
  expect(src.selectRecordsAsync).toHaveBeenCalledWith({fields: [dep, ...checks]});
  const issues = validationCache(checks, [cost])(records);
  const groups = groupedIssueReport(records, issues.byId, indexFieldValues(records, dep.id, []));
  const expected = groups.flatMap(group => group.summary.map(item => ({
    'Snapshot ID': 9, 'Number of rows with problem': item.rows,
    ...(group.key === 'empty' ? {} : {Department: group.label}),
    'Field with issue': item.field, Issue: item.message,
  })));
  const sort = (values: Values[]) => values.map(v => JSON.stringify(Object.entries(v).sort())).sort();
  expect(sort(history.slice(1))).toEqual(sort(expected));
});

it('skips an issue-free table and resumes a partial weekly snapshot without duplicates', async () => {
  const empty = fixture([{Department: 'North'}]);
  await empty.run();
  expect(empty.history).toEqual([]);
  const partial = fixture(Array.from({length: 55}, (_, i) => ({Department: 'Finance', 'Check 2': 'Problem ' + i})));
  partial.dst.createRecordsAsync.mockImplementationOnce(async batch => {
    partial.history.push(...batch.map(r => r.fields));
  }).mockRejectedValueOnce(new Error('interrupted'));
  await expect(partial.run(true)).rejects.toThrow('interrupted');
  expect(partial.history).toHaveLength(50);
  await partial.run(true);
  await partial.run(true);
  expect(partial.history).toHaveLength(55);
  expect(new Set(partial.history.map(r => r['Snapshot ID']))).toEqual(new Set([1]));
});

it('identifies each invalid destination mapping, including the optional marker, before writing', async () => {
  const {dst, run, log} = fixture([{'Check 0': 'Missing'}]);
  const original = dst.getField;
  dst.getField = (name) => {
    const mapped = original(name);
    if (name === 'Snapshot ID') return {...mapped, type: 'singleLineText'};
    if (name === 'Snapshot run') return {...mapped, type: 'number'};
    return mapped;
  };
  await expect(run(true)).rejects.toThrow(/Report destination[\s\S]*outId → "Snapshot ID" has type singleLineText.*Number[\s\S]*runKey → "Snapshot run" has type number.*Single line text/);
  expect(log).toHaveBeenCalledWith(expect.stringContaining('[QC mapping] ERROR outId → "Snapshot ID"'));
  expect(log).toHaveBeenCalledWith(expect.stringContaining('[QC mapping] ERROR runKey → "Snapshot run"'));
  expect(dst.createRecordsAsync).not.toHaveBeenCalled();
});

it('logs the mapped schema and exits before reading records in mapping-check mode', async () => {
  const {src, dst, run, log} = fixture([{'Check 0': 'private cell value'}]);
  const historyRead = vi.spyOn(dst, 'selectRecordsAsync');
  await run(false, true);
  expect(log).toHaveBeenCalledWith('[QC mapping v5] Mapping check only');
  expect(log).toHaveBeenCalledWith(expect.stringContaining('validation 3 → "Check 2"; actual=rollup'));
  expect(log).toHaveBeenCalledWith(expect.stringContaining('outCount → "Number of rows with problem"; actual=number'));
  expect(src.selectRecordsAsync).not.toHaveBeenCalled();
  expect(historyRead).not.toHaveBeenCalled();
  expect(dst.createRecordsAsync).not.toHaveBeenCalled();
});

function useSelectDepartment(dst: ReturnType<typeof fixture>['dst']) {
  const getField = dst.getField;
  dst.getField = name => name === 'Department' ? {
    ...getField(name), type: 'singleSelect', options: {choices: [{id: 'dest-finance', name: 'Finance'}]},
  } : getField(name);
}

it('checks a single-select mapping and saves the destination choice ID by name', async () => {
  const {dst, run, history, request} = fixture([
    {Department: {id: 'source-finance', name: 'Finance'}, 'Check 0': 'Missing'},
  ]);
  useSelectDepartment(dst);
  await run(false, true);
  expect(history).toHaveLength(0);
  await run();
  expect(history.map(r => r.Department)).toEqual([{id: 'dest-finance'}]);
  expect(request).not.toHaveBeenCalled();
});

it('reports missing choices before writing and typecasts them when a secret is provided', async () => {
  const rows = Array.from({length: 11}, (_, i) => ({Department: 'New department', 'Check 0': 'Problem ' + i}));
  const {dst, run, request, secret} = fixture(rows);
  useSelectDepartment(dst);
  await expect(run()).rejects.toThrow('Missing choices in "Department": New department');
  expect(request).not.toHaveBeenCalled();
  expect(dst.createRecordsAsync).not.toHaveBeenCalled();
  secret.AIRTABLE_REPORT_TOKEN = 'fixture-token';
  await run();
  expect(request).toHaveBeenCalledTimes(2);
  const calls = request.mock.calls as unknown as [string, {body: string}][];
  const batches = calls.map(([url, opts]) => {
    expect(url).toBe('https://api.airtable.com/v0/base1/dst');
    const body = JSON.parse(opts.body);
    expect(body.typecast).toBe(true);
    return body.records;
  });
  expect(batches.map(batch => batch.length)).toEqual([10, 1]);
  expect(batches.flat().every(r => r.fields.Department === 'New department' && r.fields['Snapshot ID'] === 1)).toBe(true);
});

const northId = 'rec00000000000001', aliasId = 'rec00000000000002', southId = 'rec00000000000003';
const labels = new Map([[northId, 'Finance, Europe'], [aliasId, 'Finance, Europe'], [southId, 'Sales']]);

function lookupFixture(rows: Values[], displayed: string[]) {
  const fix = fixture(rows);
  const sourceField = fix.src.getField;
  fix.src.getField = n => n === dep.name ? {...dep, type: 'multipleLookupValues'} : sourceField(n);
  fix.records.forEach((r, i) => {
    const original = r.getCellValueAsString;
    r.getCellValueAsString = f => (typeof f === 'string' ? f : (f as {id: string}).id) === dep.id
      ? displayed[i] : original(f);
  });
  return fix;
}

it('matches Save counts by displayed lookup name across ID, link, and wrapped values', async () => {
  const problem = '[Actual Cost] Missing';
  const fix = lookupFixture([
    {Department: [northId, aliasId, southId], 'Check 0': problem, 'Check 1': [{value: problem}]},
    {Department: [{linkedRecordId: 'intermediate', value: [{id: aliasId}]}], 'Check 2': problem},
    {Department: [], 'Check 1': problem},
    {Department: [southId]},
  ], ['"Finance, Europe", "Finance, Europe", Sales', 'Finance, Europe', 'Legal', 'Sales']);
  await fix.run();
  expect(fix.getTable.mock.calls.flat()).toEqual(['Cost Items', 'YOUR REPORT TABLE']);
  expect(fix.log).toHaveBeenCalledWith('[QC counts] Cost Items | Source rows: 4 | Distinct rows with issues: 3 | Grouped report rows: 3');
  const interfaceRecords = [
    {Department: [{value: [{id: northId, name: 'Finance, Europe'}, {id: aliasId, name: 'Finance, Europe'}]}, {value: southId}], 'Check 0': problem, 'Check 1': problem},
    {Department: [{value: 'Finance, Europe'}], 'Check 2': problem}, {Department: ['Legal'], 'Check 1': problem}, {},
  ].map(record);
  const issues = validationCache(checks, [cost])(interfaceRecords);
  const values = indexFieldValues(interfaceRecords, dep.id, [], labels);
  const groups = groupedIssueReport(interfaceRecords, issues.byId, values);
  const expected = groups.map(g => [g.key === 'empty' ? undefined : g.label, g.summary[0].rows]);
  expect(expected).toEqual(expect.arrayContaining([['Legal', 1], ['Finance, Europe', 2], ['Sales', 1]]));
  expect(fix.history.map(r => [r.Department, r['Number of rows with problem']])).toEqual(expect.arrayContaining(expected));
  expect(fix.history).toHaveLength(3);

  Object.assign(fix.src, {getView: () => ({name: 'Filtered', selectRecordsAsync: async () => ({records: [fix.records[1]]})})});
  await fix.run(false, false, 'Filtered', true);
  expect(fix.log).toHaveBeenCalledWith('[QC counts] Filtered | Source rows: 1 | Distinct rows with issues: 1 | Grouped report rows: 1');
  expect(fix.history).toHaveLength(3);
  await fix.run(false, false, 'Filtered');
  expect(fix.history.slice(3)).toEqual([expect.objectContaining({Department: 'Finance, Europe', 'Number of rows with problem': 1, 'Snapshot ID': 2})]);
});

it('stops before creating a snapshot if an affected lookup record has no accessible name', async () => {
  const fix = lookupFixture([{Department: [northId], 'Check 0': 'Missing'},
    {Department: ['rec00000000000999'], 'Check 1': 'Missing'}], ['Finance', 'rec00000000000999']);
  await expect(fix.run()).rejects.toThrow('Issue rows with blank or unreadable Department: 1');
  expect(fix.log).toHaveBeenCalledWith(expect.stringContaining('source record rec1'));
  expect(fix.dst.createRecordsAsync).not.toHaveBeenCalled();
  expect(fix.request).not.toHaveBeenCalled();
});

it('saves a source lookup label to an existing single-select choice using only the two mapped tables', async () => {
  const fix = lookupFixture([{Department: [{value: northId}], 'Check 0': 'Missing'}], ['Finance']);
  useSelectDepartment(fix.dst);
  await fix.run();
  expect(fix.history[0].Department).toEqual({id: 'dest-finance'});
  expect(fix.getTable.mock.calls.flat()).toEqual(['Cost Items', 'YOUR REPORT TABLE']);
});

it('rejects ambiguous or incomplete multi-value displays before writing any rows', async () => {
  for (const display of ['Finance, Europe, Sales', 'Finance, Sales, "unfinished']) {
    const fix = lookupFixture([{Department: [northId, southId], 'Check 0': 'Missing'}], [display]);
    await expect(fix.run()).rejects.toThrow('blank or unreadable Department');
    expect(fix.log).toHaveBeenCalledWith(expect.stringContaining('source record rec0'));
    expect(fix.history).toHaveLength(0);
  }
});

it('reports failed validation cells separately and agrees with Save on the remaining issues', async () => {
  const err = {error: '#ERROR!'};
  const rows = [
    {Department: ['Finance'], 'Check 0': err, 'Check 1': [{value: err}, '[Actual Cost] Missing', {value: err}]},
    {Department: [], 'Check 0': '#ERROR!', 'Check 2': '{"error":"#ERROR!"}'},
    {Department: ['Finance'], 'Check 2': '[Actual Cost] Missing'},
  ];
  const fix = lookupFixture(rows, ['Finance', '', 'Finance']);
  await fix.run();
  const issues = validationCache(checks, [cost])(fix.records);
  const groups = groupedIssueReport(fix.records, issues.byId, indexFieldValues(fix.records, dep.id, []));
  expect(issues.formulaFailures).toEqual(new Map([['Check 0', 2], ['Check 1', 1], ['Check 2', 1]]));
  expect(groups[0].summary).toEqual([{field: 'Actual Cost', message: 'Missing', rows: 2}]);
  expect(fix.history).toEqual([{Department: 'Finance', 'Field with issue': 'Actual Cost', Issue: 'Missing',
    'Number of rows with problem': 2, 'Snapshot ID': 1}]);
  expect(fix.log).toHaveBeenCalledWith('[QC formula] Check 0 | Source rows with evaluation errors: 2 | Example record IDs: rec0, rec1');
  expect(fix.log).toHaveBeenCalledWith('[QC formula] Check 1 | Source rows with evaluation errors: 1 | Example record IDs: rec0');
});

it('previews unresolved Department rows and prevents partial writes when a source lookup is truly blank', async () => {
  const fix = lookupFixture([{Department: [], 'Check 0': 'Missing'}, {Department: [], 'Check 0': 'Missing'}],
    ['Finance', '']);
  await fix.run(false, false, '', true);
  expect(indexFieldValues(fix.records, dep.id, [], new Map()).byRecord.get('rec0')).toEqual(new Set(['value:Finance']));
  expect(fix.log).toHaveBeenCalledWith('[QC preview] Grouped report rows per Department: {"Finance":1}');
  expect(fix.log).toHaveBeenCalledWith(expect.stringContaining('Department / rec1'));
  await expect(fix.run()).rejects.toThrow('No new snapshot rows were written');
  expect(fix.dst.createRecordsAsync).not.toHaveBeenCalled();
  expect(fix.request).not.toHaveBeenCalled();
});
