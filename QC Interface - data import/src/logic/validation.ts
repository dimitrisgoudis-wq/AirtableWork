export type NamedField = {id: string; name: string};
type Reader = {getCellValue(id: string): unknown};
export type Message = {text: string; sources: string[]};
export type Problem = {tag: string; source: string};
export type Validation = {
  cellIssues: Map<string, string[]>;
  rowIssues: string[];
  unmatchedTags: string[];
  details: Map<string, Message[]>;
  problems: Problem[];
};

function validationText(value: unknown): string {
  if (value == null) return '';
  if (Array.isArray(value)) return value.map(validationText).join('\n');
  if (typeof value === 'object' && 'value' in value) return validationText(value.value);
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function read(record: Reader, field: NamedField) {
  try {
    return validationText(record.getCellValue(field.id));
  } catch {
    return 'Unable to read validation field ' + field.name;
  }
}

function parseValues(values: string[], fields: NamedField[], columns: Map<string, string>): Validation {
  const details = new Map<string, Message[]>();
  const problems: Problem[] = [];
  const unmatchedTags = new Set<string>();
  for (const [index, value] of values.entries()) {
    const source = fields[index].name;
    for (const raw of value.split('\n')) {
      const original = raw.trim();
      if (!original) continue;
      const line = original.replace(/^⚠[\uFE0E\uFE0F\s]*/u, '');
      const match = /^\[(.*?)\](?=\s|$)/u.exec(line);
      const tag = match?.[1].trim() ?? '';
      const id = columns.get(tag.toLowerCase()) ?? '';
      const text = id ? line.slice(match![0].length).trim() : line || original;
      if (!id) {
        const label = tag || '(untagged)';
        unmatchedTags.add(label);
        if (!problems.some((p) => p.source === source && p.tag === label))
          problems.push({tag: label, source});
      }
      const messages = details.get(id) ?? [];
      const existing = messages.find((message) => message.text === text);
      if (!existing) messages.push({text, sources: [source]});
      else if (!existing.sources.includes(source)) existing.sources.push(source);
      details.set(id, messages);
    }
  }
  const cellIssues = new Map<string, string[]>();
  for (const [id, messages] of details)
    if (id)
      cellIssues.set(
        id,
        messages.map((m) => m.text),
      );
  return {
    cellIssues,
    rowIssues: (details.get('') ?? []).map((m) => m.text),
    unmatchedTags: [...unmatchedTags],
    details,
    problems,
  };
}

function names(columns: NamedField[]) {
  return new Map(columns.map((field) => [field.name.trim().toLowerCase(), field.id]));
}

export function parseValidation(record: Reader, validationFields: NamedField[], mappedColumns: NamedField[]) {
  return parseValues(
    validationFields.map((f) => read(record, f)),
    validationFields,
    names(mappedColumns),
  );
}

/** Isolated per table and property configuration. Discard entries for removed records. */
export function validationCache(fields: NamedField[], columns: NamedField[]) {
  const mapped = names(columns);
  let entries = new Map<string, {values: string[]; result: Validation}>();
  return (records: (Reader & {id: string})[]) => {
    const next = new Map<string, {values: string[]; result: Validation}>();
    const byId = new Map<string, Validation>();
    const diagnostics = new Map<string, {tag: string; rows: number; sources: Map<string, number>}>();
    let count = 0;
    for (const record of records) {
      const values = fields.map((f) => read(record, f));
      const cached = entries.get(record.id);
      const entry =
        cached && values.every((v, i) => cached.values[i] === v)
          ? cached
          : {values, result: parseValues(values, fields, mapped)};
      next.set(record.id, entry);
      byId.set(record.id, entry.result);
      if (entry.result.details.size) count++;
      for (const tag of entry.result.unmatchedTags) {
        const group = diagnostics.get(tag) ?? {tag, rows: 0, sources: new Map<string, number>()};
        group.rows++;
        for (const p of entry.result.problems)
          if (p.tag === tag) group.sources.set(p.source, (group.sources.get(p.source) ?? 0) + 1);
        diagnostics.set(tag, group);
      }
    }
    entries = next;
    return {byId, diagnostics, count};
  };
}
