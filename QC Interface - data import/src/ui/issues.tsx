import React, {useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {type Message, type validationCache} from '../logic/validation';
export type Issues = ReturnType<ReturnType<typeof validationCache>>;

export function Diagnostics({issues}: {issues: Issues}) {
  return (
    issues.count > 0 && (
      <details className="qc-diagnostics">
        <summary aria-label="Validation diagnostics">⚠</summary>
        <div className="qc-panel">
          <strong>Validation issues across all rows</strong>
          <ul>
            {issues.summary.map((item) => (
              <li key={JSON.stringify([item.field, item.message])}>
                {item.field} – {item.message} – {item.rows.toLocaleString()}{' '}
                {item.rows === 1 ? 'row' : 'rows'}
              </li>
            ))}
          </ul>
          {issues.diagnostics.size > 0 && (
            <details>
              <summary>Unmatched validation tags</summary>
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
            above ? rect.top - tip.offsetHeight - 6 : rect.bottom + 6,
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
