export type EditorKind =
  | 'text'
  | 'longText'
  | 'number'
  | 'currency'
  | 'percent'
  | 'date'
  | 'checkbox'
  | 'single'
  | 'multi'
  | 'linkedRecord';
export type Draft = string | string[] | boolean;
type Choice = {id: string; name: string};

export function isCellEditable(computed: boolean, type: EditorKind | null, permitted: () => boolean) {
  return !computed && type !== null && permitted();
}

function selectedId(value: unknown): string {
  return value && typeof value === 'object' && 'id' in value ? String(value.id) : '';
}

export function initialDraft(kind: EditorKind, value: unknown): Draft {
  if (kind === 'multi' || kind === 'linkedRecord') return Array.isArray(value) ? value.map(selectedId) : [];
  if (kind === 'single') return selectedId(value);
  if (kind === 'checkbox') return value === true;
  if (value == null) return '';
  if (kind === 'percent' && typeof value === 'number') return String(Number((value * 100).toPrecision(15)));
  return String(value);
}

export function prepareEdit(kind: EditorKind, draft: Draft, choices: Choice[]) {
  if (kind === 'checkbox') return {value: draft === true, label: draft === true ? '✓' : ''};
  if (kind === 'single' || kind === 'multi' || kind === 'linkedRecord') {
    const ids = Array.isArray(draft) ? draft : draft ? [String(draft)] : [];
    const selected = ids.map((id) => {
      const choice = choices.find((c) => c.id === id);
      if (!choice) throw new Error('Choose an existing option.');
      return choice;
    });
    const values = selected.map(({id}) => ({id}));
    return {
      value: kind === 'single' ? (values[0] ?? null) : values,
      label: selected.map((c) => c.name).join(', '),
    };
  }
  const text = String(draft);
  if (!text.trim()) return {value: kind === 'text' || kind === 'longText' ? text : null, label: text};
  if (kind === 'date') {
    const date = new Date(text + 'T00:00:00Z');
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(text) ||
      Number.isNaN(date.valueOf()) ||
      date.toISOString().slice(0, 10) !== text
    )
      throw new Error('Enter a valid calendar date.');
  }
  if (kind === 'number' || kind === 'currency' || kind === 'percent') {
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text.trim()) || !Number.isFinite(Number(text)))
      throw new Error('Enter a finite number.');
    return {
      value: Number(text) / (kind === 'percent' ? 100 : 1),
      label: kind === 'percent' ? text + '%' : text,
    };
  }
  return {value: text, label: text};
}
