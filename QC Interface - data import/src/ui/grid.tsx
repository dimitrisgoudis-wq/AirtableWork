import React, {Component, memo, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {CellRenderer, expandRecord, useWatchable} from '@airtable/blocks/interface/ui';
import type {Table, Field, Record as AirtableRecord} from '@airtable/blocks/interface/models';
import {EditableCell, type editSession} from './editing';
import {editorKind, formatSum} from './kind';
import type {ViewRow} from '../logic/query';
import {ChevronRight, ChevronDown, Expand, LockKeyhole} from 'lucide-react';
import {columnWindow, GUTTER, MIN_WIDTH, rowWindow} from '../logic/grid';
import {IssueTip, type Issues} from './issues';
import {fieldPresentation} from './fields';

type Position = ReturnType<typeof columnWindow>['visible'][number];
function placement(pos: Position): React.CSSProperties {
  return {width: pos.width, left: pos.left, position: pos.index === 0 ? 'sticky' : 'absolute'};
}

function groupAggregate(field: Field, group: {sums: Map<string, number>; unique: Map<string, number>}) {
  const sum = group.sums.get(field.id);
  if (sum !== undefined) return {label: 'Sum of ' + field.name, text: formatSum(field, sum)};
  const count = group.unique.get(field.id);
  if (count !== undefined)
    return {label: 'Unique values in ' + field.name, text: count.toLocaleString() + ' unique'};
}

class CellBoundary extends Component<{children: React.ReactNode}, {failed: boolean}> {
  state = {failed: false};
  static getDerivedStateFromError() {
    return {failed: true};
  }
  render() {
    return this.state.failed ? <i className="qc-error">Invalid cell value</i> : this.props.children;
  }
}

type CellProps = {record: AirtableRecord; field: Field; wrap: boolean};

function NativeCell({record, field, wrap}: CellProps) {
  return (
    <CellRenderer
      record={record}
      field={field}
      shouldWrap={wrap}
      className="qc-native"
      cellClassName="qc-native-value"
      renderInvalidCellValue={() => <i className="qc-error">Invalid cell value</i>}
    />
  );
}

function ComputedCell(props: CellProps) {
  const {record, field} = props;
  useWatchable(record, 'cellValueInField:' + field.id);
  if (record.isDeleted || field.isDeleted) return null;
  const display = record.getCellValueAsString(field);
  if (/^#(?:ERROR!?|NaN|DIV\/0!|VALUE!|REF!)$/i.test(display)) {
    return <i className="qc-error">{display}</i>;
  }
  return <NativeCell {...props} />;
}

const Cell = memo(function Cell(props: CellProps) {
  return (
    <CellBoundary>
      {props.field.isComputed ? <ComputedCell {...props} /> : <NativeCell {...props} />}
    </CellBoundary>
  );
});

function Header({field, pos, onWidth}: {field: Field; pos: Position; onWidth: (px: number) => void}) {
  const [Icon] = fieldPresentation(field.type);
  const drag = useRef<{x: number; width: number} | null>(null);
  return (
    <div
      role="columnheader"
      aria-colindex={pos.index + 2}
      className={'qc-cell qc-heading' + (pos.index === 0 ? ' qc-frozen' : '')}
      style={placement(pos)}
    >
      <Icon size={14} aria-hidden />
      <span className="qc-label" title={field.name}>
        {field.name}
      </span>
      {(field.isComputed || !editorKind(field)) && <LockKeyhole size={12} aria-label="Computed field" />}
      <span
        role="separator"
        aria-orientation="vertical"
        aria-label={'Resize ' + field.name}
        tabIndex={0}
        aria-valuenow={pos.width}
        aria-valuemin={MIN_WIDTH}
        className="qc-grip"
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            onWidth(pos.width + (e.key === 'ArrowLeft' ? -10 : 10));
          }
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          drag.current = {x: e.clientX, width: pos.width};
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (drag.current) onWidth(drag.current.width + e.clientX - drag.current.x);
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
      />
    </div>
  );
}

type GridProps = {
  table: Table;
  session: ReturnType<typeof editSession>;
  notify: (message: string) => void;
  issues: Issues;
  columns: Field[];
  rows: ViewRow<AirtableRecord>[];
  unique: Map<string, number>;
  groupFields: Field[];
  collapsed: Set<string>;
  toggle: (key: string) => void;
  rowHeight: number;
  canExpand: boolean;
};

