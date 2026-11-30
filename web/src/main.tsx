import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { App } from './App'
import { openInPreferredBrowser } from './lib/browser'
import './lib/install'

/**
 * 미디어 서비스 워커(public/media-sw.js)를 켭니다. 원본 사진 · 동영상 주소가 이 워커를 거쳐야 하므로,
 * 처음 연 탭에서는 워커가 이 페이지를 맡을 때까지(최대 3초) 기다린 뒤 화면을 그립니다.
 */
async function startMediaWorker() {
  if (!('serviceWorker' in navigator)) return
  try {
    await navigator.serviceWorker.register('/media-sw.js', { scope: '/' })
    if (navigator.serviceWorker.controller) return
    await new Promise<void>((resolve) => {
      const done = () => resolve()
      navigator.serviceWorker.addEventListener('controllerchange', done, { once: true })
      setTimeout(done, 3000)
    })
  } catch {
    // 워커를 못 켜면(사생활 보호 모드 등) 예전 주소로 불러옵니다.
  }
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
