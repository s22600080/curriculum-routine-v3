-- curriculum-app: Row Level Security 정책
--
-- 이 앱은 EXPO_PUBLIC_SUPABASE_ANON_KEY(앱에 포함되는 공개 키)로 직접 DB에 접근하고 익명 로그인을
-- 쓰므로, 데이터 보호는 전적으로 아래 RLS 정책에 달려 있습니다. RLS가 꺼져 있으면 누구나
-- 모든 사용자의 users / user_missions 행을 읽고 바꿀 수 있습니다.
--
-- 적용 방법: Supabase 대시보드 > SQL Editor에 붙여 넣어 실행하세요. 여러 번 실행해도 안전합니다.
-- 적용 전 확인: 대시보드 > Authentication > Policies에서 현재 정책과 겹치는 것이 없는지 보세요.
-- 이 파일은 types/database.types.ts와 앱 코드(hooks/*)가 실제로 하는 읽기·쓰기만 허용하도록 썼습니다.

-- ───────── users: 본인 행만 ─────────
alter table public.users enable row level security;

drop policy if exists users_select_own on public.users;
create policy users_select_own on public.users
  for select to authenticated
  using (id = (select auth.uid()));

drop policy if exists users_insert_own on public.users;
create policy users_insert_own on public.users
  for insert to authenticated
  with check (id = (select auth.uid()));

drop policy if exists users_update_own on public.users;
create policy users_update_own on public.users
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));
-- delete 정책 없음: 앱에서 users 행을 지우지 않습니다. (auth.users 삭제 시 cascade로 정리하려면 FK에 on delete cascade를 거세요.)

-- ───────── user_missions: 본인 행만 (조회·생성·수정·삭제) ─────────
alter table public.user_missions enable row level security;

drop policy if exists user_missions_select_own on public.user_missions;
create policy user_missions_select_own on public.user_missions
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists user_missions_insert_own on public.user_missions;
create policy user_missions_insert_own on public.user_missions
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists user_missions_update_own on public.user_missions;
create policy user_missions_update_own on public.user_missions
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists user_missions_delete_own on public.user_missions;
create policy user_missions_delete_own on public.user_missions
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- ───────── curriculum_templates, activities: 로그인한 사용자는 읽기만 ─────────
alter table public.curriculum_templates enable row level security;
alter table public.activities enable row level security;

drop policy if exists curriculum_templates_read on public.curriculum_templates;
create policy curriculum_templates_read on public.curriculum_templates
  for select to authenticated
  using (true);

drop policy if exists activities_read on public.activities;
create policy activities_read on public.activities
  for select to authenticated
  using (true);
-- insert/update/delete 정책이 없으므로 앱(anon key)에서는 수정할 수 없습니다.
-- 데이터 입력은 대시보드나 service_role 키(서버 전용, 앱에 넣지 말 것)로 하세요.

-- ───────── 인덱스 (정책 조건과 앱 조회에 쓰는 컬럼) ─────────
create index if not exists user_missions_user_id_idx on public.user_missions (user_id);
