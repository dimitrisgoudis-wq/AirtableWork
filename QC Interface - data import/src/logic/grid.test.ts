import {describe, expect, it} from 'vitest';
import {columnWindow, pixelsPerRow, rowWindow, uniqueFields} from './grid';

describe('read-only grid', () => {
  it('pins primary, skips empty slots and deduplicates by ID', () => {
    const a = {id: 'a'}, b = {id: 'b'};
    expect(uniqueFields([b, null, a, {id: 'a'}, b])).toEqual([b, a]);
    expect(uniqueFields([null, null])).toEqual([]);
  });
  it('maps all row heights and falls back to short', () => {
    expect(['short', 'medium', 'tall', ''].map(pixelsPerRow)).toEqual([32, 56, 88, 32]);
  });
  it('overscans both sides, clamps to the record set and excludes header height', () => {
    expect(rowWindow(2000, 0, 352, 32)).toEqual({first: 0, end: 16});
    expect(rowWindow(2000, 32000, 352, 32)).toEqual({first: 994, end: 1016});
    expect(rowWindow(2000, 63900, 352, 32).end).toBe(2000);
    expect(rowWindow(0, 0, 352, 32)).toEqual({first: 0, end: 0});
  });
  it('preserves frozen and visible columns at the far right of 50 columns', () => {
    const {total, visible} = columnWindow(Array(50).fill(200), 9400, 648);
    expect(total).toBe(10048);
    expect(visible.map(col => col.index)).toEqual([0, 47, 48, 49]);
    expect(visible.at(-1)?.left).toBe(9848);
  });
});
