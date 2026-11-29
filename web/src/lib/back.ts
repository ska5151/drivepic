import { useEffect, useRef, useState } from 'react'

/**
 * 뒤로 가기(안드로이드 BackHandler 대신): 시트 · 다이얼로그 · 화면이 열릴 때 브라우저 기록을 하나 쌓고,
 * 휴대폰의 뒤로 가기(또는 브라우저 뒤로 · PC 의 Esc)를 누르면 가장 위에 열린 것부터 닫습니다.
 * 화면의 닫기 버튼으로 닫으면 쌓았던 기록을 조용히 되돌립니다. 여러 개가 한꺼번에 닫히면(확인 창 + 목록 창)
 * 한 번에 모아 `history.go(-n)` 으로 되돌립니다(`history.back()` 을 연달아 부르면 브라우저가 하나만 처리할 수 있음).
 * 뒤로 가기를 받은 뒤에도 여전히 열려 있으면(예: 상위 폴더로 한 단계만 올라감) 기록을 다시 쌓습니다.
 */

type Entry = { id: number; onBack: () => void }

const stack: Entry[] = []
let nextId = 1
let ignorePops = 0
let pendingBacks = 0

window.addEventListener('popstate', () => {
  if (ignorePops > 0) {
    ignorePops--
    return
  }
  const top = stack.pop()
  top?.onBack()
})

// PC: Esc 는 뒤로 가기와 같습니다(한글 입력 중 조합을 끝내는 Esc 는 제외).
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.isComposing || !stack.length) return
  e.preventDefault()
  history.back()
})

function push(onBack: () => void): number {
  const id = nextId++
  stack.push({ id, onBack })
  history.pushState({ uribom: id }, '')
  return id
}

function remove(id: number) {
  const i = stack.findIndex((e) => e.id === id)
  if (i < 0) return // 이미 뒤로 가기로 닫힘(기록도 이미 빠짐)
  stack.splice(i, 1)
  if (pendingBacks++ > 0) return
  queueMicrotask(() => {
    const n = pendingBacks
    pendingBacks = 0
    ignorePops++
    history.go(-n)
  })
}

/** [active] 인 동안 뒤로 가기를 받으면 [onBack] 을 부릅니다. */
export function useBack(active: boolean, onBack: () => void) {
  const ref = useRef(onBack)
  ref.current = onBack
  const [round, setRound] = useState(0)
  useEffect(() => {
    if (!active) return
    const id = push(() => {
      ref.current()
      setRound((r) => r + 1)
    })
    return () => remove(id)
  }, [active, round])
}
