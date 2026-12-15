import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const scriptUrl = process.env.GOOGLE_APPS_SCRIPT_URL;
  const syncSecret = process.env.GOOGLE_SHEETS_SYNC_SECRET;
  const authorization = request.headers.get("authorization");
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];

  if (!url || !anonKey || !scriptUrl || !syncSecret) {
    return NextResponse.json({ error: "Google Sheets sync is not configured on the CRM server" }, { status: 503 });
  }
  if (!token) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  let body: { action?: string; leadId?: string; leadIds?: string[] };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body" }, { status: 400 }); }
  const leadIds = body.leadIds?.length ? body.leadIds : body.leadId ? [body.leadId] : [];
  if ((body.action !== "upsert" && body.action !== "delete") || !leadIds.length || leadIds.length > 200) {
    return NextResponse.json({ error: "A valid action and 1 to 200 lead IDs are required" }, { status: 400 });
  }

  const db = createClient(url, anonKey, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user }, error: authError } = await db.auth.getUser(token);
  if (authError || !user) return NextResponse.json({ error: "Session expired; sign in again" }, { status: 401 });

  const { data: leads, error: leadError } = await db.from("leads").select("*, interactions(*)").in("id", leadIds);
  if (leadError) return NextResponse.json({ error: leadError.message }, { status: 500 });
  const owned = leads ?? [];
  if (owned.length !== leadIds.length || owned.some(lead => lead.owner_id !== user.id)) return NextResponse.json({ error: "One or more leads were not found in your workspace" }, { status: 404 });

  try {
    const response = await fetch(scriptUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-YHills-Sync-Secret": syncSecret },
      body: JSON.stringify({ secret: syncSecret, action: body.action, leadIds, leads: body.action === "upsert" ? owned : undefined }),
      cache: "no-store",
    });
    const result = await response.json().catch(() => ({})) as { ok?: boolean; error?: string };
    if (!response.ok || !result.ok) return NextResponse.json({ error: result.error ?? `Google Apps Script returned ${response.status}` }, { status: 502 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to reach Google Apps Script";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
