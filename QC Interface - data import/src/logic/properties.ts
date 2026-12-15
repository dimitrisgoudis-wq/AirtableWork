import {FieldType} from '@airtable/blocks/interface/models';
import type {DefineCustomPropertyFunction} from '@airtable/blocks/interface/ui';
import {slots} from './probe';

export function properties(define: DefineCustomPropertyFunction) {
  const table = define({key: 'sourceTable', label: 'Cost Items table', type: 'table'});
  const pick = (key: string, label: string) => define({key, label, type: 'field', table});
  const columns = slots('col', 50).map(key => pick(key, 'Column ' + key.slice(3)));
  const validations = slots('val', 5).map(key => define({
    key, label: 'Validation ' + key.slice(3), type: 'field', table,
    shouldFieldBeAllowed: ({config}) => [FieldType.FORMULA, FieldType.MULTIPLE_LOOKUP_VALUES,
      FieldType.ROLLUP].some(type => type === config.type),
  }));
  const primary = pick('primaryCol', 'Frozen column') ?? table?.primaryField ?? null;
  const groups = [pick('group1Default', 'First group'), pick('group2Default', 'Second group')];
  const quickFilters = [pick('quickFilter1', 'Quick filter 1'), pick('quickFilter2', 'Quick filter 2')];
  const reportGroup = pick('issueReportGroup', 'Group issue report by');
  const rowHeight = define({key: 'rowHeight', type: 'enum', label: 'Row height', defaultValue: 'short',
    possibleValues: ['short', 'medium', 'tall'].map(value => ({value, label: value}))});
  return {table, columns, validations, primary, groups, quickFilters, reportGroup, rowHeight};
}
