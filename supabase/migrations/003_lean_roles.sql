begin;
alter table public.lean_sync_workspace
  add column role text not null default 'user'
  check (role in ('admin','user'));
-- Only the database operator can change roles. Sync RPCs only update snapshots.
revoke insert, update, delete on public.lean_sync_workspace from public, anon, authenticated;
revoke update (role) on public.lean_sync_workspace from public, anon, authenticated;
commit;
