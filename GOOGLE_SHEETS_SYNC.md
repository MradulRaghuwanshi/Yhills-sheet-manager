# Two-way Google Sheets sync

The linked spreadsheet could not be read by the assistant because it requires Google sign-in. The integration below is designed to be installed by you while signed in to that sheet. It targets tab ID `2099039855` from the provided link.

## What syncs

- A person adds or edits a row in the Sheet: an installable Apps Script trigger sends it to the CRM and it appears as a lead. Rows with a blank name are skipped.
- CRM leads are created, edited, status-updated, given notes, imported, or deleted: the corresponding Sheet row is updated or removed.
- Phone/email are used to match existing records when no CRM ID is present. The sync adds `CRM Lead ID` and `Uploaded At` columns to make later updates stable and retain the original upload time.
- Sheet edits send immediately. A five-minute scan also catches rows added by form/API integrations that do not fire edit triggers.
- Current row fields include the requested student/course/status columns; unknown columns are preserved in the CRM `extra` data and are not overwritten on Sheet writes.

## 1. Configure the hosted CRM server

Add these environment variables to the hosting provider, then redeploy:

- `NEXT_PUBLIC_SUPABASE_URL`: your Supabase project URL.
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`: Supabase anon/public key.
- `SUPABASE_SERVICE_ROLE_KEY`: server-only Supabase service role key. Never add this to a `NEXT_PUBLIC_` variable or browser code.
- `GOOGLE_SHEETS_OWNER_ID`: the UUID of the Supabase Auth account that owns this CRM data.
- `GOOGLE_APPS_SCRIPT_URL`: the deployed Apps Script web app URL ending in `/exec`.
- `GOOGLE_SHEETS_SYNC_SECRET`: a long, unique random secret shared only by the server and Apps Script.
- `NEXT_PUBLIC_GOOGLE_SHEETS_SYNC_ENABLED=true`: enables CRM-to-Sheets push actions in the UI.

Run the SQL in `supabase/schema.sql` on the same Supabase project. If the CRM database already existed, run `supabase/migrations/20261215_enable_crm_realtime.sql` in the SQL editor; it adds the upload timestamp column and enables live database events for leads and notes. Keep the service role key private; do not send it in chat or put it in the spreadsheet.

## 2. Install the script in the linked Google Sheet

1. Open the sheet, then choose **Extensions → Apps Script**.
2. Replace the editor contents with `google-apps-script/Code.gs`. In **Project Settings**, enable `appsscript.json` manifest if needed, and set its contents to the manifest in `google-apps-script/appsscript.json`.
3. Save. From the Apps Script editor, run `setupSync` once and approve the Google permissions. Enter the hosted CRM URL and exactly the same sync secret configured in the server. It is preconfigured for the linked tab ID; `setupSync` adds the CRM tracking columns.
4. Choose **Deploy → New deployment → Web app**. Set **Execute as** to your account and access to **Anyone** so the hosted CRM can reach the endpoint. The shared secret authorizes requests. Copy the `/exec` URL into `GOOGLE_APPS_SCRIPT_URL` and redeploy the CRM.
5. Run `installTriggers` once from Apps Script and approve permissions. Reload the Sheet; use **YHills CRM → Sync every sheet row now** to import the whole current sheet.
6. Confirm a known row appears in the CRM, then test a harmless status edit in both places.

Treat Apps Script editors and the shared secret as credentials. If the secret is exposed, rotate it in both the hosting environment and Apps Script setup. Google Sheets and the CRM then contain the same student personal data, so limit collaborator access appropriately.

## Sync behavior and limits

- Sheet-to-CRM updates are sent in groups of up to 100. The CRM webhook caps each request at 200 rows.
- Duplicate matching uses CRM Lead ID first, then normalized phone, then case-insensitive email. Check the duplicate in the CRM before intentionally keeping two records with the same contact.
- Deleting in the CRM removes the matching Sheet row. Deleting a Sheet row does not automatically delete the CRM lead (to avoid accidental data loss); delete it from the CRM when you intend to remove both.
- The deployment must be publicly reachable over HTTPS. A development server on `localhost` cannot receive Sheet push events.
