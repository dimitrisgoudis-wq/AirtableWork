import React, {Suspense, useLayoutEffect, useState} from 'react';
import {FieldType, type Field, type Table} from '@airtable/blocks/interface/models';
import {
  CellRenderer, colors, colorUtils, expandRecord, initializeBlock, useColorScheme,
  useDefineCustomProperties, useRecords,
} from '@airtable/blocks/interface/ui';
import {properties} from '../logic/properties';
import {valueShape} from '../logic/probe';

function Readout({table, fields, start}: {table: Table; fields: Field[]; start: number}) {
  const records = useRecords(table, {fields});
  const [elapsed, setElapsed] = useState<number | null>(null);
  useLayoutEffect(() => { setElapsed(performance.now() - start); }, [start]);
  const [selectedId, select] = useState('');
  const record = records.find(item => item.id === selectedId) ?? records[0];
  const [fieldId, selectField] = useState('');
  const field = fields.find(item => item.id === fieldId) ?? fields[0];
  const [draft, setDraft] = useState('');
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);
  const writable = !!(field && record && !field.isComputed && field.type === FieldType.SINGLE_LINE_TEXT
    && table.hasPermissionToUpdateRecord(record, {[field.id]: undefined}));
  async function saveSample() {
    if (!writable || saving) return;
    setSaving(true);
    try {
      await table.updateRecordAsync(record, {[field.id]: draft});
      setFeedback('Update resolved. Check the displayed cell in the copy.');
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : String(error));
    } finally { setSaving(false); }
  }
  return <section>
    <p>{records.length} records · {fields.length} distinct fields · {elapsed?.toFixed(0)} ms from request to first committed result</p>
    {record && field && <>
      <label>Sample record <select disabled={saving} value={record.id} onChange={e => {select(e.target.value); setFeedback(''); setDraft('');}}>
        {records.map((item, index) => <option key={item.id} value={item.id}>{index + 1} · {item.id}</option>)}
      </select></label>
      <label> Sample field <select disabled={saving} value={field.id} onChange={e => {selectField(e.target.value); setFeedback(''); setDraft('');}}>
        {fields.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <p>Computed: {String(field.isComputed)} · Update permission: {String(table.hasPermissionToUpdateRecord(record, {[field.id]: undefined}))}</p>
      <p>Value shape: {valueShape(record.getCellValue(field))}</p>
      <CellRenderer record={record} field={field}/>
      <button disabled={!table.hasPermissionToExpandRecords()} onClick={() => expandRecord(record)}>Expand sample record</button>
      {writable && <p><label>New sample text <input value={draft} disabled={saving} onChange={e => setDraft(e.target.value)}/></label>
        <button disabled={saving || !draft} onClick={saveSample}>Write to selected test cell</button></p>}
      <p role="status">{feedback}</p>
    </>}
  </section>;
}

function Run({table, fields}: {table: Table; fields: Field[]}) {
  const [start, setStart] = useState<number | null>(null);
  return <>
    <button onClick={() => setStart(performance.now())}>Measure record load</button>
    {start !== null && <Suspense fallback={<p>Loading mapped fields…</p>}>
      <Readout key={start} table={table} fields={fields} start={start}/>
    </Suspense>}
  </>;
}

function Probe() {
  const {value, errorState} = useDefineCustomProperties((_base, define) => properties(define));
  const {colorScheme} = useColorScheme();
  if (errorState) return <p role="alert">{errorState.error.message}</p>;
  const {table, columns, validations, groups, primary, rowHeight} = value;
  if (!table) return <p>Choose the Cost Items table and map columns in the properties panel.</p>;
  const fields = [...new Set([primary, ...columns, ...validations, ...groups].filter((f): f is Field => !!f))];
  return <main style={{fontFamily: 'system-ui', padding: 16, borderTop: '3px solid ' + colorUtils.getHexForColor(colors.BLUE)}}>
    <h1>Cost Items SDK probe</h1>
    <p>{table.name} · {colorScheme} · {rowHeight} rows</p>
    <details><summary>Property values</summary>
      <p>Columns: {columns.map(f => f?.name ?? '—').join(' · ')}</p>
      <p>Validation: {validations.map(f => f?.name ?? '—').join(' · ')}</p>
      <p>Frozen: {primary?.name} · Groups: {groups.map(f => f?.name ?? '—').join(' · ')}</p>
    </details>
    <Run key={[table.id, ...fields.map(f => f.id)].join('/')} table={table} fields={fields}/>
  </main>;
}

initializeBlock({interface: () => <Probe/>});
