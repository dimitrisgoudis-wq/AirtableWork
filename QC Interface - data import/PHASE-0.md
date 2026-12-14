# Phase 0 · Cost Items Validation Grid

**Gate open.** The TypeScript probe builds and the Airtable CLI serves it. No signed-in development-copy Interface page was available in this task. Live behaviour, copy-base data and timings remain unverified.

## Evidence by requirement

| Probe | Verified locally in SDK 3.0.1 | Copy-base evidence outstanding |
|---|---|---|
| 1. Properties | `useDefineCustomProperties((_base, define) => properties(define))` compiles. The real configuration callback emitted 60 unique keys in a unit test with a simulated builder and returned the mapped last slots. The SDK also exports `useCustomProperties`. | Observe all 60 controls in the actual panel and change values. |
| 2. Validation pickers | The five `shouldFieldBeAllowed: ({config}) => …` callbacks accept FORMULA, MULTIPLE_LOOKUP_VALUES and ROLLUP and reject SINGLE_LINE_TEXT and COUNT in tests. | Inspect the live menus. |
| 3. Field-scoped reads | `useRecords(table, {fields})` compiles. The probe deduplicates selected fields, starts the timer before mounting the query, and displays elapsed time after commit. | No 2,000-record run or timing available. |
| 4. Native display and navigation | `<CellRenderer record={record} field={field}/>`, `expandRecord(record)`, `colorUtils.getHexForColor(colors.BLUE)` and `useColorScheme()` typecheck and bundle from the interface entrypoint. | Inspect native cell, expand and switch themes. |
| 5. Mutations | SDK signatures specify `field.isComputed: boolean`, `table.hasPermissionToUpdateRecord(record, {[field.id]: undefined}): boolean` and `table.updateRecordAsync(record, {[field.id]: draft}): Promise<void>`. The probe waits for an explicit sample write and displays completion or failure. | Compare editable and read-only users; write and restore one disposable copy cell. No data was changed in this audit. |
| 6. Lookup shape | The SDK documents entries of shape `{linkedRecordId, value}`. The probe inspects `valueShape(record.getCellValue(field))`; tests distinguish string arrays, wrappers and empty values. | Actual text-formula lookup shape in the copy unknown. If it contains wrappers, propose extracting their value before applying section 4.2. Decide after observing real data. |

## Audit results

- Vitest 4.1.12: 2 files passed, 4 tests passed. These exercise configuration and measurement helpers.
- TypeScript: `tsc --noEmit` exited 0.
- ESLint: `eslint src --max-warnings 0` exited 0.
- Browser bundle: esbuild succeeded. Airtable CLI 3.0.3 independently built the development bundle, and a local HTTP GET returned the probe entry in that bundle.
- Local CLI configuration: the ignored remote has base `NONE` and the element identifier supplied by `blockID`. The ID alone does not establish which Interface is a development copy.
- Host checks: none executed. See TESTING.md for the runnable checklist. No release or production mutation was performed.

## Scaffold and sources

The project uses the official Airtable Interface hello-world template (commit `48250f610a1c0110e37f87e6e565b999c35dec2c`), its license and block manifest, with a TypeScript probe entry. The template was obtained directly from Airtable’s Git repository; the development build used the official CLI. The older SDK pinned in the sibling extensions lacks the required field-scoped hook signature. This project pins the current stable SDK separately.

The public developer site returned a proxy CONNECT 403. API checks used Airtable’s template guidance and the API documentation, declarations and implementation distributed in its 3.0.1 npm package. The CLI’s optional Sentry binary download was also denied, so the local CLI tooling was installed with lifecycle scripts skipped and its development bundling was exercised successfully.

[Official Interface template](https://github.com/Airtable/interface-extensions-hello-world/tree/48250f610a1c0110e37f87e6e565b999c35dec2c) · [SDK package](https://www.npmjs.com/package/@airtable/blocks/v/3.0.1) · [Interface Extensions documentation](https://airtable.com/developers/interface-extensions)
