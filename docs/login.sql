-- 스펙온 로그인 자료 저장 표. Supabase의 SQL Editor에서 한 번만 실행한다.
create table if not exists public.saves (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null check (length(data::text) < 400000),
  updated_at timestamptz not null default now()
);
-- 로그인한 사람은 자기 줄만 보고 고칠 수 있다.
alter table public.saves enable row level security;
revoke all on public.saves from anon;
grant select, insert, update, delete on public.saves to authenticated;
create policy "own row select" on public.saves for select to authenticated using ((select auth.uid()) = user_id);
create policy "own row insert" on public.saves for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own row update" on public.saves for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own row delete" on public.saves for delete to authenticated using ((select auth.uid()) = user_id);
