const CRM_COLUMNS = [
  "Time & Date", "Name", "Email", "Contact Number", "College Name", "Class", "Year", "Degree / Branch",
  "Course", "Starting Batch", "Company Collaboration", "Status", "Follow-up Notes", "Last Follow-up Date",
  "Next Follow-up Date", "CRM Lead ID", "Uploaded At",
];
const CRM_COLUMN_ALIASES = {
  "Time & Date": ["time & date", "date", "created at"], Name: ["name", "student name", "full name"],
  Email: ["email", "email address"], "Contact Number": ["contact number", "mobile number", "mobile", "phone", "phone number"],
  "College Name": ["college name", "college", "institute"], Class: ["class"], Year: ["year", "academic year"],
  "Degree / Branch": ["degree", "branch", "degree / branch", "program"], Course: ["course", "course interested in", "interested course"],
  "Starting Batch": ["starting batch", "batch"], "Company Collaboration": ["company collaboration"], Status: ["status", "lead status"],
  "Follow-up Notes": ["follow-up notes", "followup notes", "notes"], "Last Follow-up Date": ["last follow-up date", "follow-up date", "last contacted"],
  "Next Follow-up Date": ["next follow-up date", "next follow-up"], "CRM Lead ID": ["crm lead id", "lead id"],
  "Uploaded At": ["uploaded at", "crm uploaded at"],
};

function onOpen() {
  SpreadsheetApp.getUi().createMenu("YHills CRM")
    .addItem("Sync every sheet row now", "syncAllRows")
    .addItem("Set up sync", "setupSync")
    .addItem("Install sync triggers", "installTriggers")
    .addToUi();
}

function setupSync() {
  const ui = SpreadsheetApp.getUi();
  const urlResult = ui.prompt("Supabase sync", "Paste your Supabase project URL (https://….supabase.co).", ui.ButtonSet.OK_CANCEL);
  if (urlResult.getSelectedButton() !== ui.Button.OK) return;
  const ownerResult = ui.prompt("Supabase sync", "Paste the UUID of the Supabase account that owns the CRM leads.", ui.ButtonSet.OK_CANCEL);
  if (ownerResult.getSelectedButton() !== ui.Button.OK) return;
  const keyResult = ui.prompt("Supabase sync", "Paste the Supabase service-role key. It is saved only in this Apps Script project's private Script Properties; never put it in the CRM or Sheet cells.", ui.ButtonSet.OK_CANCEL);
  if (keyResult.getSelectedButton() !== ui.Button.OK) return;
  const properties = PropertiesService.getScriptProperties();
  properties.setProperty("YHILLS_SUPABASE_URL", urlResult.getResponseText().trim().replace(/\/$/, ""));
  properties.setProperty("YHILLS_OWNER_ID", ownerResult.getResponseText().trim());
  properties.setProperty("YHILLS_SERVICE_ROLE_KEY", keyResult.getResponseText().trim());
  properties.setProperty("YHILLS_SPREADSHEET_ID", SpreadsheetApp.getActive().getId());
  properties.setProperty("YHILLS_SHEET_GID", "2099039855");
  ensureHeaders_(getSyncSheet_());
  ui.alert("Settings saved privately in Apps Script. Run Install sync triggers, then Sync every sheet row now.");
}

function installTriggers() {
  const spreadsheet = SpreadsheetApp.getActive();
  const managed = new Set(["onSheetEdit", "onSheetFormSubmit", "scheduledSync"]);
  ScriptApp.getProjectTriggers().filter(trigger => managed.has(trigger.getHandlerFunction())).forEach(trigger => ScriptApp.deleteTrigger(trigger));
  ScriptApp.newTrigger("onSheetEdit").forSpreadsheet(spreadsheet).onEdit().create();
  ScriptApp.newTrigger("onSheetFormSubmit").forSpreadsheet(spreadsheet).onFormSubmit().create();
  ScriptApp.newTrigger("scheduledSync").timeBased().everyMinutes(5).create();
  SpreadsheetApp.getUi().alert("Triggers installed. Sheet edits sync to the CRM immediately; CRM changes appear in the Sheet on the five-minute scan.");
}

