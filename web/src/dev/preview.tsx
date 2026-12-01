/**
 * 개발용 미리보기(배포 빌드에는 들어가지 않음): 가짜 로그인 · 그룹 · 사진 · 일정으로 로그인 뒤 화면을 봅니다.
 * http://localhost:5173/preview.html?tab=Albums|Schedule|Settings
 * Google 로그인 창은 뜨지 않게 막아 두므로 실제 Drive · 캘린더 · 서버 요청은 끝나지 않고 기다리기만 합니다.
 */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../styles.css'
import { App } from '../App'
import { useAuth } from '../lib/auth'
import { useGroups, type Group, type Member } from '../store/groups'
import { useAlbum } from '../store/album'
import { useSchedule } from '../store/schedule'
import type { Media } from '../lib/drive'
import { addDays, today } from '../lib/dates'

// Google 로그인: 응답하지 않는 가짜(토큰 요청이 끝나지 않음)
;(window as unknown as { google: unknown }).google = {
  accounts: { oauth2: { initTokenClient: () => ({ requestAccessToken: () => undefined }), revoke: () => undefined, hasGrantedAllScopes: () => true } },
}
localStorage.setItem('uribom.account', 'me@example.com')

const member = (email: string, nickname: string, owner = false, birthday?: string): Member => ({
  email, nickname, owner, registered: true, displayName: nickname, id: email, birthday,
})
const group: Group = {
  id: 'g1',
  name: '우리 가족',
  ownerEmail: 'me@example.com',
  members: [member('me@example.com', '봄이', true, '1995-12-03'), member('mom@example.com', '엄마', false, `1970-${today().slice(5, 7)}-18`), member('dad@example.com', '아빠')],
  album: { id: 'album', name: '우리 가족 앨범' },
  calendar: { id: 'cal', name: '우리 가족' },
}
const imgs = ['/img/viewnyang_face.png', '/img/viewnyang_camera.png', '/img/viewnyang_explorer.png', '/img/mascot_sprout.webp', '/img/mascot_sprout_solo.webp']
const uploaders = [['me@example.com', '봄이'], ['mom@example.com', '엄마'], ['dad@example.com', '아빠']]
const now = Date.now()
const media: Media[] = Array.from({ length: 23 }, (_, i) => ({
  id: 'm' + i,
  name: `IMG_${2000 + i}.jpg`,
  mimeType: i % 7 === 3 ? 'video/mp4' : 'image/jpeg',
  thumb: `${imgs[i % imgs.length]}?v=s220`,
  createdTime: now - i * 0.9 * 86_400_000,
  isVideo: i % 7 === 3,
  durationMs: 42_000,
  uploaderEmail: uploaders[i % 3][0],
  uploaderName: uploaders[i % 3][1],
  lat: i % 4 === 0 ? 37.5 + i * 0.01 : undefined,
  lng: i % 4 === 0 ? 127 + i * 0.01 : undefined,
}))
// 그때 오늘: 1년 전 · 3년 전 오늘 찍은 사진
const yearsAgo = (n: number, h: number) => { const x = new Date(); x.setFullYear(x.getFullYear() - n); x.setHours(h, 0, 0, 0); return x.getTime() }
media.push(...[[1, 10], [1, 13], [1, 18], [3, 11]].map(([n, h], i): Media => ({
  id: 'old' + i, name: `OLD_${i}.jpg`, mimeType: 'image/jpeg', thumb: `${imgs[(i + 2) % imgs.length]}?v=s220`, createdTime: yearsAgo(n, h), isVideo: false,
  uploaderEmail: uploaders[i % 3][0], uploaderName: uploaders[i % 3][1],
})))
// ?view=Week: 일정 탭 주간 보기
if (new URLSearchParams(location.search).get('view') === 'Week') localStorage.setItem('uribom.scheduleView', 'Week')
else localStorage.removeItem('uribom.scheduleView')
const folders = ['봄 나들이', '2025 여름 제주도 가족 여행 사진 모음', '생일 파티', '일상'].map((name, i) => ({ id: 'f' + i, name, kind: 'normal' as const, modifiedTime: now - i * 1e7 }))

