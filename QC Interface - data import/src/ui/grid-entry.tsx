import React, {Suspense, useMemo} from 'react';
import {
  colors,
  colorUtils,
  initializeBlock,
  useColorScheme,
  useDefineCustomProperties,
  useRecords,
} from '@airtable/blocks/interface/ui';
import type {Field, Table} from '@airtable/blocks/interface/models';
import {Workspace} from './workspace';
import {properties, type ReportDestination} from '../logic/properties';
import {uniqueFields} from '../logic/grid';
import {validationCache} from '../logic/validation';
import './grid.css';

function TableGrid({
  table,
  columns,
  fields,
  validations,
  defaults,
  quickFields,
  reportField,
  destination,
  rowHeight,
}: {
  table: Table;
  columns: Field[];
  fields: Field[];
  validations: Field[];
  defaults: (Field | null)[];
  quickFields: Field[];
  reportField: Field | null;
  destination: ReportDestination;
  rowHeight: string;
}) {
  const records = useRecords(table, {fields});
  const schema = JSON.stringify([validations, columns].map((list) => list.map((f) => [f.id, f.name])));
  const cache = useMemo(() => {
    const [sources, visible] = JSON.parse(schema) as [string, string][][];
    const named = (pairs: [string, string][]) => pairs.map(([id, name]) => ({id, name}));
    return validationCache(named(sources), named(visible));
  }, [schema]);
  const issues = cache(records);
  return (
    <Workspace
      table={table}
      columns={columns}
      defaults={defaults}
      quickFields={quickFields}
      reportField={reportField}
      destination={destination}
      height={rowHeight}
      records={records.slice()}
      issues={issues}
    />
  );
}

function App() {
  const {colorScheme} = useColorScheme();
  const {value, errorState} = useDefineCustomProperties((_base, define) => properties(define));
  const {table, primary, columns: slots, validations, groups, quickFilters, reportGroup, destination, rowHeight} = value;
  const columns = uniqueFields([primary, ...slots]);
  const fields = uniqueFields([...columns, ...validations, ...groups, ...quickFilters, reportGroup]);
  return (
    <main
      className="qc-grid"
      data-theme={colorScheme}
      style={
        {
          '--issue-bg': colorUtils.getHexForColor(
            colorScheme === 'dark' ? colors.RED_DARK_1 : colors.RED_LIGHT_2,
          ),
          '--issue-edge': colorUtils.getHexForColor(colors.RED),
        } as React.CSSProperties
      }
    >
      <h1 className="qc-title">Quality check for Data import</h1>
      {errorState ? (
        <p role="alert" className="qc-state">
          {errorState.error.message}
        </p>
      ) : !table || !columns.length ? (
        <p className="qc-state">Choose the Cost Items table and map columns in the properties panel.</p>
      ) : (
        <Suspense
          fallback={
            <div role="status" aria-label="Loading Cost Items" className="qc-loading">
              {Array.from({length: 8}, (_, i) => (
                <div key={i} />
              ))}
            </div>
          }
        >
          <TableGrid
            key={table.id}
            table={table}
            columns={columns}
            fields={fields}
            validations={uniqueFields(validations)}
            defaults={groups}
            quickFields={uniqueFields(quickFilters)}
            reportField={reportGroup}
            destination={destination}
            rowHeight={rowHeight}
          />
        </Suspense>
      )}
    </main>
  );
}

initializeBlock({interface: () => <App />});
