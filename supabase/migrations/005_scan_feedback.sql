begin;

create table public.lean_scan_feedback (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  extraction_id uuid not null,
  types text[] not null,
  created_at timestamptz not null default now(),
  primary key (owner_id, extraction_id),
  -- [] means confirmed accurate. Count distinct allowed kinds to reject
  -- unknown values, NULL elements and duplicate votes in the same extraction.
  constraint valid_scan_types check (
    cardinality(types) <= 5 and coalesce(array_ndims(types), 1) = 1
    and cardinality(types) =
      (types @> array['omission'])::int +
      (types @> array['addition'])::int +
      (types @> array['recognition'])::int +
      (types @> array['order'])::int +
      (types @> array['layout'])::int
  )
);

alter table public.lean_scan_feedback enable row level security;
create policy own_admin on public.lean_scan_feedback for all to authenticated using (
  owner_id = (select auth.uid()) and exists (
    select 1 from public.lean_sync_workspace w
    where w.owner_id = (select auth.uid()) and w.role = 'admin'
  )
);

-- PostgREST merge-duplicates includes the supplied keys in SET. Accept
-- self-assignments, but never let an update move an existing vote.
create function public.lean_scan_keep_keys() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.owner_id, new.extraction_id) is distinct from (old.owner_id, old.extraction_id) then
    raise exception 'Scan feedback keys are immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.lean_scan_keep_keys() from public, anon, authenticated;
create trigger keep_scan_keys before update on public.lean_scan_feedback
  for each row execute function public.lean_scan_keep_keys();

revoke all on public.lean_scan_feedback from public, anon, authenticated;
grant select, delete, insert(owner_id, extraction_id, types),
  update(owner_id, extraction_id, types) on public.lean_scan_feedback to authenticated;

create view public.lean_scan_counts with (security_invoker = true) as
  select f.owner_id, t.kind, count(*) as hits
  from public.lean_scan_feedback f
  cross join lateral unnest(f.types) as t(kind)
  group by f.owner_id, t.kind;
revoke all on public.lean_scan_counts from public, anon, authenticated;
grant select on public.lean_scan_counts to authenticated;

commit;
