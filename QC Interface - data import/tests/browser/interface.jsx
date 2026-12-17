import React from 'react';
import {createRoot} from 'react-dom/client';

const root = createRoot(document.querySelector('main'));
const fixture = (window.fixture = {
  configured: false,
  dark: false,
  height: 'short',
  last: true,
  count: 2000,
  expand: null,
  singleLink: false,
  writeAllowed: true,
  reject: false,
  writes: [],
  exports: [],
  delay: 100,
  renders: 0,
});
const choiceList = [
  {id: 'one', name: 'One'},
  {id: 'two', name: 'Two'},
];
const links = Array.from({length: 5}, (_, i) => ({id: 'link' + i, name: 'Linked ' + i}));
const types = [
  'SINGLE_LINE_TEXT',
  'FORMULA',
  'MULTILINE_TEXT',
  'NUMBER',
  'CURRENCY',
  'PERCENT',
  'DATE',
  'CHECKBOX',
  'SINGLE_SELECT',
  'MULTIPLE_SELECTS',
  'MULTIPLE_RECORD_LINKS',
  'MULTIPLE_COLLABORATORS',
  'MULTIPLE_ATTACHMENTS',
  'MULTIPLE_LOOKUP_VALUES',
  'ROLLUP',
  'SINGLE_COLLABORATOR',
];
const fields = Array.from({length: 50}, (_, i) => {
  const type = types[i] ?? types[0];
  return {
    id: 'f' + i,
    name: 'Field ' + (i + 1),
    type,
    isComputed: ['FORMULA', 'ROLLUP', 'MULTIPLE_LOOKUP_VALUES'].includes(type),
    config: {
      type,
      options: {
        ...(i === 13 && {isValid: true, result: {type: 'CURRENCY', options: {precision: 2, symbol: '€'}}}),
        choices: choiceList,
        get prefersSingleRecordLink() {
          return fixture.singleLink;
        },
      },
    },
    isDeleted: false,
  };
});
const fieldMap = new Map(fields.map((f) => [f.id, f]));
const mutations = new Map();
function read(index, id) {
  const key = index + '/' + id;
  if (mutations.has(key)) return mutations.get(key);
  if (id === 'report') return index === 0 ? [] : [
    {linkedRecordId: 'a', value: 'rec00000000000001'}, {linkedRecordId: 'b', value: {id: 'rec00000000000002', name: 'North'}},
    {linkedRecordId: 'c', value: index % 200 === 0 ? 'West' : 'North'},
  ];
  if (id === 'v1' && index === 1) return {error: '#ERROR!'};
  if (fixture.manyIssues && id === 'v1' && index === 0)
    return Array.from({length: 55}, (_, i) => '[Field 1] Missing ' + i).join('\n');
  if (id === 'v1')
    return index === 0 && !mutations.has('0/f0') ? '⚠️ [Field 1] Missing cost\n[Unmapped] Follow up' : null;
  if (id === 'v2')
    return index === 0 && !mutations.has('0/f0')
      ? [{linkedRecordId: 'sample', value: '⚠ [Field 1] Missing cost'}]
      : [];
  if (id === 'v3') return index % 100 === 0 ? '⚠ [Field 4] Check amount' : null;
  switch (id) {
    case 'f13':
      return [{linkedRecordId: 'a', value: index}, {linkedRecordId: 'b', value: 1}];
    case 'f1':
      return index === 0 ? '#ERROR' : 'OK';
    case 'f3':
    case 'f4':
      return index;
    case 'f5':
      return index / 100;
    case 'f6':
      return index % 2 ? '2026-03-01' : '2026-02-01';
    case 'f7':
      return index % 2 === 0;
    case 'f8':
      return choiceList[index % 2];
    case 'f9':
      return choiceList;
    case 'f10':
      return [{id: 'link' + (index % 4), name: 'Linked ' + (index % 4)}];
    default:
      return 'r' + index + ' ' + fieldMap.get(id)?.name;
  }
}
function display(v) {
  if (v == null) return '';
  if (Array.isArray(v)) return v.map(display).join(', ');
  return typeof v === 'object' ? (v.name ?? display(v.value)) : String(v);
}
const records = Array.from({length: 2000}, (_, i) => ({
  id: 'r' + i,
  async fetchForeignRecordsAsync(field, query) {
    if (field.id !== 'f10') throw new Error('Unexpected link field');
    return {records: links.filter((link) => link.name.includes(query))};
  },
  getCellValue: (id) => read(i, typeof id === 'string' ? id : id.id),
  getCellValueAsString: (id) => display(read(i, typeof id === 'string' ? id : id.id)),
}));
const table = {
  id: 'copy',
  name: 'Cost Items',
  primaryField: fields[0],
  hasPermissionToExpandRecords: () => true,
  hasPermissionToUpdateRecord: () => fixture.writeAllowed,
  async updateRecordAsync(record, patch) {
    fixture.writes.push({id: record.id, patch});
    await new Promise((resolve) => setTimeout(resolve, fixture.delay));
    if (fixture.reject) throw new Error('Sample save rejected');
    const [[id, value]] = Object.entries(patch);
    const resolve = (v) =>
      v && typeof v === 'object' && 'id' in v
        ? (id === 'f10' ? links : choiceList).find((c) => c.id === v.id)
        : v;
    mutations.set(record.id.slice(1) + '/' + id, Array.isArray(value) ? value.map(resolve) : resolve(value));
    window.refresh();
  },
};
const reportFields = Object.fromEntries([
  ['reportDepartment', 'SINGLE_LINE_TEXT'], ['reportFieldName', 'SINGLE_LINE_TEXT'],
  ['reportSnapshotId', 'NUMBER'], ['reportIssueText', 'MULTILINE_TEXT'], ['reportRowCount', 'NUMBER'],
].map(([id, type]) => [id, {id, type, config: {type}}]));
const reportTable = {
  id: 'destination', name: 'QC reports',
  getFieldByIdIfExists: (id) => reportFields[id] ?? null,
  async selectRecordsAsync({fields}) {
    if (fields.length !== 1 || fields[0].id !== 'reportSnapshotId') throw new Error('Unexpected snapshot query');
    return {
      records: [...(fixture.priorReports ?? []), ...fixture.exports].map(row => ({
        getCellValue: (field) => row[field.id] ?? null,
      })),
      unloadData() {},
    };
  },
  checkPermissionsForCreateRecords: () => ({hasPermission: !fixture.denyExport, reasonDisplayString: 'Creation denied'}),
  async createRecordsAsync(records) {
    if (records.length > 50) throw new Error('Batch too large');
    if (fixture.rejectSmallBatch && records.length < 50) throw new Error('Batch rejected');
    fixture.exports.push(...records.map((r) => r.fields));
    return records.map((_, i) => String(i));
  },
};
const sources = ['Cost validation', 'Event validation', 'Portfolio validation'].map((name, i) => ({
  id: 'v' + (i + 1),
  name,
}));
export function initializeBlock({interface: app}) {
  window.refresh = () => root.render(app());
  window.refresh();
}
export function useDefineCustomProperties(callback) {
  function define({key}) {
    if (key === 'sourceTable') return fixture.configured ? table : null;
    if (fixture.quick && key === 'reportTable') return reportTable;
    if (fixture.selectExport && ['reportDepartment', 'reportFieldName', 'reportIssueText'].includes(key)) {
      const type = 'SINGLE_SELECT';
      return {id: key, name: key, type, config: {type, options: {choices: [{id: 'north-choice', name: 'North'}]}}};
    }
    if (fixture.quick && reportFields[key]) return reportFields[key];
    if (fixture.quick && key === 'quickFilter1') return fields[8];
    if (fixture.quick && key === 'quickFilter2') return fields[10];
    if (fixture.quick && key === 'issueReportGroup')
      return {id: 'report', name: 'Region', config: {type: 'MULTIPLE_LOOKUP_VALUES', options: {result: {type: 'MULTIPLE_RECORD_LINKS', options: {linkedTableId: 'regions'}}}}};
    if (key === 'rowHeight') return fixture.height;
    if (key.startsWith('col') && (key !== 'col50' || fixture.last)) return fields[Number(key.slice(3)) - 1];
    if (key.startsWith('val')) return sources[Number(key.slice(3)) - 1] ?? null;
    return null;
  }
  return {value: callback({}, define), errorState: null};
}
const regionPrimary = {id: 'regionName'};
const regionTable = {getPrimaryFieldIfExists: () => regionPrimary};
export function useBase() { return {getTableByIdIfExists: id => id === 'regions' ? regionTable : null}; }
export function useRecords(_table, {fields} = {}) {
  if (!_table) return null;
  if (_table === regionTable) {
    if (fields[0] !== regionPrimary) throw Error('Expected region name');
    return fixture.hideDepartmentName ? [] : [{id: 'rec00000000000001', getCellValueAsString: () => 'North'}];
  }
  fixture.loaded = fields.length;
  return records.slice(0, fixture.count);
}
export function useWatchable() {}
export const colors = {RED: '#cc2525', RED_DARK_1: '#8a2828', RED_LIGHT_2: '#ffdddd'};
export const colorUtils = {getHexForColor: (value) => value};
export function useColorScheme() {
  return {colorScheme: fixture.dark ? 'dark' : 'light'};
}
export function expandRecord(r) {
  fixture.expand = r.id;
}
export function CellRenderer({record, field}) {
  fixture.renders++;
  return <span>{record.getCellValueAsString(field)}</span>;
}
