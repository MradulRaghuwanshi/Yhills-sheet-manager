-- Allows the bound Apps Script to mirror CRM deletions without exposing a server API.
-- This table intentionally has RLS enabled and no client policies; Apps Script uses
-- a service-role key stored in Script Properties, never in the browser bundle.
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
