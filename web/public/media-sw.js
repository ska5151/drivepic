/*
 * 우리봄 미디어 서비스 워커.
 * <img> · <video> 는 요청에 로그인 헤더를 붙일 수 없고, Google Drive 는 주소에 붙인 토큰(access_token)을 받지 않습니다.
 * 그래서 앱은 원본을 같은 사이트 주소 `/__drive/<파일 ID>?t=<토큰>` 으로 부르고, 여기서 토큰을 Authorization 헤더로 옮겨
 * Drive 로 보냅니다. 동영상의 부분 요청(Range)도 그대로 넘겨 바로 재생 · 넘겨 보기가 됩니다. 토큰은 Google 로만 보냅니다.
 */
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
// 강력 새로 고침(Ctrl+Shift+R)으로 연 페이지는 워커가 맡지 않으므로, 페이지가 부탁하면 바로 맡습니다.
self.addEventListener('message', (event) => {
  if (event.data === 'claim') event.waitUntil(self.clients.claim())
})

const PREFIX = '/__drive/'

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (url.origin !== self.location.origin || !url.pathname.startsWith(PREFIX)) return
  const id = decodeURIComponent(url.pathname.slice(PREFIX.length))
  const headers = new Headers()
  const token = url.searchParams.get('t')
  if (token) headers.set('Authorization', `Bearer ${token}`)
  const range = event.request.headers.get('Range')
  if (range) headers.set('Range', range)
  const target = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`
  event.respondWith(fetch(target, { headers, mode: 'cors', credentials: 'omit', redirect: 'follow' }))
})
