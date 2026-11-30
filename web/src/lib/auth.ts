import { create } from 'zustand'
import { config } from './config'
import { clearCache } from './cache'

/**
 * Google 로그인(Google Identity Services 토큰 방식).
 *
 * - 한 번 동의하면 Drive(`drive`) · 캘린더(`calendar`) 액세스 토큰을 받습니다. 토큰은 1시간이면 끝나므로
 *   남은 시간이 짧으면 조용히(동의 창 없이) 새로 받고, 브라우저가 막으면 "다시 연결" 안내를 띄웁니다.
 * - 토큰은 이 브라우저의 sessionStorage 에만 둡니다(탭을 닫으면 사라짐). 다음에 열 때는 마지막 계정으로 조용히 다시 받습니다.
 * - 서버(Supabase)는 이 토큰으로 Google 에 본인을 확인합니다(앱 코드와 같은 방식).
 */

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive'
export const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar'
const SCOPES = `${DRIVE_SCOPE} ${CALENDAR_SCOPE}`

/** [email]: 이 토큰이 누구 것인지 한 번 확인하면 함께 기억합니다(새로 고침 때 다시 묻지 않고 바로 화면을 엶). */
type Session = { token: string; expiresAt: number; scope: string; email?: string }
type Status = 'checking' | 'signedOut' | 'signedIn'
export type AuthFailure = 'Denied' | 'Network' | 'Unknown'

type AuthState = {
  status: Status
  email: string | null
  /** 토큰이 끝났는데 조용히 다시 받지 못함(버튼을 눌러 다시 연결해야 함). */
  expired: boolean
  error: AuthFailure | null
  busy: boolean
}

export const useAuth = create<AuthState>(() => ({ status: 'checking', email: null, expired: false, error: null, busy: false }))

const SESSION_KEY = 'uribom.session'
const HINT_KEY = 'uribom.account'

let session: Session | null = readSession()
let pending: Promise<Session> | null = null

function readSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY)
    return raw ? (JSON.parse(raw) as Session) : null
  } catch {
    return null
  }
}

function saveSession(s: Session | null) {
  session = s
  if (s) sessionStorage.setItem(SESSION_KEY, JSON.stringify(s))
  else sessionStorage.removeItem(SESSION_KEY)
}

type GisTokenResponse = { access_token?: string; expires_in?: number; scope?: string; error?: string }
type GisClient = { requestAccessToken: (o?: Record<string, unknown>) => void; callback: (r: GisTokenResponse) => void }
type Gis = {
  accounts: {
    oauth2: {
      initTokenClient: (o: Record<string, unknown>) => GisClient
      revoke: (token: string, done?: () => void) => void
      hasGrantedAllScopes: (r: GisTokenResponse, ...scopes: string[]) => boolean
    }
  }
}

function gis(): Promise<Gis> {
  return new Promise((resolve, reject) => {
    const started = Date.now()
    const tick = () => {
      const g = (window as unknown as { google?: Gis }).google
      if (g?.accounts?.oauth2) return resolve(g)
      if (Date.now() - started > 10_000) return reject(new Error('gis'))
      setTimeout(tick, 80)
    }
    tick()
  })
}

/**
 * 토큰 요청. [interactive] 면 동의 · 계정 고르기 창을 띄우고, 아니면 이미 동의한 계정으로 조용히 받습니다
 * (브라우저가 팝업을 막거나 다시 동의가 필요하면 실패).
 */
async function request(interactive: boolean, scope = SCOPES): Promise<Session> {
  if (pending) return pending
  pending = (async () => {
    const g = await gis()
    return await new Promise<Session>((resolve, reject) => {
      const client = g.accounts.oauth2.initTokenClient({
        client_id: config.googleClientId,
        scope,
        include_granted_scopes: true,
        hint: localStorage.getItem(HINT_KEY) ?? undefined,
        callback: (r: GisTokenResponse) => {
          if (!r.access_token) return reject(new Error(r.error || 'denied'))
          // 토큰만 새로 받은 경우(같은 계정) 확인해 둔 계정은 그대로 둡니다. 동의 창에서 계정을 고르면 그 뒤 다시 확인합니다.
          const s: Session = { token: r.access_token, expiresAt: Date.now() + (r.expires_in ?? 3600) * 1000 - 60_000, scope: r.scope ?? '', email: interactive ? undefined : session?.email }
          saveSession(s)
          resolve(s)
        },
        error_callback: (e: { type?: string }) => reject(new Error(e?.type || 'popup')),
      })
      client.requestAccessToken({ prompt: interactive ? '' : 'none' })
    })
  })()
  try {
    return await pending
  } finally {
    pending = null
  }
}

