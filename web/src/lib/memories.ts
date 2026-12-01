import type { Media } from './drive'
import { dayKey } from './dates'

/** "N년 전 오늘" 한 묶음: 몇 년 전인지 · 그날(`yyyy-MM-dd`) · 그날 찍은 사진(오래된 순). */
export type Memory = { yearsAgo: number; day: string; items: Media[] }

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0

/**
 * 앨범 사진 가운데 오늘과 같은 달 · 같은 날에 찍은 지난해 사진을 해마다 묶습니다(가까운 해부터).
 * 윤년이 아닌 해의 2월 28일에는 지난 윤년 2월 29일 사진도 함께 보여 줍니다.
 */
export function memoriesOn(media: Media[], today: string): Memory[] {
  const year = Number(today.slice(0, 4))
  const md = today.slice(5)
  const leapToo = md === '02-28' && !isLeap(year)
  const byDay = new Map<string, Media[]>()
  media.forEach((m) => {
    if (m.createdTime === undefined) return
    const k = dayKey(new Date(m.createdTime))
    const y = Number(k.slice(0, 4))
    const kmd = k.slice(5)
    if (y >= year || (kmd !== md && !(leapToo && kmd === '02-29'))) return
    byDay.set(k, [...(byDay.get(k) ?? []), m])
  })
  return [...byDay.entries()]
    .map(([day, items]) => ({ yearsAgo: year - Number(day.slice(0, 4)), day, items: items.sort((a, b) => a.createdTime! - b.createdTime!) }))
    .sort((a, b) => a.yearsAgo - b.yearsAgo || a.day.localeCompare(b.day))
}
