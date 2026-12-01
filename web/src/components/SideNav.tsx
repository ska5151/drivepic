import { C, EventMine, body, jua } from '../theme'
import { Icon, type IconName } from '../icons'
import { t } from '../strings'
import { useAuth } from '../lib/auth'
import { SIDEBAR_WIDTH } from '../lib/layout'
import { Avatar, OneLine, UribomLogo } from './pm'
import { GroupBar } from './GroupBar'
import { photoOf, useGroups } from '../store/groups'
import type { Tab } from './gallery'

/**
 * 웹(PC) 배치 왼쪽 사이드바: 로고 · 그룹 고르기 · 메뉴(일정 · 앨범 · 설정) · 아래쪽 내 프로필.
 * 휴대폰 배치의 하단 탭(BottomNav)을 대신합니다. 메뉴 순서는 하단 탭과 같습니다.
 */
export function SideNav({ current, onTab, settingsDot }: { current: Tab | null; onTab: (t: Tab) => void; settingsDot: boolean }) {
  const configured = useGroups((g) => g.configured)
  return (
    <aside
      style={{
        position: 'absolute', left: 0, top: 0, bottom: 0, width: SIDEBAR_WIDTH, zIndex: 20, background: C.Ivory, borderRight: `1px solid ${C.Biscuit}`,
        display: 'flex', flexDirection: 'column', padding: '26px 16px 18px', overflow: 'hidden',
      }}
    >
      <button type="button" className="press" onClick={() => onTab('Albums')} aria-label={t('nav_albums')} style={{ ['--press-scale' as string]: 0.97, alignSelf: 'flex-start', padding: '0 8px' }}>
        <UribomLogo markSize={38} fontSize={30} gap={8} />
      </button>

      {configured && (
        <>
          <SideLabel text={t('web_side_group')} style={{ marginTop: 28 }} />
          <GroupBar inSidebar />
        </>
      )}

      <SideLabel text={t('web_side_menu')} style={{ marginTop: configured ? 20 : 28 }} />
      <nav style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <SideItem tab="Schedule" icon="Calendar" label={t('nav_schedule')} current={current} onTab={onTab} />
        <SideItem tab="Albums" icon="Album" label={t('nav_albums')} current={current} onTab={onTab} />
        <SideItem tab="Settings" icon="Settings" label={t('nav_settings')} current={current} onTab={onTab} dot={settingsDot} />
      </nav>

      <div style={{ flex: 1, minHeight: 16 }} />
      <img src="/img/viewnyang_camera.png" alt="" style={{ width: 112, alignSelf: 'center', opacity: 0.95, marginBottom: 10, objectFit: 'contain' }} />
      <ProfileCard onClick={() => onTab('Settings')} />
    </aside>
  )
}

function SideLabel({ text, style }: { text: string; style?: React.CSSProperties }) {
  return <div style={{ ...jua(12.5), color: C.CocoaHint, letterSpacing: 0.5, padding: '0 10px 8px', ...style }}>{text}</div>
}

function SideItem({ tab, icon, label, current, onTab, dot = false }: { tab: Tab; icon: IconName; label: string; current: Tab | null; onTab: (t: Tab) => void; dot?: boolean }) {
  const on = current === tab
  const fg = on ? C.CoralText : C.CocoaDark
  return (
    <button
      type="button"
      className={on ? 'press' : 'press hover-row'}
      aria-current={on ? 'page' : undefined}
      onClick={() => onTab(tab)}
      style={{
        ['--press-scale' as string]: 0.98, ['--hover-bg' as string]: C.Oat, height: 50, borderRadius: 16, background: on ? C.CoralSoft : 'transparent',
        padding: '0 14px', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left',
      }}
    >
      <span style={{ position: 'relative', display: 'flex' }}>
        <Icon name={icon} size={22} color={on ? C.CoralText : C.CocoaMuted} />
        {dot && <span style={{ position: 'absolute', top: -2, right: -4, width: 8, height: 8, borderRadius: '50%', background: C.CoralPink, border: `1.5px solid ${C.Ivory}` }} />}
      </span>
      <span style={{ ...jua(16, 1.1), color: fg, flex: 1 }}>{label}</span>
    </button>
  )
}

/** 사이드바 아래 내 프로필(누르면 설정). */
function ProfileCard({ onClick }: { onClick: () => void }) {
  const email = useAuth((a) => a.email)
  const me = useGroups((g) => g.me)
  useGroups((g) => g.photoOverride)
  const name = me?.nickname ?? me?.displayName ?? email?.split('@')[0] ?? ''
  return (
    <button
      type="button"
      className="press hover-row"
      onClick={onClick}
      style={{
        ['--press-scale' as string]: 0.98, ['--hover-bg' as string]: C.Cream, borderRadius: 18, background: '#fff', border: `1px solid ${C.Biscuit}`,
        padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', flex: 'none',
      }}
    >
      <div style={{ width: 38, height: 38, borderRadius: '50%', background: EventMine.accent, padding: 2, flex: 'none' }}>
        <Avatar name={name || '?'} photo={photoOf(email)} size={34} colors={[EventMine.bg, EventMine.fg]} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <OneLine text={name} style={{ ...jua(14.5, 1.2), color: C.Cocoa }} />
        <OneLine text={email ?? ''} style={{ ...body(11.5, 1.3), color: C.CocoaHint }} />
      </div>
      <Icon name="ChevronRight" size={16} color={C.Pebble} />
    </button>
  )
}
