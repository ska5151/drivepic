import { gfetch } from './auth'
import { t } from '../strings'
import { addDays, dayKey, parseDayKey } from './dates'

/** 그룹 캘린더(Google Calendar API v3, 예전 안드로이드 CalendarRepository 와 같은 동작). */

const BASE = 'https://www.googleapis.com/calendar/v3/'
const HOLIDAY_CALENDAR_ID = 'ko.south_korea#holiday@group.v.calendar.google.com'
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

export type CalendarError = 'NeedsConsent' | 'Network' | 'Forbidden' | 'NotFound' | 'Unknown'

export class CalendarException extends Error {
  constructor(readonly error: CalendarError) {
    super(error)
  }
}

export function calendarErrorText(e: unknown): string {
  const err = e instanceof CalendarException ? e.error : 'Unknown'
  switch (err) {
    case 'NeedsConsent': return t('schedule_error_consent')
    case 'Network': return t('schedule_error_network')
    case 'Forbidden': return t('schedule_error_forbidden')
    case 'NotFound': return t('schedule_error_not_found')
    default: return t('schedule_error_unknown')
  }
}

export type CalendarInfo = { id: string; name: string; role: string; color?: string; primary: boolean }

/** 일정 하나(반복이면 펼친 한 번). start · end 는 기기 시각 ms(하루 종일이면 그날 0시 · 끝나는 다음 날 0시). */
export type CalendarEvent = {
  id: string
  seriesId?: string
  title: string
  location?: string
  allDay: boolean
  start: number
  end: number
  memo?: string
  creatorEmail?: string
  createdBySelf: boolean
}

export type Holiday = { name: string; dayOff: boolean }

export type Repeat = 'None' | 'Daily' | 'Weekly' | 'Monthly' | 'Yearly' | 'Custom'
export const RRULES: Record<Repeat, string | null> = {
  None: null,
  Daily: 'RRULE:FREQ=DAILY',
  Weekly: 'RRULE:FREQ=WEEKLY',
  Monthly: 'RRULE:FREQ=MONTHLY',
  Yearly: 'RRULE:FREQ=YEARLY',
  Custom: null,
}

export function repeatFrom(lines?: string[]): Repeat {
  const rule = lines?.find((l) => l.startsWith('RRULE:'))
  if (!rule) return 'None'
  return (Object.keys(RRULES) as Repeat[]).find((k) => RRULES[k] === rule) ?? 'Custom'
}

/** 일정 입력. 날짜는 `yyyy-MM-dd`, 시각은 `HH:mm`. [endDate] 는 끝나는 날(포함). */
export type EventDraft = {
  title: string
  location: string
  allDay: boolean
  startDate: string
  startTime: string
  endDate: string
  endTime: string
  repeat: Repeat
  memo: string
}

export type EditScope = 'ThisOnly' | 'AllInSeries'

/** 이 일정이 걸친 날들(`yyyy-MM-dd`, 끝 미포함). */
export function eventDays(e: { start: number; end: number }): string[] {
  const first = dayKey(new Date(e.start))
  const last = dayKey(new Date(Math.max(e.start, e.end - 1)))
  const out = [first]
  let d = first
  while (d < last && out.length < 400) {
    d = addDays(d, 1)
    out.push(d)
  }
  return out
}

async function call<T>(path: string, params: Record<string, string | number | boolean | undefined> = {}, init: RequestInit = {}, okCodes: number[] = []): Promise<T> {
  const url = new URL(BASE + path)
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined) url.searchParams.set(k, String(v)) })
  let r: Response
  try {
    r = await gfetch(url.toString(), init)
  } catch (e) {
    // 로그인 토큰이 끝난 것(AuthRequiredError)은 캘린더 권한 문제가 아니므로 "다시 시도"로 안내합니다(위쪽 "다시 로그인" 띠가 함께 뜸).
    throw new CalendarException(e instanceof TypeError ? 'Network' : 'Unknown')
  }
  if (!r.ok && !okCodes.includes(r.status)) {
    const body = (await r.text().catch(() => '')).toLowerCase()
    if (r.status === 401) throw new CalendarException('NeedsConsent')
    if (r.status === 403 && (body.includes('insufficientpermissions') || body.includes('scope'))) throw new CalendarException('NeedsConsent')
    if (r.status === 403) throw new CalendarException('Forbidden')
    if (r.status === 404) throw new CalendarException('NotFound')
    throw new CalendarException('Unknown')
  }
  if (r.status === 204 || !r.ok) return undefined as T
  const text = await r.text()
  return (text ? JSON.parse(text) : undefined) as T
}

