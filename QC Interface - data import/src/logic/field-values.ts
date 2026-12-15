import type {DataRow} from './query';

export type FieldValues = {
  labels: Map<string, string>;
  byRecord: Map<string, Set<string>>;
};

export function indexFieldValues(
  records: DataRow[],
  field: string,
  choices: {id: string; name: string}[],
): FieldValues {
  const labels = new Map(choices.map(({id, name}) => ['id:' + id, name]));
  const byRecord = new Map<string, Set<string>>();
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
      if (typeof value === 'object' && 'id' in value) {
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
    if (!keys.size) {
      labels.set('empty', '(Empty)');
      keys.add('empty');
    }
    byRecord.set(record.id, keys);
  }
  return {labels, byRecord};
}
