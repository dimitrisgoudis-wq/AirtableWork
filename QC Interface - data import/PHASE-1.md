# Phase 1 · Read-only Cost Items grid

The default entry in block.json now opens the grid. The Phase 0 probe remains available as source. Phase 1 passed local checks; the copy-base audit remains open.

| Brief section | Implementation and evidence |
|---|---|
| 3 · Configuration | Reuses the 60 builder properties. The frozen mapping defaults to the table primary field. Remaining columns follow the first occurrence of each mapped ID. Validation and grouping fields can be loaded without appearing as visible columns. The unit tests cover ordering, blanks and duplicates. |
| 5.1–5.3 · Layout and appearance | Scrollable viewport, sticky header, frozen gutter and primary, horizontal-scroll shadow, system typography, three row heights, focus outline and SDK-driven light/dark theme. Chromium verified pinned positions at the bottom right and theme switching with fixture data. |
| 5.4 · Headers | Local field-type icons, computed lock, title on the field name, keyboard and pointer resizing. Browser checks exercised keyboard resizing, pointer dragging and the 60 px minimum. |
| 5.5 · Values | The Interface SDK CellRenderer supplies type-specific formatting and choice colours. Common computed error strings receive a muted italic presentation. Each cell has an error boundary. Native formatting fidelity needs an Airtable host session. |
| 5.7 · Expansion | Row-number controls call expandRecord when the table permits expansion. The fixture delivered the last row’s record to its expansion handler. Opening the actual record in Airtable remains unverified. |
| 5.9 · States | Implemented setup, loading skeleton and empty-table states. The fixture exercised setup and empty states. The empty-filter state and Clear filters action belong to Phase 3. |
| 9 · Performance | useRecords receives a deduplicated field list. The viewport renders a window of rows and columns plus overscan. The local browser fixture received 50 fields and rendered 189 data cells at 1080 × 720 with 2,000 records. |

## Audit results

- Vitest: 3 files passed, 8 tests passed.
- TypeScript: tsc --noEmit exited 0.
- ESLint: eslint src --max-warnings 0 exited 0.
- Browser build: esbuild succeeded. The official Airtable development CLI independently served a bundle containing the grid and its stylesheet.
- Chromium fixture: setup prompt, 2,000 × 50 logical dimensions, bounded DOM, both resize controls, two-axis scrolling, last cell, pinned positions, expansion target, dark theme, tall row height, mapping removal/restoration, computed error text and empty state passed. No page errors were observed.
- Final fixture run: 367 ms from synthetic table selection to the test observing the first visible cell. This includes browser automation overhead. The fixture supplies data in memory and substitutes the Airtable renderer and host hooks.
- Copy-base manual checks: unrun. There was no signed-in copy Interface session. Actual data-loading time, native formats, field changes in the real properties panel, record expansion, sustained scrolling and visual parity require that session. Follow the Phase 1 section of TESTING.md.

The next phase in the brief is validation parsing, red issue cells, tooltips and diagnostics. Phase 1 produced no Airtable release.