const enc = encodeURIComponent

type TimeDto = { date?: string; dateTime?: string; timeZone?: string }
type EventDto = {
  id?: string
  status?: string
  summary?: string
  location?: string
  description?: string
  start?: TimeDto
  end?: TimeDto
  recurringEventId?: string
  recurrence?: string[]
  creator?: { email?: string; self?: boolean }
}

/** 웹 Google 캘린더 메모의 HTML(줄바꿈 · 링크 등)을 글로 바꿉니다. */
export function plainText(html: string): string {
  return html
    .replace(/<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, inner: string) => {
      const text = inner.replace(/<[^>]+>/g, '').trim()
      return !text || text === href || href.endsWith(text.replace(/^https?:\/\//, '')) ? href : `${text} (${href})`
    })
    .replace(/<br\s*\/?>|<\/p>|<\/div>|<\/li>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .split('\n').map((l) => l.trimEnd()).join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function toLocal(t?: TimeDto): number | undefined {
  if (t?.date) return parseDayKey(t.date).getTime()
  if (t?.dateTime) return Date.parse(t.dateTime)
  return undefined
}

function toModel(d: EventDto): CalendarEvent | null {
  if (!d.id || !d.start || !d.end) return null
  const allDay = !!d.start.date
  const start = toLocal(d.start)
  if (start === undefined) return null
  const end = toLocal(d.end) ?? (allDay ? parseDayKey(addDays(d.start.date!, 1)).getTime() : start)
  return {
    id: d.id,
    seriesId: d.recurringEventId,
    title: d.summary?.trim() ? d.summary : '',
    location: d.location?.trim() || undefined,
    allDay,
    start,
    end,
    memo: d.description ? plainText(d.description) || undefined : undefined,
    creatorEmail: d.creator?.email || undefined,
    createdBySelf: d.creator?.self === true,
  }
}

/** 내가 쓸 수 있는 캘린더(소유 · 편집). */
export async function listCalendars(): Promise<CalendarInfo[]> {
  const r = await call<{ items?: { id: string; summary?: string; summaryOverride?: string; accessRole?: string; backgroundColor?: string; primary?: boolean }[] }>(
    'users/me/calendarList', { minAccessRole: 'writer', maxResults: 250 },
  )
  return (r.items ?? []).map((c) => ({
    id: c.id,
    name: c.summaryOverride?.trim() ? c.summaryOverride : c.summary ?? '',
    role: c.accessRole ?? '',
    color: c.backgroundColor,
    primary: c.primary === true,
  }))
}

/** [email] 도 이 캘린더에 쓸 수 있는지. 내가 소유자면 공유 대상(ACL)에서 확인하고, 공유받은 캘린더면 함께 쓰는 것으로 봅니다. */
export async function isCalendarSharedWith(c: CalendarInfo, email: string): Promise<boolean> {
  if (c.role !== 'owner') return true
  try {
    const r = await call<{ items?: { role?: string; scope?: { type?: string; value?: string } }[] }>(`calendars/${enc(c.id)}/acl`)
    return (r.items ?? []).some((x) => x.scope?.type === 'user' && x.scope.value?.toLowerCase() === email.toLowerCase() && (x.role === 'writer' || x.role === 'owner'))
  } catch {
    return false
  }
}

/** 새 캘린더를 만들고 [emails] 에게 편집 권한으로 공유합니다. 공유하지 못한 이메일을 함께 돌려줍니다. */
export async function createSharedCalendar(name: string, emails: string[]): Promise<{ calendar: CalendarInfo; failed: string[] }> {
  const created = await call<{ id?: string; summary?: string }>('calendars', {}, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ summary: name.trim(), timeZone: zone() }),
  })
  if (!created.id) throw new CalendarException('Unknown')
  const failed: string[] = []
  for (const e of emails) if (!(await shareCalendar(created.id, e))) failed.push(e)
  return { calendar: { id: created.id, name: created.summary ?? name.trim(), role: 'owner', primary: false }, failed }
}

