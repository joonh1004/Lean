begin;

-- Use the caller's lean_questions privileges and existing owner/admin policy.
create view public.lean_saved_scan_hashes with (security_invoker = true) as
  select id, owner_id, encode(sha256(convert_to(photo, 'UTF8')), 'hex') as photo_hash
  from public.lean_questions
  where photo is not null and photo <> '';

revoke all on public.lean_saved_scan_hashes from public, anon, authenticated;
grant select on public.lean_saved_scan_hashes to authenticated;

commit;
