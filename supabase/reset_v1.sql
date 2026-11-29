-- =====================================================================
-- [한 번만 실행] 이전 커플 스키마(Supabase Auth 로그인 방식) 지우기
--
-- 처음 만든 schema.sql 은 auth.users(Supabase 로그인)에 묶여 있었습니다.
-- 새 방식(Google 토큰을 서버에서 확인)으로 바꾸기 전에 이 파일을 한 번 실행하세요.
-- ※ 커플 테이블의 데이터(프로필 · 초대 · 커플)가 모두 지워집니다.
-- 그다음 schema.sql 을 실행하면 됩니다.
-- =====================================================================

drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user() cascade;

drop function if exists public.get_my_state() cascade;
drop function if exists public.is_nickname_available(text) cascade;
drop function if exists public.set_nickname(text) cascade;
drop function if exists public.set_birthday(date) cascade;
drop function if exists public.set_anniversary(date) cascade;
drop function if exists public.send_invite(text) cascade;
drop function if exists public.respond_invite(uuid, boolean) cascade;
drop function if exists public.cancel_invite(uuid) cascade;
drop function if exists public.leave_couple() cascade;
drop function if exists public._me() cascade;
drop function if exists public._ensure_profile() cascade;
drop function if exists public._my_couple() cascade;

drop table if exists public.couple_invites cascade;
drop table if exists public.couple_members cascade;
drop table if exists public.couples cascade;
drop table if exists public.profiles cascade;
