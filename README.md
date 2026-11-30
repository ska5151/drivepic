# 우리봄 (DrivePic) — 웹 앱

Google Drive 폴더를 그룹 앨범으로 함께 보고, Google 캘린더로 그룹 일정을 나누는 **React 웹 앱**입니다.
휴대폰 브라우저에서는 예전 안드로이드 앱과 같은 화면(색 · 글꼴 · 크기 · 모서리 · 배치)으로 보이고,
넓은 화면에서는 휴대폰 너비(최대 480px)로 가운데에 놓입니다. 명세는 [docs/init.md](docs/init.md)를 참고하세요.

- 기술: Vite · React 19 · TypeScript · zustand. 서버는 Supabase(PostgreSQL RPC), 사진은 Google Drive API, 일정은 Google Calendar API.
- 하단 탭: **일정 · 앨범 · 설정**. 일정 · 앨범 탭 맨 위의 그룹 고르기 띠에서 고른 그룹을 모든 탭이 함께 봅니다(브라우저에 저장).
- 트레이드마크 캐릭터: **뷰냥**(원화 `assets/View-nyang.png`), 마스코트 봄이(`web/public/img`).

## 실행

```bash
cd web
npm install
npm run dev      # http://localhost:5173
npm run build    # dist/ (정적 파일, 아무 정적 호스팅에 올리면 됨)
npm test         # 단위 테스트(vitest)
```

- 로그인 뒤 화면을 Google 로그인 없이 보려면 `npm run dev` 후 `http://localhost:5173/preview.html?tab=Albums|Schedule|Settings` (가짜 데이터, 배포 빌드에는 들어가지 않음).

Node 20 이상. 문구(`src/strings.gen.ts`)와 아이콘(`src/icons.gen.ts`)은 `web/scripts/strings.xml` · `web/scripts/PmIcons.kt`(예전 안드로이드 앱과 같은 원본)에서 `npm run gen` 으로 만듭니다. 웹에만 있는 문구는 `src/strings.web.ts` 에 둡니다.

### 설정(`web/.env.local`)

[`web/.env.example`](web/.env.example) 을 `web/.env.local` 로 복사해 채웁니다. 모두 브라우저에 공개돼도 되는 값입니다.

| 이름 | 값 |
| --- | --- |
| `VITE_GOOGLE_CLIENT_ID` | Google Cloud › 사용자 인증 정보 › OAuth 클라이언트 ID(**웹 애플리케이션**) |
| `VITE_SUPABASE_URL` | Supabase Project URL (`https://<project-ref>.supabase.co`) |
| `VITE_SUPABASE_ANON_KEY` | Supabase publishable(또는 anon) 키. `service_role` · secret 키는 넣지 마세요. |
| `VITE_MAPS_API_KEY` | (선택) 지도 앨범 · 주소 찾기. 없으면 지도 앨범에 안내만 보입니다. |

## 배포 · 브라우저 · 앱 설치

- **https 로 배포**합니다(서비스 워커 · 앱 설치 · 브라우저 전환이 https 에서만 동작). `dist/` 를 정적 호스팅에 올리고, 모르는 주소는 `index.html` 로 돌려주게 설정합니다. 배포 주소를 OAuth 웹 클라이언트의 "승인된 JavaScript 원본"에 넣어 주세요.
- **크롬 → 엣지 → 기본 브라우저**([`web/src/lib/browser.ts`](web/src/lib/browser.ts)): 배포 링크를 다른 브라우저로 열면 크롬으로, 크롬이 없으면 엣지로 넘깁니다. 둘 다 없으면 지금 브라우저에서 그대로 엽니다.
  - Android: `intent://…` 로 크롬 → 엣지(앱이 없으면 브라우저가 대신 여는 주소로 돌아와 다음 단계).
  - iPhone: `googlechromes://` → `microsoft-edge-https://` → 카카오톡 · 라인 안이면 Safari 로. 앱이 없을 때 Safari 가 "열 수 없음" 창을 띄울 수 있어, 한 번 실패한 기기는 30일 동안 다시 시도하지 않습니다.
  - PC: 웹 페이지가 크롬을 띄울 방법은 없어, Windows 에서만 엣지(`microsoft-edge:`)를 엽니다.
  - 카카오톡 · 인스타그램 같은 앱 안 브라우저는 Google 이 로그인을 막으므로(disallowed_useragent) 늘 다른 브라우저로 넘기고, 넘기지 못하면 로그인 화면에 "다른 브라우저로 열기" 안내를 띄웁니다.
- **앱 설치(PWA)**: [`web/public/manifest.webmanifest`](web/public/manifest.webmanifest) · 아이콘(`web/public/icons`, 안드로이드 앱 아이콘과 같은 모양) · 서비스 워커를 갖췄습니다. 브라우저가 설치 조건을 확인하면 설정 › 앱 › **설치** 버튼이 보이고, iPhone 은 "홈 화면에 추가" 안내, 설치한 앱으로 열면 "설치됨"으로 바뀝니다. 설치할 수 없는 브라우저에서는 이 칸이 보이지 않습니다.

