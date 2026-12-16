import {expect, it, vi} from 'vitest';
import type {DefineCustomPropertyFunction, DefineCustomPropertyOptions} from '@airtable/blocks/interface/ui';
import {properties} from './properties';

// The SDK model entrypoint requires an Airtable frame at module load.
vi.mock('@airtable/blocks/interface/models', () => ({
  FieldType: {FORMULA: 'formula', MULTIPLE_LOOKUP_VALUES: 'multipleLookupValues', ROLLUP: 'rollup',
    SINGLE_LINE_TEXT: 'singleLineText', MULTILINE_TEXT: 'multilineText', RICH_TEXT: 'richText',
    NUMBER: 'number', SINGLE_SELECT: 'singleSelect', MULTIPLE_SELECTS: 'multipleSelects',
    MULTIPLE_RECORD_LINKS: 'multipleRecordLinks'},
}));

it('builds the copy-base panel from the selected table and returns mapped values', () => {
  const definitions: DefineCustomPropertyOptions[] = [];
  const table = {primaryField: {name: 'Name'}};
  const reportTable = {id: 'reports'};
  const mapped = {name: 'Cost'};
  const define = (definition: DefineCustomPropertyOptions) => {
    definitions.push(definition);
    if (definition.key === 'reportTable') return reportTable;
    if (definition.key === 'sourceTable') return table;
    if (definition.key === 'col50' || ['val05', 'quickFilter1', 'issueReportGroup', 'reportSnapshotId'].includes(definition.key)) return mapped;
    return definition.defaultValue ?? null;
  };
  // Stand-ins for SDK models at the builder boundary, never used in the extension.
  const values = properties(define as DefineCustomPropertyFunction);
  expect(definitions).toHaveLength(69);
  expect(new Set(definitions.map(item => item.key)).size).toBe(69);
  expect(definitions.filter(item => item.label === 'Number of rows with the problem').map(item => item.key))
    .toEqual(['reportRowCount']);
  expect(definitions.some(item => item.key === 'reportPendingChoices')).toBe(false);
  expect(values.columns.at(-1)).toBe(mapped);
  expect(values.validations.at(-1)).toBe(mapped);
  expect(values.quickFilters).toEqual([mapped, null]);
  expect(values.reportGroup).toBe(mapped);
  expect(values.destination.snapshot).toBe(mapped);
  expect(definitions.find(item => item.key === 'reportSnapshotId')?.label).toBe('Save Snapshot ID to');
  expect(values.primary).toBe(table.primaryField);
  expect(values.rowHeight).toBe('short');
  const predicates = definitions.flatMap(item => {
    if (item.type !== 'field') return [];
    if (item.key.startsWith('report')) {
      expect(item.table).toBe(reportTable);
      const allow = item.shouldFieldBeAllowed!;
      for (const type of ['singleLineText', 'multilineText', 'singleSelect', 'multipleRecordLinks', 'number', 'formula']) {
        const field = {id: 'target', config: {type}} as Parameters<typeof allow>[0];
        const accepted = ['reportSnapshotId', 'reportRowCount'].includes(item.key) ? ['number']
          : item.key === 'reportDepartment' ? ['singleLineText', 'multilineText', 'singleSelect', 'multipleRecordLinks']
          : ['singleLineText', 'multilineText', 'singleSelect'];
        expect(allow(field)).toBe(accepted.includes(type));
      }
      return [];
    }
    expect(item.table).toBe(table);
    return item.shouldFieldBeAllowed ? [item.shouldFieldBeAllowed] : [];
  });
  expect(predicates).toHaveLength(5);
  for (const allow of predicates) {
    for (const type of ['formula', 'multipleLookupValues', 'rollup', 'singleLineText', 'count']) {
      const field = {id: 'test', config: {type}} as Parameters<typeof allow>[0];
      expect(allow(field)).toBe(['formula', 'multipleLookupValues', 'rollup'].includes(type));
    }
  }
});
