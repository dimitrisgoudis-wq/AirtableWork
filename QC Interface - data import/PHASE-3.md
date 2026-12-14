# Phase 3 · Toolbar and grouped rows

Search debounces the visible-column display text for 200 ms. The session toolbar supports typed AND/OR filters, two ordered grouping levels, two sort fields, collapse/expand, row height, issue filtering, diagnostics and the filtered record count. Group rows use native sample-cell rendering, record and issue counts, and put empty groups last. The flattened list uses the existing virtual viewport.

Local audit: 43 tests passed, including every specified filter operator, both match modes, stable null-last sorting, two-level grouping, joined multi-values and collapse. TypeScript, lint and the build passed. Interactive timings appear in the final audit. Airtable host checks are reserved for the user's live-data session.
