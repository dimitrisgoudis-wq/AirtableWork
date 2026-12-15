export type Kind = 'text' | 'number' | 'date' | 'select' | 'checkbox' | 'link' | 'linkedRecord';
export type QueryField = {id: string; kind: Kind; percent?: boolean};
export type DataRow = {
  id: string;
  getCellValue(id: string): unknown;
  getCellValueAsString(id: string): string;
};
export type Rule = {id: string; field: string; op: string; value: string[]};
export type Order = {field: string; desc: boolean};
export const operators: Record<Kind, string[]> = {
  text: ['contains', 'does not contain', 'is', 'is not', 'is empty', 'is not empty'],
  number: ['=', '≠', '<', '≤', '>', '≥', 'is empty', 'is not empty'],
  date: ['is', 'is before', 'is after', 'is empty', 'is not empty'],
  select: ['is', 'is not', 'is any of', 'is empty'],
  checkbox: ['is checked', 'is not checked'],
  linkedRecord: ['contains', 'is empty', 'is not empty'],
  link: ['contains', 'is empty', 'is not empty'],
};

const collator = new Intl.Collator(undefined, {numeric: true, sensitivity: 'base'});
const lower = (value: string) => value.toLocaleLowerCase();
function empty(value: unknown) {
  return value == null || value === '' || (Array.isArray(value) && !value.length);
}
function choiceNames(raw: unknown): string[] {
  return (Array.isArray(raw) ? raw : [raw]).flatMap((value) =>
    value && typeof value === 'object' && 'name' in value
      ? [String(value.name)]
      : typeof value === 'string'
        ? [value]
        : [],
  );
}
export function linkedChoices(rows: DataRow[], field: string) {
  const links = new Map<string, string>();
  for (const row of rows) {
    const raw = row.getCellValue(field);
    if (!Array.isArray(raw)) continue;
    for (const entry of raw) {
      if (typeof entry?.id === 'string') links.set(entry.id, String(entry.name || entry.id));
    }
  }
  return [...links].map(([id, name]) => ({id, name})).sort((a, b) => collator.compare(a.name, b.name));
}

// A numeric lookup may contain several linked records, each with a wrapped cell value.
function numericTotal(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (Array.isArray(raw)) {
    let total: number | null = null;
    for (const entry of raw) {
      const value = numericTotal(entry);
      if (value !== null) total = (total ?? 0) + value;
    }
    return total;
  }
  if (raw && typeof raw === 'object' && 'value' in raw) return numericTotal(raw.value);
  return null;
}

function queryValue(row: DataRow, id: string, field?: QueryField) {
  const raw = row.getCellValue(id);
  return field?.kind === 'number' ? numericTotal(raw) : raw;
}

function matches(row: DataRow, field: QueryField, rule: Rule) {
  const raw = queryValue(row, field.id, field);
  if (rule.op === 'is empty') return empty(raw);
  if (rule.op === 'is not empty') return !empty(raw);
  if (field.kind === 'checkbox') return (raw === true) === (rule.op === 'is checked');
  const operand = rule.value[0] ?? '';
  if (field.kind === 'linkedRecord') {
    return Array.isArray(raw) && raw.some((link) => rule.value.includes(link?.id));
  }
  if (field.kind === 'select') {
    const choices = choiceNames(raw);
    const match = rule.value.some((v) => choices.includes(v));
    return rule.op === 'is not' ? !match : match;
  }
  if (field.kind === 'number') {
    const value = Number(operand) / (field.percent ? 100 : 1);
    if (typeof raw !== 'number' || !operand.trim() || !Number.isFinite(value)) return false;
    switch (rule.op) {
      case '=':
        return raw === value;
      case '≠':
        return raw !== value;
      case '<':
        return raw < value;
      case '≤':
        return raw <= value;
      case '>':
        return raw > value;
      case '≥':
        return raw >= value;
      default:
        return false;
    }
  }
  if (field.kind === 'date') {
    if (typeof raw !== 'string' || !operand) return false;
    const day = raw.slice(0, 10);
    return rule.op === 'is' ? day === operand : rule.op === 'is before' ? day < operand : day > operand;
  }
  const text = lower(row.getCellValueAsString(field.id));
  const term = lower(operand);
  switch (rule.op) {
    case 'contains':
      return text.includes(term);
    case 'does not contain':
      return !text.includes(term);
    case 'is':
      return text === term;
    case 'is not':
      return text !== term;
    default:
      return false;
  }
}

