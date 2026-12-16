import React, {useEffect, useRef, useState} from 'react';
import {FieldType, type Field, type Table} from '@airtable/blocks/interface/models';
import type {ReportDestination} from '../logic/properties';
import type {groupedIssueReport} from '../logic/validation';

type Groups = ReturnType<typeof groupedIssueReport>;
type ReportRecord = {fields: Record<string, unknown>};

function departmentValue(group: Groups[number], source: Field, target: Field) {
  if (group.key === 'empty') return null;
  const config = target.config;
  if (config.type === FieldType.MULTIPLE_SELECTS) {
    const choice = config.options.choices.find((option) => option.name === group.label);
    if (!choice) throw new Error('Add the option “' + group.label + '” to ' + target.name + ' in the report table.');
    return [{id: choice.id}];
  }
  if (config.type === FieldType.MULTIPLE_RECORD_LINKS) {
    const from = source.config;
    if (from.type !== FieldType.MULTIPLE_RECORD_LINKS ||
        from.options.linkedTableId !== config.options.linkedTableId || !group.key.startsWith('id:')) {
      throw new Error('For a linked Department, both fields must link to the same table.');
    }
    return [{id: group.key.slice(3)}];
  }
  return group.label;
}

function writeLabel(fields: ReportRecord['fields'], target: Field, value: unknown) {
  if (value === null) return;
  if (target.config.type === FieldType.SINGLE_SELECT && typeof value === 'string') {
    const choice = target.config.options.choices.find((option) => option.name === value);
    if (!choice) throw new Error('Add the option “' + value + '” to ' + target.name + ' in the report table.');
    fields[target.id] = {id: choice.id};
  } else {
    fields[target.id] = value;
  }
}

export function SaveReport({source, groupField, destination, groups, open}: {
  source: Table;
  groupField: Field | null;
  destination: ReportDestination;
  groups: Groups;
  open: boolean;
}) {
  const {table, department, field, issue, count} = destination;
  const [message, setMessage] = useState('');
  const [lastSaved, setLastSaved] = useState('');
  const signature = JSON.stringify(groups);
  useEffect(() => {
    if (!open) setLastSaved('');
  }, [open]);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const pending = useRef<{records: ReportRecord[]; saved: number; signature: string} | null>(null);
  const mapped = [department, field, issue, count];
  let setup = '';
  if (!table || !groupField || mapped.some((f) => !f))
    setup = 'To save, map the report group, destination table and four output fields in the interface settings.';
  else if (table.id === source.id) setup = 'Choose a separate report table in the interface settings.';
  else if (new Set(mapped.map((f) => f?.id)).size !== 4)
    setup = 'Choose a different destination field for each report value.';
  else if (mapped.some((f) => f!.isDeleted || f!.isComputed || !table.getFieldByIdIfExists(f!.id)))
    setup = 'Update the report mappings to use writable fields in the selected table.';

  async function save() {
    if (locked.current || (!pending.current && signature === lastSaved) || setup || !table || !department || !field || !issue || !count || !groupField) return;
    locked.current = true;
    setBusy(true);
    setMessage('');
    try {
      if (!pending.current) {
        const records = groups.flatMap((group) => {
          const value = departmentValue(group, groupField, department);
          return group.summary.map((item) => {
            const fields: ReportRecord['fields'] = {[count.id]: item.rows};
            writeLabel(fields, department, value);
            writeLabel(fields, field, item.field);
            writeLabel(fields, issue, item.message);
            return {fields};
          });
        });
        if (!records.length) return;
        pending.current = {records, saved: 0, signature};
      }
      const job = pending.current;
      while (job.saved < job.records.length) {
        const batch = job.records.slice(job.saved, job.saved + 50);
        const permission = table.checkPermissionsForCreateRecords(batch);
        if (!permission.hasPermission) throw new Error(permission.reasonDisplayString || 'Permission to create report records is required.');
        await table.createRecordsAsync(batch);
        job.saved += batch.length;
      }
      setLastSaved(job.signature);
      setMessage('Saved ' + job.saved + (job.saved === 1 ? ' record to ' : ' records to ') + table.name + '.');
      pending.current = null;
    } catch (error) {
      const job = pending.current;
      const progress = job?.saved ? job.saved + ' of ' + job.records.length + ' records saved. ' : '';
      if (!job?.saved) pending.current = null;
      setMessage(progress + (error instanceof Error ? error.message : 'Airtable could not save the report.'));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="qc-save-report">
      <button type="button" disabled={busy || !!setup || (!pending.current && (!groups.length || signature === lastSaved))} onClick={save}>
        {busy ? 'Saving…' : pending.current ? 'Resume save' : 'Save'}
      </button>
      <small role="status">{setup || message || (table && 'Save one record per issue and department to ' + table.name + '.')}</small>
    </div>
  );
}
