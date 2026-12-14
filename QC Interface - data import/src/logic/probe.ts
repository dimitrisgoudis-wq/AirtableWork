/** Describe lookup structure without putting record IDs or cell contents in the report. */
export function valueShape(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) {
    const shapes = new Set(value.map(valueShape));
    return shapes.size ? 'array of ' + [...shapes].join(' or ') : 'empty array';
  }
  if (typeof value === 'object') {
    return '{' + Object.entries(value).map(([key, item]) => key + ': ' + valueShape(item)).join(', ') + '}';
  }
  return typeof value;
}

export function slots(prefix: string, count: number): string[] {
  return Array.from({length: count}, (_, i) => prefix + String(i + 1).padStart(2, '0'));
}
