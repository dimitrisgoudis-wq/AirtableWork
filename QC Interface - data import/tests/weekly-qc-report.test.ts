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
  const configured = script.replace('"YOUR VALIDATION 1", "YOUR VALIDATION 2", "YOUR VALIDATION 3"',
    checks.map(f => JSON.stringify(f.name)).join(', ')).replace('gridColumns: null', 'gridColumns: ["Actual Cost"]');
  const log = vi.fn();
  const request = vi.fn(async () => ({ok: true}));
  const secret: Record<string, string> = {};
  async function run(withMarker = false, mappingsOnly = false) {
    const mode = configured.replace('CHECK_MAPPINGS_ONLY = false', 'CHECK_MAPPINGS_ONLY = ' + mappingsOnly);
    await new Function('base', 'input', 'console', 'fetch', 'return (async () => {' +
      (withMarker ? mode.replace('runKey: ""', 'runKey: "Snapshot run"') : mode) + '})();')(
      {id: 'base1', getTable: (n: string) => n === 'Cost Items' ? src : dst},
      {config: () => ({scheduledAt: '2026-03-03T06:00:00Z'}), secret}, {log}, request);
  }
  return {records, src, dst, history, run, log, request, secret};
}

it('writes the same five values per record as the unfiltered grouped interface report', async () => {
  const north = {id: 'n', name: 'North'}, south = {id: 's', name: 'South'};
  const rows = [
    {Department: [north, north, south], 'Check 0': '⚠️ [actual cost] Missing\nRow warning',
      'Check 1': [{value: '[Actual Cost] Missing'}, {value: '[hidden] Mismatch'}],
      'Check 2': 'Rollup only'},
    {Department: [north], 'Check 0': '[Actual Cost] Missing', 'Check 1': {value: '[Unmapped]'}, 'Check 2': '⚠'},
    {'Check 2': '[Row issue] Example\nExample', 'Check 0': '[Actual Cost] Missing'},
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
  const partial = fixture(Array.from({length: 55}, (_, i) => ({'Check 2': 'Problem ' + i})));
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
  expect(log).toHaveBeenCalledWith('[QC mapping v3] Mapping check only');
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

it('checks a single-select mapping and saves the destination choice ID or a blank', async () => {
  const {dst, run, history, request} = fixture([
    {Department: {id: 'source-finance', name: 'Finance'}, 'Check 0': 'Missing'},
    {'Check 0': 'Missing'},
  ]);
  useSelectDepartment(dst);
  await run(false, true);
  expect(history).toHaveLength(0);
  await run();
  expect(history).toHaveLength(2);
  expect(history.map(r => r.Department)).toEqual(expect.arrayContaining([{id: 'dest-finance'}, undefined]));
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
