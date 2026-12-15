alter table public.leads add column if not exists uploaded_at timestamptz;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'leads') then
      alter publication supabase_realtime add table public.leads;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'interactions') then
      alter publication supabase_realtime add table public.interactions;
    end if;
  end if;
end $$;
