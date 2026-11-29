# AGENTS.md

이 저장소에서 작업하는 AI 코딩 에이전트를 위한 지침입니다.

## 응답 언어

- **모든 답변은 한국어로 작성합니다.** 사용자가 다른 언어로 질문하더라도, 별도 요청이 없으면 한국어로 답합니다.
- 진행 상황 안내, 작업 요약, 질문, 오류 설명 등 사용자에게 보이는 모든 문장에 적용됩니다.
- 코드, 명령어, 파일 경로, API·클래스 이름, 로그 원문은 번역하지 않고 그대로 씁니다.
- 코드 주석과 화면 문구(`web/scripts/strings.xml` · `web/src/strings.web.ts`)도 기존 코드처럼 한국어로 작성합니다.
- 커밋 메시지는 사용자가 따로 정하지 않았다면 한국어로 작성합니다.

## 프로젝트 개요

- Google Drive 폴더를 그룹 앨범으로 함께 보는 **우리봄(DrivePic) 웹 앱** (명세: [docs/init.md](docs/init.md), 설계 메모: [README.md](README.md))
- Vite + React 19 + TypeScript, 상태는 zustand, 서버는 Supabase RPC(`supabase/schema.sql`), Google Drive · Calendar REST API
- 모바일에서 예전 안드로이드 앱과 똑같이 보이도록 색 · 글꼴 · 크기를 `web/src/theme.ts` · `web/src/components/pm.tsx` 에 맞춰 둡니다.
- 트레이드마크 캐릭터: **뷰냥** (원화: `assets/View-nyang.png`)

## 빌드 및 테스트

```bash
cd web
npm install
npm run build   # tsc 타입 검사 + vite 빌드
npm test        # vitest
```

- 화면 문구는 `t('키')` 로 씁니다(`web/src/strings.ts`). 새 문구는 `web/scripts/strings.xml` 에 넣고 `npm run gen`, 웹 전용이면 `src/strings.web.ts`.
