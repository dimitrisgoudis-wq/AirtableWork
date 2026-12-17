import type {DataRow} from './query';

export type FieldValues = {
  labels: Map<string, string>;
  byRecord: Map<string, Set<string>>;
  unresolved?: Set<string>;
};

export function indexFieldValues(
  records: DataRow[],
  field: string,
  choices: {id: string; name: string}[],
  lookupNames?: ReadonlyMap<string, string>,
): FieldValues {
  const labels = new Map(choices.map(({id, name}) => ['id:' + id, name]));
  const byRecord = new Map<string, Set<string>>();
  const unresolved = new Set<string>();
  for (const record of records) {
    const keys = new Set<string>();
    function add(value: unknown, display?: string) {
      if (value == null || value === '') return;
      if (Array.isArray(value)) {
        for (const entry of value) add(entry);
        return;
      }
      if (typeof value === 'object' && 'value' in value) {
        add(value.value);
        return;
      }
      let key: string;
      let label: string;
      if (lookupNames) {
        const ref = typeof value === 'object' && 'id' in value ? value.id : value;
        const name = typeof value === 'object' &&
          (('name' in value && value.name) || ('filename' in value && value.filename));
        if (typeof name === 'string' && name && name !== ref) label = name;
        else if (typeof ref === 'string' && /^rec[a-zA-Z0-9]{14}$/.test(ref)) {
          label = lookupNames.get(ref) ?? '';
          if (!label.trim()) {
            unresolved.add(record.id);
            return;
          }
        } else label = typeof value === 'object' ? record.getCellValueAsString(field) : String(value);
        if (!label.trim()) return;
        key = 'value:' + label;
      } else if (typeof value === 'object' && 'id' in value) {
        key = 'id:' + value.id;
        label = String(('name' in value && value.name) || ('filename' in value && value.filename) || value.id);
      } else {
        label = display || (typeof value === 'object' ? record.getCellValueAsString(field) : String(value));
        if (!label.trim()) return;
        key = 'value:' + label;
      }
      keys.add(key);
      labels.set(key, label);
    }
    const raw = record.getCellValue(field);
    add(raw, raw != null && typeof raw !== 'object' ? record.getCellValueAsString(field) : undefined);
    if (lookupNames && !keys.size && !unresolved.has(record.id)) {
      const display = record.getCellValueAsString(field).trim();
      if (display) {
        const quoted = /^"((?:[^"]|"")*)"$/.exec(display);
        const label = quoted ? quoted[1].replace(/""/g, '"') : display;
        if ((!quoted && /[",]/.test(display)) || !label.trim() || /\brec[a-zA-Z0-9]{14}\b/.test(label) ||
            label === '#ERROR!' || label === '[object Object]') unresolved.add(record.id);
        else add(label);
      }
    }
    if (!keys.size && !unresolved.has(record.id)) {
      labels.set('empty', '(Empty)');
      keys.add('empty');
    }
    byRecord.set(record.id, keys);
  }
  return unresolved.size ? {labels, byRecord, unresolved} : {labels, byRecord};
}