## Google Cloud 설정

1. [Google Cloud Console](https://console.cloud.google.com/)에서 **Google Drive API** · **Google Calendar API** 사용 설정(지도를 쓰면 **Maps JavaScript API** · **Geocoding API** 도).
2. **OAuth 동의 화면** › 범위에 `.../auth/drive` · `.../auth/calendar` 추가 → 테스트 단계라면 그룹 멤버 계정을 **테스트 사용자**로 등록.
3. **사용자 인증 정보 › OAuth 클라이언트 ID › 웹 애플리케이션** 생성
   - 승인된 JavaScript 원본: `http://localhost:5173` 과 실제 배포 주소(예: `https://uribom.example.com`). 리디렉션 URI 는 필요 없습니다.
4. 지도 키는 **HTTP 리퍼러**로 배포 주소만 쓰도록 제한해 두세요.

### 로그인 방식

- Google Identity Services 토큰 방식입니다. 로그인 버튼을 누르면 Drive · 캘린더 동의 창이 한 번 뜨고 액세스 토큰(1시간)을 받습니다.
- 토큰은 이 탭의 `sessionStorage` 에만 둡니다. 다음에 열면 마지막 계정으로 **조용히** 다시 받고, 브라우저가 막으면 로그인 화면 또는 위쪽 "다시 로그인" 띠가 뜹니다.
- 처음 동의 때 캘린더를 끄면 일정 탭에 "Google 캘린더 연결" 안내가 뜨고, 누르면 다시 동의를 받습니다.
- 원본 사진 · 동영상은 서비스 워커([`web/public/media-sw.js`](web/public/media-sw.js))가 `/__drive/<파일 ID>` 요청에 Authorization 헤더를 붙여 Drive 에서 받습니다(Drive 는 주소에 붙인 토큰을 받지 않음, 동영상 부분 요청 · 넘겨 보기 지원). 서비스 워커는 `https` 또는 `localhost` 에서만 동작하므로 배포는 https 로, `media-sw.js` 가 사이트 맨 위 경로에서 열리게 올려 주세요. 썸네일은 Drive `thumbnailLink` 를 씁니다.

## 그룹 기능 · Supabase 연결

그룹장이 그룹 이름과 멤버의 Google 이메일(나 포함 최대 5명)을 정해 그룹을 만들면, 멤버는 수락할 필요 없이 바로 그룹에 들어갑니다(아직 로그인한 적이 없으면 처음 로그인할 때 보임).
닉네임 · 생일 · 프로필 사진 경로 · 그룹 · 그룹 멤버 · 사진 하트/댓글은 Supabase 에 저장합니다. **Supabase 로그인(Auth)은 쓰지 않습니다.** 앱이 가진 Google 토큰을 서버 함수에 넘기면, 서버가 Google 에 이메일을 확인해 `profiles` 에 행을 자동으로 만듭니다.

1. **스키마** — SQL Editor 에서 [`supabase/schema.sql`](supabase/schema.sql)(v4) 전체를 Run. 여러 번 실행해도 데이터는 지워지지 않습니다.
   - `extension "http" is not available` 오류가 나면 Database › Extensions 에서 **http** 를 켠 뒤 다시 실행합니다.
   - 예전 v1(Supabase Auth 방식)을 실행한 적이 있으면 [`supabase/reset_v1.sql`](supabase/reset_v1.sql) 을 **먼저 한 번** 실행합니다.
   - 커플(v2) 스키마를 쓰던 프로젝트: 이 파일이 커플을 같은 ID 의 그룹으로 옮깁니다. 확인한 뒤 [`supabase/cleanup_couple_v2.sql`](supabase/cleanup_couple_v2.sql) 로 커플 전용 데이터를 지우세요(되돌릴 수 없음).
2. **v3(안드로이드 앱) → v4(웹)** — 웹 앱에는 푸시 알림 · 그룹 대화가 없습니다. `schema.sql` 을 다시 실행하면 푸시 · 대화 함수 · 트리거 · 예약 작업(pg_cron)이 지워집니다. 남은 대화 · 알림 데이터는 [`supabase/cleanup_push_chat_v3.sql`](supabase/cleanup_push_chat_v3.sql) 로 지웁니다(선택, 되돌릴 수 없음). 배포했던 Edge Function `push-dispatch` 는 대시보드에서 지워 주세요.

- 서버는 Google 토큰 원문을 저장하지 않고 SHA-256 해시만 30분 캐시합니다(`google_token_cache`). 토큰이 Supabase 서버를 거쳐 Google 로 가므로 Supabase 프로젝트는 본인만 관리하세요.
- 오류 안내 "최신 schema.sql 이 실행되지 않았어요" = 서버에 새 함수가 없음, "Google 로그인을 확인하지 못했어요" = 서버에서 Google 호출 실패(http 확장 · 일시 오류).

### 그룹 앨범 · 그룹 캘린더 권한

그룹마다 앨범(Google 드라이브 폴더) · 캘린더(Google 캘린더)가 하나씩 있고, 권한은 웹 앱이 **그룹장 계정으로** 맞춥니다(`web/src/store/groupActions.ts`). 서버는 그룹 · 멤버 · 폴더/캘린더 ID 만 저장합니다.

- **만들기 · 고치기 창:** 멤버 이메일을 넣으면 멤버 모두에게 이미 공유된 공간(공유 드라이브 멤버 · 폴더 공유 대상 · 소유자)과 함께 쓰는 캘린더(ACL)를 찾아 고르고, 없으면 "새로 만들기"(내 드라이브 맨 위에 그룹 이름 폴더 · 그룹 이름 캘린더)를 고릅니다. 직접 바꿀 수도 있습니다.
- **저장하면:** 멤버에게 폴더 편집자(`permissions.create`, writer) · 캘린더 편집 권한(`acl.insert`, writer)을 줍니다. Google 이 공유 알림 메일을 보낼 수 있습니다.
- **멤버를 빼거나 앨범 · 캘린더를 바꾸면:** 뺀 멤버의 공유를 지금 · 예전 앨범과 캘린더에서 해제합니다. **그룹을 지우면** 멤버 모두의 공유를 해제합니다(파일 · 일정은 그대로 남음).
- 내가 소유하지 않은 폴더 · 캘린더는 권한을 바꾸지 못할 수 있어, 실패하면 안내만 띄우고 그룹은 저장합니다.
- 그룹 수정 · 삭제 · 앨범/캘린더 정하기는 그룹장만, 나가기는 그룹장이 아닌 멤버만 할 수 있습니다(서버가 `NOT_OWNER` · `OWNER_CANNOT_LEAVE` 로 막음).
- 프로필 사진은 내 드라이브 `우리봄/profile/<이메일>.jpg`(512px 정사각형)에 저장하고, 다른 그룹 멤버도 보이도록 그 파일에만 "링크가 있는 사용자 보기" 권한을 줍니다.

## 화면

| 탭 · 화면 | 내용 |
| --- | --- |
| 앨범 | 그룹 앨범 홈(멤버 · 사진 수 · 올린 사람 고르기 · 최근 추억 · 지도 · 댓글 모아보기 · 폴더), 폴더 상세 · 전체 미디어 · 날짜별 보기, 선택(이동 · 복사 · 저장 · 공유 · 삭제), 사진 추가(기기 파일 여러 개 → Drive), 새 폴더, 위치 선택, 사람에게 공유 · 링크 복사, 정렬 · 2/3/4열(두 손가락 · Ctrl+휠) · 당겨서 새로 고침 |
| 뷰어 | 좌우로 넘기기 · 두 번 눌러/두 손가락 확대, 동영상 재생 바, 정보, 슬라이드쇼, 전체 화면, 하트 · 댓글, ⋯ 메뉴(저장 · 공유 · 프로필 사진으로 · 이동 · 복사 · 이름 바꾸기 · 삭제) |
| 지도 앨범 | 촬영 위치가 있는 사진을 Google 지도에 묶어 찍고, 누르면 그 위치 사진만 그리드로 |
| 일정 | 그룹 캘린더 달력(만든 사람 색 · 공휴일 · 멤버 생일 · 사진 찍은 날), 그날 시트(끌어서 반/펼침), 일정 추가 · 수정 · 복사 · 삭제(반복 · 하루 종일 · 장소 찾기 · 메모) |
| 설정 | 프로필 사진 · 내 정보(닉네임 · 생일) · 사진 열 수 · Google Drive 사용량 · 용량 정리(큰 파일 · 중복) · 로그아웃 |

### 안드로이드 앱과 다른 점

- 없앤 기능: 푸시 알림, 그룹 대화(채팅 탭), 앱 잠금(지문), 홈 화면 위젯, 이 휴대폰 사진첩 탭, 동영상 촬영 위치 읽기, 캐시 비우기(브라우저가 관리).
- 사진 추가는 기기 파일 고르기로, "이 휴대폰에 저장"은 브라우저 다운로드로, "공유"는 휴대폰 공유 창(Web Share, 안 되면 사람에게 공유 창)으로 합니다.
- 휴대폰 뒤로 가기는 브라우저 기록으로 처리합니다(시트 · 창 → 폴더 → 탭 순으로 닫힘).

## 폴더 구조

```
web/
  public/            마스코트 · 로고 · 앱 아이콘 · 서비스 워커(글꼴 Jua · Gowun Dodum 은 Google Fonts)
  scripts/           문구 · 아이콘 생성기와 원본
  src/
    lib/             auth(Google 로그인) · drive · calendar · supabase · dates · back(뒤로 가기) · scheduleLogic
    store/           groups · groupActions · album · schedule (zustand)
    components/      pm(공통) · GroupBar · gallery · gallerySheets · pickers
    screens/         AuthScreen · AlbumTab · MediaViewer · MapAlbum · ScheduleTab · EventEditor · SettingsTab · SubScreens
supabase/            schema.sql(v4) · 정리 SQL
```