function onSheetEdit(event) {
  if (!event || !event.range || event.range.getRow() === 1) return;
  const sheet = event.range.getSheet();
  if (sheet.getSheetId() !== Number(PropertiesService.getScriptProperties().getProperty("YHILLS_SHEET_GID"))) return;
  const header = ensureHeaders_(sheet);
  const first = Math.max(2, event.range.getRow());
  const rows = [];
  for (let rowNumber = first; rowNumber <= event.range.getLastRow(); rowNumber++) {
    const values = ensureRowIdentity_(sheet, header, rowNumber);
    if (String(values[findHeader_(header, ["name", "student name", "full name"])] || "").trim()) rows.push(rowObject_(header, values));
  }
  if (rows.length) upsertSheetRows_(rows);
}

function onSheetFormSubmit(event) {
  if (!event || !event.range) return;
  const sheet = event.range.getSheet();
  if (sheet.getSheetId() !== Number(PropertiesService.getScriptProperties().getProperty("YHILLS_SHEET_GID"))) return;
  const header = ensureHeaders_(sheet);
  const values = ensureRowIdentity_(sheet, header, event.range.getRow());
  if (String(values[findHeader_(header, ["name", "student name", "full name"])] || "").trim()) upsertSheetRows_([rowObject_(header, values)]);
}

function syncAllRows() {
  const sheet = getSyncSheet_();
  const header = ensureHeaders_(sheet);
  const lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    const range = sheet.getRange(2, 1, lastRow - 1, header.length);
    const values = range.getValues();
    const rows = values.map((row, index) => {
      if (!String(row[crmIdIndex_(header)] || "").trim()) row[crmIdIndex_(header)] = Utilities.getUuid();
      if (!row[uploadedAtIndex_(header)]) row[uploadedAtIndex_(header)] = new Date();
      values[index] = row;
      return rowObject_(header, row);
    }).filter(row => String(row.Name || row["Student Name"] || "").trim());
    range.setValues(values);
    if (rows.length) upsertSheetRows_(rows);
  }
  syncCrmToSheet_();
}

function scheduledSync() {
  syncCrmToSheet_();
}

function upsertSheetRows_(rows) {
  const settings = settings_();
  const sheet = getSyncSheet_();
  const header = ensureHeaders_(sheet);
  const leads = rows.map(row => sheetRowToLead_(row, header, settings.ownerId)).filter(lead => lead.name);
  if (!leads.length) return;
  const existing = supabaseRequest_("leads?select=id,phone,email,created_at,uploaded_at&owner_id=eq." + encodeURIComponent(settings.ownerId), "get");
  const byId = new Map(existing.map(lead => [String(lead.id), lead]));
  const byPhone = new Map(existing.filter(lead => lead.phone).map(lead => [normalizePhone_(lead.phone), lead]));
  const byEmail = new Map(existing.filter(lead => lead.email).map(lead => [String(lead.email).toLowerCase(), lead]));
  const payload = leads.map(lead => {
    const match = byId.get(lead.id) || (lead.phone && byPhone.get(normalizePhone_(lead.phone))) || (lead.email && byEmail.get(lead.email.toLowerCase()));
    return {
      ...lead,
      id: match ? match.id : lead.id,
      created_at: match ? match.created_at : lead.created_at,
      uploaded_at: match?.uploaded_at || lead.uploaded_at,
      owner_id: settings.ownerId,
      updated_at: new Date().toISOString(),
    };
  });
  for (let start = 0; start < payload.length; start += 100) {
    supabaseRequest_("leads?on_conflict=id", "post", payload.slice(start, start + 100), "resolution=merge-duplicates,return=minimal");
  }
  const noteRows = leads.map((lead, index) => ({ leadId: payload[index].id, text: String(lead.extra["Follow-up Notes"] || lead.extra["Notes"] || "").trim() })).filter(item => item.text);
  if (noteRows.length) {
    const ids = [...new Set(noteRows.map(item => item.leadId))];
    const existingNotes = supabaseRequest_("interactions?select=lead_id,text&owner_id=eq." + encodeURIComponent(settings.ownerId) + "&lead_id=in.(" + ids.map(encodeURIComponent).join(",") + ")", "get");
    const knownNotes = new Set(existingNotes.map(item => String(item.lead_id) + "|" + String(item.text)));
    const newNotes = noteRows.filter(item => !knownNotes.has(item.leadId + "|" + item.text)).map(item => ({ owner_id: settings.ownerId, lead_id: item.leadId, kind: "note", text: item.text }));
    if (newNotes.length) supabaseRequest_("interactions", "post", newNotes, "return=minimal");
  }
  const sheetRows = sheet.getDataRange().getValues();
  const idIndex = crmIdIndex_(header) + 1;
  const rowByPhone = new Map(), rowByEmail = new Map();
  const phoneIndex = findHeader_(header, CRM_COLUMN_ALIASES["Contact Number"]);
  const emailIndex = findHeader_(header, CRM_COLUMN_ALIASES.Email);
  for (let i = 1; i < sheetRows.length; i++) {
    if (sheetRows[i][phoneIndex]) rowByPhone.set(normalizePhone_(sheetRows[i][phoneIndex]), i + 1);
    if (sheetRows[i][emailIndex]) rowByEmail.set(String(sheetRows[i][emailIndex]).toLowerCase(), i + 1);
  }
  payload.forEach(lead => {
    const rowNumber = findRowByLead_(sheetRows, idIndex - 1, lead.id) || rowByPhone.get(normalizePhone_(lead.phone)) || rowByEmail.get(String(lead.email).toLowerCase());
    if (rowNumber) sheet.getRange(rowNumber, idIndex).setValue(lead.id);
  });
}

