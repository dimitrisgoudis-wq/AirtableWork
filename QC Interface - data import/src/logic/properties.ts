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
  const reportTable = define({key: 'reportTable', label: 'Save report to table', type: 'table'});
  const textTypes = [FieldType.SINGLE_LINE_TEXT, FieldType.MULTILINE_TEXT, FieldType.RICH_TEXT];
  const labelTypes = [...textTypes, FieldType.SINGLE_SELECT];
  const output = (key: string, label: string, types: FieldType[]) => define({
    key, label, type: 'field', table: reportTable,
    shouldFieldBeAllowed: ({config}) => types.includes(config.type),
  });
  const destination = {
    table: reportTable,
    department: output('reportDepartment', 'Save Department to', [
      ...labelTypes, FieldType.MULTIPLE_SELECTS, FieldType.MULTIPLE_RECORD_LINKS,
    ]),
    field: output('reportFieldName', 'Save field with issue to', labelTypes),
    issue: output('reportIssueText', 'Save issue description to', labelTypes),
    pendingChoices: output('reportPendingChoices', 'Pending single-select choices', [FieldType.MULTILINE_TEXT]),
    count: output('reportRowCount', 'Save affected row count to', [FieldType.NUMBER]),
  };
  const rowHeight = define({key: 'rowHeight', type: 'enum', label: 'Row height', defaultValue: 'short',
    possibleValues: ['short', 'medium', 'tall'].map(value => ({value, label: value}))});
  return {table, columns, validations, primary, groups, quickFilters, reportGroup, destination, rowHeight};
}

export type ReportDestination = ReturnType<typeof properties>['destination'];