useAlbum.setState({
  rootId: 'album',
  crumbs: [{ id: 'album', name: '우리 가족 앨범' }],
  albumVisible: true,
  spaceMedia: media,
  spaceLoaded: true,
  contents: { album: { folders, media: media.slice(0, 6), loading: false, loadingMore: false, error: null, loaded: true } },
  previews: {
    f0: { covers: media.slice(0, 3), photoCount: 24, videoCount: 2, mediaCount: 26, folderCount: 0, countCapped: false },
    f1: { covers: media.slice(3, 4), photoCount: 8, videoCount: 0, mediaCount: 8, folderCount: 1, countCapped: false },
    f2: { covers: [], photoCount: 0, videoCount: 0, mediaCount: 0, folderCount: 0, countCapped: false },
    f3: { covers: media.slice(5, 8), photoCount: 100, videoCount: 3, mediaCount: 103, folderCount: 2, countCapped: true },
  },
})
useGroups.setState({
  configured: true,
  loaded: true,
  me: group.members[0],
  groups: [
    group,
    { ...group, id: 'g2', name: '대학 친구들', ownerEmail: 'friend@example.com', members: [member('friend@example.com', '민지', true), group.members[0]] },
    { ...group, id: 'g3', name: '한빛고등학교 3학년 2반 졸업 10주년 모임 사진첩', ownerEmail: 'me@example.com', members: [group.members[0], member('a@example.com', '지수'), member('b@example.com', '현우'), member('c@example.com', '서연'), member('d@example.com', '민준')] },
  ],
  selectedId: 'g1',
  marks: { m0: { myHeart: true, otherHeart: true, comments: 2 }, m2: { myHeart: false, otherHeart: false, comments: 1 } },
  feed: [{ fileId: 'm0', comment: { id: 'c1', body: '여기 정말 예쁘다! 다음에 또 가요 🌸', mine: false, createdAt: now - 3_600_000, authorEmail: 'mom@example.com' } }],
})
const d = today()
const at = (day: string, h: number) => { const x = new Date(`${day}T00:00:00`); x.setHours(h); return x.getTime() }
useSchedule.setState({
  access: 'Connected',
  events: [
    { id: 'e1', title: '가족 저녁', allDay: false, start: at(d, 18), end: at(d, 20), createdBySelf: true, location: '성수동' },
    { id: 'e2', title: '제주 여행', allDay: true, start: at(addDays(d, 3), 0), end: at(addDays(d, 6), 0), createdBySelf: false, creatorEmail: 'mom@example.com' },
    { id: 'e4', title: '아침 산책', allDay: false, start: at(d, 7), end: at(d, 8), createdBySelf: false, creatorEmail: 'mom@example.com' },
    { id: 'e5', title: '장보기', allDay: false, start: at(d, 18) + 1_800_000, end: at(d, 19) + 1_800_000, createdBySelf: false, creatorEmail: 'dad@example.com', location: '마트' },
    { id: 'e3', title: '병원', allDay: false, start: at(addDays(d, -2), 10), end: at(addDays(d, -2), 11), createdBySelf: false, creatorEmail: 'dad@example.com' },
  ],
  holidays: new Map([[addDays(d, 8), [{ name: '공휴일', dayOff: true }]]]),
})
useAuth.setState({ status: 'signedIn', email: 'me@example.com' })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// ?tab=Schedule · Settings 이면 그 탭을 누릅니다.
const tab = new URLSearchParams(location.search).get('tab')
if (tab) setTimeout(() => (document.querySelectorAll('nav button')[tab === 'Schedule' ? 0 : tab === 'Settings' ? 2 : 1] as HTMLElement)?.click(), 300)

// ?open=picker · editor · viewer · add · day 이면 그 창을 엽니다.
const open = new URLSearchParams(location.search).get('open')
const click = (sel: string, i = 0) => (document.querySelectorAll(sel)[i] as HTMLElement | undefined)?.click()
if (open) setTimeout(() => {
  if (open === 'picker') click('[aria-label="' + document.querySelector('[aria-label]')?.getAttribute('aria-label') + '"]')
  if (open === 'editor') click('button[aria-label]', 1)
  if (open === 'viewer') click('.scroll-x [role="button"], .hover-lift[role="button"]')
  if (open === 'add') { click('button[aria-label="추가하기"]'); setTimeout(() => click('.pop button', 1), 200) }
  if (open === 'day') click('[data-day="' + today() + '"]')
}, 700)

// ?open=delete: 일정 탭에서 오늘 → 첫 일정 → 삭제를 차례로 누릅니다(삭제 확인 창이 맨 위에 떠야 함).
const clickText = (text: string) => ([...document.querySelectorAll('button, [role="button"]')].reverse().find((el) => el.textContent?.includes(text)) as HTMLElement | undefined)?.click()
if (open === 'delete') {
  setTimeout(() => click('[data-day="' + today() + '"]'), 700)
  setTimeout(() => clickText('가족 저녁'), 1100)
  setTimeout(() => clickText('삭제'), 1600)
}