function syncCrmToSheet_() {
  const settings = settings_();
  const sheet = getSyncSheet_();
  const header = ensureHeaders_(sheet);
  const leads = supabaseRequest_("leads?select=*&owner_id=eq." + encodeURIComponent(settings.ownerId) + "&order=updated_at.asc", "get");
  const interactions = supabaseRequest_("interactions?select=*&owner_id=eq." + encodeURIComponent(settings.ownerId) + "&order=created_at.asc", "get");
  const notesByLead = new Map();
  interactions.filter(item => item.kind === "note").forEach(item => {
    const notes = notesByLead.get(item.lead_id) || [];
    notes.push(item.text);
    notesByLead.set(item.lead_id, notes);
  });
  leads.forEach(lead => {
    const notes = notesByLead.get(lead.id) || [];
    const sheetLead = { ...lead, interactions: notes.map(text => ({ kind: "note", text })) };
    writeLeadToSheet_(sheet, header, sheetLead);
  });
  const deleted = supabaseRequest_("crm_sync_deletions?select=id,lead_id&owner_id=eq." + encodeURIComponent(settings.ownerId) + "&order=id.asc&limit=1000", "get");
  deleted.forEach(item => deleteCrmLead_(String(item.lead_id)));
  if (deleted.length) supabaseRequest_("crm_sync_deletions?id=in.(" + deleted.map(item => item.id).join(",") + ")", "delete");
}

function writeLeadToSheet_(sheet, header, lead) {
  const values = sheet.getDataRange().getValues();
  const idIndex = crmIdIndex_(header);
  let rowNumber = findRowByLead_(values, idIndex, lead.id);
  if (!rowNumber) rowNumber = findMatchingRow_(values, header, lead);
  const row = leadToSheetRow_(lead, header);
  if (rowNumber) {
    const existing = values[rowNumber - 1];
    const known = new Set(Object.values(CRM_COLUMN_ALIASES).flat().map(normalize_));
    header.forEach((title, index) => {
      if (!known.has(normalize_(title)) && !Object.prototype.hasOwnProperty.call(lead.extra || {}, title)) row[index] = existing[index];
    });
  }
  if (rowNumber) sheet.getRange(rowNumber, 1, 1, header.length).setValues([row]);
  else sheet.appendRow(row);
}

