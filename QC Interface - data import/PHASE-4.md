# Phase 4 · Editing

The grid supports single-line and long text, number, currency, percent, date, checkbox, single-select and multiple-select editors. Existing choices are the only options. It checks field type, computed status and record/field permission before editing and again on commit. Each update contains one field ID. Pending writes show the proposed value and reject overlapping edits to the same cell. A rejected write removes its optimistic display and reports the error. Linked records, collaborators and attachments use Airtable expansion when permitted.

Local audit: 46 tests passed; typecheck, lint and browser bundling succeeded. Unit tests cover the permission gate, supported types, strict number/date parsing, percentage conversion and choice IDs. Final browser audit exercises keyboard navigation, each editor, denied updates and a simulated rejected write. No live Airtable data was changed.
