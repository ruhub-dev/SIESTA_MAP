-- Execute in Supabase SQL Editor. Replace the admin UID in BOTH policies below.
-- NEVER put a service_role or secret API key into GitHub Pages.
create table if not exists public.village_state (
  id integer primary key check (id=1),
  state jsonb,
  revision integer not null default 0,
  updated_at timestamptz not null default now()
);
insert into public.village_state(id,state,revision) values (1,null,0) on conflict (id) do nothing;
alter table public.village_state enable row level security;
revoke all on public.village_state from anon, authenticated;
grant select, update on public.village_state to authenticated;
-- Authenticated editor gets read/write access ONLY when UID matches.
create policy "admin can read full village state" on public.village_state
 for select to authenticated using (auth.uid() = 'REPLACE_ADMIN_USER_UUID'::uuid);
create policy "admin can update village state" on public.village_state
 for update to authenticated using (auth.uid() = 'REPLACE_ADMIN_USER_UUID'::uuid)
 with check (auth.uid() = 'REPLACE_ADMIN_USER_UUID'::uuid);
-- View accessible to residents: remove any private notes and audit history.
-- This view uses the SQL owner privileges; base table remains protected by RLS.
create or replace view public.public_village_state as
select v.id,v.revision,
  case when v.state is null then null
  else jsonb_set(v.state - 'history','{plots}',
    coalesce((select jsonb_agg(p - 'note' order by ord)
      from jsonb_array_elements(v.state->'plots') with ordinality as x(p,ord)),'[]'::jsonb))
  end as state
from public.village_state v;
revoke all on public.public_village_state from public;
grant select on public.public_village_state to anon, authenticated;
-- Atomic optimistic concurrency control for saving changes.
create or replace function public.update_village_state(expected_revision integer,new_state jsonb)
returns integer language plpgsql security invoker set search_path=public as $$
declare new_revision integer;
begin
  update public.village_state
     set state=new_state,revision=revision+1,updated_at=now()
   where id=1 and revision=expected_revision
   returning revision into new_revision;
  if new_revision is null then
    raise exception 'concurrent_revision_conflict';
  end if;
  return new_revision;
end;
$$;
revoke all on function public.update_village_state(integer,jsonb) from public,anon;
grant execute on function public.update_village_state(integer,jsonb) to authenticated;
