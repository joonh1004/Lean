-- Run once on the Lean project AFTER migration 001, before enabling signups.
begin;
lock table public.lean_sync_workspace in access exclusive mode;
do $$
begin
  if (select count(*) from public.lean_sync_workspace) <> 1 then
    raise exception 'Expected the existing single owner. Check the project before continuing.';
  end if;
end $$;

-- The original owner keeps their UUID, snapshots, revision and browser storage.
alter table public.lean_sync_workspace
  add column username text unique,
  add column original_owner boolean not null default false;
update public.lean_sync_workspace set original_owner=true, username='joonh1004';
alter table public.lean_sync_workspace
  drop column singleton,
  alter column username set not null,
  add primary key (owner_id),
  add constraint lean_username_format check (username ~ '^[a-z][a-z0-9_]{3,19}$');
alter table public.lean_sync_workspace enable row level security;
revoke all on public.lean_sync_workspace from public, anon, authenticated;
grant select on public.lean_sync_workspace to authenticated;

-- UUID and handle are derived from Auth, never from writable metadata.
create function public.lean_member_created() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  address text := lower(coalesce(new.email,''));
begin
  if address !~ '^[a-z][a-z0-9_]{3,19}@lean-users[.]invalid$' then
    raise exception 'Use the Lean registration form';
  end if;
  insert into public.lean_sync_workspace(owner_id,username)
  values (new.id,split_part(address,'@',1));
  return new;
end $$;
revoke all on function public.lean_member_created() from public, anon, authenticated;
create trigger lean_create_workspace after insert on auth.users
  for each row execute function public.lean_member_created();
commit;