function leadToSheetRow_(lead, header) {
  const fields = {
    "Time & Date": lead.created_at || "", Name: lead.name || "", Email: lead.email || "", "Contact Number": lead.phone || "",
    "College Name": lead.college || "", Class: lead.academic_year || "", Year: lead.academic_year || "", "Degree / Branch": lead.degree || "",
    Course: lead.course || "", "Starting Batch": lead.starting_batch || "", "Company Collaboration": lead.company_collaboration || "",
    Status: lead.status || "New Lead", "Follow-up Notes": (lead.interactions || []).map(item => item.text).join(" | "),
    "Last Follow-up Date": lead.last_follow_up || "", "Next Follow-up Date": lead.next_follow_up || "",
    "CRM Lead ID": lead.id || "", "Uploaded At": lead.uploaded_at || lead.created_at || "",
  };
  return header.map(title => {
    const canonical = Object.keys(CRM_COLUMN_ALIASES).find(key => normalize_(key) === normalize_(title) || CRM_COLUMN_ALIASES[key].some(alias => normalize_(alias) === normalize_(title)));
    return canonical ? fields[canonical] ?? "" : (lead.extra || {})[title] ?? "";
  });
}

function sheetRowToLead_(row, header, ownerId) {
  const source = {};
  header.forEach((key, index) => source[key] = row[key] ?? "");
  const value = aliases => {
    const index = findHeader_(header, aliases);
    return index >= 0 ? String(row[header[index]] ?? "").trim() : "";
  };
  const email = value(CRM_COLUMN_ALIASES.Email).toLowerCase();
  const phone = value(CRM_COLUMN_ALIASES["Contact Number"]);
  const id = value(CRM_COLUMN_ALIASES["CRM Lead ID"]);
  const known = new Set(Object.values(CRM_COLUMN_ALIASES).flat().map(normalize_));
  const extra = {};
  header.forEach((key, index) => { if (!known.has(normalize_(key)) && key) extra[key] = row[key]; });
  const created = value(CRM_COLUMN_ALIASES["Time & Date"]);
  const uploaded = value(CRM_COLUMN_ALIASES["Uploaded At"]);
  const sheetNotes = value(CRM_COLUMN_ALIASES["Follow-up Notes"]);
  if (sheetNotes) extra["Follow-up Notes"] = sheetNotes;
  return {
    id: id || Utilities.getUuid(), owner_id: ownerId, name: value(CRM_COLUMN_ALIASES.Name), email, phone,
    college: value(CRM_COLUMN_ALIASES["College Name"]), academic_year: value(CRM_COLUMN_ALIASES.Year) || value(CRM_COLUMN_ALIASES.Class),
    degree: value(CRM_COLUMN_ALIASES["Degree / Branch"]), course: value(CRM_COLUMN_ALIASES.Course),
    starting_batch: value(CRM_COLUMN_ALIASES["Starting Batch"]), company_collaboration: value(CRM_COLUMN_ALIASES["Company Collaboration"]),
    status: value(CRM_COLUMN_ALIASES.Status) || "New Lead", last_follow_up: value(CRM_COLUMN_ALIASES["Last Follow-up Date"]) || null,
    next_follow_up: value(CRM_COLUMN_ALIASES["Next Follow-up Date"]) || null, created_at: created && !isNaN(Date.parse(created)) ? new Date(created).toISOString() : new Date().toISOString(),
    uploaded_at: uploaded && !isNaN(Date.parse(uploaded)) ? new Date(uploaded).toISOString() : new Date().toISOString(), extra,
  };
}

function supabaseRequest_(path, method, body, prefer) {
  const settings = settings_();
  const headers = { apikey: settings.key, Authorization: "Bearer " + settings.key, "Content-Type": "application/json" };
  if (prefer) headers.Prefer = prefer;
  const response = UrlFetchApp.fetch(settings.url + "/rest/v1/" + path, {
    method: method, headers: headers, payload: body === undefined ? undefined : JSON.stringify(body), muteHttpExceptions: true,
  });
  const code = response.getResponseCode();
  if (code < 200 || code >= 300) throw new Error("Supabase " + method.toUpperCase() + " failed (" + code + "): " + response.getContentText().slice(0, 400));
  const content = response.getContentText();
  return content ? JSON.parse(content) : [];
}

