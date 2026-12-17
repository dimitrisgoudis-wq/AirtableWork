// Paste this whole file into Airtable Automations > Run a script.
// Map names or IDs here. The automation cannot read the interface's settings.
const C = {
  source: "Cost Items",
  department: "Department",
  // Optional source view whose filters match the records shown in the grid.
  sourceView: "",
  // Set true to compare live counts without saving a snapshot.
  previewOnly: false,
  validations: ["YOUR VALIDATION 1", "YOUR VALIDATION 2", "YOUR VALIDATION 3"],
  destination: "YOUR REPORT TABLE",
  outDepartment: "Department",
  outField: "Field with issue",
  outIssue: "Issue",
  outCount: "Number of rows with problem",
  outId: "Snapshot ID",
  // For exact tag capitalization use the frozen field and mapped grid columns.
  // null uses the names of all source fields.
  gridColumns: null,
  // Optional single-line text field for weekly retry protection.
  // If used, also map the input variable scheduledAt to the scheduled trigger time.
  runKey: "",
};

// Set to true to check field mappings without reading or writing report records.
const CHECK_MAPPINGS_ONLY = false;

function validationText(value) {
  if (value == null) return "";
  if (Array.isArray(value)) return value.map(validationText).join("\n");
  if (typeof value === "object" && "value" in value) return validationText(value.value);
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

function lookupTarget(source, lookup) {
  const options = lookup.options;
  if (options?.result?.type === "multipleRecordLinks" && options.result.options?.linkedTableId)
    return base.getTable(options.result.options.linkedTableId);
  if (!options?.recordLinkFieldId || !options.fieldIdInLinkedTable) return null;
  const via = source.getField(options.recordLinkFieldId);
  const intermediate = base.getTable(via.options.linkedTableId);
  const foreign = intermediate.getField(options.fieldIdInLinkedTable);
  return foreign.type === "multipleRecordLinks" ? base.getTable(foreign.options.linkedTableId) : null;
}

function departmentsFor(record, field, resolveId) {
  const values = new Map();
  function add(value, display) {
    if (value == null || value === "") return;
    if (Array.isArray(value)) {
      for (const item of value) add(item);
    } else if (typeof value === "object" && "value" in value) {
      add(value.value);
    } else if (field.type === "multipleLookupValues") {
      const ref = typeof value === "object" ? value.id : value;
      const name = typeof value === "object" && (value.name || value.filename);
      let label;
      if (typeof name === "string" && name && name !== ref) label = name;
      else if (typeof ref === "string" && /^rec[a-zA-Z0-9]{14}$/.test(ref)) label = resolveId(ref);
      else label = typeof value === "object" ? record.getCellValueAsString(field) : String(value);
      if (label?.trim()) values.set("value:" + label, label);
    } else if (typeof value === "object" && "id" in value) {
      values.set("id:" + value.id, String(value.name || value.filename || value.id));
    } else {
      const label = display || (typeof value === "object" ? record.getCellValueAsString(field) : String(value));
      if (label.trim()) values.set("value:" + label, label);
    }
  }
  const raw = record.getCellValue(field);
  add(raw, raw != null && typeof raw !== "object" ? record.getCellValueAsString(field) : undefined);
  if (!values.size) values.set("empty", null);
  return values;
}

async function main() {
  console.log("[QC mapping v3] " + (CHECK_MAPPINGS_ONLY ? "Mapping check only" : "Weekly snapshot"));
  const src = base.getTable(C.source);
  const dst = base.getTable(C.destination);
  console.log('[QC mapping] Source table "' + src.name + '"; destination table "' + dst.name + '".');
  if (src.id === dst.id) throw Error("Choose separate source and report tables.");
  const dep = src.getField(C.department);
  if (C.validations.length !== 3 || C.validations.some(name => !name))
    throw Error("Map all three source validation fields.");
  const checks = C.validations.map(name => src.getField(name));
  console.log('[QC mapping] department → "' + dep.name + '"; actual=' + dep.type);
  checks.forEach((f, index) => console.log('[QC mapping] validation ' + (index + 1) +
    ' → "' + f.name + '"; actual=' + f.type + '; expected=formula, lookup or rollup'));
  if (new Set(checks.map(f => f.id)).size !== 3 ||
      checks.some(f => !["formula", "rollup", "multipleLookupValues"].includes(f.type)))
    throw Error("Map three distinct formula, lookup or rollup fields as in the interface.");
  const [dept, field, issue, count, id] =
    [C.outDepartment, C.outField, C.outIssue, C.outCount, C.outId].map(n => dst.getField(n));
  const key = C.runKey ? dst.getField(C.runKey) : null;
  const outputs = [dept, field, issue, count, id, key].filter(Boolean);
  const textTypes = ["singleLineText", "multilineText", "richText"];
  const mappings = [
    ["outDepartment", dept, [...textTypes, "singleSelect"], "Single select, Single line text or Long text"],
    ["outField", field, textTypes, "Single line text or Long text"],
    ["outIssue", issue, textTypes, "Single line text or Long text"],
    ["outCount", count, ["number"], "Number"],
    ["outId", id, ["number"], "Number"],
  ];
  if (key) mappings.push(["runKey", key, ["singleLineText"], "Single line text"]);
  else console.log("[QC mapping] runKey is unused.");
  const errors = [];
  const used = new Map();
  for (const [setting, mapped, types, expected] of mappings) {
    const label = setting + ' → "' + mapped.name + '"';
    console.log("[QC mapping] " + label + "; actual=" + mapped.type +
      "; expected=" + expected + "; computed=" + Boolean(mapped.isComputed));
    if (used.has(mapped.id)) errors.push(label + " also maps to " + used.get(mapped.id) + ". Choose separate fields.");
    used.set(mapped.id, setting);
    if (mapped.isComputed || !types.includes(mapped.type))
      errors.push(label + " has type " + mapped.type + ". Expected an editable " + expected + " field.");
  }
  for (const error of errors) console.log("[QC mapping] ERROR " + error);
  if (errors.length) throw Error('Check the mappings in report table "' + dst.name + '":\n' + errors.join("\n"));

  if (CHECK_MAPPINGS_ONLY) {
    console.log("[QC mapping] Mappings passed. Mapping check complete.");
    return;
  }

  let week = "";
  if (key && !C.previewOnly) {
    const triggerTime = input.config().scheduledAt;
    const scheduled = new Date(triggerTime);
    if (!triggerTime || !Number.isFinite(scheduled.getTime())) throw Error("Map scheduledAt to the trigger time.");
    scheduled.setUTCDate(scheduled.getUTCDate() - (scheduled.getUTCDay() + 6) % 7);
    week = scheduled.toISOString().slice(0, 10);
  }
  const history = C.previewOnly ? {records: []} : await dst.selectRecordsAsync({fields: key ? [id, key] : [id]});
  let max = 0, snapshot = null, expected = null, fingerprint = null;
  const saved = new Set();
  for (const r of history.records) {
    const n = r.getCellValue(id);
    if (n != null) {
      if (!Number.isSafeInteger(n) || n < 1) throw Error("Snapshot ID contains an invalid number.");
      max = Math.max(max, n);
    }
    const marker = key && r.getCellValue(key);
    if (!marker || !marker.startsWith(week + "|")) continue;
    const [, pos, size, hash] = marker.split("|");
    const i = Number(pos), total = Number(size);
    if (!n || !hash || !Number.isSafeInteger(total) || !Number.isSafeInteger(i) ||
        i < 1 || i > total || saved.has(i) || (snapshot !== null &&
        (snapshot !== n || expected !== total || fingerprint !== hash)))
      throw Error("Inconsistent snapshot markers for " + week);
    snapshot = n; expected = total; fingerprint = hash; saved.add(i);
  }
  if (expected !== null && saved.size === expected) {
    console.log("Snapshot " + snapshot + " already completed for " + week);
    return;
  }
  snapshot ??= max + 1;
  if (!Number.isSafeInteger(snapshot)) throw Error("Snapshot ID exceeds the safe integer range.");

  const columns = C.gridColumns === null ? src.fields : C.gridColumns.map(n => src.getField(n));
  const names = new Map(columns.map(f => [f.name.trim().toLowerCase(), f]));
  const totals = new Map();
  const labels = new Map();
  const scope = C.sourceView ? src.getView(C.sourceView) : src;
  const source = await scope.selectRecordsAsync({fields: [...new Set([dep, ...checks])]});
  let departmentNames;
  let affected = 0;
  for (const record of source.records) {
    const problems = new Map();
    for (const f of checks) {
      let text;
      try { text = validationText(record.getCellValue(f)); }
      catch { text = "Unable to read validation field " + f.name; }
      for (const raw of text.split("\n")) {
        const original = raw.trim();
        if (!original) continue;
        const line = original.replace(/^⚠[\uFE0E\uFE0F\s]*/u, "");
        const match = /^\[(.*?)\](?=\s|$)/u.exec(line);
        const tag = match?.[1].trim() ?? "";
        const column = names.get(tag.toLowerCase());
        const name = column?.name ?? (tag || "Row issue");
        const message = tag ? line.slice(match[0].length).trim() || "(no message supplied)" : line || original;
        problems.set(JSON.stringify([column?.id ?? "", tag.toLowerCase(), message]), {name, message});
      }
    }
    if (!problems.size) continue;
    affected++;
    const needed = new Set();
    function resolveId(id) {
      const name = departmentNames?.get(id);
      if (!name?.trim()) needed.add(id);
      return name;
    }
    let departments = departmentsFor(record, dep, resolveId);
    if (needed.size && !departmentNames) {
      const target = lookupTarget(src, dep);
      if (!target) throw Error('Cannot identify the linked Department table for lookup "' + dep.name + '". Check its looked-up field.');
      const primary = target.primaryField ?? target.fields[0];
      const result = await target.selectRecordsAsync({fields: [primary]});
      departmentNames = new Map(result.records.map(r => [r.id, r.getCellValueAsString(primary)]));
      needed.clear();
      departments = departmentsFor(record, dep, resolveId);
    }
    if (needed.size) throw Error('Cannot read the linked Department name for source record ' + record.id +
      '. Check access to the linked record and its primary field. No new report rows were written.');
    for (const [k, label] of departments) labels.set(k, label);
    for (const depKey of departments.keys()) {
      for (const [problemKey, problem] of problems) {
        const k = JSON.stringify([depKey, problemKey]);
        const row = totals.get(k) ?? {depKey, ...problem, rows: 0};
        row.rows++;
        totals.set(k, row);
      }
    }
  }
  const report = [...totals.keys()].sort().map(k => {
    const row = totals.get(k);
    return {...row, label: labels.get(row.depKey)};
  });
  console.log("[QC counts] " + scope.name + " | Source rows: " + source.records.length +
    " | Distinct rows with issues: " + affected + " | Grouped report rows: " + report.length);
  if (C.previewOnly) {
    console.log("Preview complete. No snapshot saved.");
    return;
  }
  if (!report.length) {
    if (saved.size) throw Error("The current report differs from the partial snapshot " + snapshot);
    console.log("No issues. No report records created.");
    return;
  }
  // Detect changes before resuming a partially written snapshot.
  let hash = 2166136261;
  const data = JSON.stringify([outputs.map(f => f.id), report]);
  for (let i = 0; i < data.length; i++) hash = Math.imul(hash ^ data.charCodeAt(i), 16777619);
  const stamp = (hash >>> 0).toString(16);
  if (expected !== null && (expected !== report.length || fingerprint !== stamp))
    throw Error("Source data or mappings changed since the partial save. Review snapshot " + snapshot);

  const choices = dept.type === "singleSelect"
    ? new Map(dept.options.choices.map(choice => [choice.name, choice.id])) : null;
  const missing = new Set();
  const records = [];
  for (const [index, row] of report.entries()) {
    if (saved.has(index + 1)) continue;
    const fields = {[id.id]: snapshot, [count.id]: row.rows};
    if (row.label !== null) {
      fields[dept.id] = row.label;
      if (choices && !choices.has(row.label)) missing.add(row.label);
    }
    fields[field.id] = row.name;
    fields[issue.id] = row.message;
    if (key) fields[key.id] = [week, index + 1, report.length, stamp].join("|");
    records.push({fields});
  }
  if (missing.size) {
    // The Web API can create a choice while writing its report row.
    let token;
    try {
      token = typeof input.secret === "function"
        ? input.secret("AIRTABLE_REPORT_TOKEN") : input.secret?.AIRTABLE_REPORT_TOKEN;
    } catch { /* An unmapped automation secret is optional for existing choices. */ }
    if (!token) throw Error('Missing choices in "' + dept.name + '": ' + [...missing].join(", ") +
      '. Add these choices, or configure the AIRTABLE_REPORT_TOKEN automation secret to create them automatically.');
    const endpoint = "https://api.airtable.com/v0/" + base.id + "/" + dst.id;
    for (let i = 0; i < records.length; i += 10) {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {Authorization: "Bearer " + token, "Content-Type": "application/json"},
        body: JSON.stringify({records: records.slice(i, i + 10), typecast: true}),
      });
      if (!response.ok) throw Error("Airtable could not save snapshot " + snapshot + " (HTTP " +
        response.status + "). " + i + " records from this run were confirmed before this batch.");
    }
  } else {
    for (const {fields} of records) {
      if (choices && fields[dept.id] !== undefined) fields[dept.id] = {id: choices.get(fields[dept.id])};
    }
    for (let i = 0; i < records.length; i += 50)
      await dst.createRecordsAsync(records.slice(i, i + 50));
  }
  console.log("Snapshot " + snapshot + " completed. Report rows: " + report.length);
}
await main();