async function loadEmail(token: string): Promise<string | null> {
  const r = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', { headers: { Authorization: `Bearer ${token}` } })
  if (!r.ok) return null
  const j = (await r.json()) as { user?: { emailAddress?: string } }
  return j.user?.emailAddress?.toLowerCase() ?? null
}

/** 앱을 열 때: 탭 안에 남은 토큰 → 없으면 마지막 계정으로 조용히 다시 받기 → 안 되면 로그인 화면. */
export async function restoreSession() {
  if (!config.googleClientId) return useAuth.setState({ status: 'signedOut' })
  const hinted = localStorage.getItem(HINT_KEY)
  if (session && session.expiresAt > Date.now()) {
    // 같은 탭에서 새로 고침: 확인해 둔 계정이면 묻지 않고 바로 엽니다(토큰이 틀어졌으면 첫 요청이 401 → 새로 받음).
    if (session.email) return useAuth.setState({ status: 'signedIn', email: session.email, expired: false })
    const email = await loadEmail(session.token).catch(() => null)
    if (email) {
      saveSession({ ...session, email })
      return useAuth.setState({ status: 'signedIn', email, expired: false })
    }
  }
  if (hinted) {
    try {
      const s = await request(false)
      const email = await loadEmail(s.token)
      if (email) {
        saveSession({ ...s, email })
        return useAuth.setState({ status: 'signedIn', email, expired: false })
      }
    } catch {
      // 조용히 받지 못하면 로그인 버튼을 보여 줍니다.
    }
  }
  useAuth.setState({ status: 'signedOut' })
}

/** 로그인 버튼(사용자가 누름 → 동의 창). */
export async function signIn() {
  useAuth.setState({ busy: true, error: null })
  try {
    const s = await request(true)
    const email = await loadEmail(s.token)
    if (!email) throw new Error('network')
    saveSession({ ...s, email })
    localStorage.setItem(HINT_KEY, email)
    useAuth.setState({ status: 'signedIn', email, expired: false, busy: false })
  } catch (e) {
    const msg = String((e as Error).message)
    useAuth.setState({
      busy: false,
      error: msg.includes('denied') || msg.includes('popup_closed') || msg.includes('access_denied') ? 'Denied' : msg.includes('network') ? 'Network' : 'Unknown',
    })
  }
}

/** 토큰이 끝나 조용히 받지 못했을 때 "다시 연결" 버튼. */
export async function reconnect() {
  try {
    await request(true)
    useAuth.setState({ expired: false })
  } catch {
    useAuth.setState({ expired: true })
  }
}

/** 캘린더 권한을 따로 다시 받습니다(처음 동의 때 캘린더를 끈 경우). */
export async function requestCalendarConsent(): Promise<boolean> {
  try {
    await request(true, SCOPES)
    return hasCalendarScope()
  } catch {
    return false
  }
}

export function hasCalendarScope(): boolean {
  return !!session?.scope.split(' ').includes(CALENDAR_SCOPE)
}

export function signOut() {
  const token = session?.token
  saveSession(null)
  clearCache()
  localStorage.removeItem(HINT_KEY)
  if (token) gis().then((g) => g.accounts.oauth2.revoke(token)).catch(() => undefined)
  useAuth.setState({ status: 'signedOut', email: null, expired: false })
}

export class AuthRequiredError extends Error {
  constructor() {
    super('auth required')
  }
}

/** 지금 쓸 수 있는 토큰. 끝났으면 조용히 새로 받고, 안 되면 "다시 연결" 안내를 띄우고 [AuthRequiredError]. */
export async function getToken(): Promise<string> {
  if (session && session.expiresAt > Date.now()) return session.token
  try {
    const s = await request(false)
    useAuth.setState({ expired: false })
    return s.token
  } catch {
    if (useAuth.getState().status === 'signedIn') useAuth.setState({ expired: true })
    throw new AuthRequiredError()
  }
}

/** 지금 토큰(없으면 null). `<img>` · `<video>` 주소에 붙일 때 씁니다. */
export function currentToken(): string | null {
  return session && session.expiresAt > Date.now() ? session.token : null
}

/** 서버가 토큰을 거절했을 때(만료 · 취소): 버리고 다시 받습니다. */
export async function refreshToken(stale: string): Promise<string> {
  if (session?.token === stale) saveSession(null)
  return getToken()
}

/** Google API 요청(토큰을 붙이고, 401 이면 한 번 새 토큰으로 다시 보냄). */
export async function gfetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = await getToken()
  const withAuth = (t: string): RequestInit => ({ ...init, headers: { ...(init.headers as Record<string, string> | undefined), Authorization: `Bearer ${t}` } })
  let r = await fetch(url, withAuth(token))
  if (r.status === 401) {
    const renewed = await refreshToken(token)
    r = await fetch(url, withAuth(renewed))
  }
  return r
}
