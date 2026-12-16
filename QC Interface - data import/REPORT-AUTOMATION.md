# Create missing report choices for scheduled scripts

The interface saves the affected row count directly through **Number of rows with the problem**. The steps below apply only to scheduled scripts that queue missing single-select choices. For text and number destinations, set `pending: ""` in the weekly script.

1. In the report destination table add a **Long text** field named **Pending report choices** with rich text turned off. Set the scheduled script’s `pending` setting to its name.
2. Create a personal access token with the **data.records:write** scope and access to this base. Use an account with Creator permission to add select choices in the destination table.
3. In the base, create an automation with **When record matches conditions**. Select the destination table and the condition **Pending report choices is not empty**.
4. Add a **Run a script** action. Copy the contents of [complete-report-choices.js](scripts/complete-report-choices.js) into the editor. Configure the inputs below, then add **AIRTABLE_REPORT_TOKEN** in the script action’s **Secrets** section with the token from step 2.
5. Turn the automation on and run the scheduled report with a new choice. The report row appears immediately. After the automation succeeds, the selected value appears and the helper is empty.

| Script input | Value |
|---|---|
| recordId | Insert **Airtable record ID** from the trigger |
| reportTable | Fixed name or ID of the report destination table |
| pendingField | Fixed name or ID of the long-text helper field |
| selectFields | Comma-separated destination field names or IDs for all single-select report outputs. For example, enter Department if that is the only one. Use IDs for field names containing commas. |

The scheduled script writes existing choices directly. The automation processes missing choices for Department, field with issue, and issue description when mapped to single-select fields. It reads the current record and applies the missing values and clears the helper in one request. A failed request leaves the helper populated. Correct the error and rerun that record’s automation from run history. Each report row with missing choices triggers one run.
