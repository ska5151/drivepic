import { create } from 'zustand'
import { browserInfo, isStandalone } from './browser'

/**
 * 앱 설치(PWA). 브라우저가 설치 조건(매니페스트 · 아이콘 · 서비스 워커 · https)을 확인하면 `beforeinstallprompt` 를 보내고,
 * 그 이벤트를 받아 두었다가 설정의 "앱 설치" 버튼으로 설치 창을 띄웁니다.
 *
 * - available: 설치할 수 있음(크롬 · 엣지 · 삼성 인터넷 등)
 * - ios: iPhone · iPad — 설치 창이 없어 "공유 › 홈 화면에 추가" 안내
 * - installed: 이미 설치한 앱으로 열었거나 방금 설치함
 * - unsupported: 이 브라우저에서는 설치할 수 없음(버튼을 숨김)
 */

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
export type InstallState = 'available' | 'ios' | 'installed' | 'unsupported'

let deferred: PromptEvent | null = null

function initial(): InstallState {
  if (isStandalone()) return 'installed'
  const b = browserInfo()
  if (b.ios && !b.inApp) return 'ios'
  return 'unsupported'
}

export const useInstall = create<{ state: InstallState }>(() => ({ state: initial() }))

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  deferred = e as PromptEvent
  useInstall.setState({ state: 'available' })
})

window.addEventListener('appinstalled', () => {
  deferred = null
  useInstall.setState({ state: 'installed' })
})

/** 설치 창을 띄웁니다. 설치하면 true. */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false
  const e = deferred
  deferred = null
  await e.prompt()
  const { outcome } = await e.userChoice
  useInstall.setState({ state: outcome === 'accepted' ? 'installed' : 'unsupported' })
  return outcome === 'accepted'
}
