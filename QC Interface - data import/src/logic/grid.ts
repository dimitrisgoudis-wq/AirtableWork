export const GUTTER = 48;
export const HEADER = 32;
export const MIN_WIDTH = 60;

/** The primary mapping is always visible. Other slots retain their first mapped position. */
export function uniqueFields<T extends {id: string}>(fields: readonly (T | null)[]): T[] {
  const seen = new Set<string>();
  return fields.filter((field): field is T => {
    if (!field || seen.has(field.id)) return false;
    seen.add(field.id);
    return true;
  });
}

export function pixelsPerRow(setting: string) {
  return setting === 'medium' ? 56 : setting === 'tall' ? 88 : 32;
}

export function rowWindow(count: number, top: number, height: number, rowHeight: number) {
  const first = Math.max(0, Math.min(count, Math.floor(top / rowHeight) - 6));
  const end = Math.min(count, Math.ceil((top + Math.max(0, height - HEADER)) / rowHeight) + 6);
  return {first, end};
}

/** Field offsets include the gutter. Column zero stays mounted as the frozen field. */
export function columnWindow(widths: readonly number[], left: number, viewport: number) {
  let total = GUTTER;
  const visible: {index: number; left: number; width: number}[] = [];
  const frozen = GUTTER + (widths[0] ?? 0);
  widths.forEach((width, index) => {
    const start = total;
    total += width;
    if (index === 0 || (total > left + frozen - 200 && start < left + viewport + 200)) {
      visible.push({index, left: start, width});
    }
  });
  return {total, visible};
}
