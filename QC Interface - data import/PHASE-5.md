# Phase 5 · Release candidate audit

**Local audit passed. Live review pending.** The active entry is the Cost Items grid. The copy-base and side-by-side Airtable checks are reserved for the user's live-data session.

## Checks on the release candidate

| Check | Result |
|---|---|
| Clean install from the project lockfile | npm ci succeeded |
| Unit suite | 46 tests passed across 6 files |
| TypeScript and ESLint | Both exited 0; lint allows zero warnings |
| Browser build | esbuild succeeded |
| Airtable development build | CLI 3.0.3 served a bundle containing the grid, validation, editors and CSS |
| Chromium interaction suite | Passed; no page errors observed |
| Target configuration | Local ignored CLI remote matches NONE plus the blockID environment value. The element ID and PAT variable name were absent from both independently built frontend bundles. |

## Measured behaviour

In a Chromium viewport of 1080 × 720, with 2,000 synthetic records, 50 visible fields and three additional validation fields, the final run observed the first visible cell in **250 ms**. Toggling Issues only took **66 ms** and changing a grouping took **85 ms**. The first figure includes the test observing the DOM. The other intervals run from the input event through two animation frames.

The viewport initially mounted 243 data cells. All 20 sampled scroll increments covered the visible body. The suite also reached the last row and column, checked the frozen position and navigated back with a keyboard. Typing in an editor triggered zero additional native-cell fixture renders during the sampled edit.

## Interaction evidence

The suite exercised ordered mappings and changes without reload, rendered error text, delayed issue tooltips with multiple sources, row markers, diagnostic counts, Issues only, search, typed filtering, empty-result recovery, sorting, nested grouping and collapse/expand. It exercised nine editor types, single-field payloads, validation clearing after correction, read-only and computed cells, record expansion, keyboard cancellation and focus movement, optimistic feedback and rollback after a rejected write. It also checked theme and row-height switching.

## Outstanding live observations

The fixture replaces Airtable's host hooks, permissions, network writes, cell renderer and calculated outputs. All 11 live checks, including actual formula recalculation, appearance against a native Airtable grid, host permissions and host latency, remain open. No live visual differences can be reported from this environment. No Airtable release was uploaded and no base data was modified. Use the live-data review in TESTING.md to capture those results.

## Reproduction

Run npm ci, npm test, npm run typecheck, npm run lint, npm run build and npm run test:browser in the extension directory. The reproducible test fixture is under tests/browser. Set CHROME_PATH when Chromium is installed in a nonstandard location. Keep blockID in environment variables and the release token in HTTPS secrets.
