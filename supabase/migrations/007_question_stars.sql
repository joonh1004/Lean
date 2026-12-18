begin;

alter table public.lean_questions
  add column stars smallint constraint lean_questions_stars_range
  check (stars between 1 and 5);

-- NULL means unrated. Migration 004 already restricts every operation to
-- the owning admin via own_admin and grants only SELECT and INSERT.
grant update (stars) on public.lean_questions to authenticated;

commit;
