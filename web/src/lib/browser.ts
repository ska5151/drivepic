/**
 * 배포 링크를 열었을 때 크롬 → (없으면) 엣지 → (없으면) 지금 브라우저(기본) 순서로 엽니다.
 *
 * - 웹 페이지는 브라우저를 직접 고를 수 없어서, 휴대폰은 "그 앱으로 열기" 주소를 씁니다.
 *   Android: `intent://…;package=com.android.chrome` → 없으면 브라우저가 대신 여는 주소(browser_fallback_url)로 돌아와 엣지 → 그다음은 그대로.
 *   iPhone: `googlechromes://` → `microsoft-edge-https://` → 앱 안 브라우저(카카오톡 등)면 Safari 로.
 * - 카카오톡 · 인스타그램 같은 앱 안 브라우저는 Google 로그인을 막으므로(disallowed_useragent) 꼭 빠져나가야 합니다.
 * - PC 는 크롬을 띄울 방법이 없어, Windows 에서만 엣지(`microsoft-edge:`)를 엽니다.
 * - 이미 크롬 · 엣지이거나, 설치한 앱(PWA)으로 열었거나, https 가 아닌(개발) 주소면 아무것도 하지 않습니다.
 * - 한 번 시도해 실패한 기기는 30일 동안 다시 시도하지 않습니다(없는 앱을 부를 때 뜨는 오류 창을 반복하지 않게).
 */

const STAGE = 'ob' // 주소 뒤에 붙는 단계: c = 크롬 없음(엣지 시도), e = 엣지도 없음(그대로)
const TRIED_KEY = 'uribom.browserTried'
const RETRY_AFTER = 30 * 86_400_000

export type BrowserInfo = {
  android: boolean
  ios: boolean
  windows: boolean
  /** 카카오톡 · 네이버 · 인스타그램 · 페이스북 · 라인 · 안드로이드 웹뷰 등 앱 안 브라우저. */
  inApp: boolean
  chrome: boolean
  edge: boolean
}

export function browserInfo(ua = navigator.userAgent): BrowserInfo {
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1)
  const android = /Android/i.test(ua)
  const inApp = /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|FB_IAB|Line\/|DaumApps|everytimeApp|Snapchat|; wv\)/i.test(ua)
  const edge = /EdgA\/|EdgiOS\/|Edg\//.test(ua)
  const other = /SamsungBrowser|OPR\/|Opera|Whale|YaBrowser|UCBrowser|MiuiBrowser|HuaweiBrowser|Firefox|FxiOS/i.test(ua)
  const chrome = !inApp && !edge && !other && (ios ? /CriOS\//.test(ua) : /Chrome\/\d/.test(ua))
  return { android, ios, windows: /Windows/i.test(ua), inApp, chrome, edge: edge && !inApp }
}

/** 설치한 앱(PWA)으로 열었는지. */
export function isStandalone(): boolean {
  return matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

function withStage(stage: string): string {
  const u = new URL(location.href)
  u.searchParams.set(STAGE, stage)
  return u.toString()
}

function cleanUrl(): URL {
  const u = new URL(location.href)
  u.searchParams.delete(STAGE)
  return u
}

/** [next] 를 열고, 그 앱이 열리지 않아 이 페이지가 계속 보이면 [ms] 뒤 [orElse]. */
function tryOpen(next: string, ms: number, orElse: () => void) {
  let left = false
  const onHide = () => { if (document.visibilityState === 'hidden') left = true }
  document.addEventListener('visibilitychange', onHide)
  window.addEventListener('pagehide', onHide)
  location.href = next
  setTimeout(() => {
    document.removeEventListener('visibilitychange', onHide)
    if (!left) orElse()
  }, ms)
}

function markTried() {
  localStorage.setItem(TRIED_KEY, String(Date.now()))
}

/** 앱을 켤 때 한 번 부릅니다. 다른 브라우저로 넘기는 중이면 true. */
export function openInPreferredBrowser(): boolean {
  if (location.protocol !== 'https:' || isStandalone()) return false
  const b = browserInfo()
  const stage = new URL(location.href).searchParams.get(STAGE)
  const done = () => history.replaceState(history.state, '', cleanUrl().toString())
  if (b.chrome || b.edge) {
    if (stage) done()
    return false
  }
  const tried = Number(localStorage.getItem(TRIED_KEY) ?? 0)
  // 앱 안 브라우저는 로그인이 막히므로 늘 시도하고, 일반 브라우저는 실패한 뒤 30일 동안 다시 시도하지 않습니다.
  if (!b.inApp && Date.now() - tried < RETRY_AFTER) {
    if (stage) done()
    return false
  }
  const target = cleanUrl()
  const hostPath = `${target.host}${target.pathname}${target.search}${target.hash}`

  if (b.android) {
    if (stage === 'e') { markTried(); done(); return false }
    const pkg = stage === 'c' ? 'com.microsoft.emmx' : 'com.android.chrome'
    const fallback = withStage(stage === 'c' ? 'e' : 'c')
    const intent = `intent://${hostPath}#Intent;scheme=https;package=${pkg};S.browser_fallback_url=${encodeURIComponent(fallback)};end`
    // 앱 안 브라우저가 인텐트를 무시하면 2.5초 뒤 다음 단계로
    tryOpen(intent, 2500, () => location.replace(fallback))
    return true
  }

  if (b.ios) {
    markTried()
    tryOpen(`googlechromes://${hostPath}`, 1500, () =>
      tryOpen(`microsoft-edge-https://${hostPath}`, 1500, () => {
        // 둘 다 없음: 앱 안 브라우저면 Safari(기본)로, 아니면 그대로
        if (/KAKAOTALK/i.test(navigator.userAgent)) location.href = `kakaotalk://web/openExternal?url=${encodeURIComponent(target.toString())}`
        else if (/Line\//i.test(navigator.userAgent)) { target.searchParams.set('openExternalBrowser', '1'); location.href = target.toString() }
      }))
    return true
  }

  if (b.windows) {
    markTried()
    location.href = `microsoft-edge:${target.toString()}`
    return true
  }
  return false
}
