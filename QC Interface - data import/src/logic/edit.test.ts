import {expect, it} from 'vitest';
import {initialDraft, isCellEditable, prepareEdit} from './edit';

it('requires a supported type, noncomputed field and current write permission', () => {
  expect(isCellEditable(false, 'text', () => true)).toBe(true);
  expect(isCellEditable(true, 'text', () => true)).toBe(false);
  expect(isCellEditable(false, 'text', () => false)).toBe(false);
  expect(isCellEditable(false, null, () => true)).toBe(false);
});
it('validates numeric and date inputs, clears empty numbers, and scales percentages', () => {
  expect(prepareEdit('percent', '12.5', []).value).toBe(0.125);
  expect(initialDraft('percent', 0.125)).toBe('12.5');
  expect(prepareEdit('currency', '-1.20', []).value).toBe(-1.2);
  expect(prepareEdit('number', '', []).value).toBeNull();
  for (const s of ['1foo', 'Infinity', '0x12']) expect(() => prepareEdit('number', s, [])).toThrow();
  expect(() => prepareEdit('date', '2025-02-29', [])).toThrow();
  expect(prepareEdit('date', '2024-02-29', []).value).toBe('2024-02-29');
});
it('writes only existing choice IDs and accepts cleared select values', () => {
  const choices = [
    {id: 'a', name: 'First'},
    {id: 'b', name: 'Second'},
  ];
  expect(prepareEdit('multi', ['b', 'a'], choices)).toEqual({
    value: [{id: 'b'}, {id: 'a'}],
    label: 'Second, First',
  });
  expect(prepareEdit('single', 'a', choices).value).toEqual({id: 'a'});
  expect(prepareEdit('single', '', choices).value).toBeNull();
  expect(() => prepareEdit('multi', ['c'], choices)).toThrow();
  expect(initialDraft('multi', choices)).toEqual(['a', 'b']);
  expect(prepareEdit('checkbox', false, []).value).toBe(false);
  expect(prepareEdit('longText', 'abc\ndef', []).value).toBe('abc\ndef');
});
it('preserves ordered linked IDs and clears links with an empty array', () => {
  const links = [
    {id: 'first', name: 'Same name'},
    {id: 'second', name: 'Same name'},
  ];
  expect(initialDraft('linkedRecord', links)).toEqual(['first', 'second']);
  expect(prepareEdit('linkedRecord', ['second'], links).value).toEqual([{id: 'second'}]);
  expect(prepareEdit('linkedRecord', [], links).value).toEqual([]);
  expect(() => prepareEdit('linkedRecord', ['unknown'], links)).toThrow();
});
