import { create } from 'zustand'
import * as cal from '../lib/calendar'
import type { CalendarEvent, EditScope, EventDraft, Holiday } from '../lib/calendar'
import { addMonths, dayKey, monthOf, today } from '../lib/dates'
import { toast } from '../components/pm'
import { gridDays } from '../lib/scheduleLogic'
import { t } from '../strings'
import { ensureInMyList } from '../lib/calendar'
import { hasCalendarScope, requestCalendarConsent } from '../lib/auth'
import { selectedGroup, useGroups } from './groups'

/** 일정 탭 상태(예전 ScheduleViewModel). */

export type Access = 'Unknown' | 'Connected' | 'NeedsConsent'

type ScheduleState = {
  month: string
  selected: string
  events: CalendarEvent[]
  holidays: Map<string, Holiday[]>
  loading: boolean
  loadError: cal.CalendarError | null
  access: Access
  busy: boolean
}

export const useSchedule = create<ScheduleState>(() => ({
  month: monthOf(today()),
  selected: today(),
  events: [],
  holidays: new Map(),
  loading: false,
  loadError: null,
  access: 'Unknown',
  busy: false,
}))

const get = () => useSchedule.getState()
const set = useSchedule.setState

let loadSeq = 0

/** 보고 있는 달(달력 칸 전체)의 일정 · 공휴일을 받습니다. */
export async function loadMonth() {
  const calId = selectedGroup()?.calendar?.id
  if (!calId) return
  const days = gridDays(get().month)
  const seq = ++loadSeq
  set({ loading: true })
  cal.holidays(days[0], days[days.length - 1]).then((h) => { if (seq === loadSeq) set({ holidays: h }) })
  try {
    const events = await cal.listEvents(calId, days[0], days[days.length - 1])
    if (seq !== loadSeq) return
    set({ events, loading: false, loadError: null, access: 'Connected' })
  } catch (e) {
    if (seq !== loadSeq) return
    const err = e instanceof cal.CalendarException ? e.error : 'Unknown'
    set({ loading: false, loadError: err, access: err === 'NeedsConsent' ? 'NeedsConsent' : get().access })
  }
}

export function showMonth(ym: string) {
  const s = get()
  set({ month: ym, selected: monthOf(s.selected) === ym ? s.selected : `${ym}-01` })
  loadMonth()
}

export function selectDay(d: string) {
  set({ selected: d })
  if (monthOf(d) !== get().month) showMonth(monthOf(d))
}

export function goToday() {
  selectDay(today())
}

export function prevMonth() {
  showMonth(addMonths(get().month, -1))
}

export function nextMonth() {
  showMonth(addMonths(get().month, 1))
}

/** "구글 캘린더 연결": 동의 창을 띄우고 받으면 다시 불러옵니다. */
export async function connectCalendar() {
  if (await requestCalendarConsent()) {
    set({ access: 'Connected' })
    const g = selectedGroup()
    if (g?.calendar) ensureInMyList(g.calendar.id)
    loadMonth()
  } else toast(t('schedule_connect_failed'))
}

async function mutate(block: (calId: string) => Promise<void>): Promise<boolean> {
  const calId = selectedGroup()?.calendar?.id
  if (!calId || get().busy) return false
  set({ busy: true })
  try {
    await block(calId)
    loadMonth()
    return true
  } catch (e) {
    const err = e instanceof cal.CalendarException ? e.error : 'Unknown'
    if (err === 'NeedsConsent') set({ access: 'NeedsConsent' })
    toast(cal.calendarErrorText(e))
    return false
  } finally {
    set({ busy: false })
  }
}

export const saveEvent = (draft: EventDraft, editing: CalendarEvent | null, scope: EditScope) =>
  mutate((id) => (editing ? cal.updateEvent(id, editing, draft, scope) : cal.insertEvent(id, draft)))

export const deleteEvent = (e: CalendarEvent, scope: EditScope) => mutate((id) => cal.deleteEvent(id, e, scope))

export function repeatOf(e: CalendarEvent) {
  const id = selectedGroup()?.calendar?.id
  return id ? cal.repeatOf(id, e) : Promise.resolve<cal.Repeat>('None')
}

// 그룹 캘린더가 정해지거나 바뀌면(다른 그룹을 고르면) 그 달을 다시 받습니다.
let lastCal: string | undefined
useGroups.subscribe((s) => {
  const id = (s.groups.find((g) => g.id === s.selectedId) ?? s.groups[0])?.calendar?.id
  if (id === lastCal) return
  lastCal = id
  set({ events: [], loadError: null })
  if (!id) return
  if (!hasCalendarScope()) set({ access: 'NeedsConsent' })
  ensureInMyList(id)
  loadMonth()
})

export { gridDays, byDay, ownerOf, tintOfEvent, birthdaysIn, dDayText, type Owner } from '../lib/scheduleLogic'
export { dayKey }
