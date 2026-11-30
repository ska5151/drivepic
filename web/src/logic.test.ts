import { describe, expect, it } from 'vitest'
import { t } from './strings'
import { addDays, addMonths, daysBetween, monthRange } from './lib/dates'
import { eventDays, holidaysByDay, plainText, repeatFrom, type CalendarEvent } from './lib/calendar'
import { parseExif, upscaleThumb } from './lib/drive'
import { grantTargets, resourceChanged } from './lib/groupLogic'
import { browserInfo } from './lib/browser'
import { birthdaysIn, dDayText, gridDays, layoutWeek, ownerOf } from './lib/scheduleLogic'

const at = (day: string, h = 0, m = 0) => { const d = new Date(`${day}T00:00:00`); d.setHours(h, m); return d.getTime() }
const ev = (id: string, start: number, end: number, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({ id, title: id, allDay: false, start, end, createdBySelf: false, ...extra })

describe('문구', () => {
  it('자리 표시를 채웁니다', () => {
    expect(t('transfer_service_012', 3, '봄')).toBe("3개를 '봄'(으)로 옮겼어요")
    expect(t('gallery_screen_009', 5)).toBe('5개 선택')
  })
})

describe('날짜', () => {
  it('더하기 · 차이 · 달 범위', () => {
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01')
    expect(daysBetween('2026-11-01', '2026-11-29')).toBe(28)
    expect(monthRange('2028-02')).toEqual(['2028-02-01', '2028-02-29'])
    expect(addMonths('2026-12', 1)).toBe('2027-01')
  })

  it('달력 칸은 일요일부터 토요일까지 주 단위', () => {
    const days = gridDays('2026-11')
    expect(days[0]).toBe('2026-11-01')
    expect(days.length % 7).toBe(0)
    expect(days[days.length - 1]).toBe('2026-12-05')
  })
})

describe('일정', () => {
  it('걸친 날(끝 미포함) · 0분 일정은 하루', () => {
    expect(eventDays(ev('a', at('2026-11-22'), at('2026-11-25'), { allDay: true }))).toEqual(['2026-11-22', '2026-11-23', '2026-11-24'])
    expect(eventDays(ev('b', at('2026-11-22', 10), at('2026-11-22', 10)))).toEqual(['2026-11-22'])
  })

  it('반복 규칙', () => {
    expect(repeatFrom(['RRULE:FREQ=WEEKLY'])).toBe('Weekly')
    expect(repeatFrom(['RRULE:FREQ=WEEKLY;INTERVAL=2'])).toBe('Custom')
    expect(repeatFrom(undefined)).toBe('None')
  })

  it('메모 HTML → 글(링크는 주소를 남김)', () => {
    expect(plainText('첫 줄<br>둘째 <a href="https://a.com/x">링크</a>&amp;')).toBe('첫 줄\n둘째 링크 (https://a.com/x)&')
  })

  it('공휴일: 기념일은 쉬지 않는 날', () => {
    const map = holidaysByDay([
      ev('설날', at('2026-02-17'), at('2026-02-18'), { allDay: true, title: '설날', memo: '공휴일' }),
      ev('어버이날', at('2026-05-08'), at('2026-05-09'), { allDay: true, title: '어버이날', memo: '기념일' }),
    ])
    expect(map.get('2026-02-17')).toEqual([{ name: '설날', dayOff: true }])
    expect(map.get('2026-05-08')).toEqual([{ name: '어버이날', dayOff: false }])
  })

  it('주 배치: 긴 일정이 위 줄, 겹치지 않게', () => {
    const segs = layoutWeek('2026-11-22', [
      ev('짧음', at('2026-11-23', 9), at('2026-11-23', 10)),
      ev('김', at('2026-11-23'), at('2026-11-26'), { allDay: true }),
      ev('지난주부터', at('2026-11-20'), at('2026-11-23'), { allDay: true }),
    ])
    const by = Object.fromEntries(segs.map((s) => [s.event.id, s]))
    expect(by['지난주부터']).toMatchObject({ start: 0, end: 0, lane: 0, left: true, right: false })
    expect(by['김']).toMatchObject({ start: 1, end: 3, lane: 0 })
    expect(by['짧음'].lane).toBe(1)
  })

  it('주 배치: 공휴일 글자 자리를 비워 둡니다', () => {
    const segs = layoutWeek('2026-11-22', [ev('x', at('2026-11-22', 9), at('2026-11-22', 10))], [1])
    expect(segs[0].lane).toBe(1)
  })

  it('만든 사람: 멤버 · 나 · 그 밖', () => {
    expect(ownerOf(ev('a', 0, 0, { creatorEmail: 'B@x.com' }), 'a@x.com', ['b@x.com'])).toBe('Member')
    expect(ownerOf(ev('a', 0, 0, { createdBySelf: true }), 'a@x.com', [])).toBe('Me')
    expect(ownerOf(ev('a', 0, 0, { creatorEmail: 'z@x.com' }), 'a@x.com', [])).toBe('Other')
  })

  it('생일: 2월 29일생은 평년에 2월 28일', () => {
    const map = birthdaysIn('2027-02-01', '2027-03-01', [{ name: '냥', birthday: '2000-02-29', email: 'n@x.com' }])
    expect([...map.keys()]).toEqual(['2027-02-28'])
  })

  it('D-day 표기', () => {
    expect(dDayText(0)).toBe(t('couple_card_dday'))
    expect(dDayText(3)).toBe(t('couple_card_dminus', '3'))
  })
})

describe('Drive', () => {
  it('썸네일 크기 바꾸기', () => {
    expect(upscaleThumb('https://lh3.googleusercontent.com/abc=s220')).toBe('https://lh3.googleusercontent.com/abc=s600')
    expect(upscaleThumb('https://x/abc', 400)).toBe('https://x/abc=s400')
  })

  it('EXIF 촬영 시각', () => {
    expect(parseExif('2026:11:29 13:05:00')).toBe(new Date(2026, 10, 29, 13, 5, 0).getTime())
    expect(parseExif('0000:00:00 00:00:00')).toBeUndefined()
  })
})

describe('그룹 저장: 앨범 · 캘린더 권한 대상', () => {
  const all = ['a@x.com', 'b@x.com', 'new@x.com']
  it('그대로 두고 멤버만 추가 → 새 멤버에게만', () => {
    const changed = resourceChanged({ kind: 'Existing', id: 'f1' }, 'f1')
    expect(changed).toBe(false)
    expect(grantTargets(changed, all, ['new@x.com'])).toEqual(['new@x.com'])
  })
  it('다른 폴더 · 캘린더로 바꿈 → 멤버 모두에게', () => {
    expect(grantTargets(resourceChanged({ kind: 'Existing', id: 'f2' }, 'f1'), all, [])).toEqual(all)
  })
  it('없던 그룹에 새로 만들기 → 바뀐 것(멤버 모두에게)', () => {
    expect(resourceChanged({ kind: 'New' }, undefined)).toBe(true)
    expect(grantTargets(resourceChanged({ kind: 'New' }, undefined), all, [])).toEqual(all)
  })
  it('있던 것을 새로 만들기로 바꿈 → 바뀐 것', () => {
    expect(resourceChanged({ kind: 'New' }, 'f1')).toBe(true)
  })
})

describe('브라우저 판별(크롬 → 엣지 → 기본)', () => {
  const A = 'Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) '
  const I = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) '
  const W = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) '
  it('안드로이드 크롬 · 엣지 · 삼성 인터넷', () => {
    expect(browserInfo(A + 'Chrome/131.0.0.0 Mobile Safari/537.36')).toMatchObject({ android: true, chrome: true, edge: false, inApp: false })
    expect(browserInfo(A + 'Chrome/131.0.0.0 Mobile Safari/537.36 EdgA/131.0.0.0')).toMatchObject({ chrome: false, edge: true })
    expect(browserInfo(A + 'SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36')).toMatchObject({ chrome: false, edge: false, inApp: false })
  })
  it('앱 안 브라우저(카카오톡 · 웹뷰 · 인스타그램)', () => {
    expect(browserInfo(A + 'Chrome/131.0.0.0 Mobile Safari/537.36;KAKAOTALK 2410460')).toMatchObject({ inApp: true, chrome: false })
    expect(browserInfo('Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36')).toMatchObject({ inApp: true, chrome: false })
    expect(browserInfo(I + 'Mobile/15E148 Instagram 350.0.0')).toMatchObject({ ios: true, inApp: true })
  })
  it('iPhone 사파리 · 크롬 · 엣지', () => {
    expect(browserInfo(I + 'Version/18.1 Mobile/15E148 Safari/604.1')).toMatchObject({ ios: true, chrome: false, edge: false })
    expect(browserInfo(I + 'CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1')).toMatchObject({ ios: true, chrome: true })
    expect(browserInfo(I + 'EdgiOS/131.0 Mobile/15E148 Safari/605.1.15')).toMatchObject({ ios: true, edge: true })
  })
  it('PC 크롬 · 엣지 · 웨일', () => {
    expect(browserInfo(W + 'Chrome/131.0.0.0 Safari/537.36')).toMatchObject({ windows: true, chrome: true })
    expect(browserInfo(W + 'Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0')).toMatchObject({ chrome: false, edge: true })
    expect(browserInfo(W + 'Chrome/130.0.0.0 Whale/4.29.282.14 Safari/537.36')).toMatchObject({ chrome: false, edge: false })
  })
})

describe('앱 설치(PWA) 매니페스트', () => {
  it('설치 조건: 이름 · 시작 주소 · standalone · 192/512 아이콘', async () => {
    const m = JSON.parse((await import('../public/manifest.webmanifest?raw')).default)
    const files = Object.keys(import.meta.glob('../public/icons/*.png'))
    expect(m.name).toBeTruthy()
    expect(m.start_url).toBe('/')
    expect(m.display).toBe('standalone')
    const sizes = m.icons.map((i: { sizes: string }) => i.sizes)
    expect(sizes).toContain('192x192')
    expect(sizes).toContain('512x512')
    m.icons.forEach((i: { src: string }) => expect(files).toContain('../public' + i.src))
  })
})
