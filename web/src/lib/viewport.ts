/**
 * 앱 틀 높이(--app-h)를 지금 실제로 보이는 높이(window.innerHeight)로 맞춥니다.
 *
 * 휴대폰에서 처음 열 때(특히 카카오톡 같은 다른 앱에서 크롬으로 넘어온 직후) 주소창 · 도구 막대가
 * 자리를 잡기 전 값으로 100dvh 가 크게 계산되거나 늦게 바뀌어, 하단 탭이 화면 아래로 밀려 잘리는 일이
 * 가끔 있습니다. 그래서 크기가 바뀔 때마다, 그리고 켠 직후 몇 번 더 높이를 다시 잽니다.
 */

const root = document.documentElement
let last = 0

function sync() {
  // 두 손가락으로 확대한 동안은 보이는 높이가 줄어드니 재지 않습니다.
  if ((window.visualViewport?.scale ?? 1) > 1.01) return
  const h = Math.round(window.innerHeight)
  if (h > 0 && h !== last) {
    last = h
    root.style.setProperty('--app-h', `${h}px`)
  }
}

/** 켠 직후 · 돌아온 직후처럼 브라우저 막대가 아직 움직이는 동안 여러 번 다시 잽니다. */
function settle() {
  sync()
  requestAnimationFrame(sync)
  for (const ms of [100, 300, 700, 1500, 3000]) setTimeout(sync, ms)
}

// 지난번 문서 스크롤 위치가 되살아나 앱 틀이 밀려 올라간 채로 보이지 않게
if ('scrollRestoration' in history) history.scrollRestoration = 'manual'
window.scrollTo(0, 0)

settle()
window.addEventListener('resize', sync)
window.visualViewport?.addEventListener('resize', sync)
window.addEventListener('orientationchange', settle)
window.addEventListener('pageshow', settle)
window.addEventListener('load', settle)
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') settle() })
