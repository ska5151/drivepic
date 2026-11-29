-- =====================================================================
-- 우리봄 그룹 기능 스키마 v4 (Supabase / PostgreSQL) — 웹 앱
--
-- Supabase 대시보드 › SQL Editor 에 이 파일 전체를 붙여 넣고 Run 하세요.
-- 여러 번 실행해도 안전합니다(데이터는 지우지 않음).
-- 예전 v1(Supabase Auth 로그인 방식)을 실행한 적이 있다면 reset_v1.sql 을 먼저 한 번 실행하세요.
--
-- v2(커플) → v3(그룹)
-- - 이 파일을 실행하면 연결돼 있던 커플이 같은 ID 의 그룹("우리 그룹", 우리 앨범 · 우리 캘린더 그대로)으로 옮겨지고,
--   사진 하트 · 댓글도 그 그룹 것이 됩니다(couple_id 열 → group_id).
-- - 예전 커플 전용 데이터(기념일 · 초대 · 오늘의 질문 · 사귄 날짜)는 지우지 않고 그대로 둡니다.
--   새 앱은 쓰지 않으니, 옮겨진 것을 확인한 뒤 cleanup_couple_v2.sql 을 실행해 지우면 됩니다.
-- - 예전(커플 · 안드로이드) 앱은 이 스키마를 실행한 뒤에는 커플 화면 · 대화 · 알림을 쓸 수 없습니다(함수가 바뀜).
--
-- 그룹
-- - 그룹장이 이름과 멤버의 Google 이메일(나 포함 최대 5명)을 정해 만듭니다. 상대가 수락할 필요는 없습니다.
-- - 멤버는 이메일로 저장하므로, 아직 앱에 로그인한 적 없는 사람도 넣을 수 있습니다(처음 로그인하면 그룹이 보임).
-- - 그룹마다 앨범(Drive 폴더) · 캘린더(Google 캘린더)가 하나씩 있습니다. Drive · 캘린더 공유(권한)는 앱이 그룹장 계정으로 맞춥니다.
-- - 그룹 수정 · 삭제 · 앨범 · 캘린더 정하기는 그룹장만, 나가기는 그룹장이 아닌 멤버만 할 수 있습니다.
--
-- 로그인 방식
-- - Supabase Auth 를 쓰지 않습니다. 앱은 이미 가진 Google(Drive) 액세스 토큰을 모든 함수의 p_token 으로 보냅니다.
-- - 서버(_auth)가 그 토큰으로 Google Drive `about` 을 불러 이메일을 확인하고, profiles 에 없으면 행을 자동으로 만듭니다.
--   토큰 원문은 저장하지 않고 SHA-256 해시만 30분 동안 캐시해 매번 Google 을 부르지 않습니다.
-- - 앱은 테이블을 직접 읽거나 쓰지 않고 아래 RPC 함수(security definer)만 부릅니다. 테이블은 RLS 로 막혀 있습니다.
-- - 함수가 실패하면 `raise exception '<코드>'` 로 알립니다. 앱은 PostgREST 오류의 message 를 코드로 읽습니다.
--   NOT_AUTHENTICATED · GOOGLE_UNAVAILABLE · NICKNAME_INVALID · NICKNAME_TAKEN · INVALID_INPUT
--   GROUP_NAME_INVALID · GROUP_FULL · GROUP_LIMIT · EMAIL_INVALID · GROUP_NOT_FOUND · NOT_MEMBER · NOT_OWNER · OWNER_CANNOT_LEAVE
--   COMMENT_INVALID
--
-- v3 → v4(웹 앱): 푸시 알림 · 그룹 대화를 뺐습니다. 이 파일을 다시 실행하면 그 함수 · 트리거가 지워집니다.
-- 남은 대화 · 알림 데이터는 cleanup_push_chat_v3.sql 로 지웁니다(선택).
-- =====================================================================

-- Google 에 토큰을 확인하는 HTTP 호출용 확장(pgsql-http)
create extension if not exists http with schema extensions;

-- ---------------------------------------------------------------------
-- 테이블
-- ---------------------------------------------------------------------

-- 사용자 프로필(Google 계정 1개 = 1행). 처음 로그인할 때 자동으로 만들어집니다.
create table if not exists public.profiles (
    id           uuid primary key default gen_random_uuid(),
    -- 소문자로 저장합니다.
    email        text not null unique,
    -- Google Drive 사용자 permissionId(계정 고유값)
    google_id    text,
    -- Google 계정 이름(닉네임이 없을 때 대신 보여 줌)
    google_name  text,
    nickname     text,
    birthday     date,
    created_at   timestamptz not null default now(),
    updated_at   timestamptz not null default now(),
    last_seen_at timestamptz not null default now()
);

