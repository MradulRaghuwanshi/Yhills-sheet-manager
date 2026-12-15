const CRM_COLUMNS = [
  "Time & Date", "Name", "Email", "Contact Number", "College Name", "Class", "Year", "Degree / Branch",
  "Course", "Starting Batch", "Company Collaboration", "Status", "Follow-up Notes", "Last Follow-up Date",
  "Next Follow-up Date", "CRM Lead ID", "Uploaded At",
];
const CRM_COLUMN_ALIASES = {
  "Time & Date": ["time & date", "date", "created at"], Name: ["name", "student name", "full name"],
  Email: ["email", "email address"], "Contact Number": ["contact number", "mobile number", "mobile", "phone", "phone number"],
  "College Name": ["college name", "college", "institute"], Class: ["class"], Year: ["year", "academic year"],
  "Degree / Branch": ["degree", "branch", "degree / branch", "program"],
  Course: ["course", "course interested in", "interested course"], "Starting Batch": ["starting batch", "batch"],
  "Company Collaboration": ["company collaboration"], Status: ["status", "lead status"],
  "Follow-up Notes": ["follow-up notes", "followup notes", "notes"],
  "Last Follow-up Date": ["last follow-up date", "follow-up date", "last contacted"],
  "Next Follow-up Date": ["next follow-up date", "next follow-up"],
  "CRM Lead ID": ["crm lead id", "lead id"], "Uploaded At": ["uploaded at", "crm uploaded at"],
};

function onOpen() {
  SpreadsheetApp.getUi().createMenu("YHills CRM").addItem("Sync every sheet row now", "syncAllRows").addItem("Set up sync", "setupSync").addItem("Install sync triggers", "installTriggers").addToUi();
}

function setupSync() {
  const ui = SpreadsheetApp.getUi();
  const urlResult = ui.prompt("YHills CRM sync", "Paste your hosted CRM URL (for example https://crm.example.com).", ui.ButtonSet.OK_CANCEL);
  if (urlResult.getSelectedButton() !== ui.Button.OK) return;
  const secretResult = ui.prompt("YHills CRM sync", "Paste the shared sync secret configured in the CRM server environment.", ui.ButtonSet.OK_CANCEL);
  if (secretResult.getSelectedButton() !== ui.Button.OK) return;
  const properties = PropertiesService.getScriptProperties();
  properties.setProperty("YHILLS_CRM_URL", urlResult.getResponseText().trim().replace(/\/$/, ""));
  properties.setProperty("YHILLS_SYNC_SECRET", secretResult.getResponseText().trim());
  properties.setProperty("YHILLS_SPREADSHEET_ID", SpreadsheetApp.getActive().getId());
  properties.setProperty("YHILLS_SHEET_GID", "2099039855");
  ensureHeaders_(getSyncSheet_());
  ui.alert("Sync settings saved. Next, run Deploy → New deployment → Web app, then run installTriggers().");
}

function installTriggers() {
  const spreadsheet = SpreadsheetApp.getActive();
  const managed = new Set(["onSheetEdit", "onSheetFormSubmit", "syncAllRows"]);
  ScriptApp.getProjectTriggers().filter(trigger => managed.has(trigger.getHandlerFunction())).forEach(trigger => ScriptApp.deleteTrigger(trigger));
  ScriptApp.newTrigger("onSheetEdit").forSpreadsheet(spreadsheet).onEdit().create();
  ScriptApp.newTrigger("onSheetFormSubmit").forSpreadsheet(spreadsheet).onFormSubmit().create();
  ScriptApp.newTrigger("syncAllRows").timeBased().everyMinutes(5).create();
  SpreadsheetApp.getUi().alert("Triggers installed. Sheet edits sync right away; a five-minute scan catches form/API changes too.");
}

function onSheetEdit(event) {
  if (!event || !event.range || event.range.getRow() === 1) return;
  const sheet = event.range.getSheet();
  if (sheet.getSheetId() !== Number(PropertiesService.getScriptProperties().getProperty("YHILLS_SHEET_GID"))) return;
  const header = ensureHeaders_(sheet);
  const first = Math.max(2, event.range.getRow());
  const last = event.range.getLastRow();
  const rows = [];
  for (let rowNumber = first; rowNumber <= last; rowNumber++) rows.push(rowObject_(header, ensureRowIdentity_(sheet, header, rowNumber)));
  sendRows_(rows);
}

