import {readFileSync} from 'node:fs';
import {expect, it, vi} from 'vitest';

const script = readFileSync('scripts/complete-report-choices.js', 'utf8');
const run = new Function('input', 'base', 'fetch', 'return (async () => {' + script + '})();');
const helper = {id: 'pending', name: 'Pending', type: 'multilineText'};
const department = {id: 'department', name: 'Department', type: 'singleSelect'};
function simulate(pending: unknown, status = 200, filled = false) {
  const input = {
    config: () => ({recordId: 'rec1', reportTable: 'Reports', pendingField: 'Pending', selectFields: 'Department'}),
    secret: {AIRTABLE_REPORT_TOKEN: 'test'},
  };
  const table = {
    id: 'tbl1',
    getField: (name: string) => name === 'Pending' ? helper : department,
    selectRecordAsync: async () => ({id: 'rec1', getCellValue: (field: typeof helper) =>
      field === helper ? pending : filled ? {name: 'User selection'} : null}),
  };
  const request = vi.fn(async () => ({ok: status === 200, status}));
  const done = run(input, {id: 'app1', getTable: () => table}, request);
  return {request, done};
}

it('typecasts queued choices and clears the helper in the same record update', async () => {
  const {request, done} = simulate('{"department":"North"}');
  await done;
  expect(request).toHaveBeenCalledWith('https://api.airtable.com/v0/app1/tbl1/rec1', expect.objectContaining({
    method: 'PATCH', body: JSON.stringify({fields: {pending: null, department: 'North'}, typecast: true}),
  }));
});

it('skips completed jobs, preserves user edits and reports a failed API write', async () => {
  const completed = simulate(null);
  await completed.done;
  expect(completed.request).not.toHaveBeenCalled();
  const edited = simulate('{"department":"North"}', 200, true);
  await edited.done;
  expect(edited.request).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
    body: JSON.stringify({fields: {pending: null}, typecast: true}),
  }));
  const failed = simulate('{"department":"North"}', 429);
  await expect(failed.done).rejects.toThrow('HTTP 429');
  expect(failed.request).toHaveBeenCalledTimes(1);
});

it('rejects unmapped fields before making a request', async () => {
  const {request, done} = simulate('{"other":"unexpected"}');
  await expect(done).rejects.toThrow('field list');
  expect(request).not.toHaveBeenCalled();
});
