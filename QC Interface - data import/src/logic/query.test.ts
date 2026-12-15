import {it, expect} from 'vitest';
import {applyFilters, groupRecords, uniqueTextCounts, sortRecords, type Kind} from './query';
const row = (id: string, value: unknown, team = 'France') => ({
  id,
  getCellValue: (field: string) => (field === 'team' ? team : value),
  getCellValueAsString: (field: string) =>
    field === 'team'
      ? team
      : Array.isArray(value)
        ? value.map((v) => v.name ?? v).join(', ')
        : String(value ?? ''),
});
const cases: [Kind, unknown, string, string[], boolean][] = [
  ['text', 'ABC', 'contains', ['b'], true],
  ['text', 'abc', 'does not contain', ['b'], false],
  ['text', 'A', 'is', ['a'], true],
  ['text', 'A', 'is not', ['a'], false],
  ['number', 2, '=', ['2'], true],
  ['number', 2, '≠', ['2'], false],
  ['number', 2, '<', ['3'], true],
  ['number', 2, '≤', ['2'], true],
  ['number', 2, '>', ['2'], false],
  ['number', 2, '≥', ['2'], true],
  ['number', null, '=', ['0'], false],
  ['date', '2026-03-01T22:00Z', 'is', ['2026-03-01'], true],
  ['date', '2026-02-28', 'is before', ['2026-03-01'], true],
  ['date', '2026-02-28', 'is after', ['2026-03-01'], false],
  ['select', [{name: 'One'}], 'is', ['One'], true],
  ['select', [{name: 'One'}], 'is not', ['One'], false],
  ['select', [{name: 'Two'}], 'is any of', ['One', 'Two'], true],
  ['select', [], 'is empty', [], true],
  ['checkbox', true, 'is checked', [], true],
  ['checkbox', null, 'is not checked', [], true],
  ['link', [{name: 'France'}], 'contains', ['an'], true],
];
for (const k of ['text', 'number', 'date', 'link'] as const) {
  cases.push([k, null, 'is empty', [], true], [k, null, 'is not empty', [], false]);
}
it.each(cases)('%s %j %s %j', (kind, value, op, terms, yes) => {
  const rows = [row('a', value)];
  expect(
    applyFilters(rows, new Map([['f', {id: 'f', kind}]]), [{field: 'f', id: '1', op, value: terms}], 'AND')
      .length,
  ).toBe(Number(yes));
});
it('combines conditions and excludes stale mappings', () => {
  const rows = [row('a', 'ABC')],
    fields = new Map([['f', {id: 'f', kind: 'text' as const}]]);
  const rules = ['A', 'Z'].map((value) => ({id: value, field: 'f', op: 'contains', value: [value]}));
  expect(applyFilters(rows, fields, rules, 'AND')).toEqual([]);
  expect(applyFilters(rows, fields, rules, 'OR')).toEqual(rows);
  expect(applyFilters(rows, new Map(), rules, 'OR')).toEqual(rows);
});
it('sorts stably and keeps nulls last in both directions', () => {
  const rows = [row('a', null), row('b', 2), row('c', 2), row('d', 1)];
  expect(sortRecords(rows, [{field: 'f', desc: true}]).map((r) => r.id)).toEqual(['b', 'c', 'd', 'a']);
  expect(sortRecords(rows, [{field: 'f', desc: false}]).map((r) => r.id)).toEqual(['d', 'b', 'c', 'a']);
});
it('groups on joined values, puts empty last, counts and collapses both levels', () => {
  const rows = [row('a', ['X', 'Y']), row('b', ['X', 'Y']), row('c', null, '')];
  const orders = [
    {field: 'team', desc: true},
    {field: 'f', desc: true},
  ];
  const grouped = groupRecords(rows, orders, (r) => r.id === 'a', new Set());
  expect(grouped.visible[0]).toMatchObject({group: {label: 'France', count: 2, issues: 1}});
  expect(grouped.visible[1]).toMatchObject({group: {label: 'X, Y', depth: 1}});
  expect(grouped.visible.at(-1)).toMatchObject({record: {id: 'c'}});
  expect(groupRecords(rows, orders.slice(0, 1), () => false, new Set(grouped.keys)).visible).toHaveLength(2);
});

it('sums finite numeric cells in each level, including collapsed groups', () => {
  const members = [8, -3, null, NaN, Infinity, '10'].map((value, i) => row(String(i), value));
  const levels = [
    {field: 'team', desc: false},
    {field: 'f', desc: false},
  ];
  const grouped = groupRecords(members, levels, () => false, new Set(), ['f']);
  expect(grouped.visible[0]).toMatchObject({group: {sums: new Map([['f', 5]])}});
  const collapsed = groupRecords(members.slice(1), levels, () => false, new Set(grouped.keys), ['f']);
  expect(collapsed.visible).toHaveLength(1);
  expect(collapsed.visible[0]).toMatchObject({group: {sums: new Map([['f', -3]])}});
});

it('counts distinct nonblank text per column at both group levels and across the filtered table', () => {
  const members = [
    row('1', 'A', 'East'),
    row('2', 'A', 'West'),
    row('3', 'a', 'West'),
    row('4', '  ', 'East'),
    row('5', null, 'East'),
  ];
  expect(uniqueTextCounts(members, ['f', 'team'])).toEqual(
    new Map([
      ['f', 2],
      ['team', 2],
    ]),
  );
  const result = groupRecords(
    members,
    [
      {field: 'team', desc: false},
      {field: 'f', desc: false},
    ],
    () => false,
    new Set(),
    [],
    ['f'],
  );
  const groups = result.visible.flatMap((item) => ('group' in item ? [item.group] : []));
  expect(groups.find((group) => group.label === 'East')?.unique.get('f')).toBe(1);
  expect(groups.find((group) => group.label === 'West')?.unique.get('f')).toBe(2);
  expect(groups.find((group) => group.depth === 1 && group.label === 'A')?.unique.get('f')).toBe(1);
  expect(uniqueTextCounts([], ['f']).get('f')).toBe(0);
});

it('uses numeric lookup totals for filters, sorting and sums, preserving empty and zero', () => {
  const rows = [
    row('blank', [{value: null}, {value: '25'}]),
    row('zero', [{value: 0}]),
    row('negative', [{value: -2}]),
    row('multi', [{value: [2, 1]}, {value: -0.5}]),
    row('empty', []),
  ];
  const fields = new Map([['f', {id: 'f', kind: 'number' as const, percent: true}]]);
  const filter = (op: string, value: string[]) =>
    applyFilters(rows, fields, [{id: 'rule', field: 'f', op, value}], 'AND').map((r) => r.id);
  expect(filter('=', ['250'])).toEqual(['multi']);
  expect(filter('=', ['0'])).toEqual(['zero']);
  expect(filter('is empty', [])).toEqual(['blank', 'empty']);
  expect(sortRecords(rows, [{field: 'f', desc: false}], fields).map((r) => r.id))
    .toEqual(['negative', 'zero', 'multi', 'blank', 'empty']);
  const grouped = groupRecords(rows, [{field: 'team', desc: false}], () => false, new Set(), ['f']);
  expect(grouped.visible[0]).toMatchObject({group: {sums: new Map([['f', 0.5]])}});
});
