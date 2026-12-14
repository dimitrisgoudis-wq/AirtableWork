# Phase 0 · Copy-base checks

Use a duplicate Interface connected to a duplicate base with representative data. The local bundle test can run without opening Airtable. Live observations require a signed-in Airtable Interface builder session that can reach the CLI development server. Verify the base and Interface are the development copies before enabling development mode. Never paste the PAT into the page.

1. From this directory run `npm ci`, `npm test`, `npm run typecheck`, `npm run lint` and `npm run build`. With Node 24, Airtable CLI 3.0.3 on PATH, and the copy element ID set in `blockID`, run `node scripts/configure-remote.mjs` then `block run --port 9010`. Use the development URL printed by the CLI in the copy Interface’s custom element. The CLI remote file is ignored by Git.
2. With no source selected, verify the setup prompt. Select the Cost Items table. Verify all **60** controls (1 table, 50 columns, 5 validations, 1 frozen field, 2 groups, 1 height). Map the first and last slots, groups, primary and height. Check **Property values**, change mappings, and check again. For a representative load use all 50 column slots.
3. Inspect the validation pickers. Formula, lookup and rollup fields must appear where available. Plain text, count and ordinary number fields must be absent. Choose a populated lookup of a text formula in one validation slot.
4. Use a copy with approximately 2,000 records. Reload the Interface page and click **Measure record load**. Record the row count, distinct field count and first-load milliseconds. Repeat for a warm measurement and label it separately. The interval ends on the first committed record readout and includes SDK fetch, suspension and React rendering. It does not measure a finished grid.
5. Inspect a linked lookup sample using the record and field selectors. Record its reported shape, including whether entries are strings or wrappers with a string value. Repeat with multiple linked records and an empty sample. Record only shapes.
6. In both themes verify the reported colour scheme, SDK-coloured border and native cell. Use **Expand sample record** with record expansion enabled. Check a computed field and an editable field against the permission indicators. Repeat as a read-only user.
7. For the mutation check, target a disposable record with a pre-existing, non-empty single-line text field in the copy. Note its original text. Write a distinct test value with the probe, check that the promise resolves and verify the cell in Airtable. Immediately restore the original text using the same control and verify restoration. A computed field or user without permission must have no write control. Record error messages if a write fails.
8. Save the copy-base observations in the Phase 0 report. The live gate requires actual observations for each item.

## Phase 1 · Read-only grid in the copy

The default block entry now opens the grid. The Phase 0 probe source remains in src/ui/probe-entry.tsx for its separate audit.

1. Open the copy Interface in builder mode with the grid connected. Clear the source table and check the setup prompt. Select Cost Items and fill 50 column slots, including every field type present. Include a repeated field, a blank slot, and a field already chosen as the frozen column. Verify one frozen primary, first-slot order for the others, and no duplicates. Change the frozen field, remove a mapping and restore it without reloading.
2. Compare representative values against the same copy records in Airtable’s own grid, including linked records, select colours, dates, attachments, collaborators, currency, percentages, formulas, errors, empty fields and rollups. Verify computed-field locks, truncated header titles, and light and dark themes. Changing a source value in the copy should update the display.
3. Scroll to the bottom right and back on approximately 2,000 records. Confirm the toolbar and header remain visible, row numbers and primary values stay pinned, and intermediate rows render while scrolling. Record first-visible-cell time on a cold load with the browser performance panel. Repeat warm and label both measurements.
4. Drag a header grip wider, then below 60 px. Check the minimum width and data alignment. Change the row-height property through 32, 56 and 88 px. Open one known record from its row number and verify its identity. Check the expansion control with expansion disabled.
5. Check the skeleton during a cold load, setup prompt without a table, and a configured empty table. Filtered-empty behaviour belongs to the filter phase.

## Release candidate · Reproduce the local audit

From the extension directory, run `npm ci`, `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` and `npm run test:browser`. The browser audit uses installed Chromium; set CHROME_PATH to its executable if necessary. Its SDK fixture is confined to tests/browser. The Airtable CLI uses the actual SDK and src/ui/grid-entry.tsx. Run `node scripts/configure-remote.mjs` to configure the ignored local CLI remote from blockID.

## Live-data review

1. Map 50 Cost Items fields across all available types. Check display values, choice colours, icons, alignment, header and primary freeze against a native Airtable grid side by side. Record visual differences.
2. Remove and restore mappings without reloading. Duplicate a mapping and verify the first slot wins.
3. On designated test records, trigger each of the three validation layers. Check the tagged cell, exact message text, source, and multi-message tooltip on hover and focus.
4. Correct the data and observe formula recomputation and clearing without reloading. Check a multi-event lookup and its actual SDK shape.
5. Produce an unmapped tag. Verify the row marker and diagnostic source and row counts. Restore the mapping.
6. Group twice using selects, links and dates, toggle ordering, collapse/expand one or all groups, and check record and issue counts. Verify empty groups come last.
7. Exercise each filter operator and AND/OR, both sort levels, visible-column search, Issues only, and Clear filters. Ensure changes affect only the current session.
8. Edit one test cell of each supported type. Verify Enter saves and moves down, Escape cancels, arrows and Tab navigate. Try computed fields and a read-only account. Expand linked records, collaborators and attachments. Restore original test values.
9. With a disposable record, verify a rejected update reverts and the error message is visible. The automated test simulates rejection without changing Airtable permissions.
10. Check native cells, active cells, issue tints, hover tooltips and controls in both themes and all three heights.
11. Measure a cold and warm load and filter/group changes with ~2,000 records and 50 visible fields. Scroll in both axes; check for blank areas and typing latency. Record host, counts and timings separately from synthetic measurements.

## Group sums and value pickers

Group by a single-select field and then by a linked-record field. Compare positive, negative, zero and blank values in each numeric column with the sum of the group's filtered records. Collapse a group, resize a numeric column and scroll horizontally; its totals should stay aligned. In Filter, choose individual select options or linked records, and try several choices using **is any of**. In Group, choose a value at each level, then restore **All values**. Confirm that record counts and sums follow the selection.

## Linked-record editing

Double-click a writable linked-record cell or focus it and press Enter. Search for a destination record, select it, and save. Check adding, removing, clearing, cancelling and switching a single-link field. Verify untouched links retain their order, a rejected save restores the original links, and read-only users cannot open the editor. Lookups continue to display their calculated values.

## Footer and issue summary

Filter and group the table, then collapse both grouping levels. Check the footer against the number of matching records and the total loaded. Compare each text column's nonblank distinct count with the matching rows; group headers should show their own distinct counts. Open the warning icon and compare each field/message count against the affected records across the entire table. A repeated message from two validation sources on one record counts once. Fix a record and confirm the corresponding count drops.
