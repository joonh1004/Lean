create table public.lean_questions (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references auth.users on delete cascade,
 created_at timestamptz not null default now(),
 subject text not null check(length(subject) between 1 and 60),
 topic text not null check(length(topic) between 1 and 100),
 prompt text not null check(length(prompt) between 1 and 6000),
 purpose text not null check(length(purpose)<=500),
 answer text not null check(length(answer)<=1500),
 photo text check(length(photo)<=550000),
 unique(owner_id,id)
);
create table public.lean_attempts (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid(),
 question_id uuid not null,
 created_at timestamptz not null default now(),
 correct boolean not null,
 response text not null check(length(response)<=2000),
 feedback text not null check(length(feedback)<=3000),
 foreign key(owner_id,question_id) references public.lean_questions(owner_id,id) on delete cascade
);
create index lean_attempts_history on public.lean_attempts(owner_id,created_at desc);
alter table public.lean_questions enable row level security;
revoke all on public.lean_questions from public,anon,authenticated;
grant select,insert on public.lean_questions to authenticated;
create policy own_admin on public.lean_questions for all to authenticated using
(owner_id=(select auth.uid()) and exists(select 1 from public.lean_sync_workspace w where w.owner_id=(select auth.uid()) and w.role='admin'));
alter table public.lean_attempts enable row level security;
revoke all on public.lean_attempts from public,anon,authenticated;
grant select,insert on public.lean_attempts to authenticated;
create policy own_admin on public.lean_attempts for all to authenticated using
(owner_id=(select auth.uid()) and exists(select 1 from public.lean_sync_workspace w where w.owner_id=(select auth.uid()) and w.role='admin'));
