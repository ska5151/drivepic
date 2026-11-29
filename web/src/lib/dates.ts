/** 날짜 도우미. 날짜 하나는 기기 시간대의 `yyyy-MM-dd` 문자열(정렬 = 날짜 순)로 다룹니다. */

const pad = (n: number) => String(n).padStart(2, '0')

export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** `yyyy-MM-dd` → 그날 0시(기기 시간대). */
export function parseDayKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

export function addDays(key: string, n: number): string {
  const d = parseDayKey(key)
  d.setDate(d.getDate() + n)
  return dayKey(d)
}

export function today(): string {
  return dayKey(new Date())
}

/** 일요일 0 … 토요일 6. */
export function weekday(key: string): number {
  return parseDayKey(key).getDay()
}

export function daysBetween(a: string, b: string): number {
  return Math.round((parseDayKey(b).getTime() - parseDayKey(a).getTime()) / 86_400_000)
}

/** 달(`yyyy-MM`)의 첫날 · 마지막 날. */
export function monthRange(ym: string): [string, string] {
  const [y, m] = ym.split('-').map(Number)
  return [`${y}-${pad(m)}-01`, dayKey(new Date(y, m, 0))]
}

export function addMonths(ym: string, n: number): string {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(y, m - 1 + n, 1)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
}

export function monthOf(key: string): string {
  return key.slice(0, 7)
}

export function hhmm(ms: number): string {
  const d = new Date(ms)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** "오전 9:05" 같은 12시간 표기. */
export function ampm(ms: number): string {
  const d = new Date(ms)
  const h = d.getHours()
  return `${h < 12 ? '오전' : '오후'} ${h % 12 === 0 ? 12 : h % 12}:${pad(d.getMinutes())}`
}

export const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']
