-- =====================================================================
-- 예전 커플(v2) 전용 데이터 지우기 — 되돌릴 수 없습니다.
--
-- schema.sql(v3 그룹)을 실행해 커플이 그룹으로 옮겨진 것을 앱에서 확인한 뒤, 한 번만 실행하세요.
-- 지워지는 것: 커플 · 커플 멤버 · 커플 초대 · 직접 추가한 기념일 · 오늘의 질문과 답 · 프로필의 사귄 날짜.
-- 그룹 · 그룹 멤버 · 사진 하트 · 댓글 · 대화는 그대로 남습니다.
--
-- 확인용(실행 전): 옮겨진 그룹과 멤버
--   select g.id, g.name, g.album_name, g.calendar_name, array_agg(m.email) from public.groups g
--   join public.group_members m on m.group_id = g.id group by g.id;
-- =====================================================================

drop table if exists public.couple_answers cascade;
drop table if exists public.daily_questions cascade;
drop table if exists public.couple_anniversaries cascade;
drop table if exists public.couple_invites cascade;
drop table if exists public.couple_members cascade;
drop table if exists public.couples cascade;

alter table public.profiles drop column if exists anniversary;
alter table public.profiles drop column if exists count_first_day;
