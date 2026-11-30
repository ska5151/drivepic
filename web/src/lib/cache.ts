/**
 * 앱을 다시 열 때 바로 보여 줄 직전 화면 기억(이 브라우저의 localStorage, 계정별).
 * 서버 · Drive 에서 새로 받으면 바로 바꿔 그리므로, 기억이 틀려도 잠깐뿐입니다.
 * 저장 공간이 모자라거나(사생활 보호 모드 등) 읽지 못하면 조용히 넘어갑니다.
 */

const PREFIX = 'uribom.cache.v1.'

type Entry<T> = { at: number; data: T }

export function readCache<T>(key: string, maxAgeMs = Infinity): T | null {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    if (!raw) return null
    const e = JSON.parse(raw) as Entry<T>
    return Date.now() - e.at <= maxAgeMs ? e.data : null
  } catch {
    return null
  }
}

export function writeCache<T>(key: string, data: T) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify({ at: Date.now(), data } satisfies Entry<T>))
  } catch {
    // 공간이 모자라면 이 계정의 다른 기억을 지우고 넘어갑니다.
    try {
      Object.keys(localStorage).filter((k) => k.startsWith(PREFIX) && k !== PREFIX + key).forEach((k) => localStorage.removeItem(k))
    } catch {
      // 무시
    }
  }
}

/** 로그아웃할 때: 이 브라우저의 기억을 모두 지웁니다. */
export function clearCache() {
  try {
    Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).forEach((k) => localStorage.removeItem(k))
  } catch {
    // 무시
  }
}