export async function shareCalendar(calendarId: string, email: string): Promise<boolean> {
  try {
    await call(`calendars/${enc(calendarId)}/acl`, { sendNotifications: true }, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'writer', scope: { type: 'user', value: email } }),
    })
    return true
  } catch {
    return false
  }
}

export async function unshareCalendar(calendarId: string, email: string): Promise<boolean> {
  try {
    await call(`calendars/${enc(calendarId)}/acl/${enc('user:' + email)}`, {}, { method: 'DELETE' }, [404])
    return true
  } catch {
    return false
  }
}

/** 공유받은 그룹 캘린더를 내 목록에 넣어 Google 캘린더에도 보이게 합니다(이미 있으면 그대로). */
export async function ensureInMyList(calendarId: string) {
  try {
    await call('users/me/calendarList', {}, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: calendarId }) }, [409])
  } catch {
    // 이미 있거나 권한이 없으면 그대로 둡니다.
  }
}

/** [from] ~ [to](포함, `yyyy-MM-dd`) 사이의 일정. 반복 일정은 펼칩니다. */
export async function listEvents(calendarId: string, from: string, to: string): Promise<CalendarEvent[]> {
  const timeMin = parseDayKey(from).toISOString()
  const timeMax = parseDayKey(addDays(to, 1)).toISOString()
  const out: CalendarEvent[] = []
  let token: string | undefined
  let pages = 0
  do {
    const r = await call<{ items?: EventDto[]; nextPageToken?: string }>(`calendars/${enc(calendarId)}/events`, {
      timeMin, timeMax, singleEvents: true, orderBy: 'startTime', maxResults: 2500, pageToken: token,
    })
    ;(r.items ?? []).filter((e) => e.status !== 'cancelled').forEach((e) => { const m = toModel(e); if (m) out.push(m) })
    token = r.nextPageToken
  } while (token && ++pages < 5)
  return out
}

const holidayCache = new Map<number, Map<string, Holiday[]>>()

/** 휴일 캘린더 일정 → 날짜별 공휴일. 설명에 "기념일"(Observance)이 적힌 것은 쉬지 않는 날로 봅니다. */
export function holidaysByDay(events: CalendarEvent[]): Map<string, Holiday[]> {
  const map = new Map<string, Holiday[]>()
  events.filter((e) => e.title.trim()).forEach((e) => {
    const memo = e.memo ?? ''
    const observance = memo.includes('기념일') || memo.toLowerCase().includes('observance')
    eventDays(e).forEach((d) => map.set(d, [...(map.get(d) ?? []), { name: e.title.trim(), dayOff: !observance }]))
  })
  map.forEach((list, d) => {
    const seen = new Set<string>()
    map.set(d, list.filter((h) => !seen.has(h.name) && !!seen.add(h.name)).sort((a, b) => Number(b.dayOff) - Number(a.dayOff)))
  })
  return map
}

/** [from] ~ [to] 사이의 한국 공휴일(해 단위로 받아 기억, 받지 못하면 빈 값). */
export async function holidays(from: string, to: string): Promise<Map<string, Holiday[]>> {
  const out = new Map<string, Holiday[]>()
  for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) {
    let byDay = holidayCache.get(y)
    if (!byDay) {
      try {
        byDay = holidaysByDay(await listEvents(HOLIDAY_CALENDAR_ID, `${y}-01-01`, `${y}-12-31`))
        holidayCache.set(y, byDay)
      } catch {
        continue
      }
    }
    byDay.forEach((v, k) => { if (k >= from && k <= to) out.set(k, v) })
  }
  return out
}

