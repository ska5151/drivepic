import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { App } from './App'
import { openInPreferredBrowser } from './lib/browser'
import './lib/install'
import './lib/viewport'

/**
 * 미디어 서비스 워커(public/media-sw.js)를 켭니다. 원본 사진 · 동영상 주소가 이 워커를 거쳐야 하므로,
 * 워커가 이 페이지를 맡을 때까지(처음 설치 최대 2초, 강력 새로 고침 최대 0.8초) 기다린 뒤 화면을 그립니다.
 */
async function startMediaWorker() {
  if (!('serviceWorker' in navigator)) return
  try {
    const reg = await navigator.serviceWorker.register('/media-sw.js', { scope: '/' })
    if (navigator.serviceWorker.controller) return
    await new Promise<void>((resolve) => {
      const done = () => resolve()
      navigator.serviceWorker.addEventListener('controllerchange', done, { once: true })
      // 이미 켜져 있는 워커(강력 새로 고침)면 바로 맡아 달라고 부탁합니다. 처음 설치면 켜지는 대로 맡습니다.
      reg.active?.postMessage('claim')
      setTimeout(done, reg.active ? 800 : 2000)
    })
  } catch {
    // 워커를 못 켜면(사생활 보호 모드 등) 예전 주소로 불러옵니다.
  }
}

// 앨범 밖(사이드바 · 일정 탭 등)에 파일을 떨어뜨려도 브라우저가 그 파일을 열며 앱을 떠나지 않게 막습니다.
for (const type of ['dragover', 'drop'] as const) {
  window.addEventListener(type, (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault() })
}

// 크롬 → 엣지 → 기본 브라우저 순서로 엽니다(다른 브라우저로 넘기는 중이어도 화면은 그대로 그림).
openInPreferredBrowser()

startMediaWorker().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})
