export type SheetSyncAction = "upsert" | "delete";

async function postSync(action: SheetSyncAction, leadIds: string | string[]): Promise<{ ok: boolean; message?: string }> {
  const { supabase } = await import("@/lib/supabase");
  if (!supabase) return { ok: false, message: "Supabase is not configured" };
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) return { ok: false, message: "Sign in to sync changes to Google Sheets" };

  const response = await fetch("/api/sheets-sync", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify(Array.isArray(leadIds) ? { action, leadIds } : { action, leadId: leadIds }),
  });
  const result = await response.json().catch(() => ({})) as { error?: string };
  return response.ok ? { ok: true } : { ok: false, message: result.error ?? "Google Sheets sync failed" };
}

export const syncLeadToSheet = (leadIds: string | string[]) => postSync("upsert", leadIds);
export const removeLeadFromSheet = (leadIds: string | string[]) => postSync("delete", leadIds);
