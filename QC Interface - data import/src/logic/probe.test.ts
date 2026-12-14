import {describe, expect, it} from 'vitest';
import {slots, valueShape} from './probe';

describe('Phase 0 measurements', () => {
  it('allocates 60 distinct builder keys in slot order', () => {
    const columns = slots('col', 50);
    const validators = slots('val', 5);
    expect(columns[0]).toBe('col01');
    expect(columns.at(-1)).toBe('col50');
    expect(validators).toEqual(['val01', 'val02', 'val03', 'val04', 'val05']);
    expect(new Set(['sourceTable', ...columns, ...validators, 'primaryCol',
      'group1Default', 'group2Default', 'rowHeight']).size).toBe(60);
  });
  it('distinguishes empty responses from text lookups', () => {
    expect(valueShape(null)).toBe('null');
    expect(valueShape([])).toBe('empty array');
    expect(valueShape(['one', 'two'])).toBe('array of string');
  });
  it('reports the types inside lookup wrappers without exposing values', () => {
    expect(valueShape([{linkedRecordId: 'private id', value: 'private text'}]))
      .toBe('array of {linkedRecordId: string, value: string}');
  });
});
