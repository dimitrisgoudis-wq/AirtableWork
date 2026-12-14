import {expect, it} from 'vitest';
import {parseValidation, validationCache} from './validation';

const columns = [
  'Cost Start',
  'Planned Cost in original currency',
  'Investment event Start date',
  'Sponsor Function - [Deprecated]',
].map((name, i) => ({id: 'f' + i, name}));
const fields = ['Cost validation', 'Investment Event validation', 'Portfolio validation'].map((name) => ({
  id: name,
  name,
}));
function sample(...values: unknown[]) {
  return {id: 'r', getCellValue: (id: string) => values[fields.findIndex((f) => f.id === id)]};
}
it('maps the three supplied brief examples and keeps ordered distinct messages across lookups', () => {
  const a = '⚠️ [Cost Start] Start date must be on or after 2026-03-01';
  const b = '⚠ [Planned Cost in original currency] TRACE (WFH) requires a planned cost';
  const c = '⚠️ [Investment event Start date] Missing start date. Open the Investment Event and fill it in.';
  const issues = parseValidation(
    sample(a + '\r\n' + b + '\n', [[c], {linkedRecordId: 'r', value: c}], [a, '[ cost START ] Second']),
    fields,
    columns,
  );
  expect([...issues.cellIssues.values()]).toEqual([
    ['Start date must be on or after 2026-03-01', 'Second'],
    ['TRACE (WFH) requires a planned cost'],
    ['Missing start date. Open the Investment Event and fill it in.'],
  ]);
  expect(issues.details.get('f0')?.[0].sources).toEqual(['Cost validation', 'Portfolio validation']);
});
it('matches nested brackets and preserves malformed and unmatched input on the row', () => {
  const data = parseValidation(
    sample(' [Sponsor Function - [Deprecated]] Missing\n[Other] X\nplain\n[broken', null, ''),
    fields,
    columns,
  );
  expect(data.cellIssues.get('f3')).toEqual(['Missing']);
  expect(data.rowIssues).toEqual(['[Other] X', 'plain', '[broken']);
  expect(data.unmatchedTags).toEqual(['Other', '(untagged)']);
  expect(parseValidation(sample(null, [], '  '), fields, columns).details.size).toBe(0);
});
it('counts unmatched rows and sources and reparses just changed content', () => {
  const cache = validationCache(fields, columns);
  const a = sample('[Other] X', '[Other] Y');
  const b = {...sample('[Other] Z'), id: 'b'};
  const first = cache([a, b]);
  const second = cache([sample('[Cost Start] Changed'), b]);
  expect(first.diagnostics.get('Other')?.rows).toBe(2);
  expect(first.diagnostics.get('Other')?.sources.get('Investment Event validation')).toBe(1);
  expect(second.byId.get('b')).toBe(first.byId.get('b'));
  expect(second.byId.get('r')?.cellIssues.get('f0')).toEqual(['Changed']);
  expect(cache([]).byId.size).toBe(0);
});

it('summarizes each issue once per row across mapped, unmatched, and untagged lines', () => {
  const cache = validationCache(fields, columns);
  const a = sample('[Cost Start] Missing\n[Other] Unknown\nNo tag', [
    '[ cost START ] Missing',
    '[Cost Start] Late',
  ]);
  const b = {...sample('[Cost Start] Missing\n[Other] Unknown\nNo tag'), id: 'b'};
  expect(cache([a, b]).summary).toEqual(
    expect.arrayContaining([
      {field: 'Cost Start', message: 'Missing', rows: 2},
      {field: 'Cost Start', message: 'Late', rows: 1},
      {field: 'Other', message: 'Unknown', rows: 2},
      {field: 'Row issue', message: 'No tag', rows: 2},
    ]),
  );
  expect(cache([a, b]).summary).toHaveLength(4);
  expect(cache([sample(null), b]).summary).toContainEqual({field: 'Cost Start', message: 'Missing', rows: 1});
  expect(cache([]).summary).toEqual([]);
});