function onSheetFormSubmit(event) {
  if (!event || !event.range) return;
  const sheet = event.range.getSheet();
  if (sheet.getSheetId() !== Number(PropertiesService.getScriptProperties().getProperty("YHILLS_SHEET_GID"))) return;
  const header = ensureHeaders_(sheet);
  const row = event.range.getRow();
  sendRows_([rowObject_(header, ensureRowIdentity_(sheet, header, row))]);
}

function syncAllRows() {
  const sheet = getSyncSheet_();
  const header = ensureHeaders_(sheet);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;
  const idColumn = crmIdIndex_(header) + 1;
  const uploadedColumn = uploadedAtIndex_(header) + 1;
  const range = sheet.getRange(2, 1, lastRow - 1, header.length);
  const values = range.getValues();
  const now = new Date();
  const rows = values.map((row, index) => {
    if (!String(row[idColumn - 1] || "").trim()) row[idColumn - 1] = Utilities.getUuid();
    if (!row[uploadedColumn - 1]) row[uploadedColumn - 1] = now;
    values[index] = row;
    return rowObject_(header, row);
  });
  range.setValues(values);
  sendRows_(rows);
}

function doPost(event) {
  try {
    const props = PropertiesService.getScriptProperties();
    const payload = JSON.parse(event.postData.contents || "{}");
    const supplied = event.parameter && event.parameter.secret ? event.parameter.secret : payload.secret;
    if (!constantTimeEqual_(String(supplied || ""), props.getProperty("YHILLS_SYNC_SECRET") || "")) return json_({ ok: false, error: "Unauthorized" });

    const action = payload.action;
    if (action === "upsert" && payload.leads) return json_(syncRowsToCrm_(payload.leads));
    if (action === "upsert" && payload.lead) return json_(writeCrmLead_(payload.lead));
    if (action === "delete" && (payload.leadIds || payload.leadId)) return json_((payload.leadIds || [payload.leadId]).map(id => deleteCrmLead_(String(id))).every(result => result.ok) ? { ok: true } : { ok: false, error: "Could not delete all rows" });
    if (action === "upsert" && Array.isArray(payload.rows)) return json_(syncRowsToCrm_(payload.rows));
    return json_({ ok: false, error: "Unsupported sync action" });
  } catch (error) {
    return json_({ ok: false, error: error && error.message ? error.message : String(error) });
  }
}

function syncRowsToCrm_(rows) {
  const sheet = getSyncSheet_();
  const header = ensureHeaders_(sheet);
  const idIndex = crmIdIndex_(header);
  const lastRow = sheet.getLastRow();
  const idsByRow = new Map();
  if (lastRow > 1) sheet.getRange(2, idIndex + 1, lastRow - 1, 1).getValues().forEach((value, i) => idsByRow.set(String(value[0]), i + 2));
  const output = [];
  rows.forEach(row => {
    const result = writeCrmLead_(row);
    if (!result.ok) throw new Error(result.error || "Unable to write CRM lead to sheet");
    output.push(result);
    const sheetRow = idsByRow.get(String(result.leadId));
    if (sheetRow) writeRowAt_(sheet, header, sheetRow, row);
    else {
      const target = Math.max(2, sheet.getLastRow() + 1);
      writeRowAt_(sheet, header, target, row);
      idsByRow.set(String(result.leadId), target);
    }
  });
  return { ok: true, synced: output.length };
}