-- 닉네임은 대소문자 구분 없이 중복될 수 없습니다.
create unique index if not exists profiles_nickname_unique on public.profiles (lower(nickname)) where nickname is not null;

-- 프로필 사진: 내 Google 드라이브 `우리봄/profile/<이메일>.jpg` 의 Drive 파일 ID 와 경로(보기 쉬운 이름)
alter table public.profiles add column if not exists photo_file_id text;
alter table public.profiles add column if not exists photo_path text;
alter table public.profiles add column if not exists photo_updated_at timestamptz;

-- 확인된 Google 토큰 캐시(토큰 원문 대신 SHA-256 해시)
create table if not exists public.google_token_cache (
    token_hash text primary key,
    profile_id uuid not null references public.profiles (id) on delete cascade,
    expires_at timestamptz not null
);
create index if not exists google_token_cache_expires_idx on public.google_token_cache (expires_at);

-- 그룹. 그룹장(owner)이 만들고 고칩니다.
create table if not exists public.groups (
    id                  uuid primary key default gen_random_uuid(),
    name                text not null,
    owner_id            uuid not null references public.profiles (id) on delete cascade,
    -- 그룹 앨범: 멤버가 함께 보는 공유 드라이브/폴더(Drive 파일 ID)
    album_id            text,
    album_drive_id      text,
    album_name          text,
    album_updated_at    timestamptz,
    -- 그룹 캘린더: 멤버가 함께 쓰는 Google 캘린더(캘린더 ID · 이름)
    calendar_id         text,
    calendar_name       text,
    calendar_updated_at timestamptz,
    created_at          timestamptz not null default now(),
    updated_at          timestamptz not null default now()
);
create index if not exists groups_owner_idx on public.groups (owner_id);

-- 그룹 멤버(그룹장 포함). Google 이메일(소문자)로 저장해 앱에 아직 로그인하지 않은 사람도 넣을 수 있습니다.
create table if not exists public.group_members (
    group_id uuid not null references public.groups (id) on delete cascade,
    email    text not null,
    -- 넣은 사람(그룹장). 알림의 "OO 님이 그룹에 넣었어요" 에 씁니다.
    added_by uuid references public.profiles (id) on delete set null,
    added_at timestamptz not null default now(),
    primary key (group_id, email)
);
create index if not exists group_members_email_idx on public.group_members (email);

-- ---------------------------------------------------------------------
-- v2(커플) → v3(그룹) 옮기기. 커플이 없거나 이미 옮겼으면 아무것도 하지 않습니다.
-- ---------------------------------------------------------------------

-- 1) 커플 → 같은 ID 의 그룹(먼저 연결된 사람이 그룹장)
do $$
begin
    if to_regclass('public.couples') is not null and to_regclass('public.couple_members') is not null then
        insert into public.groups (id, name, owner_id, album_id, album_drive_id, album_name, calendar_id, calendar_name, created_at)
        select c.id,
               '우리 그룹',
               (select m.user_id from public.couple_members m where m.couple_id = c.id order by m.joined_at, m.user_id limit 1),
               c.album_id, c.album_drive_id, c.album_name, c.calendar_id, c.calendar_name, c.created_at
        from public.couples c
        where exists (select 1 from public.couple_members m where m.couple_id = c.id)
        on conflict (id) do nothing;

        insert into public.group_members (group_id, email, added_at)
        select m.couple_id, p.email, m.joined_at
        from public.couple_members m
        join public.profiles p on p.id = m.user_id
        where exists (select 1 from public.groups g where g.id = m.couple_id)
        on conflict do nothing;
    end if;
end;
$$;

-- 2) 사진 하트 · 댓글: couple_id(→ couples) 열을 group_id(→ groups)로 바꿉니다.
do $$
declare
    t   text;
    con record;
begin
    foreach t in array array['photo_hearts', 'photo_comments'] loop
        if to_regclass('public.' || t) is not null
           and exists (select 1 from information_schema.columns
                       where table_schema = 'public' and table_name = t and column_name = 'couple_id')
           and not exists (select 1 from information_schema.columns
                           where table_schema = 'public' and table_name = t and column_name = 'group_id') then
            for con in
                select c.conname from pg_constraint c
                where c.conrelid = to_regclass('public.' || t) and c.contype = 'f'
                  and c.confrelid = to_regclass('public.couples')
            loop
                execute format('alter table public.%I drop constraint %I', t, con.conname);
            end loop;
            -- 그룹으로 옮겨지지 않은(혼자 남은) 커플의 줄은 지웁니다.
            execute format('delete from public.%I x where not exists (select 1 from public.groups g where g.id = x.couple_id)', t);
            execute format('alter table public.%I rename column couple_id to group_id', t);
            execute format(
                'alter table public.%I add constraint %I foreign key (group_id) references public.groups (id) on delete cascade',
                t, t || '_group_id_fkey');
        end if;
    end loop;
