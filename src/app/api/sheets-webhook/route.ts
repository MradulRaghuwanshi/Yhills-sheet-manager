import { createClient } from "@supabase/supabase-js";
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { mapRowToLead } from "@/lib/crm";

export const runtime = "nodejs";

function sameSecret(received: unknown, expected: string) {
  if (typeof received !== "string") return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function POST(request: Request) {
  const secret = process.env.GOOGLE_SHEETS_SYNC_SECRET;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const ownerId = process.env.GOOGLE_SHEETS_OWNER_ID;
  if (!secret || !url || !serviceKey || !ownerId) {
    return NextResponse.json({ error: "Google Sheets webhook is not configured on the CRM server" }, { status: 503 });
  }

  let body: { secret?: string; action?: string; rows?: Record<string, unknown>[]; leadId?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body" }, { status: 400 }); }
  if (!sameSecret(body.secret, secret)) return NextResponse.json({ error: "Invalid sync secret" }, { status: 401 });

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  if (body.action === "delete") {
    if (!body.leadId || !isUuid(body.leadId)) return NextResponse.json({ error: "A valid lead ID is required" }, { status: 400 });
    const { error } = await admin.from("leads").delete().eq("id", body.leadId).eq("owner_id", ownerId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.action !== "upsert" || !Array.isArray(body.rows) || body.rows.length === 0 || body.rows.length > 200) {
    return NextResponse.json({ error: "Provide 1 to 200 rows and a valid upsert action" }, { status: 400 });
  }

  const existingLeads: Array<{ id: string; phone: string; email: string; uploaded_at: string | null; created_at: string }> = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await admin.from("leads").select("id, phone, email, uploaded_at, created_at").eq("owner_id", ownerId).range(offset, offset + 999);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    existingLeads.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  const byId = new Map(existingLeads.map(lead => [String(lead.id), lead]));
  const byPhone = new Map(existingLeads.filter(lead => lead.phone).map(lead => [normalizePhone(lead.phone), lead]));
  const byEmail = new Map(existingLeads.filter(lead => lead.email).map(lead => [String(lead.email).toLowerCase(), lead]));
  const records = [];
  const idMappings: Array<{ sourceId: string; leadId: string }> = [];
  const noteCandidates: Array<{ lead_id: string; text: string }> = [];
  let skipped = 0;

  for (const row of body.rows) {
    const idValue = String(Object.entries(row).find(([key]) => key.toLowerCase().replace(/[^a-z0-9]/g, "") === "crmleadid")?.[1] ?? "").trim();
    const lead = mapRowToLead(row);
    if (!lead.name.trim()) { skipped++; continue; }
    const existing = (isUuid(idValue) ? byId.get(idValue) : undefined)
      ?? (lead.phone ? byPhone.get(normalizePhone(lead.phone)) : undefined)
      ?? (lead.email ? byEmail.get(lead.email.toLowerCase()) : undefined);
    const uploadedCell = Object.entries(row).find(([key]) => ["uploadedat", "crmuploadedat"].includes(key.toLowerCase().replace(/[^a-z0-9]/g, "")))?.[1];
    const parsedUpload = uploadedCell ? new Date(String(uploadedCell)) : null;
    const record = {
      id: existing?.id ?? (isUuid(idValue) ? idValue : crypto.randomUUID()), owner_id: ownerId, name: lead.name,
      email: lead.email, phone: lead.phone, college: lead.college, academic_year: lead.academicYear,
      degree: lead.degree, course: lead.course, starting_batch: lead.startingBatch,
      company_collaboration: lead.companyCollaboration, status: lead.status, last_follow_up: lead.lastFollowUp || null,
      next_follow_up: lead.nextFollowUp || null, created_at: existing?.created_at ?? lead.createdAt,
      uploaded_at: existing?.uploaded_at ?? (parsedUpload && !Number.isNaN(parsedUpload.getTime()) ? parsedUpload.toISOString() : new Date().toISOString()),
      updated_at: new Date().toISOString(), extra: lead.extra,
    };
    records.push(record);
    idMappings.push({ sourceId: idValue, leadId: record.id });
    byId.set(record.id, record);
    if (record.phone) byPhone.set(normalizePhone(record.phone), record);
    if (record.email) byEmail.set(record.email.toLowerCase(), record);
    const noteText = Object.entries(row).find(([key]) => key.toLowerCase().replace(/[^a-z0-9]/g, "").includes("followupnotes"))?.[1];
    if (noteText && String(noteText).trim()) noteCandidates.push({ lead_id: record.id, text: String(noteText).trim() });
  }

  if (records.length) {
    const { error } = await admin.from("leads").upsert(records, { onConflict: "id" });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (noteCandidates.length) {
    const leadIds = [...new Set(noteCandidates.map(note => note.lead_id))];
    const { data: savedNotes } = await admin.from("interactions").select("lead_id, text").in("lead_id", leadIds);
    const noteKeys = new Set((savedNotes ?? []).map(note => `${note.lead_id}:${note.text}`));
    const newNotes = noteCandidates.filter(note => !noteKeys.has(`${note.lead_id}:${note.text}`)).map(note => ({ ...note, owner_id: ownerId, kind: "note" }));
    if (newNotes.length) await admin.from("interactions").insert(newNotes);
  }
  return NextResponse.json({ ok: true, synced: records.length, skipped, idMappings });
}

function normalizePhone(value: string) { return value.replace(/\D/g, ""); }