export async function repeatOf(calendarId: string, e: CalendarEvent): Promise<Repeat> {
  if (!e.seriesId) return 'None'
  try {
    const m = await call<EventDto>(`calendars/${enc(calendarId)}/events/${enc(e.seriesId)}`)
    return repeatFrom(m.recurrence)
  } catch {
    return 'Custom'
  }
}

function pad(n: number) {
  return String(n).padStart(2, '0')
}

/** 기기 시각 → RFC3339(시간대 오프셋 포함). */
function rfc3339(d: Date): string {
  const off = -d.getTimezoneOffset()
  const sign = off >= 0 ? '+' : '-'
  const a = Math.abs(off)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`
}

function at(day: string, time: string): Date {
  const d = parseDayKey(day)
  const [h, m] = time.split(':').map(Number)
  d.setHours(h || 0, m || 0, 0, 0)
  return d
}

/** 보낼 일정. 새로 만들 때는 빈 장소 · 메모 · 반복을 보내지 않고, 고칠 때만 빈 값으로 지웁니다. */
function toDto(d: EventDraft, includeRepeat: boolean, forPatch: boolean): Record<string, unknown> {
  let start: TimeDto & Record<string, unknown>
  let end: TimeDto & Record<string, unknown>
  if (d.allDay) {
    const last = d.endDate > d.startDate ? d.endDate : d.startDate
    start = { date: d.startDate }
    end = { date: addDays(last, 1) }
    if (forPatch) {
      Object.assign(start, { dateTime: null, timeZone: null })
      Object.assign(end, { dateTime: null, timeZone: null })
    }
  } else {
    const s = at(d.startDate, d.startTime)
    let e = at(d.endDate, d.endTime)
    if (e.getTime() <= s.getTime()) e = new Date(s.getTime() + 3600_000)
    start = { dateTime: rfc3339(s), timeZone: zone() }
    end = { dateTime: rfc3339(e), timeZone: zone() }
    if (forPatch) {
      Object.assign(start, { date: null })
      Object.assign(end, { date: null })
    }
  }
  const body: Record<string, unknown> = { summary: d.title.trim(), start, end }
  if (d.location.trim() || forPatch) body.location = d.location.trim()
  if (d.memo.trim() || forPatch) body.description = d.memo.trim()
  if (includeRepeat && d.repeat !== 'Custom') {
    const rule = RRULES[d.repeat]
    if (rule) body.recurrence = [rule]
    else if (forPatch) body.recurrence = []
  }
  return body
}

export async function insertEvent(calendarId: string, d: EventDraft) {
  await call(`calendars/${enc(calendarId)}/events`, {}, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(toDto(d, true, false)) })
}

/** 고치기. 반복 전체를 고칠 때 날짜는 원본 시작일을 그대로 두고 시각 · 길이만 바꿉니다. */
export async function updateEvent(calendarId: string, e: CalendarEvent, d: EventDraft, scope: EditScope) {
  if (!e.seriesId || scope === 'ThisOnly') {
    await call(`calendars/${enc(calendarId)}/events/${enc(e.id)}`, {}, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(toDto(d, !e.seriesId, true)),
    })
    return
  }
  const master = toModel(await call<EventDto>(`calendars/${enc(calendarId)}/events/${enc(e.seriesId)}`))
  if (!master) throw new CalendarException('NotFound')
  const masterDay = dayKey(new Date(master.start))
  const shift = Math.round((parseDayKey(masterDay).getTime() - parseDayKey(d.startDate).getTime()) / 86_400_000)
  const moved = { ...d, startDate: addDays(d.startDate, shift), endDate: addDays(d.endDate, shift) }
  await call(`calendars/${enc(calendarId)}/events/${enc(e.seriesId)}`, {}, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(toDto(moved, d.repeat !== 'Custom', true)),
  })
}

export async function deleteEvent(calendarId: string, e: CalendarEvent, scope: EditScope) {
  const id = scope === 'AllInSeries' && e.seriesId ? e.seriesId : e.id
  await call(`calendars/${enc(calendarId)}/events/${enc(id)}`, {}, { method: 'DELETE' }, [404, 410])
}
