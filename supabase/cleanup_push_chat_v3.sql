-- =====================================================================
-- 예전 푸시 알림 · 그룹 대화(v3, 안드로이드 앱) 데이터 지우기 — 되돌릴 수 없습니다.
--
-- schema.sql(v4, 웹 앱)을 먼저 실행한 뒤, 필요 없으면 한 번만 실행하세요.
-- 지워지는 것: 대화 메시지 · 대화 하트 · 읽음 표시 · 알림 받을 휴대폰 · 알림 대기열 · push-dispatch 비밀값(Vault).
-- 그룹 · 그룹 멤버 · 사진 하트 · 댓글은 그대로 남습니다.
-- 대화에 첨부했던 사진 · 동영상(그룹 앨범 안 `우리봄/chat/…`)은 Drive 에 그대로 남습니다.
-- =====================================================================

drop table if exists public.chat_hearts cascade;
drop table if exists public.chat_reads cascade;
drop table if exists public.chat_messages cascade;
drop table if exists public.push_outbox cascade;
drop table if exists public.push_devices cascade;

do $$
begin
    delete from vault.secrets where name in ('push_dispatch_url', 'push_dispatch_secret');
exception
    when others then null;
end;
$$;

-- Supabase 대시보드 › Edge Functions 에서 `push-dispatch` 함수도 지워 주세요(배포했다면).