// ?install=available|ios|installed: 설정의 앱 설치 칸 모양 보기
const install = new URLSearchParams(location.search).get('install')
if (install) import('../lib/install').then(({ useInstall }) => useInstall.setState({ state: install as 'available' }))

// ?open=copy|move: 사진 하나를 골라 복사 · 이동 → 위치 시트 → 맨 위(앨범) 줄을 누릅니다.
if (open === 'copy' || open === 'move') {
  setTimeout(() => useAlbum.setState({ selectionMode: true, selected: ['m0'] }), 600)
  setTimeout(() => clickText(open === 'copy' ? '복사' : '이동'), 1000)
  // 위치 시트(맨 위에 뜬 시트) 안의 앨범 줄만 누릅니다
  setTimeout(() => {
    const sheets = document.querySelectorAll('.slide-up, .sheet-card')
    const row = [...(sheets[sheets.length - 1]?.querySelectorAll('[role="button"]') ?? [])].find((el) => el.textContent?.includes('우리 가족 앨범')) as HTMLElement | undefined
    row?.click()
  }, 1800)
  setTimeout(() => { (window as unknown as { __log: string }).__log = document.body.innerText.slice(0, 2000) }, 2600)
}

// ?w=360: 앱 폭을 좁혀 작은 휴대폰에서 글자가 잘리는지 봅니다(헤드리스 창은 약 500px 아래로 줄일 수 없음).
const narrow = new URLSearchParams(location.search).get('w')
if (narrow) {
  // 좁힌 폭에서는 휴대폰 배치로 봅니다(창이 넓어도 웹 배치로 바뀌지 않게).
  import('../lib/layout').then((m) => m.forceNarrow())
  const st = document.createElement('style')
  st.textContent = `.app-frame { max-width: ${Number(narrow)}px !important; }`
  document.head.appendChild(st)
}
// ?sel=media|folders: 선택 모드(하단 선택 바)
const sel = new URLSearchParams(location.search).get('sel')
if (sel === 'media') setTimeout(() => useAlbum.setState({ selectionMode: true, selected: ['m0', 'm1'] }), 500)
if (sel === 'folders') setTimeout(() => useAlbum.setState({ folderSelectionMode: true, selectedFolders: ['f0'] }), 500)
// ?scroll=n: 앨범 목록을 n px 내린 모습
const scroll = Number(new URLSearchParams(location.search).get('scroll') ?? 0)
if (scroll) setTimeout(() => document.getElementById('album-scroll')?.scrollTo({ top: scroll }), 800)
// ?open=edit: 일정 탭에서 오늘 → 첫 일정(수정 창까지만)
if (open === 'edit') {
  setTimeout(() => click('[data-day="' + today() + '"]'), 700)
  setTimeout(() => clickText('가족 저녁'), 1100)
}
// ?open=share: 사진 하나를 골라 공유(사람에게 공유 창)
if (open === 'share') {
  setTimeout(() => useAlbum.setState({ selectionMode: true, selected: ['m0'] }), 500)
  setTimeout(() => clickText('공유'), 900)
}

// ?open=all: 앨범 홈의 "전체보기"
if (open === 'all') setTimeout(() => import('../store/album').then((m) => m.openAllMedia()), 700)

// ?group=g3: 이름이 긴 그룹을 고른 모습
const pickGroup = new URLSearchParams(location.search).get('group')
if (pickGroup) useGroups.setState({ selectedId: pickGroup })

// ?albumName=…: 앨범 이름 바꿔 보기(긴 이름 확인)
const albumName = new URLSearchParams(location.search).get('albumName')
if (albumName) useAlbum.setState((st) => ({ crumbs: [{ ...st.crumbs[0], name: albumName }, ...st.crumbs.slice(1)] }))
// ?cols=3: 사진 · 폴더 열 수
const cols = Number(new URLSearchParams(location.search).get('cols') ?? 0)
if (cols) useAlbum.setState((st) => ({ prefs: { ...st.prefs, gridColumns: cols } }))
// ?longnames=1: 긴 닉네임(12자) · 긴 파일 이름
if (new URLSearchParams(location.search).get('longnames')) {
  useGroups.setState((st) => ({
    groups: st.groups.map((g) => ({ ...g, members: g.members.map((m) => (m.email === 'mom@example.com' ? { ...m, nickname: '엄마는최고야사랑해요', displayName: '엄마는최고야사랑해요' } : m)) })),
  }))
  useAlbum.setState((st) => ({ spaceMedia: st.spaceMedia.map((m) => (m.id === 'm0' ? { ...m, name: 'KakaoTalk_20251129_153012345_01.jpg' } : m)) }))
}
