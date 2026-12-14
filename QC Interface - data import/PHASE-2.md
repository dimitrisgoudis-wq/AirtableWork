# Phase 2 · Validation

The grid parses mapped validation outputs, including nested lookup arrays and SDK value wrappers. Matching cells have a tinted background and inset border. Focus or hover reveals ordered, deduplicated messages with their source fields. Unknown tags and untagged lines appear on the row and in diagnostics with distinct row counts. The per-record cache compares validation text and resets when the mapping changes.

Local audit: 11 tests passed, TypeScript and ESLint exited 0, and the browser build succeeded. The parser tests use all three examples supplied in the brief, plus malformed input, nested brackets, distinct warning emoji forms, CRLF, multiple messages, missing fields and cache invalidation. The final audit covers browser interactions. Actual three-layer copy-base outputs and live Airtable formula recalculation remain unverified. No host timing was collected.
