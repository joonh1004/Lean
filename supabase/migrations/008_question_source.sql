begin;

-- Leave source metadata NULL on existing rows and retain the stars-only UPDATE grant.
alter table public.lean_questions
  add column textbook text check (char_length(textbook) <= 100),
  add column book_theme text check (char_length(book_theme) <= 40),
  add column book_step text check (char_length(book_step) <= 24),
  add column problem_number text check (char_length(problem_number) <= 24);

commit;