end;
$$;

-- 3) 예전 커플 테이블의 알림 트리거 · 커플 전용 함수(새 앱은 쓰지 않음)
drop function if exists public._push_on_invite() cascade;
drop function if exists public._push_on_anniversary() cascade;
drop function if exists public.send_invite(text, text);
drop function if exists public.respond_invite(text, uuid, boolean);
drop function if exists public.cancel_invite(text, uuid);
drop function if exists public.leave_couple(text);
drop function if exists public.set_anniversary(text, date, boolean);
drop function if exists public.set_anniversary(text, date);
drop function if exists public.add_anniversary(text, text, date, boolean);
drop function if exists public.delete_anniversary(text, uuid);
drop function if exists public.set_couple_album(text, text, text, text);
drop function if exists public.set_couple_calendar(text, text, text);
drop function if exists public.push_notify_partner(text, text, jsonb);
drop function if exists public.question_today(text);
drop function if exists public.question_answer(text, int, text);
drop function if exists public.question_history(text, int, int);
drop function if exists public._question_today_day(uuid);
drop function if exists public._question_of_day(int);
drop function if exists public._question_json(uuid, uuid, int);
drop function if exists public._partner_of(uuid);
drop function if exists public._couple_of(uuid);
-- 그룹 인자(p_group)가 붙기 전 모양
drop function if exists public.get_photo_social(text, text);
drop function if exists public.get_photo_marks(text);
drop function if exists public.get_recent_comments(text, int);
drop function if exists public.set_photo_heart(text, text, boolean);
drop function if exists public.add_photo_comment(text, text, text);
drop function if exists public.chat_send(text, text, text, text);
drop function if exists public.chat_send(text, text, text, text, uuid);
drop function if exists public.chat_list(text, timestamptz, timestamptz, int);
drop function if exists public.chat_list(text, timestamptz, timestamptz, int, timestamptz);
drop function if exists public.chat_delete(text, uuid);
drop function if exists public.chat_set_heart(text, uuid, boolean);
drop function if exists public.chat_mark_read(text, timestamptz);
drop function if exists public.chat_unread(text);
-- 인자 이름이 바뀐 도우미(create or replace 로는 이름을 바꿀 수 없음)
drop function if exists public._chat_unread(uuid, uuid);

-- ---------------------------------------------------------------------
-- 그룹 안의 기록(새로 설치할 때 만들어짐. 옮겨 온 경우 위에서 열 이름만 바뀜)
-- ---------------------------------------------------------------------

