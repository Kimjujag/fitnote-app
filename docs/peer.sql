-- 스펙온 '내 위치 확인'. 이름이나 이메일 없이 직무와 숫자만 저장한다. SQL Editor에서 한 번만 실행한다.
create table if not exists public.specon_peers (
  id uuid primary key,
  job text not null check (job in ('마케팅','기획','디자인','개발','영업','경영지원','게임','기타')),
  projects int not null check (projects between 0 and 20),
  certs int not null check (certs between 0 and 20),
  lang boolean not null,
  acts int not null check (acts between 0 and 20),
  updated_at timestamptz not null default now()
);
-- 아무도 표를 직접 읽을 수 없다. 아래 함수가 돌려주는 집계만 볼 수 있다.
alter table public.specon_peers enable row level security;
revoke all on public.specon_peers from anon, authenticated;

create or replace function public.specon_compare(p_id uuid, p_job text, p_projects int, p_certs int, p_lang boolean, p_acts int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare total int; result jsonb;
begin
  insert into public.specon_peers as p (id, job, projects, certs, lang, acts) values (p_id, p_job, p_projects, p_certs, p_lang, p_acts)
  on conflict (id) do update set job = excluded.job, projects = excluded.projects, certs = excluded.certs, lang = excluded.lang, acts = excluded.acts, updated_at = now();
  select count(*) into total from public.specon_peers where job = p_job;
  if total < 10 then return jsonb_build_object('n', total, 'need', 10); end if;
  with s as (
    select id, projects, certs, acts, lang::int as lang, (least(projects, 3) + least(certs, 3) + least(acts, 3)) / 3.0 + lang::int as score
    from public.specon_peers where job = p_job
  ), me as (select score from s where id = p_id
  ), best as (select * from s order by score desc limit ceil(total * 0.2)::int)
  select jsonb_build_object('n', total,
    'top', ceil(100.0 * (count(*) filter (where s.score > me.score) + (count(*) filter (where s.score = me.score) + 1) / 2.0) / total),
    'projects', jsonb_build_object('avg', round(avg(s.projects), 1), 'best', (select round(avg(projects), 1) from best), 'top', ceil(100.0 * (count(*) filter (where s.projects > p_projects) + (count(*) filter (where s.projects = p_projects) + 1) / 2.0) / total)),
    'certs', jsonb_build_object('avg', round(avg(s.certs), 1), 'best', (select round(avg(certs), 1) from best), 'top', ceil(100.0 * (count(*) filter (where s.certs > p_certs) + (count(*) filter (where s.certs = p_certs) + 1) / 2.0) / total)),
    'acts', jsonb_build_object('avg', round(avg(s.acts), 1), 'best', (select round(avg(acts), 1) from best), 'top', ceil(100.0 * (count(*) filter (where s.acts > p_acts) + (count(*) filter (where s.acts = p_acts) + 1) / 2.0) / total)),
    'lang', jsonb_build_object('rate', round(100.0 * avg(s.lang)), 'best', (select round(100.0 * avg(lang)) from best))
  ) into result from s cross join me;
  return result;
end $$;

create or replace function public.specon_compare_delete(p_id uuid)
returns void language sql security definer set search_path = '' as $$ delete from public.specon_peers where id = p_id $$;

revoke execute on function public.specon_compare(uuid, text, int, int, boolean, int), public.specon_compare_delete(uuid) from public;
grant execute on function public.specon_compare(uuid, text, int, int, boolean, int), public.specon_compare_delete(uuid) to anon, authenticated;