export function Grid({
  table,
  session,
  notify,
  columns,
  rows,
  unique,
  groupFields,
  collapsed,
  toggle,
  rowHeight,
  canExpand,
  issues,
}: GridProps) {
  const viewport = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({width: 0, height: 0});
  const [scroll, setScroll] = useState({left: 0, top: 0});
  const [customWidths, setWidths] = useState<Record<string, number>>({});
  useLayoutEffect(() => {
    const node = viewport.current;
    if (!node) return;
    const measure = () => setSize({width: node.clientWidth, height: node.clientHeight});
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const inspect = (target: EventTarget | null) => {
    if (target instanceof Element && target.closest('#qc-issue-tip')) return;
    setAnchor(target instanceof Element ? target.closest<HTMLElement>('[data-row-issues], [data-issue]') : null);
  };
  const details = anchor?.isConnected ? issues.byId.get(anchor.dataset.record ?? '')?.details : undefined;
  const messages = useMemo(() => {
    if (!details || !anchor || !details.size) return;
    if (!anchor.hasAttribute('data-row-issues')) return details.get(anchor.dataset.issue ?? '');
    const names = new Map(columns.map((field) => [field.id, field.name]));
    return [...details].flatMap(([id, entries]) =>
      entries.map(({text, sources}) => ({
        text: id ? names.get(id) + ' – ' + (text || '(no message supplied)') : text,
        sources,
      })),
    );
  }, [details, anchor, columns]);
  const widths = columns.map((field) => customWidths[field.id] ?? fieldPresentation(field.type)[1]);
  const {visible, total} = columnWindow(widths, scroll.left, size.width);
  const {first, end} = rowWindow(rows.length, scroll.top, size.height, rowHeight);
  function move(direction: string, cell: HTMLElement) {
    const view = viewport.current;
    if (!view) return false;
    let y = Number(cell.closest('[aria-rowindex]')?.getAttribute('aria-rowindex')) - 2;
    let x = Number(cell.getAttribute('aria-colindex')) - 2;
    let dy = 0;
    switch (direction) {
      case 'Tab':
        if (++x === columns.length) {
          x = 0;
          dy = 1;
        }
        break;
      case 'BackTab':
        if (--x < 0) {
          x = columns.length - 1;
          dy = -1;
        }
        break;
      case 'ArrowRight':
        x = Math.min(columns.length - 1, x + 1);
        break;
      case 'ArrowLeft':
        x = Math.max(0, x - 1);
        break;
      case 'ArrowDown':
        dy = 1;
        break;
      case 'ArrowUp':
        dy = -1;
        break;
    }
    if (dy) {
      do {
        y += dy;
      } while (y >= 0 && y < rows.length && 'group' in rows[y]);
      if (y < 0 || y >= rows.length) {
        cell.focus();
        return direction !== 'Tab' && direction !== 'BackTab';
      }
    }
    const left = widths.slice(0, x).reduce((sum, w) => sum + w, GUTTER);
    const top = y * rowHeight;
    if (top < view.scrollTop) view.scrollTop = top;
    else if (top + rowHeight > view.scrollTop + view.clientHeight - 32)
      view.scrollTop = top + rowHeight - view.clientHeight + 32;
    if (x > 0 && left < view.scrollLeft + GUTTER + widths[0]) view.scrollLeft = left - GUTTER - widths[0];
    else if (x > 0 && left + widths[x] > view.scrollLeft + view.clientWidth)
      view.scrollLeft = left + widths[x] - view.clientWidth;
    const selector = '[aria-rowindex="' + (y + 2) + '"] [aria-colindex="' + (x + 2) + '"]';
    const focus = () => view.querySelector<HTMLElement>(selector)?.focus({preventScroll: true});
    setScroll({top: view.scrollTop, left: view.scrollLeft});
    requestAnimationFrame(focus);
    return true;
  }
  return (
    <>
      <div
        className={'qc-viewport' + (scroll.left > 0 ? ' qc-scrolled' : '')}
        ref={viewport}
        onMouseOver={(e) => inspect(e.target)}
        onMouseOut={(e) => inspect(e.relatedTarget)}
        onFocus={(e) => inspect(e.target)}
        onBlur={(e) => inspect(e.relatedTarget)}
        onScroll={(e) => {
          setAnchor(null);
          setScroll({left: e.currentTarget.scrollLeft, top: e.currentTarget.scrollTop});
        }}
      >
        <div
          role="grid"
          aria-label="Quality check for Data import"
          aria-rowcount={rows.length + 1}
          aria-colcount={columns.length + 1}
          className="qc-sheet"
          style={{width: total}}
        >
          <div role="row" aria-rowindex={1} className="qc-row qc-header">
            <div
              role="columnheader"
              className="qc-cell qc-gutter"
              aria-label="Row number"
              style={{width: GUTTER}}
            />
            {visible.map((pos) => (
              <Header
                key={columns[pos.index].id}
                field={columns[pos.index]}
                pos={pos}
                onWidth={(width) =>
                  setWidths((prev) => ({...prev, [columns[pos.index].id]: Math.max(MIN_WIDTH, width)}))
                }
              />
            ))}
          </div>
          <div aria-hidden style={{height: first * rowHeight}} />
          {rows.slice(first, end).map((item, offset) => {
            if ('group' in item) {
              const g = item.group,
                field = groupFields.find((f) => f.id === g.field)!;
              const primary = groupAggregate(columns[0], g);
              return (
                <div
                  role="row"
                  aria-rowindex={first + offset + 2}
                  key={g.key}
                  className="qc-group"
                  style={{height: rowHeight}}
                >
                  <div
                    className="qc-group-label"
                    role="gridcell"
                    aria-colspan={2}
                    style={{width: GUTTER + widths[0]}}
                  >
                    <button
                      title={field.name + ' · ' + (g.label || '(Empty)') + ' · ' + g.count + ' records'}
                      onClick={() => toggle(g.key)}
                      aria-expanded={!collapsed.has(g.key)}
                      style={{paddingLeft: 8 + g.depth * 20}}
                    >
                      {collapsed.has(g.key) ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                      <small>{field.name}</small>
                      {g.label ? <Cell record={g.sample} field={field} wrap={false} /> : '(Empty)'}
                      <span>{g.count}</span>
                      {g.issues > 0 && <b className="qc-badge">{g.issues} with issues</b>}
                    </button>
                    {primary && (
                      <span
                        className="qc-sum"
                        aria-label={primary.label}
                        title={primary.label + ': ' + primary.text}
                      >
                        {primary.text}
                      </span>
                    )}
                  </div>
                  {visible.map((pos) => {
                    const column = columns[pos.index],
                      aggregate = groupAggregate(column, g);
                    if (pos.index === 0 || !aggregate) return null;
                    return (
                      <div
                        key={column.id}
                        role="gridcell"
                        aria-colindex={pos.index + 2}
                        className="qc-group-sum"
                        style={placement(pos)}
                        aria-label={aggregate.label}
                        title={aggregate.label + ': ' + aggregate.text}
                      >
                        {aggregate.text}
                      </div>
                    );
                  })}
                </div>
              );
            }
            const {record, number} = item;
            const validation = issues.byId.get(record.id);
            const hasIssues = !!validation?.details.size;
            const inspectingRow = anchor?.dataset.record === record.id;
            return (
              <div
                key={record.id}
                role="row"
                aria-rowindex={first + offset + 2}
                className={'qc-row qc-data' + (hasIssues ? ' qc-has-issues' : '')}
                style={{height: rowHeight}}
              >
                <div
                  role="rowheader"
                  className="qc-cell qc-gutter"
                  style={{width: GUTTER}}
                  data-row-issues={hasIssues ? '' : undefined}
                  data-record={record.id}
                  aria-describedby={inspectingRow && anchor.getAttribute('role') === 'rowheader' ? 'qc-issue-tip' : undefined}
                >
                  <span>{number}</span>
                  {!!validation?.rowIssues.length && (
                    <span
                      className="qc-dot"
                      tabIndex={0}
                      role="img"
                      aria-label="Row issues"
                      data-row-issues=""
                      data-record={record.id}
                      aria-describedby={
                        inspectingRow && anchor.classList.contains('qc-dot')
                          ? 'qc-issue-tip'
                          : undefined
                      }
                    />
                  )}
                  {canExpand && (
                    <button
                      className="qc-expand"
                      aria-label={'Expand row ' + number}
                      onClick={() => expandRecord(record)}
                    >
                      <Expand size={14} />
                    </button>
                  )}
                </div>
                {visible.map((pos) => (
                  <EditableCell
                    key={columns[pos.index].id}
                    table={table}
                    session={session}
                    notify={notify}
                    move={move}
                    position={placement(pos)}
                    index={pos.index}
                    record={record}
                    field={columns[pos.index]}
                    rowIssues={pos.index === 0 && hasIssues}
                    issue={!!validation?.cellIssues.has(columns[pos.index].id)}
                    described={
                      inspectingRow && anchor.dataset.field === columns[pos.index].id
                    }
                  >
                    <Cell record={record} field={columns[pos.index]} wrap={rowHeight > 32} />
                  </EditableCell>
                ))}
              </div>
            );
          })}
          <div aria-hidden style={{height: Math.max(0, rows.length - end) * rowHeight}} />
        </div>
        {anchor && messages && <IssueTip anchor={anchor} messages={messages} />}
      </div>
      {unique.size > 0 && (
        <div className="qc-text-totals" role="group" aria-label="Unique values for filtered rows">
          <span className="qc-summary-gutter" style={{width: GUTTER}} />
          {visible.map((pos) => {
            const field = columns[pos.index],
              count = unique.get(field.id);
            if (count === undefined && pos.index !== 0) return null;
            const label = 'Unique values in ' + field.name;
            return (
              <span
                key={field.id}
                className={pos.index === 0 ? 'qc-summary-primary' : undefined}
                style={{width: pos.width, left: pos.left - (pos.index === 0 ? 0 : scroll.left)}}
                aria-label={count === undefined ? undefined : label}
                title={count === undefined ? undefined : label}
              >
                {count !== undefined && count.toLocaleString() + ' unique'}
              </span>
            );
          })}
        </div>
      )}
    </>
  );
}
