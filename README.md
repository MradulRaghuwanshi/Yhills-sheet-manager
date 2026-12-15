# YHills Student Lead CRM

Responsive lead-management workspace for importing student records, managing pipeline statuses, recording conversations and scheduling follow-ups.

## Deploy from GitHub

The repository can be connected to Vercel for hosting: import `MradulRaghuwanshi/Yhills-sheet-manager` in Vercel, select the `main` branch, and deploy as a Next.js app. Add the Supabase and Google Sheets environment variables from `.env.example` in Vercel Project Settings before redeploying. Never commit `.env.local`, a Supabase service-role key, or the Google sync secret. After deployment, follow [GOOGLE_SHEETS_SYNC.md](GOOGLE_SHEETS_SYNC.md) and enter the final public HTTPS URL in Apps Script setup.

## Run locally

Install dependencies with `npm install`, copy `.env.example` to `.env.local`, configure the Supabase keys, then use `npm run dev`. Without Supabase credentials the app opens in preview mode with sample data; preview changes are in-memory and are not persistent.

## Supabase setup

1. Create a Supabase project and enable email/password authentication.
2. Copy the project URL and anon/public key into `.env.local` as `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
3. Run [`supabase/schema.sql`](supabase/schema.sql) in the Supabase SQL editor.
4. Restart the Next.js development server. Create an account or sign in from the workspace prompt.

If you already applied the earlier CRM schema, run [`supabase/migrations/20261215_enable_crm_realtime.sql`](supabase/migrations/20261215_enable_crm_realtime.sql) in the SQL editor to add the upload timestamp column and enable live updates.

RLS policies scope lead and interaction rows to the authenticated owner. Keep service-role keys out of browser configuration. `schema.sql` includes indexes and deduplication constraints for owner-scoped email and phone values.

## Google Sheets two-way sync

The Apps Script integration and hosted-server setup are documented in [GOOGLE_SHEETS_SYNC.md](GOOGLE_SHEETS_SYNC.md). The Google Sheet link requires your Google login, so the script must be installed by an authorized sheet editor. Localhost is not reachable by Google Apps Script; use the hosted HTTPS CRM URL.

## CRM features

- Student cards and table view, search, filters, sorting, dashboard metrics and follow-up lists.
- Excel `.xlsx`, `.xls`, and `.csv` preview/import with automatic field mapping, duplicate checks, skipped-row reporting and unmatched column preservation.
- Import time is saved per lead and displayed on cards and profiles; the original spreadsheet date remains separate and can be exported too.
- Excel export of the currently filtered leads, including original extra fields and interaction history.
- Lead create/edit/delete, bulk status updates and deletion, phone/WhatsApp/email links, status timeline, notes and follow-up dates.
- Supabase Auth and Postgres persistence when configured.

## Import column mapping

Common headings are recognized (including Name, Email, Contact Number, College Name, Class/Year, Degree/Branch, Course, Starting Batch, Company Collaboration, Status and Follow-up Notes). Unrecognized columns are stored in the lead's `extra` JSON field and shown in its detail view. Import currently uses the first worksheet in a workbook.

## Build

Use `npm run build` for a production build and `npm start` to serve it. Excel data should be reviewed before import. Authentication email confirmation settings are controlled in Supabase.
