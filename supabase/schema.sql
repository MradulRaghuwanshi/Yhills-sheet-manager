-- Run this once in the Supabase SQL editor. Enable email/password auth in Authentication settings.
create extension if not exists pgcrypto;

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  email text not null default '',
  phone text not null default '',
  college text not null default '',
  academic_year text not null default '',
  degree text not null default '',
  course text not null default '',
  starting_batch text not null default '',
  company_collaboration text not null default '',
  status text not null default 'New Lead',
  last_follow_up date,
  next_follow_up date,
  created_at timestamptz not null default now(),
  uploaded_at timestamptz,
  updated_at timestamptz not null default now(),
  extra jsonb not null default '{}'::jsonb
);
alter table public.leads add column if not exists uploaded_at timestamptz;
create table if not exists public.crm_sync_deletions (
  id bigint generated always as identity primary key,
  owner_id uuid not null,
  lead_id uuid not null,
  deleted_at timestamptz not null default now()
);
alter table public.crm_sync_deletions enable row level security;
create or replace function public.track_crm_lead_deletion() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.crm_sync_deletions (owner_id, lead_id) values (old.owner_id, old.id);
  return old;
end;
$$;
drop trigger if exists leads_track_crm_deletion on public.leads;
create trigger leads_track_crm_deletion after delete on public.leads
for each row execute function public.track_crm_lead_deletion();
create unique index if not exists leads_owner_email_unique on public.leads(owner_id, lower(email)) where email <> '';
create unique index if not exists leads_owner_phone_unique on public.leads(owner_id, (regexp_replace(phone, '\D', '', 'g'))) where phone <> '';
create index if not exists leads_owner_status_idx on public.leads(owner_id, status);
create index if not exists leads_owner_followup_idx on public.leads(owner_id, next_follow_up);

create table if not exists public.interactions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  lead_id uuid not null references public.leads(id) on delete cascade,
  kind text not null default 'note',
  text text not null,
  created_at timestamptz not null default now()
);
create index if not exists interactions_lead_date_idx on public.interactions(lead_id, created_at desc);

alter table public.leads enable row level security;
alter table public.interactions enable row level security;
drop policy if exists "Owners manage leads" on public.leads;
drop policy if exists "Owners manage interactions" on public.interactions;
create policy "Owners manage leads" on public.leads for all to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "Owners manage interactions" on public.interactions for all to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

-- Realtime lets CRM clients reflect Sheet changes without a manual refresh.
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
