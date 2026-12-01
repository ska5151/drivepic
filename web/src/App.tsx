import { useEffect, useRef, useState } from 'react'
import { C, body, jua } from './theme'
import { t } from './strings'
import { reconnect, restoreSession, useAuth } from './lib/auth'
import { useBack } from './lib/back'
import { BlossomLoader, LAYER_TOP, ToastHost } from './components/pm'
import { BottomNav, NAV_HEIGHT, type Tab } from './components/gallery'
import { SideNav } from './components/SideNav'
import { SIDEBAR_WIDTH, useWide } from './lib/layout'
import { GroupDialogs } from './components/GroupBar'
import { AuthScreen } from './screens/AuthScreen'
import { AlbumTab } from './screens/AlbumTab'
import { ScheduleTab } from './screens/ScheduleTab'
import { SettingsTab } from './screens/SettingsTab'
import { hydrateGroups, refreshGroups, resetGroups, useGroups } from './store/groups'
import { goHome, openDay, recheckAlbum, refresh, useAlbum } from './store/album'
import { goToday, loadMonth } from './store/schedule'

/** 앱 틀: 로그인 확인 → 로그인 화면 또는 하단 탭(일정 · 앨범 · 설정). */
export function App() {
  const status = useAuth((a) => a.status)
  const wide = useWide()
  useEffect(() => { restoreSession() }, [])
  useEffect(() => {
    if (status === 'signedIn') {
      // 지난번 그룹 상태를 먼저 보여 주고(앨범을 바로 열기 시작), 서버에서 새로 받습니다.
      const email = useAuth.getState().email
      if (email) hydrateGroups(email)
      refreshGroups(true)
    }
    if (status === 'signedOut') resetGroups()
  }, [status])
  // 다른 탭에서 돌아오면 그룹 상태(그룹에 넣어졌는지 등)를 확인합니다.
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible' && useAuth.getState().status === 'signedIn') refreshGroups() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  return (
    <div id="frame" className="app-frame">
      {status === 'checking' ? <Splash /> : status === 'signedOut' ? <AuthScreen /> : <Main />}
      <ToastHost bottom={status === 'signedIn' && !wide ? NAV_HEIGHT + 92 : 40} />
    </div>
  )
}

function Splash() {
  return (
    <div style={{ position: 'absolute', inset: 0, background: C.Ivory, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18 }}>
      <BlossomLoader />
      <div style={{ ...jua(17, 1.4), color: C.CocoaDark }}>{t('auth_screen_005')}</div>
    </div>
  )
}

function Main() {
  const [tab, setTab] = useState<Tab>('Albums')
  const [dayFromSchedule, setDayFromSchedule] = useState(false)
  const [settingsKey, setSettingsKey] = useState(0)
  const wide = useWide()
  const expired = useAuth((a) => a.expired)
  const needsNickname = useGroups((g) => g.loaded && !!g.me && !g.me.nickname)
  const albumHome = useAlbum((a) => a.crumbs.length <= 1 && !a.allMedia && !a.map)
  const dayFilter = useAlbum((a) => a.dayFilter)
  useEffect(() => { if (!dayFilter) setDayFromSchedule(false) }, [dayFilter])
  // 로그인이 만료됐다가 "다시 로그인"으로 이어지면, 그동안 실패한 그룹 · 일정 · 앨범을 다시 받습니다.
  const wasExpired = useRef(false)
  useEffect(() => {
    if (expired) wasExpired.current = true
    else if (wasExpired.current) {
      wasExpired.current = false
      refreshGroups(true)
      loadMonth()
      if (useAlbum.getState().albumVisible === false) recheckAlbum()
      else refresh(false, true)
    }
  }, [expired])

  // 뒤로 가기: 일정 · 설정 탭 → 앨범 탭
  useBack(tab !== 'Albums', () => setTab('Albums'))

  const onTab = (next: Tab) => {
    if (next === tab) {
      // 보고 있는 탭을 한 번 더 누르면 맨 위로(일정은 오늘로)
      if (next === 'Albums') goHome()
      if (next === 'Schedule') goToday()
      if (next === 'Settings') setSettingsKey((k) => k + 1)
      return
    }
    if (next === 'Schedule') loadMonth()
    if (next === 'Albums' && tab !== 'Albums' && !albumHome) goHome()
    setTab(next)
  }

  return (
    <>
      {/* 웹(PC) 배치: 왼쪽 사이드바 오른쪽이 본문. 휴대폰 배치: 화면 전체가 본문 + 하단 탭 */}
      <div style={{ position: 'absolute', top: 0, bottom: 0, right: 0, left: wide ? SIDEBAR_WIDTH : 0 }}>
        <div style={{ position: 'absolute', inset: 0, visibility: tab === 'Albums' ? 'visible' : 'hidden' }}>
          <AlbumTab active={tab === 'Albums'} dayFromSchedule={dayFromSchedule} onBackToSchedule={() => setTab('Schedule')} />
        </div>
        {tab === 'Schedule' && (
          <ScheduleTab
            onOpenPhotos={useAlbum.getState().rootId ? (day) => { setDayFromSchedule(true); openDay(day); setTab('Albums') } : null}
          />
        )}
        {tab === 'Settings' && <SettingsTab scrollKey={settingsKey} />}
      </div>
      {wide ? <SideNav current={tab} onTab={onTab} settingsDot={needsNickname} /> : <BottomNav current={tab} onTab={onTab} settingsDot={needsNickname} />}
      <GroupDialogs />
      {expired && (
        <div
          style={{
            position: 'absolute', top: 'calc(10px + var(--safe-t))', zIndex: LAYER_TOP + 1,
            ...(wide ? { left: `calc(50% + ${SIDEBAR_WIDTH / 2}px)`, transform: 'translateX(-50%)', width: 'min(560px, calc(100% - 320px))' } : { left: 12, right: 12 }), borderRadius: 18, background: C.WarnBg, border: `1px solid ${C.WarnBorder}`,
            boxShadow: '0 6px 20px rgba(0,0,0,0.12)', padding: '10px 8px 10px 14px', display: 'flex', alignItems: 'center', gap: 10,
          }}
        >
          <span style={{ ...body(13, 1.4), color: C.WarnText, flex: 1 }}>{t('gallery_view_model_062')}</span>
          <button type="button" className="press" onClick={reconnect} style={{ borderRadius: 999, background: C.CoralPink, padding: '8px 14px', ...jua(13.5), color: '#fff', flex: 'none' }}>
            {t('gallery_view_model_056')}
          </button>
        </div>
      )}
    </>
  )
}
