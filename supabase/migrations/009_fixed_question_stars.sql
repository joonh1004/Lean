begin;
revoke update (stars) on public.lean_questions from authenticated;
create function public.lean_prevent_star_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.stars is not null and new.stars is distinct from old.stars then
    raise exception 'A confirmed question rating is immutable';
  end if;
  return new;
end;
$$;
create trigger lean_fixed_question_stars before update of stars on public.lean_questions
for each row execute function public.lean_prevent_star_change();
commit;
