import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  FieldType,
  type Base,
  type Table,
  type Field,
  type Record as AirtableRecord,
} from '@airtable/blocks/interface/models';
import {useBase, useRecords} from '@airtable/blocks/interface/ui';
import {Search, ListFilter, Layers, ArrowDownUp, Rows3, TriangleAlert, Plus, X} from 'lucide-react';
import {
  applyFilters,
  groupRecords,
  uniqueTextCounts,
  linkedChoices,
  operators,
  sortRecords,
  type Rule,
  type Order,
} from '../logic/query';
import type {ReportDestination} from '../logic/properties';
import {indexFieldValues} from '../logic/field-values';
import {pixelsPerRow, uniqueFields} from '../logic/grid';
import {choices, isTextColumn, kind, resultConfig} from './kind';
import {Diagnostics, type Issues} from './issues';
import {editSession} from './editing';
import {Grid} from './grid';

type Props = {
  table: Table;
  columns: Field[];
  defaults: (Field | null)[];
  quickFields: Field[];
  reportField: Field | null;
  destination: ReportDestination;
  height: string;
  records: AirtableRecord[];
  issues: Issues;
};
type Panel = 'Search' | 'Filter' | 'Group' | 'Sort' | 'Row height';
const buttons = [
  ['Search', Search],
  ['Filter', ListFilter],
  ['Group', Layers],
  ['Sort', ArrowDownUp],
] as const;

type Option = {value: string; label: string};
type OptionMap = Map<string, Option[]>;