function writeCrmLead_(lead) {
  const sheet = getSyncSheet_();
  const header = ensureHeaders_(sheet);
  const id = String(lead.id || "");
  const values = sheet.getDataRange().getValues();
  const idIndex = crmIdIndex_(header);
  let rowNumber = -1;
  if (id) {
    for (let i = 1; i < values.length; i++) if (String(values[i][idIndex]) === id) { rowNumber = i + 1; break; }
  }
  const row = leadToSheetRow_(lead, header);
  if (rowNumber > 0) sheet.getRange(rowNumber, 1, 1, header.length).setValues([row]);
  else {
    const match = findMatchingRow_(values, header, lead);
    rowNumber = match > 0 ? match : Math.max(2, sheet.getLastRow() + 1);
    sheet.getRange(rowNumber, 1, 1, header.length).setValues([row]);
  }
  return { ok: true, leadId: id };
}

function deleteCrmLead_(leadId) {
  const sheet = getSyncSheet_();
  const header = ensureHeaders_(sheet);
  const idIndex = crmIdIndex_(header);
  const values = sheet.getDataRange().getValues();
  for (let i = values.length - 1; i >= 1; i--) {
    if (String(values[i][idIndex]) === leadId) { sheet.deleteRow(i + 1); return { ok: true }; }
  }
  return { ok: true, notFound: true };
}

function writeRowAt_(sheet, header, rowNumber, rowObject) {
  const lead = rowObject && rowObject.owner_id ? rowObject : sheetRowToLead_(rowObject, header);
  sheet.getRange(rowNumber, 1, 1, header.length).setValues([leadToSheetRow_(lead, header)]);
}

function leadToSheetRow_(lead, header) {
  const fields = {
    "Time & Date": lead.created_at || lead.createdAt || "", Name: lead.name || "", Email: lead.email || "",
    "Contact Number": lead.phone || "", "College Name": lead.college || "", Class: lead.academic_year || lead.academicYear || "",
    Year: lead.academic_year || lead.academicYear || "", "Degree / Branch": lead.degree || "", Course: lead.course || "",
    "Starting Batch": lead.starting_batch || lead.startingBatch || "", "Company Collaboration": lead.company_collaboration || lead.companyCollaboration || "",
    Status: lead.status || "New Lead", "Follow-up Notes": (lead.interactions || []).filter(item => item.kind === "note").map(item => item.text).join(" | "),
    "Last Follow-up Date": lead.last_follow_up || lead.lastFollowUp || "", "Next Follow-up Date": lead.next_follow_up || lead.nextFollowUp || "",
    "CRM Lead ID": lead.id || "", "Uploaded At": lead.uploaded_at || lead.uploadedAt || "",
  };
  const extras = lead.extra || {};
  return header.map(title => {
    if (Object.prototype.hasOwnProperty.call(extras, title)) return extras[title];
    const canonical = Object.keys(CRM_COLUMN_ALIASES).find(key => normalize_(key) === normalize_(title) || CRM_COLUMN_ALIASES[key].some(alias => normalize_(alias) === normalize_(title)));
    return canonical ? fields[canonical] ?? "" : "";
  });
}

function findMatchingRow_(values, header, lead) {
  const phoneIndex = findHeader_(header, ["contact number", "mobile number", "mobile", "phone", "phone number"]);
  const emailIndex = findHeader_(header, ["email", "email address"]);
  const phone = normalizePhone_(lead.phone);
  const email = String(lead.email || "").trim().toLowerCase();
  if (!phone && !email) return -1;
  for (let i = 1; i < values.length; i++) {
    const phoneMatch = phone && phoneIndex >= 0 && normalizePhone_(values[i][phoneIndex]) === phone;
    const emailMatch = email && emailIndex >= 0 && String(values[i][emailIndex] || "").trim().toLowerCase() === email;
    if (phoneMatch || emailMatch) return i + 1;
  }
  return -1;
}

function sheetRowToLead_(row, header) {
  const result = {};
  header.forEach((key, index) => result[key] = row[key] ?? "");
  return result;
}

function ensureHeaders_(sheet) {
  let width = Math.max(sheet.getLastColumn(), 1);
  let header = sheet.getRange(1, 1, 1, width).getDisplayValues()[0].map(value => String(value).trim());
  while (header.length && !header[header.length - 1]) header.pop();
  if (!header.some(Boolean)) header = CRM_COLUMNS.slice();
  CRM_COLUMNS.forEach(column => {
    const aliases = CRM_COLUMN_ALIASES[column] || [column];
    if (!header.some(value => aliases.some(alias => normalize_(value) === normalize_(alias)))) header.push(column);
  });
  sheet.getRange(1, 1, 1, header.length).setValues([header]);
  return header;
}