-- 사진 하트: 그룹 안에서 사진(Drive 파일 ID) 하나에 한 사람이 하트 하나
create table if not exists public.photo_hearts (
    group_id   uuid not null references public.groups (id) on delete cascade,
    file_id    text not null,
    user_id    uuid not null references public.profiles (id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (group_id, file_id, user_id)
);

-- 사진 한 줄 댓글(1~200자). 쓴 사람만 지울 수 있습니다.
create table if not exists public.photo_comments (
    id         uuid primary key default gen_random_uuid(),
    group_id   uuid not null references public.groups (id) on delete cascade,
    file_id    text not null,
    user_id    uuid not null references public.profiles (id) on delete cascade,
    body       text not null,
    created_at timestamptz not null default now()
);
create index if not exists photo_comments_file_idx on public.photo_comments (group_id, file_id, created_at);

-- ---------------------------------------------------------------------
-- 권한: RLS 를 켜고 정책을 두지 않아 클라이언트(anon 키)의 직접 접근을 막습니다.
-- ---------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.google_token_cache enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.photo_hearts enable row level security;
alter table public.photo_comments enable row level security;

revoke all on public.profiles, public.google_token_cache, public.groups, public.group_members,
    public.photo_hearts, public.photo_comments
    from anon, authenticated;

-- ---------------------------------------------------------------------
-- 내부 도우미
-- ---------------------------------------------------------------------

-- Google 액세스 토큰 → 프로필 ID. 처음 보는 계정이면 profiles 에 행을 만듭니다.
create or replace function public._auth(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
    h    text;
    pid  uuid;
    resp extensions.http_response;
    body jsonb;
    mail text;
begin
    if p_token is null or length(p_token) < 20 then
        raise exception 'NOT_AUTHENTICATED';
    end if;
    h := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');

    select profile_id into pid from public.google_token_cache where token_hash = h and expires_at > now();
    if pid is not null then
        return pid;
    end if;

    -- 이 토큰이 정말 그 Google 계정의 것인지 Google 에 물어봅니다(Drive 권한 토큰으로 이메일 확인).
    begin
        perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '8000');
        select * into resp from extensions.http((
            'GET',
            'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName,permissionId)',
            array[extensions.http_header('Authorization', 'Bearer ' || p_token)],
            null,
            null
        )::extensions.http_request);
    exception
        when others then
            raise exception 'GOOGLE_UNAVAILABLE';
    end;

    if resp.status = 401 or resp.status = 403 then
        raise exception 'NOT_AUTHENTICATED';
    elsif resp.status <> 200 then
        raise exception 'GOOGLE_UNAVAILABLE';
    end if;

    body := resp.content::jsonb;
    mail := lower(btrim(coalesce(body #>> '{user,emailAddress}', '')));
    if mail = '' then
        raise exception 'NOT_AUTHENTICATED';
    end if;

    insert into public.profiles (email, google_id, google_name)
    values (mail, body #>> '{user,permissionId}', body #>> '{user,displayName}')
    on conflict (email) do update
        set google_id = excluded.google_id,
            google_name = excluded.google_name,
            last_seen_at = now()
    returning id into pid;

    delete from public.google_token_cache where expires_at < now();
    insert into public.google_token_cache (token_hash, profile_id, expires_at)
    values (h, pid, now() + interval '30 minutes')
    on conflict (token_hash) do update set profile_id = excluded.profile_id, expires_at = excluded.expires_at;

    return pid;
end;
$$;

-- 닉네임 규칙: 앞뒤 공백 제거 후 2~12자, 공백·'@' 불가
create or replace function public._valid_nickname(p_nickname text)
returns text
language plpgsql
immutable
as $$
declare
    n text := btrim(coalesce(p_nickname, ''));
begin
    if char_length(n) < 2 or char_length(n) > 12 or n ~ '[[:space:]@]' then
        raise exception 'NICKNAME_INVALID';
    end if;
    return n;
end;
$$;

-- 이 사람이 [p_group] 의 멤버인지(이메일로 비교)
create or replace function public._is_member(p_user uuid, p_group uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1 from public.group_members gm
        join public.profiles p on p.email = gm.email
        where gm.group_id = p_group and p.id = p_user
    );
$$;

-- 멤버가 아니면 NOT_MEMBER(없는 그룹도 같음)
create or replace function public._member_check(p_user uuid, p_group uuid)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
    if p_group is null or not public._is_member(p_user, p_group) then
        raise exception 'NOT_MEMBER';
    end if;
end;
$$;

-- 그룹장이 아니면 NOT_OWNER, 없는 그룹이면 GROUP_NOT_FOUND
create or replace function public._owner_check(p_user uuid, p_group uuid)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    owner uuid;
begin
    select owner_id into owner from public.groups where id = p_group;
    if owner is null then
        raise exception 'GROUP_NOT_FOUND';
    end if;
    if owner <> p_user then
        raise exception 'NOT_OWNER';
    end if;
end;
$$;

-- 그룹 멤버 중 앱에 로그인한 적 있는 사람(프로필 ID)
create or replace function public._member_ids(p_group uuid)
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
    select p.id from public.group_members gm join public.profiles p on p.email = gm.email where gm.group_id = p_group;
$$;

-- 멤버 이메일 목록 정리: 앞뒤 공백 제거 · 소문자 · 빈 값과 중복 제거. 형식이 이상하면 EMAIL_INVALID.
create or replace function public._clean_emails(p_emails text[])
returns text[]
language plpgsql
immutable
as $$
declare
    e      text;
    result text[] := '{}';
begin
    foreach e in array coalesce(p_emails, '{}') loop
        e := lower(btrim(coalesce(e, '')));
        continue when e = '';
        if char_length(e) > 254 or e !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
            raise exception 'EMAIL_INVALID';
        end if;
        if not e = any (result) then
            result := result || e;
        end if;
    end loop;
    return result;
end;
$$;

-- 그룹 이름 규칙: 앞뒤 공백 제거 후 1~30자
create or replace function public._valid_group_name(p_name text)
returns text
language plpgsql
immutable
as $$
declare
    n text := btrim(coalesce(p_name, ''));
begin
    if char_length(n) < 1 or char_length(n) > 30 then
        raise exception 'GROUP_NAME_INVALID';
    end if;
    return n;
end;
$$;

-- 그룹 하나 → 앱에 주는 JSON(멤버 · 앨범 · 캘린더). 멤버는 그룹장 → 넣은 순서.
create or replace function public._group_json(p_group uuid, p_me uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
    select jsonb_build_object(
        'id', g.id, 'name', g.name, 'owner_email', o.email, 'created_at', g.created_at,
        'album_id', g.album_id, 'album_drive_id', g.album_drive_id, 'album_name', g.album_name,
        'calendar_id', g.calendar_id, 'calendar_name', g.calendar_name,
        'members', coalesce((
            select jsonb_agg(jsonb_build_object(
                       'email', gm.email, 'id', p.id, 'nickname', p.nickname, 'google_name', p.google_name,
                       'birthday', p.birthday, 'photo_file_id', p.photo_file_id, 'photo_path', p.photo_path,
                       'photo_updated_at', p.photo_updated_at, 'owner', gm.email = o.email)
                   order by (gm.email = o.email) desc, gm.added_at, gm.email)
            from public.group_members gm
            left join public.profiles p on p.email = gm.email
            where gm.group_id = g.id
        ), '[]'::jsonb)
    )
    from public.groups g
    join public.profiles o on o.id = g.owner_id
    where g.id = p_group;
$$;

-- ---------------------------------------------------------------------
-- RPC: 화면 상태 한 번에 읽기(처음 부르면 프로필이 만들어집니다)
-- ---------------------------------------------------------------------
create or replace function public.get_my_state(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    me   uuid := public._auth(p_token);
    mail text;
begin
    select email into mail from public.profiles where id = me;
    return jsonb_build_object(
        'me', (
            select jsonb_build_object(
                'id', p.id, 'email', p.email, 'google_name', p.google_name, 'nickname', p.nickname, 'birthday', p.birthday,
                'photo_file_id', p.photo_file_id, 'photo_path', p.photo_path, 'photo_updated_at', p.photo_updated_at)
            from public.profiles p where p.id = me
        ),
        'groups', coalesce((
            select jsonb_agg(public._group_json(g.id, me) order by g.created_at, g.id)
            from public.groups g
            where g.id in (select gm.group_id from public.group_members gm where gm.email = mail)
        ), '[]'::jsonb)
    );
end;
$$;

-- ---------------------------------------------------------------------
-- RPC: 닉네임 · 생일 · 프로필 사진
-- ---------------------------------------------------------------------
create or replace function public.is_nickname_available(p_token text, p_nickname text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
    me uuid := public._auth(p_token);
    n  text := public._valid_nickname(p_nickname);
begin
    return not exists (select 1 from public.profiles where lower(nickname) = lower(n) and id <> me);
end;
$$;

create or replace function public.set_nickname(p_token text, p_nickname text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    me uuid := public._auth(p_token);
    n  text := public._valid_nickname(p_nickname);
begin
    if exists (select 1 from public.profiles where lower(nickname) = lower(n) and id <> me) then
        raise exception 'NICKNAME_TAKEN';
    end if;
    update public.profiles set nickname = n, updated_at = now() where id = me;
exception
    when unique_violation then
        -- 동시에 같은 닉네임을 저장한 경우
        raise exception 'NICKNAME_TAKEN';
end;
$$;

-- 생일(null 이면 지움)
create or replace function public.set_birthday(p_token text, p_date date)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    update public.profiles set birthday = p_date, updated_at = now() where id = public._auth(p_token);
end;
$$;

-- 프로필 사진(Drive 파일 ID · 경로). null 이면 지움
create or replace function public.set_profile_photo(p_token text, p_file_id text, p_path text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    fid text := nullif(btrim(coalesce(p_file_id, '')), '');
begin
    if fid is not null and length(fid) > 200 then
        raise exception 'INVALID_INPUT';
    end if;
    update public.profiles
    set photo_file_id = fid,
        photo_path = case when fid is null then null else left(btrim(coalesce(p_path, '')), 500) end,
        photo_updated_at = now(),
        updated_at = now()
    where id = public._auth(p_token);
end;
$$;

-- ---------------------------------------------------------------------
-- RPC: 그룹 만들기 · 고치기 · 지우기 · 나가기
-- ---------------------------------------------------------------------

-- 그룹 만들기: 이름 1~30자, 멤버 이메일(나를 빼고 최대 4명). 만든 그룹 ID 를 돌려줍니다. 한 사람이 그룹장인 그룹은 20개까지.
create or replace function public.group_create(p_token text, p_name text, p_emails text[])
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    me     uuid := public._auth(p_token);
    n      text := public._valid_group_name(p_name);
    mail   text;
    others text[];
    gid    uuid;
begin
    select email into mail from public.profiles where id = me;
    others := array_remove(public._clean_emails(p_emails), mail);
    if coalesce(array_length(others, 1), 0) > 4 then
        raise exception 'GROUP_FULL';
    end if;
    if (select count(*) from public.groups where owner_id = me) >= 20 then
        raise exception 'GROUP_LIMIT';
    end if;
    insert into public.groups (name, owner_id) values (n, me) returning id into gid;
    insert into public.group_members (group_id, email, added_by) values (gid, mail, me);
    insert into public.group_members (group_id, email, added_by)
    select gid, e, me from unnest(others) as e
    on conflict do nothing;
    return gid;
end;
$$;

-- 그룹 고치기(그룹장만): 이름과 멤버 이메일(나를 뺀 전체 목록, 최대 4명)을 바꿉니다.
-- 돌려주는 값: {"added": [이메일…], "removed": [이메일…]} — 앱이 Drive · 캘린더 권한을 맞출 때 씁니다.
create or replace function public.group_update(p_token text, p_group uuid, p_name text, p_emails text[])
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    me      uuid := public._auth(p_token);
    n       text;
    mail    text;
    others  text[];
    added   text[];
    removed text[];
begin
    perform public._owner_check(me, p_group);
    n := public._valid_group_name(p_name);
    select email into mail from public.profiles where id = me;
    others := array_remove(public._clean_emails(p_emails), mail);
    if coalesce(array_length(others, 1), 0) > 4 then
        raise exception 'GROUP_FULL';
    end if;

    select coalesce(array_agg(e), '{}') into added
    from unnest(others) as e
    where not exists (select 1 from public.group_members gm where gm.group_id = p_group and gm.email = e);

    select coalesce(array_agg(gm.email), '{}') into removed
    from public.group_members gm
    where gm.group_id = p_group and gm.email <> mail and not gm.email = any (others);

    delete from public.group_members where group_id = p_group and email = any (removed);
    insert into public.group_members (group_id, email, added_by)
    select p_group, e, me from unnest(added) as e
    on conflict do nothing;
    update public.groups set name = n, updated_at = now() where id = p_group;

    return jsonb_build_object('added', to_jsonb(added), 'removed', to_jsonb(removed));
end;
$$;

-- 그룹 지우기(그룹장만). 대화 · 하트 · 댓글도 함께 지워집니다. Drive · 캘린더의 파일과 일정은 그대로 남습니다.
create or replace function public.group_delete(p_token text, p_group uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    me uuid := public._auth(p_token);
begin
    perform public._owner_check(me, p_group);
    delete from public.groups where id = p_group;
end;
$$;

-- 그룹 나가기(그룹장이 아닌 멤버만). 그룹장은 지우기를 씁니다.
create or replace function public.group_leave(p_token text, p_group uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    me   uuid := public._auth(p_token);
    mail text;
begin
    perform public._member_check(me, p_group);
    if exists (select 1 from public.groups where id = p_group and owner_id = me) then
        raise exception 'OWNER_CANNOT_LEAVE';
    end if;
    select email into mail from public.profiles where id = me;
    delete from public.group_members where group_id = p_group and email = mail;
end;
$$;

-- 그룹 앨범 정하기(그룹장만, p_album_id 가 비어 있으면 해제)
create or replace function public.group_set_album(
    p_token text, p_group uuid, p_album_id text, p_album_drive_id text, p_album_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    me  uuid := public._auth(p_token);
    aid text := nullif(btrim(coalesce(p_album_id, '')), '');
begin
    perform public._owner_check(me, p_group);
    update public.groups
    set album_id = left(aid, 300),
        album_drive_id = case when aid is null then null else nullif(btrim(coalesce(p_album_drive_id, '')), '') end,
        album_name = case when aid is null then null else left(btrim(coalesce(p_album_name, '')), 200) end,
        album_updated_at = now(),
        updated_at = now()
    where id = p_group;
end;
$$;

-- 그룹 캘린더 정하기(그룹장만, null 이면 해제)
create or replace function public.group_set_calendar(p_token text, p_group uuid, p_calendar_id text, p_calendar_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    me  uuid := public._auth(p_token);
    cid text := nullif(btrim(coalesce(p_calendar_id, '')), '');
begin
    perform public._owner_check(me, p_group);
    update public.groups
    set calendar_id = left(cid, 300),
        calendar_name = case when cid is null then null else left(btrim(coalesce(p_calendar_name, '')), 200) end,
        calendar_updated_at = now(),
        updated_at = now()
    where id = p_group;
end;
$$;

-- ---------------------------------------------------------------------
-- RPC: 사진 하트 · 댓글(그룹 멤버만). 사진은 Drive 파일 ID 로 가리킵니다.
-- ---------------------------------------------------------------------
create or replace function public.get_photo_social(p_token text, p_group uuid, p_file_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    me uuid := public._auth(p_token);
begin
    perform public._member_check(me, p_group);
    return jsonb_build_object(
        'hearts', coalesce((
            select jsonb_agg(jsonb_build_object('mine', h.user_id = me, 'email', p.email) order by h.created_at)
            from public.photo_hearts h
            join public.profiles p on p.id = h.user_id
            where h.group_id = p_group and h.file_id = p_file_id
        ), '[]'::jsonb),
        'comments', coalesce((
            select jsonb_agg(jsonb_build_object(
                       'id', c.id, 'body', c.body, 'mine', c.user_id = me, 'email', p.email, 'created_at', c.created_at)
                   order by c.created_at)
            from public.photo_comments c
            join public.profiles p on p.id = c.user_id
            where c.group_id = p_group and c.file_id = p_file_id
        ), '[]'::jsonb)
    );
end;
$$;

-- 갤러리 사진 칸 표시용: 하트나 댓글이 있는 사진 전체(그룹 단위, 사진마다 묻지 않도록 한 번에)
create or replace function public.get_photo_marks(p_token text, p_group uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    me uuid := public._auth(p_token);
begin
    perform public._member_check(me, p_group);
    return coalesce((
        select jsonb_agg(jsonb_build_object(
                   'file_id', f.file_id,
                   'my_heart', exists (select 1 from public.photo_hearts h where h.group_id = p_group and h.file_id = f.file_id and h.user_id = me),
                   'other_heart', exists (select 1 from public.photo_hearts h where h.group_id = p_group and h.file_id = f.file_id and h.user_id <> me),
                   'comments', (select count(*) from public.photo_comments c where c.group_id = p_group and c.file_id = f.file_id)))
        from (
            select file_id from public.photo_hearts where group_id = p_group
            union
            select file_id from public.photo_comments where group_id = p_group
        ) f
    ), '[]'::jsonb);
end;
$$;

-- 댓글 모아보기: 그룹의 사진 댓글을 최신순으로(최대 p_limit 개, 1~300)
create or replace function public.get_recent_comments(p_token text, p_group uuid, p_limit int default 100)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    me uuid := public._auth(p_token);
    n  int := least(greatest(coalesce(p_limit, 100), 1), 300);
begin
    perform public._member_check(me, p_group);
    return coalesce((
        select jsonb_agg(jsonb_build_object(
                   'id', x.id, 'file_id', x.file_id, 'body', x.body, 'mine', x.user_id = me, 'email', x.email, 'created_at', x.created_at)
               order by x.created_at desc)
        from (
            select c.id, c.file_id, c.body, c.user_id, p.email, c.created_at
            from public.photo_comments c
            join public.profiles p on p.id = c.user_id
            where c.group_id = p_group
            order by c.created_at desc
            limit n
        ) x
    ), '[]'::jsonb);
end;
$$;

create or replace function public.set_photo_heart(p_token text, p_group uuid, p_file_id text, p_on boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    me uuid := public._auth(p_token);
begin
    perform public._member_check(me, p_group);
    if p_on then
        insert into public.photo_hearts (group_id, file_id, user_id) values (p_group, left(p_file_id, 200), me)
        on conflict do nothing;
    else
        delete from public.photo_hearts where group_id = p_group and file_id = p_file_id and user_id = me;
    end if;
end;
$$;

create or replace function public.add_photo_comment(p_token text, p_group uuid, p_file_id text, p_body text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    me     uuid := public._auth(p_token);
    b      text := btrim(coalesce(p_body, ''));
    new_id uuid;
begin
    perform public._member_check(me, p_group);
    if length(b) < 1 or length(b) > 200 then
        raise exception 'COMMENT_INVALID';
    end if;
    insert into public.photo_comments (group_id, file_id, user_id, body)
    values (p_group, left(p_file_id, 200), me, b)
    returning id into new_id;
    return new_id;
end;
$$;

create or replace function public.delete_photo_comment(p_token text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    delete from public.photo_comments where id = p_id and user_id = public._auth(p_token);
end;
$$;

-- =====================================================================
-- v3 → v4(웹 앱): 푸시 알림(FCM) · 그룹 대화를 뺐습니다.
-- 남아 있는 트리거 · 함수 · 예약 작업을 지웁니다(없으면 그냥 넘어감). 대화 · 알림 테이블의 데이터는 지우지 않으니,
-- 필요 없으면 cleanup_push_chat_v3.sql 을 따로 실행해 지우세요.
-- =====================================================================
do $$
begin
    perform cron.unschedule('uribom-push-retry');
exception
    when others then null;
end;
$$;

drop function if exists public._push_on_heart() cascade;
drop function if exists public._push_on_comment() cascade;
drop function if exists public._push_on_group_member() cascade;
drop function if exists public._push_on_chat() cascade;
drop function if exists public._push_outbox_kick_trigger() cascade;
drop function if exists public._push_kick();
drop function if exists public.push_retry_tick();
drop function if exists public._push_enqueue(uuid, uuid, text, jsonb, text);
drop function if exists public._push_group(uuid, uuid, text, jsonb, text);
drop function if exists public.push_register(text, text, text);
drop function if exists public.push_unregister(text, text);
drop function if exists public.push_notify_group(text, uuid, text, jsonb);
drop function if exists public.push_claim(int);
drop function if exists public.push_complete(jsonb, text[]);
drop function if exists public._display_name(uuid);
drop function if exists public.chat_send(text, uuid, text, text, text, uuid);
drop function if exists public.chat_list(text, uuid, timestamptz, timestamptz, int, timestamptz);
drop function if exists public.chat_delete(text, uuid, uuid);
drop function if exists public.chat_set_heart(text, uuid, uuid, boolean);
drop function if exists public.chat_mark_read(text, uuid, timestamptz);
drop function if exists public.chat_unread(text);
do $$
begin
    if to_regclass('public.chat_messages') is not null then
        execute 'drop function if exists public._chat_json(public.chat_messages, uuid)';
    end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 정리: 예전에 넣었다가 뺀 연인 알림(v1, FCM 키를 DB 에 두던 방식). 남아 있는 테이블 · 함수가 있으면 지웁니다(없으면 그냥 넘어감).
-- ---------------------------------------------------------------------
drop function if exists public.notify_partner(text, text, jsonb);
drop function if exists public.register_push_token(text, text);
drop function if exists public._push_partner(uuid, text, jsonb);
drop table if exists public.push_config;
drop table if exists public.push_tokens;

-- ---------------------------------------------------------------------
-- 함수 실행 권한: 앱(anon 키)은 RPC 만 부를 수 있고, 내부 도우미는 부를 수 없습니다.
-- 본인 확인은 각 함수 안의 _auth(p_token) 이 합니다.
-- ---------------------------------------------------------------------
revoke execute on function
    public._auth(text),
    public._valid_nickname(text),
    public._is_member(uuid, uuid),
    public._member_check(uuid, uuid),
    public._owner_check(uuid, uuid),
    public._member_ids(uuid),
    public._clean_emails(text[]),
    public._valid_group_name(text),
    public._group_json(uuid, uuid),
    public.get_my_state(text),
    public.is_nickname_available(text, text),
    public.set_nickname(text, text),
    public.set_birthday(text, date),
    public.set_profile_photo(text, text, text),
    public.group_create(text, text, text[]),
    public.group_update(text, uuid, text, text[]),
    public.group_delete(text, uuid),
    public.group_leave(text, uuid),
    public.group_set_album(text, uuid, text, text, text),
    public.group_set_calendar(text, uuid, text, text),
    public.get_photo_social(text, uuid, text),
    public.get_photo_marks(text, uuid),
    public.get_recent_comments(text, uuid, int),
    public.set_photo_heart(text, uuid, text, boolean),
    public.add_photo_comment(text, uuid, text, text),
    public.delete_photo_comment(text, uuid)
from public, anon, authenticated;

grant execute on function
    public.get_my_state(text),
    public.is_nickname_available(text, text),
    public.set_nickname(text, text),
    public.set_birthday(text, date),
    public.set_profile_photo(text, text, text),
    public.group_create(text, text, text[]),
    public.group_update(text, uuid, text, text[]),
    public.group_delete(text, uuid),
    public.group_leave(text, uuid),
    public.group_set_album(text, uuid, text, text, text),
    public.group_set_calendar(text, uuid, text, text),
    public.get_photo_social(text, uuid, text),
    public.get_photo_marks(text, uuid),
    public.get_recent_comments(text, uuid, int),
    public.set_photo_heart(text, uuid, text, boolean),
    public.add_photo_comment(text, uuid, text, text),
    public.delete_photo_comment(text, uuid)
to anon, authenticated;