function settings_() {
  const props = PropertiesService.getScriptProperties();
  const settings = { url: (props.getProperty("YHILLS_SUPABASE_URL") || "").replace(/\/$/, ""), ownerId: props.getProperty("YHILLS_OWNER_ID") || "", key: props.getProperty("YHILLS_SERVICE_ROLE_KEY") || "" };
  if (!settings.url || !settings.ownerId || !settings.key) throw new Error("Run YHills CRM → Set up sync first.");
  return settings;
}
function getSyncSheet_() {
  const props = PropertiesService.getScriptProperties();
  const spreadsheet = SpreadsheetApp.openById(props.getProperty("YHILLS_SPREADSHEET_ID") || SpreadsheetApp.getActive().getId());
  const gid = Number(props.getProperty("YHILLS_SHEET_GID") || 2099039855);
  const sheet = spreadsheet.getSheets().find(candidate => candidate.getSheetId() === gid);
  if (!sheet) throw new Error("Could not find configured worksheet tab ID " + gid + ".");
  return sheet;
}
function ensureHeaders_(sheet) {
  let width = Math.max(sheet.getLastColumn(), 1);
  let header = sheet.getRange(1, 1, 1, width).getDisplayValues()[0].map(value => String(value).trim());
  while (header.length && !header[header.length - 1]) header.pop();
  if (!header.some(Boolean)) header = CRM_COLUMNS.slice();
  CRM_COLUMNS.forEach(column => { if (!(CRM_COLUMN_ALIASES[column] || [column]).some(alias => header.some(value => normalize_(value) === normalize_(alias)))) header.push(column); });
  sheet.getRange(1, 1, 1, header.length).setValues([header]);
  return header;
}
function ensureRowIdentity_(sheet, header, rowNumber) {
  const values = sheet.getRange(rowNumber, 1, 1, header.length).getValues()[0];
  if (!String(values[crmIdIndex_(header)] || "").trim()) values[crmIdIndex_(header)] = Utilities.getUuid();
  if (!values[uploadedAtIndex_(header)]) values[uploadedAtIndex_(header)] = new Date();
  sheet.getRange(rowNumber, 1, 1, header.length).setValues([values]);
  return values;
}
function rowObject_(header, values) { return header.reduce((result, key, index) => { result[key] = values[index] instanceof Date ? values[index].toISOString() : values[index]; return result; }, {}); }
function findMatchingRow_(values, header, lead) {
  const phoneIndex = findHeader_(header, CRM_COLUMN_ALIASES["Contact Number"]), emailIndex = findHeader_(header, CRM_COLUMN_ALIASES.Email);
  const phone = normalizePhone_(lead.phone), email = String(lead.email || "").trim().toLowerCase();
  if (!phone && !email) return 0;
  for (let i = 1; i < values.length; i++) if ((phone && phoneIndex >= 0 && normalizePhone_(values[i][phoneIndex]) === phone) || (email && emailIndex >= 0 && String(values[i][emailIndex] || "").trim().toLowerCase() === email)) return i + 1;
  return 0;
}
function findRowByLead_(values, idIndex, id) { for (let i = 1; i < values.length; i++) if (String(values[i][idIndex]) === String(id)) return i + 1; return 0; }
function deleteCrmLead_(leadId) {
  const sheet = getSyncSheet_(), header = ensureHeaders_(sheet), values = sheet.getDataRange().getValues();
  const row = findRowByLead_(values, crmIdIndex_(header), leadId);
  if (row) sheet.deleteRow(row);
}
function findHeader_(header, aliases) { return header.findIndex(value => aliases.some(alias => normalize_(value) === normalize_(alias))); }
function crmIdIndex_(header) { return findHeader_(header, CRM_COLUMN_ALIASES["CRM Lead ID"]); }
function uploadedAtIndex_(header) { return findHeader_(header, CRM_COLUMN_ALIASES["Uploaded At"]); }
function normalize_(value) { return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }
function normalizePhone_(value) { return String(value || "").replace(/\D/g, ""); }
