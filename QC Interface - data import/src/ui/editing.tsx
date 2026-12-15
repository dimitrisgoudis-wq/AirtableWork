import React, {useLayoutEffect, useRef, useState, useSyncExternalStore} from 'react';
import {expandRecord} from '@airtable/blocks/interface/ui';
import type {Table, Field, Record as AirtableRecord} from '@airtable/blocks/interface/models';
import {initialDraft, isCellEditable, prepareEdit, type Draft, type EditorKind} from '../logic/edit';
import {LinkEditor} from './link-editor';
import {choices, editorKind, expandsOnEdit} from './kind';

export function editSession() {
  const pending = new Map<string, string>();
  const listeners = new Map<string, Set<() => void>>();
  const emit = (key: string) => listeners.get(key)?.forEach((listener) => listener());
  return {
    subscribe(key: string, listener: () => void) {
      const set = listeners.get(key) ?? new Set();
      set.add(listener);
      listeners.set(key, set);
      return () => {
        set.delete(listener);
        if (!set.size) listeners.delete(key);
      };
    },
    pending: (key: string) => pending.get(key),
    async write(key: string, label: string, write: () => Promise<void>) {
      if (pending.has(key)) throw new Error('A save is already in progress for this cell.');
      pending.set(key, label);
      emit(key);
      try {
        await write();
      } finally {
        pending.delete(key);
        emit(key);
      }
    },
  };
}

function Editor({
  field,
  kind,
  value,
  setValue,
  commit,
  stop,
}: {
  field: Field;
  kind: EditorKind;
  value: Draft;
  setValue: (v: Draft) => void;
  commit: (direction?: string) => void;
  stop: (restoreFocus: boolean) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    host.current?.querySelector<HTMLElement>('input,select,textarea')?.focus();
  }, []);
  const props = {'aria-label': 'Edit ' + field.name};
  return (
    <div
      ref={host}
      className={'qc-editor qc-editor-' + kind}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') {
          e.preventDefault();
          stop(true);
        }
        if (e.key === 'Tab') {
          e.preventDefault();
          commit(e.shiftKey ? 'BackTab' : 'Tab');
        }
        if (e.key === 'Enter' && !e.nativeEvent.isComposing && !(kind === 'longText' && e.shiftKey)) {
          e.preventDefault();
          commit();
        }
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) stop(false);
      }}
    >
      {kind === 'checkbox' ? (
        <input
          {...props}
          type="checkbox"
          checked={value === true}
          onChange={(e) => setValue(e.target.checked)}
        />
      ) : kind === 'single' || kind === 'multi' ? (
        <select
          {...props}
          multiple={kind === 'multi'}
          value={Array.isArray(value) ? value : String(value)}
          onChange={(e) =>
            setValue(kind === 'multi' ? Array.from(e.target.selectedOptions, (o) => o.value) : e.target.value)
          }
        >
          {kind === 'single' && <option value="">(Empty)</option>}
          {choices(field).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      ) : kind === 'longText' ? (
        <textarea {...props} value={String(value)} onChange={(e) => setValue(e.target.value)} />
      ) : (
        <input
          {...props}
          type={kind === 'date' ? 'date' : 'text'}
          inputMode={['currency', 'percent', 'number'].includes(kind) ? 'decimal' : 'text'}
          value={String(value)}
          onChange={(e) => setValue(e.target.value)}
        />
      )}
      <button
        aria-label="Save edit"
        title="Save edit"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => commit()}
      >
        ✓
      </button>
    </div>
  );
}

type EditingProps = {
  table: Table;
  record: AirtableRecord;
  field: Field;
  session: ReturnType<typeof editSession>;
  notify: (text: string) => void;
  move: (direction: string, el: HTMLElement) => boolean;
  children: React.ReactNode;
  position: React.CSSProperties;
  index: number;
  rowIssues: boolean;
  issue: boolean;
  described: boolean;
};

export function EditableCell({
  table,
  record,
  field,
  session,
  notify,
  move,
  children,
  position,
  index,
  rowIssues,
  issue,
  described,
}: EditingProps) {
  const node = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const key = record.id + '/' + field.id;
  const pending = useSyncExternalStore(
    (fn) => session.subscribe(key, fn),
    () => session.pending(key),
  );
  const kind = editorKind(field);
  const allowed = () =>
    isCellEditable(field.isComputed, kind, () =>
      table.hasPermissionToUpdateRecord(record, {[field.id]: undefined}),
    );
  function begin(expand: boolean) {
    if (pending !== undefined || draft !== null) return;
    if (!kind || !allowed()) {
      if (expand && expandsOnEdit(field) && table.hasPermissionToExpandRecords()) expandRecord(record);
      else notify('This cell is read-only.');
      return;
    }
    setDraft(initialDraft(kind, record.getCellValue(field)));
  }
  function commit(direction = 'ArrowDown', next = draft, options = choices(field)) {
    if (next === null || !kind || !node.current) return;
    try {
      if (!allowed()) throw new Error('You no longer have permission to edit this cell.');
      if (
        kind === 'linkedRecord' &&
        JSON.stringify(initialDraft(kind, record.getCellValue(field))) !== JSON.stringify(draft)
      ) {
        throw new Error('Links changed while editing. Cancel and reopen this cell to see the latest links.');
      }
      const {value, label} = prepareEdit(kind, next, options);
      const cell = node.current;
      setDraft(null);
      void session
        .write(key, label, () => table.updateRecordAsync(record, {[field.id]: value}))
        .catch((error) => notify(error instanceof Error ? error.message : String(error)));
      move(direction, cell);
    } catch (error) {
      if (kind === 'linkedRecord') setDraft(null);
      notify(error instanceof Error ? error.message : String(error));
    }
  }
  return (
    <div
      ref={node}
      role="gridcell"
      tabIndex={0}
      aria-colindex={index + 2}
      data-field={field.id}
      aria-readonly={!allowed()}
      data-record={record.id}
      data-row-issues={rowIssues && draft === null ? '' : undefined}
      data-issue={issue ? field.id : undefined}
      aria-describedby={described ? 'qc-issue-tip' : undefined}
      aria-busy={pending !== undefined}
      className={'qc-cell' + (index === 0 ? ' qc-frozen' : '') + (draft !== null ? ' qc-editing' : '')}
      style={position}
      onDoubleClick={() => begin(true)}
      onKeyDown={(e) => {
        if (e.target !== node.current) return;
        if (e.key === 'Tab') {
          e.preventDefault();
          commit(e.shiftKey ? 'BackTab' : 'Tab');
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          begin(false);
        } else if (['Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
          const handled = move(e.key === 'Tab' && e.shiftKey ? 'BackTab' : e.key, e.currentTarget);
          if (handled !== false) e.preventDefault();
        }
      }}
    >
      {Array.isArray(draft) && kind === 'linkedRecord' ? (
        <LinkEditor
          record={record}
          field={field}
          initial={draft}
          save={(ids, links) => commit('ArrowDown', ids, links)}
          cancel={() => {
            setDraft(null);
            node.current?.focus();
          }}
        />
      ) : draft !== null && kind ? (
        <Editor
          kind={kind}
          field={field}
          value={draft}
          setValue={setDraft}
          commit={commit}
          stop={(restoreFocus) => {
            setDraft(null);
            if (restoreFocus) node.current?.focus();
          }}
        />
      ) : pending !== undefined ? (
        <span>{pending}</span>
      ) : (
        children
      )}
    </div>
  );
}
