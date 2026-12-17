import React, {useLayoutEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import type {Field, Table} from '@airtable/blocks/interface/models';
import type {ReportDestination} from '../logic/properties';
import {SaveReport} from './save-report';
import type {FieldValues} from '../logic/field-values';
import {groupedIssueReport, type Message, type validationCache} from '../logic/validation';
export type Issues = ReturnType<ReturnType<typeof validationCache>>;

function IssueCounts({summary}: {summary: Issues['summary']}) {
  return (
    <ul>
      {summary.map((item) => (
        <li key={JSON.stringify([item.field, item.message])}>
          {item.field} – {item.message} – {item.rows.toLocaleString()} {item.rows === 1 ? 'row' : 'rows'}
        </li>
      ))}
    </ul>
  );
}

export function Diagnostics({issues, records, source, destination, groupField, values}: {
  issues: Issues;
  records: {id: string}[];
  source: Table;
  destination: ReportDestination;
  groupField: Field | null;
  values?: FieldValues;
}) {
  const [open, setOpen] = useState(false);
  const unresolved = values?.unresolved;
  const affected = useMemo(() => open && values ? records.filter(r => issues.byId.get(r.id)?.issueLabels.size) : [],
    [open, records, issues.byId, values]);
  const missingNames = unresolved && affected.some(r => unresolved.has(r.id));
  const groups = useMemo(() => open && values && !missingNames ? groupedIssueReport(affected, issues.byId, values) : [],
    [open, affected, issues.byId, values, missingNames]);
  return (
    (issues.count > 0 || issues.formulaFailures.size > 0) && (
      <details className="qc-diagnostics" onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary aria-label="Validation diagnostics">⚠</summary>
        <div className="qc-panel">
          <SaveReport
            key={[source.id, groupField?.id, ...Object.values(destination).map((model) => model?.id)].join('/')}
            source={source} groupField={groupField} destination={destination} groups={groups} open={open}
          />
          {missingNames ? (
            <p role="alert">Cannot read a linked {groupField?.name} name for a row with issues. Check access to the linked record and its primary field before saving.</p>
          ) : values ? (
            <>
              <strong>Validation issues by {groupField?.name}</strong>
              <p>{records.length.toLocaleString()} source rows · {affected.length.toLocaleString()} rows with issues · {groups.reduce((n, group) => n + group.summary.length, 0).toLocaleString()} report rows</p>
              {groups.map((group) => (
                <section key={group.key} className="qc-report-group">
                  <h3>{group.label} · {group.rows.toLocaleString()} {group.rows === 1 ? 'row' : 'rows'} with issues</h3>
                  <IssueCounts summary={group.summary} />
                </section>
              ))}
              {!groups.length && <p>No issues in the filtered rows.</p>}
            </>
          ) : (
            <>
              <strong>Validation issues across all rows</strong>
              <IssueCounts summary={issues.summary} />
            </>
          )}
          {issues.formulaFailures.size > 0 && (
            <details>
              <summary>Validation formula errors across all rows</summary>
              <ul>{[...issues.formulaFailures].map(([field, count]) => (
                <li key={field}>{field} · {count} {count === 1 ? 'row' : 'rows'}</li>
              ))}</ul>
            </details>
          )}
          {issues.diagnostics.size > 0 && (
            <details>
              <summary>{values ? 'Unmatched validation tags across all rows' : 'Unmatched validation tags'}</summary>
              <ul>
                {[...issues.diagnostics.values()].map((item) => (
                  <li key={item.tag}>
                    {item.tag} · {item.rows} {item.rows === 1 ? 'row' : 'rows'}
                    <small>
                      {[...item.sources].map(([source, count]) => source + ' (' + count + ')').join(', ')}
                    </small>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </details>
    )
  );
}

export function IssueTip({anchor, messages}: {anchor: HTMLElement; messages: Message[]}) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{top: number; left: number; above: boolean} | null>(null);
  useLayoutEffect(() => {
    function place() {
      const tip = ref.current;
      if (!tip || !anchor.isConnected) {
        setPosition(null);
        return;
      }
      const rect = anchor.getBoundingClientRect();
      const above = rect.bottom + tip.offsetHeight + 8 > innerHeight && rect.top > tip.offsetHeight + 8;
      setPosition({
        above,
        top: Math.max(
          4,
          Math.min(
            innerHeight - tip.offsetHeight - 4,
            above ? rect.top - tip.offsetHeight : rect.bottom,
          ),
        ),
        left: Math.max(4, Math.min(innerWidth - tip.offsetWidth - 4, rect.left)),
      });
    }
    const timer = setTimeout(place, 150);
    window.addEventListener('resize', place);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', place);
    };
  }, [anchor, messages]);
  return createPortal(
    <div
      role="tooltip"
      id="qc-issue-tip"
      ref={ref}
      className={'qc-tip' + (position?.above ? ' above' : '')}
      style={{top: position?.top, left: position?.left, visibility: position ? 'visible' : 'hidden'}}
    >
      <ul>
        {messages.map((message) => (
          <li key={message.text}>
            {message.text}
            <small>from {message.sources.join(', ')}</small>
          </li>
        ))}
      </ul>
    </div>,
    document.body,
  );
}