function rowObject_(header, values) {
  return header.reduce((result, key, index) => { result[key] = values[index] instanceof Date ? values[index].toISOString() : values[index]; return result; }, {});
}
function ensureRowIdentity_(sheet, header, rowNumber) {
  const values = sheet.getRange(rowNumber, 1, 1, header.length).getValues()[0];
  const idIndex = crmIdIndex_(header);
  const uploadedIndex = uploadedAtIndex_(header);
  let changed = false;
  if (!String(values[idIndex] || "").trim()) { values[idIndex] = Utilities.getUuid(); changed = true; }
  if (!values[uploadedIndex]) { values[uploadedIndex] = new Date(); changed = true; }
  if (changed) sheet.getRange(rowNumber, 1, 1, header.length).setValues([values]);
  return values;
}
function getSyncSheet_() {
  const props = PropertiesService.getScriptProperties();
  const spreadsheet = SpreadsheetApp.openById(props.getProperty("YHILLS_SPREADSHEET_ID") || SpreadsheetApp.getActive().getId());
  const gid = Number(props.getProperty("YHILLS_SHEET_GID") || 2099039855);
  const sheet = spreadsheet.getSheets().find(candidate => candidate.getSheetId() === gid);
  if (!sheet) throw new Error("Could not find the configured worksheet tab. Update YHILLS_SHEET_GID in script properties.");
  return sheet;
}
function sendRows_(rows) {
  const props = PropertiesService.getScriptProperties();
  const url = props.getProperty("YHILLS_CRM_URL");
  const secret = props.getProperty("YHILLS_SYNC_SECRET");
  if (!url || !secret) throw new Error("Run setupSync() before syncing the spreadsheet.");
  const endpoint = url.replace(/\/$/, "") + "/api/sheets-webhook";
  for (let start = 0; start < rows.length; start += 100) {
    const batch = rows.slice(start, start + 100);
    const response = UrlFetchApp.fetch(endpoint, { method: "post", contentType: "application/json", payload: JSON.stringify({ secret, action: "upsert", rows: batch }), muteHttpExceptions: true });
    const result = JSON.parse(response.getContentText() || "{}");
    if (response.getResponseCode() >= 300 || !result.ok) throw new Error(result.errors ? result.errors.join("; ") : result.error || "CRM sync request failed");
    if (result.idMappings && result.idMappings.length) {
      const sheet = getSyncSheet_();
      const header = ensureHeaders_(sheet);
      const idColumn = crmIdIndex_(header) + 1;
      const rowById = new Map();
      const ids = sheet.getRange(2, idColumn, Math.max(sheet.getLastRow() - 1, 0), 1).getDisplayValues();
      ids.forEach((value, index) => rowById.set(String(value[0]), index + 2));
      result.idMappings.forEach(mapping => {
        const rowNumber = rowById.get(String(mapping.sourceId));
        if (rowNumber && mapping.leadId && mapping.leadId !== mapping.sourceId) sheet.getRange(rowNumber, idColumn).setValue(mapping.leadId);
      });
    }
  }
}
function findHeader_(header, aliases) { return header.findIndex(value => aliases.some(alias => normalize_(value) === normalize_(alias))); }
function crmIdIndex_(header) { return findHeader_(header, CRM_COLUMN_ALIASES["CRM Lead ID"]); }
function uploadedAtIndex_(header) { return findHeader_(header, CRM_COLUMN_ALIASES["Uploaded At"]); }
function normalize_(value) { return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }
function normalizePhone_(value) { return String(value || "").replace(/\D/g, ""); }
function constantTimeEqual_(a, b) { if (!a || !b || a.length !== b.length) return false; let result = 0; for (let i = 0; i < a.length; i++) result |= a.charCodeAt(i) ^ b.charCodeAt(i); return result === 0; }
function json_(value) { return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON); }
