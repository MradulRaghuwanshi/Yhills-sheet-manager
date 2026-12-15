# YHills CRM project notes

- Stack: Next.js App Router, TypeScript, React, Tailwind CSS v4, Supabase, SheetJS, Recharts and lucide-react.
- `src/lib/crm.ts` defines lead/status types and Excel mapping. `src/app/page.tsx` contains CRM workflows; `src/app/globals.css` contains UI styles.
- Database/RLS setup is in `supabase/schema.sql`. Browser auth uses only the Supabase anon key; never put service-role credentials in client code.
- When Supabase is not configured, the dashboard is a non-persistent preview using demo records. Do not represent preview data as durable storage.
- Excel upload uses first worksheet and stores unmatched source columns in `extra`.
