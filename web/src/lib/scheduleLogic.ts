import type { CalendarEvent } from './calendar'
import { eventDays } from './calendar'
import { addDays, daysBetween, monthRange, parseDayKey, today } from './dates'
import { EventMine, EventShared, memberTint, type Tint } from '../theme'
import { t } from '../strings'

/** 일정 달력의 순수 계산(화면 · 저장소와 떨어져 있어 단위 테스트로 확인합니다). */

export type Segment = { event: CalendarEvent; start: number; end: number; lane: number; left: boolean; right: boolean }

/** 달력 칸: 그 달 1일이 든 주의 일요일부터 말일이 든 주의 토요일까지(4~6주). */
export function gridDays(ym: string): string[] {
  const [first, last] = monthRange(ym)
  const start = addDays(first, -parseDayKey(first).getDay())
  const end = addDays(last, 6 - parseDayKey(last).getDay())
  const out: string[] = []
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d)
  return out
}

/** 날짜 → 그날 걸친 일정(하루 종일 먼저, 시작 시각 순). */
export function byDay(events: CalendarEvent[]): Map<string, CalendarEvent[]> {
  const map = new Map<string, CalendarEvent[]>()
  events.forEach((e) => eventDays(e).forEach((d) => map.set(d, [...(map.get(d) ?? []), e])))
  map.forEach((list) => list.sort((a, b) => Number(!a.allDay) - Number(!b.allDay) || a.start - b.start))
  return map
}

export type Owner = 'Me' | 'Member' | 'Other'

/** 만든 사람 이메일을 나 · 그룹 멤버와 견줍니다. Google 이 "내가 만듦"이라고 알려 주면 나. */
export function ownerOf(e: CalendarEvent, myEmail: string | null | undefined, memberEmails: string[]): Owner {
  const c = e.creatorEmail?.toLowerCase()
  if (c && memberEmails.includes(c)) return 'Member'
  if (e.createdBySelf) return 'Me'
  if (c && myEmail && c === myEmail.toLowerCase()) return 'Me'
  return 'Other'
}

export function tintOfEvent(e: CalendarEvent, myEmail: string | null | undefined, memberEmails: string[]): Tint {
  const o = ownerOf(e, myEmail, memberEmails)
  if (o === 'Me') return EventMine
  if (o === 'Member') return memberTint(memberEmails.indexOf(e.creatorEmail!.toLowerCase()))
  return EventShared
}

/** 멤버(나 포함) 생일 중 달력 칸 안에 드는 것. 2월 29일생은 평년에 2월 28일로. */
export function birthdaysIn(from: string, to: string, people: { name: string; birthday?: string; email: string }[]) {
  const out = new Map<string, { title: string; date: string; days: number; email: string }[]>()
  const now = today()
  people.forEach((p) => {
    if (!p.birthday) return
    const [by, bm, bd] = p.birthday.split('-').map(Number)
    for (let y = Math.max(Number(from.slice(0, 4)), by); y <= Number(to.slice(0, 4)); y++) {
      const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
      const day = bm === 2 && bd === 29 && !leap ? 28 : bd
      const k = `${y}-${String(bm).padStart(2, '0')}-${String(day).padStart(2, '0')}`
      if (k >= from && k <= to) {
        const days = Math.round((parseDayKey(k).getTime() - parseDayKey(now).getTime()) / 86_400_000)
        out.set(k, [...(out.get(k) ?? []), { title: t('couple_card_birthday', p.name), date: k, days, email: p.email }])
      }
    }
  })
  return out
}

/** D-day 표기: 오늘 = D-Day, 앞으로 = D-n, 지난 날 = D+n. */
export function dDayText(days: number): string {
  if (days === 0) return t('couple_card_dday')
  if (days > 0) return t('couple_card_dminus', days.toLocaleString('ko-KR'))
  return t('anniversary_dplus', (-days).toLocaleString('ko-KR'))
}

/** 한 주에 걸친 일정을 줄에 배치합니다(긴 일정 · 하루 종일 · 이른 시각 순, 겹치지 않는 가장 위 줄). */
export function layoutWeek(weekStart: string, events: CalendarEvent[], reserved: number[] = []): Segment[] {
  const weekEnd = addDays(weekStart, 6)
  const pieces = events.flatMap((e) => {
    const days = eventDays(e)
    const first = days[0]
    const last = days[days.length - 1]
    if (last < weekStart || first > weekEnd) return []
    return [{ e, s: daysBetween(weekStart, first > weekStart ? first : weekStart), t: daysBetween(weekStart, last < weekEnd ? last : weekEnd), left: first < weekStart, right: last > weekEnd }]
  }).sort((a, b) => a.s - b.s || (b.t - b.s) - (a.t - a.s) || Number(!a.e.allDay) - Number(!b.e.allDay) || a.e.start - b.e.start)
  const lanes: boolean[][] = []
  reserved.slice(0, 7).forEach((n, col) => {
    for (let l = 0; l < n; l++) {
      while (lanes.length <= l) lanes.push(Array(7).fill(false))
      lanes[l][col] = true
    }
  })
  return pieces.map((p) => {
    let lane = lanes.findIndex((row) => row.slice(p.s, p.t + 1).every((x) => !x))
    if (lane < 0) { lanes.push(Array(7).fill(false)); lane = lanes.length - 1 }
    for (let c = p.s; c <= p.t; c++) lanes[lane][c] = true
    return { event: p.e, start: p.s, end: p.t, lane, left: p.left, right: p.right }
  })
}

