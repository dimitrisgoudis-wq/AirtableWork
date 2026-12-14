import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {FieldType, type Field, type Record as AirtableRecord} from '@airtable/blocks/interface/models';

type Link = {id: string; name: string};

export function LinkEditor({
  field,
  record,
  initial,
  save,
  cancel,
}: {
  field: Field;
  record: AirtableRecord;
  initial: string[];
  save: (ids: string[], choices: Link[]) => void;
  cancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [picked, setPicked] = useState<Link[]>(() => {
    const value = record.getCellValue(field);
    return initial.map((id) => ({
      id,
      name: Array.isArray(value) ? value.find((link) => link?.id === id)?.name || id : id,
    }));
  });
  const [search, setSearch] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{options: Link[]; error?: string} | null>(null);
  const single =
    field.config.type === FieldType.MULTIPLE_RECORD_LINKS && field.config.options.prefersSingleRecordLink;
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  useEffect(() => {
    let current = true;
    setResult(null);
    const timer = setTimeout(
      async () => {
        try {
          const {records} = await record.fetchForeignRecordsAsync(field, search.trim());
          if (current)
            setResult({
              options: records.map((item) => ({
                id: item.id,
                name:
                  item.name ||
                  ('displayName' in item && typeof item.displayName === 'string'
                    ? item.displayName
                    : item.id),
              })),
            });
        } catch (error) {
          if (current)
            setResult({options: [], error: error instanceof Error ? error.message : String(error)});
        }
      },
      search ? 180 : 0,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [record, field, search, attempt]);

  const selectedIds = picked.map((link) => link.id);
  const changed = selectedIds.length !== initial.length || selectedIds.some((id, i) => id !== initial[i]);
  return (
    <dialog
      ref={dialog}
      className="qc-link-dialog"
      aria-label={'Edit ' + field.name}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        cancel();
      }}
    >
      <h2>{field.name}</h2>
      <div className="qc-linked-tags">
        {picked.map((link) => (
          <button
            key={link.id}
            type="button"
            aria-label={'Remove ' + link.name}
            onClick={() => setPicked(picked.filter((item) => item.id !== link.id))}
          >
            {link.name} ×
          </button>
        ))}
      </div>
      <input
        autoFocus
        aria-label="Search linked records"
        placeholder="Search linked records"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <div className="qc-link-results">
        {!result ? (
          <p role="status">Loading records…</p>
        ) : result.error ? (
          <p role="alert">
            {result.error} <button onClick={() => setAttempt((n) => n + 1)}>Retry</button>
          </p>
        ) : result.options.length === 0 ? (
          <p>No matching records.</p>
        ) : (
          result.options.map((link) => (
            <label key={link.id}>
              <input
                type={single ? 'radio' : 'checkbox'}
                name={single ? 'qc-single-link' : undefined}
                checked={selectedIds.includes(link.id)}
                onChange={(e) =>
                  setPicked(
                    e.target.checked
                      ? single
                        ? [link]
                        : [...picked, link]
                      : picked.filter((item) => item.id !== link.id),
                  )
                }
              />
              {link.name}
            </label>
          ))
        )}
      </div>
      <footer>
        <button onClick={cancel}>Cancel</button>
        <button
          disabled={!changed || (single && picked.length > 1)}
          onClick={() => save(selectedIds, picked)}
        >
          Save links
        </button>
      </footer>
    </dialog>
  );
}
