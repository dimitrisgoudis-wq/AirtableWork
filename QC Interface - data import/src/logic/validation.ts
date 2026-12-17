import type {FieldValues} from './field-values';

export type NamedField = {id: string; name: string};
type Reader = {getCellValue(id: string): unknown};
export type Message = {text: string; sources: string[]};
export type Problem = {tag: string; source: string};
type IssueLabel = {field: string; message: string};
export type Validation = {
  failedFields: string[];
  issueLabels: Map<string, IssueLabel>;
  cellIssues: Map<string, string[]>;
  rowIssues: string[];
  unmatchedTags: string[];
  details: Map<string, Message[]>;
  problems: Problem[];
};

function validationText(value: unknown): string {
  if (value == null) return '';
  if (Array.isArray(value)) return value.map(validationText).join('\n');
  if (typeof value === 'object' && 'error' in value) return '#ERROR!';
  if (typeof value === 'object' && 'value' in value) return validationText(value.value);
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function read(record: Reader, field: NamedField) {
  try {
    return validationText(record.getCellValue(field.id));
  } catch {
    return '#ERROR!';
  }
}

function parseValues(values: string[], fields: NamedField[], columns: Map<string, NamedField>): Validation {
  const details = new Map<string, Message[]>();
  const issueLabels = new Map<string, IssueLabel>();
  const problems: Problem[] = [];
  const failedFields = new Set<string>();
  const unmatchedTags = new Set<string>();
  for (const [index, value] of values.entries()) {
    const source = fields[index].name;
    for (const raw of value.split('\n')) {
      const original = raw.trim();
      if (!original) continue;
      if (original === '#ERROR!' || /^\{\s*"error"\s*:\s*"#ERROR!"\s*\}$/.test(original)) {
        failedFields.add(source);
        continue;
      }
      const line = original.replace(/^⚠[\uFE0E\uFE0F\s]*/u, '');
      const match = /^\[(.*?)\](?=\s|$)/u.exec(line);
      const tag = match?.[1].trim() ?? '';
      const column = columns.get(tag.toLowerCase());
      const id = column?.id ?? '';
      const issue = {
        field: column?.name ?? (tag || 'Row issue'),
        message:
          tag && match ? line.slice(match[0].length).trim() || '(no message supplied)' : line || original,
      };
      issueLabels.set(JSON.stringify([id, tag.toLowerCase(), issue.message]), issue);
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
    failedFields: [...failedFields],
    issueLabels,
    cellIssues,
    rowIssues: (details.get('') ?? []).map((m) => m.text),
    unmatchedTags: [...unmatchedTags],
    details,
    problems,
  };
}

function names(columns: NamedField[]) {
  return new Map(columns.map((field) => [field.name.trim().toLowerCase(), field]));
}

export function parseValidation(record: Reader, validationFields: NamedField[], mappedColumns: NamedField[]) {
  return parseValues(
    validationFields.map((f) => read(record, f)),
    validationFields,
    names(mappedColumns),
  );
}

type SummaryCounts = Map<string, IssueLabel & {rows: number}>;

function addIssues(summary: SummaryCounts, validation: Validation) {
  for (const [key, issue] of validation.issueLabels) {
    const previous = summary.get(key);
    if (previous) previous.rows++;
    else summary.set(key, {...issue, rows: 1});
  }
}

function sortedIssues(summary: SummaryCounts) {
  return [...summary.values()].sort(
    (a, b) => b.rows - a.rows || a.field.localeCompare(b.field) || a.message.localeCompare(b.message),
  );
}

export function groupedIssueReport(records: {id: string}[], issues: Map<string, Validation>, values: FieldValues) {
  const groups = new Map<string, {label: string; rows: number; counts: SummaryCounts}>();
  for (const record of records) {
    const validation = issues.get(record.id);
    if (!validation?.issueLabels.size) continue;
    for (const key of values.byRecord.get(record.id) ?? []) {
      const group = groups.get(key) ?? {label: values.labels.get(key)!, rows: 0, counts: new Map()};
      group.rows++;
      addIssues(group.counts, validation);
      groups.set(key, group);
    }
  }
  return [...groups].map(([key, group]) => ({
    key, label: group.label, rows: group.rows, summary: sortedIssues(group.counts),
  })).sort((a, b) => a.label.localeCompare(b.label, undefined, {numeric: true}));
}

/** Isolated per table and property configuration. Discard entries for removed records. */
export function validationCache(fields: NamedField[], columns: NamedField[]) {
  const mapped = names(columns);
  let entries = new Map<string, {values: string[]; result: Validation}>();
  return (records: (Reader & {id: string})[]) => {
    const next = new Map<string, {values: string[]; result: Validation}>();
    const byId = new Map<string, Validation>();
    const diagnostics = new Map<string, {tag: string; rows: number; sources: Map<string, number>}>();
    const summary = new Map<string, IssueLabel & {rows: number}>();
    const formulaFailures = new Map<string, number>();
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
      addIssues(summary, entry.result);
      for (const field of entry.result.failedFields) formulaFailures.set(field, (formulaFailures.get(field) ?? 0) + 1);
      for (const tag of entry.result.unmatchedTags) {
        const group = diagnostics.get(tag) ?? {tag, rows: 0, sources: new Map<string, number>()};
        group.rows++;
        for (const p of entry.result.problems)
          if (p.tag === tag) group.sources.set(p.source, (group.sources.get(p.source) ?? 0) + 1);
        diagnostics.set(tag, group);
      }
    }
    entries = next;
    return {
      byId,
      diagnostics,
      formulaFailures,
      count,
      summary: sortedIssues(summary),
    };
  };
}
