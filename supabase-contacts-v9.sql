-- SOSЕDI v9. Run in Supabase SQL Editor AFTER replacing the placeholder.
-- This is a separate table: it does not change existing payment data.
-- Replace exactly one occurrence of REPLACE_ADMIN_USER_UUID with your Auth -> Users UID.

create table if not exists public.sosedi_private_contacts (
  id uuid primary key default gen_random_uuid(),
  plot_id text not null check (length(plot_id) between 1 and 150),
  contact_name text not null default '' check (length(contact_name) <= 100),
  phone text not null check (length(phone) between 7 and 30),
  description text not null default '' check (length(description) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists sosedi_private_contacts_plot_id_idx on public.sosedi_private_contacts(plot_id);
alter table public.sosedi_private_contacts enable row level security;
revoke all on table public.sosedi_private_contacts from anon, public;
grant select, insert, update, delete on public.sosedi_private_contacts to authenticated;
-- Use a single admin policy. The identity check is enforced by Supabase JWT, not the public interface.
drop policy if exists sosedi_private_contacts_admin_only on public.sosedi_private_contacts;
create policy sosedi_private_contacts_admin_only
on public.sosedi_private_contacts
for all to authenticated
using ((select auth.uid()) = 'REPLACE_ADMIN_USER_UUID'::uuid)
with check ((select auth.uid()) = 'REPLACE_ADMIN_USER_UUID'::uuid);
-- Prevent ordinary client roles from bypassing RLS via an existing policy:
-- inspect other policies on this new table if you created it previously.
