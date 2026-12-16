// Paste into an Airtable Automation "Run a script" action.
const {recordId, reportTable, pendingField, selectFields} = input.config();
const table = base.getTable(reportTable);
const helper = table.getField(pendingField);
const allowed = new Map(
  selectFields.split(',').map((name) => {
    const field = table.getField(name.trim());
    if (field.type !== 'singleSelect') throw new Error(field.name + ' must be a single-select field.');
    return [field.id, field];
  }),
);
const record = await table.selectRecordAsync(recordId, {fields: [helper, ...allowed.values()]});
const raw = record?.getCellValue(helper);
if (raw) {
  const pending = JSON.parse(raw);
  if (!pending || typeof pending !== 'object' || Array.isArray(pending))
    throw new Error('Expected a pending report choices object.');
  const fields = {[helper.id]: null};
  for (const [id, label] of Object.entries(pending)) {
    const field = allowed.get(id);
    if (!field || typeof label !== 'string' || !label.trim())
      throw new Error('Check the automation field list and pending choice names.');
    if (!record.getCellValue(field)) fields[id] = label;
  }

  const token = typeof input.secret === 'function'
    ? input.secret('AIRTABLE_REPORT_TOKEN')
    : input.secret.AIRTABLE_REPORT_TOKEN;
  const url = 'https://api.airtable.com/v0/' + base.id + '/' + table.id + '/' + record.id;
  const response = await fetch(url, {
    method: 'PATCH',
    headers: {Authorization: 'Bearer ' + token, 'Content-Type': 'application/json'},
    body: JSON.stringify({fields, typecast: true}),
  });
  if (!response.ok) {
    throw new Error('Airtable returned HTTP ' + response.status + '. Check token permissions or retry the run.');
  }
}
