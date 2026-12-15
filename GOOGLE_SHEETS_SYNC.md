# Google Sheets ↔ CRM sync on GitHub Pages

GitHub Pages serves static files only; it cannot run Next.js API routes or protect server credentials. This integration therefore uses the authorized Google Apps Script as the private sync worker between the Sheet and Supabase. It does not expose a service-role key in the browser or a Sheet cell.

## Sync behavior

- A person edits or submits a row in the Sheet: an installable Apps Script trigger writes it to Supabase, normally within seconds. The five-minute timer mirrors CRM changes back to the Sheet.
- CRM changes save directly to Supabase from the browser using the public anon key and owner-scoped RLS. The Apps Script timer mirrors edits, notes, imports, and deletions into the Sheet within about five minutes. Open CRM sessions receive Sheet-originated updates through Supabase Realtime.
- The first full sync uses the `CRM Lead ID` column, then normalized phone/email to match records. The script adds `CRM Lead ID` and `Uploaded At` columns. Other Sheet columns are retained in each lead's `extra` JSON when imported.
- Deleting a row in the Sheet does not delete a CRM lead (avoids accidental loss). Deleting a CRM lead removes its matching Sheet row on the next timer run.

This is near-real-time, not instantaneous both ways: Apps Script's five-minute trigger is the CRM-to-Sheet delivery interval. Google quotas and trigger failures can delay delivery; check Apps Script **Executions** if a sync is delayed.

## 1. Configure GitHub Pages and Supabase

1. In GitHub repository **Settings → Pages**, select **GitHub Actions** as the source.
2. In repository **Settings → Secrets and variables → Actions → Variables**, add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. These public values are embedded into the frontend build; never add a service-role key here.
3. Run the SQL in `supabase/schema.sql` in the Supabase SQL editor for a new project. For an existing CRM project, run `supabase/migrations/20261216_github_pages_sheet_sync.sql`; also run `supabase/migrations/20261215_enable_crm_realtime.sql` if upload-time/Realtime setup has not already been applied.
4. In Supabase **Authentication → URL Configuration**, set the Site URL to `https://mradulraghuwanshi.github.io/Yhills-sheet-manager/` and add that same URL to allowed redirect URLs.
5. Push to `main` or run **Deploy CRM to GitHub Pages** from the repository's **Actions** tab. Wait for the workflow to finish, then open the Pages URL. Create/sign into the Supabase user that should own the leads. The initial lead import from Google Sheets happens in the next section's **Sync every sheet row now** step.

## 2. Install the authorized Apps Script

Only an editor of the private Google Sheet should perform these steps. The provided spreadsheet tab ID is `2099039855`.

1. Open the Sheet, choose **Extensions → Apps Script**, and replace the editor contents with `google-apps-script/Code.gs`.
2. Save, select `setupSync` in the function menu, and run it. Approve the Google Sheets and external-request permissions.
3. Enter the Supabase project URL (from Project Settings → API), the UUID of the Supabase Auth account that owns CRM leads, and the project's service-role key. The key is stored in this Apps Script project's **Script Properties** and is used only by the script. Restrict Apps Script editor access to trusted administrators; never paste this key into a chat, a GitHub variable, frontend configuration, spreadsheet cell, or source file.
4. Run `installTriggers` once and approve permissions. Then use **YHills CRM → Sync every sheet row now** to import existing Sheet data and perform the initial mirror.
5. Verify a known record in both places. Change a harmless status in the Sheet and confirm the CRM updates. Change a CRM lead and confirm the Sheet reflects it within five minutes.

If the Supabase service-role key was ever exposed, rotate it in Supabase and rerun `setupSync` with the new key. The owner UUID and service key can be found in Supabase dashboard areas; do not share screenshots containing credentials.

## Important access and data notes

- Supabase RLS restricts browser access to the signed-in owner. The service-role key bypasses RLS, so it is held only in Apps Script Script Properties, and the script filters every sync by the configured owner UUID.
- All collaborators who can edit the Apps Script project can access its code and may be able to change its behavior. Grant script editor access sparingly.
- Google Sheets and Supabase both contain student personal information. Limit access and retention to authorized staff and comply with your organization's privacy requirements.
- If a CRM deletion does not remove a Sheet row, confirm the migration created `crm_sync_deletions`, then inspect Apps Script **Executions** for errors. The service key needs normal project access; do not expose it to diagnose a failure.