function FilterPicker({
  options,
  rule,
  change,
}: {
  options: Option[];
  rule: Rule;
  change: (values: string[]) => void;
}) {
  if (rule.op === 'is any of') {
    return (
      <details className="qc-multichoice">
        <summary aria-label="Filter values">
          {rule.value.length ? rule.value.length + ' selected' : 'Choose options…'}
        </summary>
        {options.map((option) => (
          <label key={option.value}>
            <input
              type="checkbox"
              checked={rule.value.includes(option.value)}
              onChange={(event) =>
                change(
                  event.target.checked
                    ? [...rule.value, option.value]
                    : rule.value.filter((value) => value !== option.value),
                )
              }
            />
            {option.label}
          </label>
        ))}
      </details>
    );
  }
  return (
    <select
      aria-label="Filter value"
      value={rule.value[0] ?? ''}
      onChange={(event) => change([event.target.value])}
    >
      <option value="" disabled>
        Choose…
      </option>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

function OrderControls({
  fields,
  orders,
  change,
  label,
  options,
  values,
  onValue,
}: {
  fields: Field[];
  orders: Order[];
  change: (value: Order[]) => void;
  label: string;
  options?: OptionMap;
  values?: Record<string, string>;
  onValue?: (field: string, value: string) => void;
}) {
  const available = fields.filter((f) => !orders.some((o) => o.field === f.id));
  return (
    <>
      {orders.map((order, index) => (
        <div className="qc-condition" key={index}>
          <select
            aria-label={label + ' field ' + (index + 1)}
            value={order.field}
            onChange={(e) => change(orders.map((o, i) => (i === index ? {...o, field: e.target.value} : o)))}
          >
            {fields
              .filter((f) => f.id === order.field || available.includes(f))
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
          </select>
          <select
            aria-label={label + ' order ' + (index + 1)}
            value={String(order.desc)}
            onChange={(e) =>
              change(orders.map((o, i) => (i === index ? {...o, desc: e.target.value === 'true'} : o)))
            }
          >
            <option value="false">A → Z</option>
            <option value="true">Z → A</option>
          </select>
          {options?.has(order.field) && onValue && (
            <select
              aria-label={'Group value ' + (index + 1)}
              value={values?.[order.field] ?? ''}
              onChange={(e) => onValue(order.field, e.target.value)}
            >
              <option value="">All values</option>
              {options.get(order.field)?.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          )}
          <button
            aria-label={'Remove ' + label + ' ' + (index + 1)}
            onClick={() => change(orders.filter((_, i) => i !== index))}
          >
            <X size={14} />
          </button>
        </div>
      ))}
      {orders.length < 2 && available.length > 0 && (
        <button onClick={() => change([...orders, {field: available[0].id, desc: false}])}>
          <Plus size={14} />
          Add {label.toLowerCase()}
        </button>
      )}
    </>
  );
}

function FilterControls({
  options,
  fields,
  rules,
  change,
  mode,
  setMode,
}: {
  fields: Field[];
  rules: Rule[];
  options: OptionMap;
  change: (v: Rule[]) => void;
  mode: 'AND' | 'OR';
  setMode: (v: 'AND' | 'OR') => void;
}) {
  function patch(id: string, update: Partial<Rule>) {
    change(rules.map((r) => (r.id === id ? {...r, ...update} : r)));
  }
  return (
    <>
      <label>
        Match{' '}
        <select value={mode} onChange={(e) => setMode(e.target.value === 'OR' ? 'OR' : 'AND')}>
          <option value="AND">all conditions</option>
          <option value="OR">any condition</option>
        </select>
      </label>
      {rules.map((rule) => {
        const field = fields.find((f) => f.id === rule.field);
        if (!field) return null;
        const type = kind(field);
        return (
          <div key={rule.id} className="qc-condition">
            <select
              aria-label="Filter field"
              value={field.id}
              onChange={(e) => {
                const next = fields.find((f) => f.id === e.target.value)!;
                patch(rule.id, {field: next.id, op: operators[kind(next)][0], value: []});
              }}
            >
              {fields.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter operator"
              value={rule.op}
              onChange={(e) => patch(rule.id, {op: e.target.value, value: []})}
            >
              {operators[type].map((op) => (
                <option key={op}>{op}</option>
              ))}
            </select>
            {!rule.op.includes('empty') &&
              type !== 'checkbox' &&
              (options.has(field.id) ? (
                <FilterPicker
                  options={options.get(field.id) ?? []}
                  rule={rule}
                  change={(value) => patch(rule.id, {value})}
                />
              ) : (
                <input
                  aria-label="Filter value"
                  type={type === 'date' ? 'date' : type === 'number' ? 'number' : 'text'}
                  value={rule.value[0] ?? ''}
                  onChange={(e) => patch(rule.id, {value: [e.target.value]})}
                />
              ))}
            <button
              aria-label="Remove condition"
              onClick={() => change(rules.filter((r) => r.id !== rule.id))}
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
      <button
        onClick={() =>
          change([
            ...rules,
            {id: crypto.randomUUID(), field: fields[0].id, op: operators[kind(fields[0])][0], value: []},
          ])
        }
      >
        <Plus size={14} />
        Add condition
      </button>
    </>
  );
}

const noNames = new Map<string, string>();

function linkedLookupTable(base: Base, table: Table, field: Field) {
  const config = field.config;
  if (config.type !== FieldType.MULTIPLE_LOOKUP_VALUES) return null;
  const {result, recordLinkFieldId, fieldIdInLinkedTable} = config.options;
  if (result?.type === FieldType.MULTIPLE_RECORD_LINKS && result.options?.linkedTableId)
    return base.getTableByIdIfExists(result.options.linkedTableId);
  if (!recordLinkFieldId || !fieldIdInLinkedTable) return null;
  const via = table.getFieldByIdIfExists(recordLinkFieldId)?.config;
  if (via?.type !== FieldType.MULTIPLE_RECORD_LINKS) return null;
  const intermediate = base.getTableByIdIfExists(via.options.linkedTableId);
  const target = intermediate?.getFieldByIdIfExists(fieldIdInLinkedTable)?.config;
  return target?.type === FieldType.MULTIPLE_RECORD_LINKS ? base.getTableByIdIfExists(target.options.linkedTableId) : null;
}

export function Workspace({table, columns, defaults, quickFields, reportField, destination, height, records, issues}: Props) {
  const [session] = useState(editSession);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(''), 6000);
    return () => clearTimeout(timer);
  }, [error]);
  const [panel, setPanel] = useState<Panel | null>(null);
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !bar.current?.contains(event.target)) setPanel(null);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') setPanel(null);
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, []);
  const [search, setSearch] = useState(''),
    [term, setTerm] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setTerm(search.trim().toLocaleLowerCase()), 200);
    return () => clearTimeout(timer);
  }, [search]);
  const [mode, setMode] = useState<'AND' | 'OR'>('AND'),
    [rules, setRules] = useState<Rule[]>([]);
  const [only, setOnly] = useState(false),
    [heightOverride, setHeight] = useState<string | null>(null);
  const [sort, setSort] = useState<Order[]>([]),
    [customGroups, setGroups] = useState<Order[] | null>(null);
  const [collapsed, setCollapsed] = useState(new Set<string>());
  const groupFields = useMemo(() => uniqueFields([...columns, ...defaults]), [columns, defaults]);
  const groups = useMemo(
    () =>
      (customGroups ?? uniqueFields(defaults).map((f) => ({field: f.id, desc: false}))).filter((o) =>
        groupFields.some((f) => f.id === o.field),
      ),
    [customGroups, defaults, groupFields],
  );
  const specs = useMemo(
    () =>
      new Map(
        columns.map((f) => [
          f.id,
          {id: f.id, kind: kind(f), percent: resultConfig(f).type === FieldType.PERCENT},
        ]),
      ),
    [columns],
  );
  const base = useBase();
  const reportIsLookup = reportField?.config.type === FieldType.MULTIPLE_LOOKUP_VALUES;
  const initialIndexes = useMemo(() => new Map(
    uniqueFields([...quickFields, reportField]).map((f) =>
      [f.id, indexFieldValues(records, f.id, choices(f),
        reportIsLookup && f.id === reportField?.id ? noNames : undefined)] as const),
  ), [records, quickFields, reportField, reportIsLookup]);
  const target = reportField && initialIndexes.get(reportField.id)?.unresolved
    ? linkedLookupTable(base, table, reportField) : null;
  const primary = target?.getPrimaryFieldIfExists();
  const linkedRecords = useRecords(primary ? target : null, primary ? {fields: [primary]} : undefined);
  const valueIndexes = useMemo(() => {
    if (!linkedRecords || !primary || !reportField) return initialIndexes;
    const names = new Map(linkedRecords.map(r => [r.id, r.getCellValueAsString(primary)]));
    return new Map(initialIndexes).set(reportField.id, indexFieldValues(records, reportField.id, [], names));
  }, [records, initialIndexes, linkedRecords, primary, reportField]);
  const [quickValues, setQuickValues] = useState<Record<string, string>>({});
  const activeQuick = useMemo(() => quickFields.flatMap((field) => {
    const index = valueIndexes.get(field.id)!;
    const value = quickValues[field.id];
    return index.labels.has(value) ? [{index, value}] : [];
  }), [quickFields, valueIndexes, quickValues]);
  const [groupValues, setGroupValues] = useState<Record<string, string>>({});
  const options = useMemo(() => {
    const map: OptionMap = new Map();
    const ids = new Set([...groups, ...rules].map((item) => item.field));
    for (const field of groupFields) {
      if (!ids.has(field.id)) continue;
      const type = kind(field);
      if (type === 'select')
        map.set(
          field.id,
          choices(field).map((c) => ({value: c.name, label: c.name})),
        );
      if (type === 'linkedRecord')
        map.set(
          field.id,
          linkedChoices(records, field.id).map((c) => ({value: c.id, label: c.name})),
        );
    }
    return map;
  }, [groupFields, groups, records, rules]);
  const activeRules = useMemo(() => rules.filter((r) => specs.has(r.field)), [rules, specs]);
  const validSort = useMemo(() => sort.filter((o) => specs.has(o.field)), [sort, specs]);
  const filtered = useMemo(() => {
    const groupSpecs = new Map(groupFields.map((f) => [f.id, {id: f.id, kind: kind(f)}]));
    const groupRules = groups.flatMap(({field}) => {
      const value = groupValues[field];
      if (!value || !options.get(field)?.some((option) => option.value === value)) return [];
      return [
        {
          id: field,
          field,
          value: [value],
          op: groupSpecs.get(field)?.kind === 'linkedRecord' ? 'contains' : 'is',
        },
      ];
    });
    const inGroups = applyFilters(records, groupSpecs, groupRules, 'AND');
    const matching = applyFilters(inGroups, specs, activeRules, mode).filter(
      (r) =>
        activeQuick.every(({index, value}) => index.byRecord.get(r.id)?.has(value)) &&
        (!only || !!issues.byId.get(r.id)?.details.size) &&
        (!term || columns.some((f) => r.getCellValueAsString(f.id).toLocaleLowerCase().includes(term))),
    );
    return sortRecords(matching, validSort, specs);
  }, [
    records,
    issues,
    specs,
    activeRules,
    activeQuick,
    mode,
    only,
    term,
    columns,
    validSort,
    groups,
    groupFields,
    groupValues,
    options,
  ]);
  const textFields = useMemo(() => columns.filter(isTextColumn).map((f) => f.id), [columns]);
  const unique = useMemo(() => uniqueTextCounts(filtered, textFields), [filtered, textFields]);
  const grouped = useMemo(
    () =>
      groupRecords(
        filtered,
        groups,
        (r) => !!issues.byId.get(r.id)?.details.size,
        collapsed,
        columns.filter((f) => kind(f) === 'number').map((f) => f.id),
        textFields,
      ),
    [filtered, groups, issues, collapsed, columns, textFields],
  );
  const effectiveHeight = heightOverride ?? height;
  const counts = {
    Filter: new Set(activeRules.map((r) => r.field)).size,
    Group: groups.length,
    Sort: validSort.length,
    Search: term ? 1 : 0,
  };
  function clear() {
    setRules([]);
    setQuickValues({});
    setGroupValues({});
    setSearch('');
    setTerm('');
    setOnly(false);
  }
  function toggle(key: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }
  return (
    <>
      <header className="qc-toolbar" ref={bar} aria-label="Grid controls">
        {buttons.map(([label, Icon]) => (
          <button
            key={label}
            aria-expanded={panel === label}
            title={label}
            className={counts[label] || panel === label ? 'qc-on' : ''}
            onClick={() => setPanel(panel === label ? null : label)}
          >
            <Icon size={15} />
            {label === 'Filter' && counts.Filter
              ? 'Filtered by ' + counts.Filter + ' ' + (counts.Filter === 1 ? 'field' : 'fields')
              : label +
                (counts[label] && (label === 'Group' || label === 'Sort') ? ' (' + counts[label] + ')' : '')}
          </button>
        ))}
        <button
          title="Issues only"
          aria-pressed={only}
          className={only ? 'qc-on' : ''}
          onClick={() => setOnly(!only)}
        >
          <TriangleAlert size={14} />
          {issues.count} {issues.count === 1 ? 'row' : 'rows'} with issues
        </button>
        <button
          title="Row height"
          aria-expanded={panel === 'Row height'}
          className={panel === 'Row height' ? 'qc-on' : ''}
          onClick={() => setPanel(panel === 'Row height' ? null : 'Row height')}
        >
          <Rows3 size={15} />
          Row height
        </button>
        <Diagnostics
          issues={issues}
          records={filtered}
          source={table}
          destination={destination}
          groupField={reportField}
          values={reportField ? valueIndexes.get(reportField.id) : undefined}
        />
        <span className="qc-count">
          {filtered.length.toLocaleString()} {filtered.length === 1 ? 'record' : 'records'}
        </span>
        {panel && (
          <section className="qc-panel qc-tools" role="dialog" aria-label={panel}>
            {panel === 'Search' && (
              <input
                autoFocus
                aria-label="Search visible columns"
                placeholder="Search visible columns"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            )}
            {panel === 'Filter' && (
              <FilterControls
                fields={columns}
                options={options}
                rules={activeRules}
                change={setRules}
                mode={mode}
                setMode={setMode}
              />
            )}
            {panel === 'Sort' && (
              <OrderControls fields={columns} orders={validSort} change={setSort} label="Sort" />
            )}
            {panel === 'Group' && (
              <>
                <OrderControls
                  fields={groupFields}
                  orders={groups}
                  change={(orders) => {
                    setGroups(orders);
                    setGroupValues((prev) =>
                      Object.fromEntries(orders.map((o) => [o.field, prev[o.field] ?? ''])),
                    );
                  }}
                  label="Group"
                  options={options}
                  values={groupValues}
                  onValue={(field, value) => setGroupValues((prev) => ({...prev, [field]: value}))}
                />
                {!!groups.length && (
                  <div>
                    <button onClick={() => setCollapsed(new Set(grouped.keys))}>Collapse all</button>
                    <button onClick={() => setCollapsed(new Set())}>Expand all</button>
                  </div>
                )}
              </>
            )}
            {panel === 'Row height' && (
              <select
                aria-label="Row height"
                value={effectiveHeight}
                onChange={(e) => setHeight(e.target.value)}
              >
                {['short', 'medium', 'tall'].map((h) => (
                  <option key={h}>{h}</option>
                ))}
              </select>
            )}
          </section>
        )}
      </header>
      {quickFields.map((field) => {
        const labels = valueIndexes.get(field.id)!.labels;
        const selected = labels.has(quickValues[field.id]) ? quickValues[field.id] : '';
        const select = (value: string) => setQuickValues((prev) => ({...prev, [field.id]: value}));
        return (
          <div className="qc-quick-filter" role="group" aria-label={'Quick filter by ' + field.name} key={field.id}>
            <strong>{field.name}</strong>
            <button type="button" aria-pressed={!selected} onClick={() => select('')}>All</button>
            {[...labels].map(([value, label]) => (
              <button type="button" key={value} aria-pressed={selected === value}
                onClick={() => select(selected === value ? '' : value)}>{label}</button>
            ))}
          </div>
        );
      })}
      {filtered.length ? (
        <Grid
          table={table}
          session={session}
          notify={setError}
          issues={issues}
          columns={columns}
          rows={grouped.visible}
          unique={unique}
          groupFields={groupFields}
          collapsed={collapsed}
          toggle={toggle}
          rowHeight={pixelsPerRow(effectiveHeight)}
          canExpand={table.hasPermissionToExpandRecords()}
        />
      ) : (
        <div className="qc-state">
          {records.length ? (
            <>
              No records match these filters <button onClick={clear}>Clear filters</button>
            </>
          ) : (
            'No records in this table.'
          )}
        </div>
      )}
      <footer className="qc-row-total" aria-label="Total rows">
        {filtered.length !== records.length && filtered.length.toLocaleString() + ' of '}
        {records.length.toLocaleString()} {records.length === 1 ? 'row' : 'rows'}
      </footer>
      {error && (
        <div role="alert" className="qc-toast">
          {error}
          <button aria-label="Dismiss error" onClick={() => setError('')}>
            ×
          </button>
        </div>
      )}
    </>
  );
}
