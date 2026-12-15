# YHills Student Lead CRM

Responsive lead-management workspace for importing student records, managing pipeline statuses, recording conversations and scheduling follow-ups.

## Deploy on GitHub Pages

This repository is configured for static GitHub Pages hosting. In GitHub, open **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**. Add the repository Actions variables `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (the Supabase publishable/anon key is intended for browser use), then push to `main` or run **Deploy CRM to GitHub Pages** from **Actions**. The first successful workflow publishes the site at `https://mradulraghuwanshi.github.io/Yhills-sheet-manager/`.

GitHub Pages does not run Next.js API routes or server code. This app exports static files; its browser connects directly to Supabase under owner-scoped RLS. Google Sheets sync uses the bound Apps Script to connect to Supabase, described in [GOOGLE_SHEETS_SYNC.md](GOOGLE_SHEETS_SYNC.md). Never add a Supabase service-role key to GitHub Actions variables, the CRM, or Sheet cells; it belongs only in Apps Script Script Properties.

## Run locally

Install dependencies with `npm install`, copy `.env.example` to `.env.local`, configure the Supabase keys, then use `npm run dev`. Without Supabase credentials the app opens in preview mode with sample data; preview changes are in-memory and are not persistent.

## Supabase setup

1. Create a Supabase project and enable email/password authentication.
2. Copy the project URL and anon/public key into `.env.local` as `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
3. Run [`supabase/schema.sql`](supabase/schema.sql) in the Supabase SQL editor.
4. Restart the Next.js development server. Create an account or sign in from the workspace prompt.

If you already applied the earlier CRM schema, run [`supabase/migrations/20261215_enable_crm_realtime.sql`](supabase/migrations/20261215_enable_crm_realtime.sql) and [`supabase/migrations/20261216_github_pages_sheet_sync.sql`](supabase/migrations/20261216_github_pages_sheet_sync.sql) in the SQL editor. Add the GitHub Pages URL in Supabase **Authentication → URL Configuration** as the Site URL and an allowed redirect URL.

RLS policies scope lead and interaction rows to the authenticated owner. Keep service-role keys out of browser configuration. `schema.sql` includes indexes and deduplication constraints for owner-scoped email and phone values.

## Google Sheets two-way sync

Follow the Apps Script setup in [GOOGLE_SHEETS_SYNC.md](GOOGLE_SHEETS_SYNC.md). Sheet edits appear in the CRM immediately; CRM edits are mirrored to the Sheet on the Apps Script five-minute timer. Supabase Realtime refreshes open CRM sessions when a Sheet update reaches the database.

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

Use `npm run build` to generate the static site in `out/`; use `npm run dev` for local development. Excel data should be reviewed before import. Authentication email confirmation settings are controlled in Supabase.