export function applyFilters<T extends DataRow>(
  rows: T[],
  fields: Map<string, QueryField>,
  rules: Rule[],
  mode: 'AND' | 'OR',
) {
  const active = rules.flatMap((rule) => {
    const field = fields.get(rule.field);
    return field && operators[field.kind].includes(rule.op) ? [{rule, field}] : [];
  });
  if (!active.length) return rows;
  return rows.filter((row) =>
    mode === 'AND'
      ? active.every(({rule, field}) => matches(row, field, rule))
      : active.some(({rule, field}) => matches(row, field, rule)),
  );
}

export function sortRecords<T extends DataRow>(rows: T[], orders: Order[], fields?: Map<string, QueryField>): T[] {
  if (!orders.length) return rows;
  return [...rows].sort((a, b) => {
    for (const {field, desc} of orders) {
      const spec = fields?.get(field);
      const left = queryValue(a, field, spec),
        right = queryValue(b, field, spec);
      if (empty(left) !== empty(right)) return empty(left) ? 1 : -1;
      if (empty(left)) continue;
      const diff =
        typeof left === 'number' && typeof right === 'number'
          ? left - right
          : typeof left === 'string' && typeof right === 'string'
            ? collator.compare(left, right)
            : collator.compare(a.getCellValueAsString(field), b.getCellValueAsString(field));
      if (diff) return desc ? -diff : diff;
    }
    return 0;
  });
}

export function uniqueTextCounts(rows: DataRow[], fieldIds: string[]) {
  const counts = new Map<string, number>();
  for (const id of fieldIds) {
    const values = new Set<string>();
    for (const row of rows) {
      const value = row.getCellValue(id);
      if (typeof value === 'string' && value.trim()) values.add(value);
    }
    counts.set(id, values.size);
  }
  return counts;
}

export type Group<T> = {
  key: string;
  field: string;
  label: string;
  depth: number;
  sample: T;
  count: number;
  issues: number;
  sums: Map<string, number>;
  unique: Map<string, number>;
};
export type ViewRow<T> = {record: T; number: number} | {group: Group<T>};
export function groupRecords<T extends DataRow>(
  rows: T[],
  levels: Order[],
  hasIssue: (row: T) => boolean,
  collapsed: Set<string>,
  numericFields: string[] = [],
  textFields: string[] = [],
) {
  const visible: ViewRow<T>[] = [];
  const keys: string[] = [];
  let number = 0;
  function collect(items: T[], depth: number, path: string[], hidden: boolean) {
    if (depth >= levels.length) {
      for (const record of items) {
        number++;
        if (!hidden) visible.push({record, number});
      }
      return;
    }
    const {field, desc} = levels[depth];
    const buckets = new Map<string, T[]>();
    for (const row of items) {
      const value = row.getCellValueAsString(field);
      const bucket = buckets.get(value);
      if (bucket) bucket.push(row);
      else buckets.set(value, [row]);
    }
    const sorted = [...buckets].sort(([a], [b]) =>
      !a || !b ? Number(!a) - Number(!b) : (desc ? -1 : 1) * collator.compare(a, b),
    );
    for (const [label, members] of sorted) {
      const next = [...path, field, label],
        key = JSON.stringify(next);
      keys.push(key);
      if (!hidden) {
        const sums = new Map<string, number>();
        for (const id of numericFields) {
          let sum = 0;
          for (const row of members) {
            sum += numericTotal(row.getCellValue(id)) ?? 0;
          }
          sums.set(id, sum);
        }
        visible.push({
          group: {
            key,
            sums,
            unique: uniqueTextCounts(members, textFields),
            field,
            label,
            depth,
            sample: members[0],
            count: members.length,
            issues: members.filter(hasIssue).length,
          },
        });
      }
      collect(members, depth + 1, next, hidden || collapsed.has(key));
    }
  }
  collect(rows, 0, [], false);
  return {visible, keys};
}
