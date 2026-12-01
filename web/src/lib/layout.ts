import { create } from 'zustand'

/**
 * 화면 배치: 휴대폰(좁은 화면)은 예전 안드로이드 앱과 같은 모바일 배치(하단 탭),
 * PC · 넓은 화면은 왼쪽 사이드바 + 넓은 본문(웹 배치)으로 보여 줍니다.
 */

/** 이 폭 이상이면 웹(PC) 배치. */
export const WIDE_MIN = 960
/** 웹 배치 왼쪽 사이드바 폭. */
export const SIDEBAR_WIDTH = 264
/** 웹 배치 본문 최대 폭(앨범). 아주 넓은 모니터에서 사진이 너무 크게 퍼지지 않게. */
export const CONTENT_MAX = 1440

const query = typeof window !== 'undefined' && 'matchMedia' in window ? window.matchMedia(`(min-width: ${WIDE_MIN}px)`) : null

/** 개발용 미리보기(?w=360)처럼 일부러 좁힌 경우 모바일 배치로 고정합니다. */
let forcedNarrow = false
export function forceNarrow() {
  forcedNarrow = true
  apply()
}

const current = () => !forcedNarrow && !!query?.matches

export const useLayout = create<{ wide: boolean }>(() => ({ wide: current() }))

function apply() {
  const wide = current()
  document.documentElement.classList.toggle('wide', wide)
  if (useLayout.getState().wide !== wide) useLayout.setState({ wide })
}

if (query) {
  apply()
  query.addEventListener?.('change', apply)
}

/** 웹(PC) 배치인지. */
export const useWide = () => useLayout((s) => s.wide)
export const isWide = () => useLayout.getState().wide
