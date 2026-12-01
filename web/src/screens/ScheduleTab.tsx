import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { C, EventMine, EventShared, body, jua, levelColor, levelOf, memberTint, type Tint } from '../theme'
import { Icon, type IconName } from '../icons'
import { t } from '../strings'
import { useAuth } from '../lib/auth'
import { CalendarException, calendarErrorText, eventDays, type CalendarEvent, type EditScope, type EventDraft, type Holiday, type Repeat } from '../lib/calendar'
import { addDays, daysBetween, monthOf, today as todayKey, WEEKDAYS } from '../lib/dates'
import { useBack } from '../lib/back'
import { BlossomLoader, OneLine, PinkButton, PmIconButton } from '../components/pm'
import { GROUP_BAR_HEIGHT, GroupBar, GroupEmptyState, openGroupEditor } from '../components/GroupBar'
import { Thumb, useNavHeight } from '../components/gallery'
import { useWide } from '../lib/layout'
import { isOwner, others, useGroups, useSelectedGroup } from '../store/groups'
import * as S from '../store/schedule'
import { isTimed, layoutTimes, layoutWeek, weekStartOf, type Segment } from '../lib/scheduleLogic'
import { dayMedia, useAlbum } from '../store/album'
import type { Media } from '../lib/drive'
import { EventEditorDialog, timeLabel } from './EventEditor'

const HEADER_HEIGHT = 62
const COMPACT_LANES = 2
const COMPACT_DOTS = 4
const OUTSIDE = 0.4
const SHEET_HALF = 0.46
const LEGEND_NAME_MAX = 6
const PHOTO_PREVIEW = 12
/** 웹 배치 오른쪽 그날 창 폭. */
const DAY_PANEL_WIDTH = 380

/** 달력 칸 크기 · 글자 크기. 웹(PC) 배치는 칸이 넓어 조금 크게 씁니다. */
type Metrics = { header: number; lane: number; laneGap: number; text: number; num: number; circle: number; weekday: number; icon: number; dot: number }
const SMALL: Metrics = { header: 26, lane: 16, laneGap: 2, text: 9.5, num: 12.5, circle: 22, weekday: 11.5, icon: 9, dot: 5 }
const BIG: Metrics = { header: 36, lane: 21, laneGap: 3, text: 12, num: 14.5, circle: 28, weekday: 13, icon: 11, dot: 6 }

type Level = 'Hidden' | 'Half' | 'Full'
/** 웹 배치 달력 보기: 월 · 주(시간 칸). 고른 보기는 기억해 둡니다. */
type View = 'Month' | 'Week'
const VIEW_KEY = 'uribom.scheduleView'
/** 주간 보기 한 시간 높이(px) · 시간 칸 왼쪽 시각 표시 폭. */
const HOUR = 48
const GUTTER = 58
type Label = { text: string; kind: 'DayOff' | 'Birthday' | 'Observance' }

/** 날짜별 칸 글자: 공휴일 → 멤버 생일 → 쉬지 않는 기념일 순. */
function cellLabels(holidays: Map<string, Holiday[]>, birthdays: Map<string, { title: string }[]>): Map<string, Label[]> {
  const out = new Map<string, Label[]>()
  new Set([...holidays.keys(), ...birthdays.keys()]).forEach((d) => {
    const h = holidays.get(d) ?? []
    out.set(d, [
      ...h.filter((x) => x.dayOff).map((x) => ({ text: x.name, kind: 'DayOff' as const })),
      ...(birthdays.get(d) ?? []).map((b) => ({ text: b.title, kind: 'Birthday' as const })),
      ...h.filter((x) => !x.dayOff).map((x) => ({ text: x.name, kind: 'Observance' as const })),
    ])
  })
  return out
}

const weekdayColor = (dow: number, normal: string) => (dow === 0 ? C.HolidayRed : dow === 6 ? C.SkyText : normal)

/** 하단 "일정" 탭: 고른 그룹의 캘린더를 화면을 꽉 채운 달력으로. 날짜를 누르면 그날 시트가 올라옵니다. */
export function ScheduleTab({ onOpenPhotos }: { onOpenPhotos: ((day: string) => void) | null }) {
  const st = S.useSchedule()
  const group = useSelectedGroup()
  const me = useAuth((a) => a.email)
  const myProfile = useGroups((g) => g.me)
  const spaceMedia = useAlbum((a) => a.spaceMedia)
  const rest = others(group, me)
  const memberEmails = rest.map((m) => m.email)
  const [level, setLevel] = useState<Level>('Hidden')
  const [editor, setEditor] = useState<{ date: string; event: CalendarEvent | null; repeat: Repeat; template?: EventDraft; time?: string; key: number } | null>(null)
  const [view, setViewState] = useState<View>(() => (localStorage.getItem(VIEW_KEY) === 'Week' ? 'Week' : 'Month'))
  const setView = (v: View) => { setViewState(v); localStorage.setItem(VIEW_KEY, v) }
  const [dir, setDir] = useState(0)
  const wide = useWide()
  const navH = useNavHeight()

  const ready = !!group && !!group.calendar && st.access !== 'NeedsConsent'
  useEffect(() => { if (group?.calendar) S.loadMonth() }, [group?.calendar?.id])
  useBack(ready && !wide && level !== 'Hidden', () => setLevel(level === 'Full' ? 'Half' : 'Hidden'))

  const days = S.gridDays(st.month)
  const people = [...(myProfile ? [{ name: myProfile.displayName, birthday: myProfile.birthday, email: myProfile.email }] : []), ...rest.map((m) => ({ name: m.displayName, birthday: m.birthday, email: m.email }))]
  const birthdays = useMemo(() => S.birthdaysIn(days[0], days[days.length - 1], people), [st.month, JSON.stringify(people)])
  const labels = useMemo(() => cellLabels(st.holidays, birthdays), [st.holidays, birthdays])
  const photos = useMemo(() => (group?.album ? dayMedia(useAlbum.getState()) : new Map<string, Media[]>()), [spaceMedia, group?.album?.id])
  const byDay = useMemo(() => S.byDay(st.events), [st.events])
  const tintOf = (e: CalendarEvent) => S.tintOfEvent(e, me, memberEmails)

  // 시트 높이: 머리 아래 ~ 하단 탭 위
  const box = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState(400)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setRoom(Math.max(0, el.clientHeight - navH - HEADER_HEIGHT - GROUP_BAR_HEIGHT)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [navH])
  const halfPx = room * SHEET_HALF
  const fullPx = Math.max(0, room - 6)
  const [drag, setDrag] = useState<number | null>(null)
  const target = !ready || wide ? 0 : level === 'Hidden' ? 0 : level === 'Half' ? halfPx : fullPx
  const sheetH = drag ?? target
  const lift = Math.min(sheetH, halfPx)

  const openDay = (d: string) => {
    // 웹 배치: 그날 창이 늘 오른쪽에 있어 고르기만 합니다.
    if (wide) return S.selectDay(d)
    if (d === st.selected && level !== 'Hidden') return setLevel('Hidden')
    if (d !== st.selected) S.selectDay(d)
    if (level === 'Hidden') setLevel('Half')
  }
  const changeMonth = (n: number) => { setDir(n); n > 0 ? S.nextMonth() : S.prevMonth() }
  // 주간 보기는 웹 배치에서만(휴대폰은 칸이 좁아 월 달력 + 그날 시트)
  const week = wide && view === 'Week'
  const weekStart = weekStartOf(st.selected)
  const move = (n: number) => (week ? S.selectDay(addDays(st.selected, n * 7)) : changeMonth(n))
  const md = (k: string) => { const d = new Date(`${k}T00:00:00`); return `${d.getMonth() + 1}월 ${d.getDate()}일` }
  // 그날 시트(휴대폰) · 그날 창(웹)이 함께 쓰는 값
  const dayProps = {
    day: st.selected,
    events: byDay.get(st.selected) ?? [],
    holidays: st.holidays.get(st.selected) ?? [],
    birthdays: birthdays.get(st.selected) ?? [],
    photos: photos.get(st.selected) ?? [],
    ownerLabel: (e: CalendarEvent) => {
      const o = S.ownerOf(e, me, memberEmails)
      if (o === 'Me') return t('schedule_owner_me')
      if (o === 'Member') return rest.find((m) => m.email === e.creatorEmail?.toLowerCase())?.displayName.slice(0, LEGEND_NAME_MAX) ?? t('schedule_owner_other')
      return t('schedule_owner_other')
    },
    tintOf,
    onAdd: () => setEditor({ date: st.selected, event: null, repeat: 'None', key: Date.now() }),
    onOpen: async (e: CalendarEvent) => setEditor({ date: st.selected, event: e, repeat: await S.repeatOf(e), key: Date.now() }),
    onOpenPhotos: onOpenPhotos ? () => onOpenPhotos(st.selected) : null,
  }
  const [ey, em] = st.month.split('-').map(Number)

  return (
    <div ref={box} style={{ position: 'absolute', inset: 0, background: C.Cream, paddingTop: 'var(--safe-t)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <GroupBar />
      {ready ? (
        <>
          <div style={{ minHeight: HEADER_HEIGHT, padding: wide ? '22px 28px 14px 32px' : '4px 12px 4px 18px', display: 'flex', alignItems: 'center', gap: wide ? 8 : 4, flex: 'none' }}>
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: wide ? 6 : 2 }}>
              <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                <span style={{ ...jua(wide ? 30 : 23, 1.1), color: C.Cocoa }}>{t('schedule_month', em)}</span>
                <span style={{ ...jua(wide ? 15 : 13, 1.1), color: C.CocoaHint, marginLeft: 6, marginBottom: 2 }}>{t('schedule_year', ey)}</span>
                {week && <span style={{ ...jua(15, 1.1), color: C.CocoaMuted, marginLeft: 12, marginBottom: 2 }}>{t('web_schedule_week_range', md(weekStart), md(addDays(weekStart, 6)))}</span>}
                {/* 불러오는 중: 범례 자리를 차지하지 않도록 월 제목 옆에 작게 */}
                {st.loading && <div style={{ transform: 'scale(0.45)', transformOrigin: 'left center', width: 30, height: 14, marginLeft: 4, marginBottom: 4, display: 'flex', alignItems: 'center' }}><BlossomLoader /></div>}
              </div>
              <Legend
                names={rest.map((m) => m.displayName)}
                showOther={st.events.some((e) => S.ownerOf(e, me, memberEmails) === 'Other')}
                showPhotos={[...photos.keys()].some((k) => monthOf(k) === st.month)}
                big={wide}
              />
            </div>
            {wide && <ViewToggle view={view} onChange={setView} />}
            <PmIconButton icon="ChevronRight" label={week ? t('web_schedule_prev_week') : t('schedule_prev_month')} onClick={() => move(-1)} size={wide ? 40 : 32} iconSize={wide ? 18 : 15} background={wide ? C.Oat : 'transparent'} style={{ transform: 'rotate(180deg)' }} />
            <PmIconButton icon="ChevronRight" label={week ? t('web_schedule_next_week') : t('schedule_next_month')} onClick={() => move(1)} size={wide ? 40 : 32} iconSize={wide ? 18 : 15} background={wide ? C.Oat : 'transparent'} />
            <button
              type="button"
              className="press"
              onClick={() => { S.goToday(); if (!wide && level === 'Hidden') setLevel('Half') }}
              style={{ marginLeft: 2, borderRadius: 999, background: C.Oat, padding: wide ? '0 16px' : '7px 11px', height: wide ? 40 : undefined, ...jua(wide ? 14.5 : 12.5), color: C.CocoaDark }}
            >
              {t('schedule_today')}
            </button>
            {wide ? (
              <button
                type="button"
                className="solid"
                onClick={dayProps.onAdd}
                style={{ marginLeft: 6, height: 42, borderRadius: 999, background: C.CoralPink, boxShadow: `0 3px 0 ${C.CoralPress}`, padding: '0 18px 0 14px', display: 'flex', alignItems: 'center', gap: 6 }}
              >
                <Icon name="Plus" size={16} color="#fff" />
                <span style={{ ...jua(15), color: '#fff' }}>{t('schedule_add_title')}</span>
              </button>
            ) : (
              <PmIconButton icon="Plus" label={t('schedule_add_title')} onClick={dayProps.onAdd} size={36} iconSize={16} background={C.CoralPink} tint="#fff" style={{ marginLeft: 4 }} />
            )}
          </div>
          {st.loadError && st.loadError !== 'NeedsConsent' && (
            <div style={{ margin: wide ? '0 28px 12px 32px' : '2px 16px 6px', borderRadius: 14, background: C.WarnBg, border: `1px solid ${C.WarnBorder}`, padding: '6px 6px 6px 12px', display: 'flex', alignItems: 'center', gap: 8, flex: 'none' }}>
              <Icon name="Warn" size={16} color={C.WarnIcon} />
              <span style={{ ...body(12.5, 1.35), color: C.WarnText, flex: 1 }}>
                {st.loadError === 'Forbidden' ? t('schedule_load_forbidden') : st.loadError === 'NotFound' ? t('schedule_load_not_found') : calendarErrorText(new CalendarException(st.loadError))}
              </span>
              <button type="button" onClick={() => { if (!st.loading) S.loadMonth() }} style={{ ...jua(13), color: C.CoralText, padding: '6px 10px' }}>{st.loading ? t('schedule_retrying') : t('schedule_retry')}</button>
            </div>
          )}
          {wide ? (
            // 웹 배치: 왼쪽 큰 달력 + 오른쪽 그날 창(늘 열려 있음)
            <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 20, padding: '0 28px 28px 32px' }}>
              {week ? (
                <WeekCalendar
                  weekStart={weekStart}
                  selected={st.selected}
                  labels={labels}
                  photos={photos}
                  events={st.events}
                  tintOf={tintOf}
                  onDay={openDay}
                  onOpen={dayProps.onOpen}
                  onCreateAt={(d, time) => { S.selectDay(d); setEditor({ date: d, event: null, repeat: 'None', time, key: Date.now() }) }}
                />
              ) : (
                <MonthCalendar
                  month={st.month}
                  dir={dir}
                  days={days}
                  selected={st.selected}
                  labels={labels}
                  photos={photos}
                  events={st.events}
                  tintOf={tintOf}
                  onDay={openDay}
                  onSwipe={changeMonth}
                  big
                  style={{ flex: 1, minWidth: 0 }}
                />
              )}
              <DayPanel {...dayProps} />
            </div>
          ) : (
            <MonthCalendar
              month={st.month}
              dir={dir}
              days={days}
              selected={level !== 'Hidden' ? st.selected : null}
              labels={labels}
              photos={photos}
              events={st.events}
              tintOf={tintOf}
              onDay={openDay}
              onSwipe={changeMonth}
              style={{ flex: 1, minHeight: 0, margin: `2px 8px ${navH + 8 + lift}px`, transition: drag === null ? 'margin-bottom 280ms cubic-bezier(0.2,0.9,0.3,1)' : 'none' }}
            />
          )}
        </>
      ) : (
        <>
          <div style={{ height: HEADER_HEIGHT, padding: wide ? '22px 28px 0 32px' : '0 14px 0 18px', display: 'flex', alignItems: 'center', gap: 10, flex: 'none' }}>
            <Icon name="Calendar" size={22} color={C.CoralPink} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ ...jua(20, 1.15), color: C.Cocoa }}>{t('nav_schedule')}</div>
              <OneLine text={group?.calendar?.name || t('schedule_desc')} style={{ ...body(11.5, 1.3), color: C.CocoaMuted }} />
            </div>
          </div>
          <div
            className="scroll"
            style={{ flex: 1, padding: wide ? '24px max(32px, calc((100% - 560px) / 2)) 40px' : `4px 16px ${navH + 24}px`, display: 'flex', flexDirection: 'column', gap: 14 }}
          >
            {!group ? (
              <GroupEmptyState />
            ) : !group.calendar && isOwner(group, me) ? (
              <NoticeCard title={t('schedule_need_calendar_title')} desc={t('schedule_need_calendar_desc_owner')} action={t('schedule_need_calendar_action')} onAction={() => openGroupEditor(group)} />
            ) : !group.calendar ? (
              <NoticeCard title={t('schedule_need_calendar_title')} desc={t('schedule_need_calendar_desc')} />
            ) : (
              <NoticeCard title={t('schedule_connect_title')} desc={t('schedule_connect_desc')} action={t('schedule_connect')} onAction={S.connectCalendar} />
            )}
          </div>
        </>
      )}

      {ready && !wide && sheetH > 0.5 && (
        <DaySheet
          {...dayProps}
          expanded={level === 'Full'}
          height={sheetH}
          bottom={navH}
          animate={drag === null}
          onToggle={() => setLevel(level === 'Full' ? 'Half' : 'Full')}
          onDrag={(dy) => setDrag(Math.max(0, Math.min(fullPx, (drag ?? target) - dy)))}
          onDragEnd={(v) => {
            const h = drag ?? target
            setDrag(null)
            const stops: [Level, number][] = [['Hidden', 0], ['Half', halfPx], ['Full', fullPx]]
            if (v < -0.6) setLevel(stops.find((s) => s[1] > h + 1)?.[0] ?? 'Full')
            else if (v > 0.6) setLevel([...stops].reverse().find((s) => s[1] < h - 1)?.[0] ?? 'Hidden')
            else setLevel(stops.reduce((a, b) => (Math.abs(b[1] - h) < Math.abs(a[1] - h) ? b : a))[0])
          }}
          onClose={() => setLevel('Hidden')}
        />
      )}

      {editor && (
        <EventEditorDialog
          key={editor.key}
          date={editor.date}
          editing={editor.event}
          initialRepeat={editor.repeat}
          template={editor.template}
          initialTime={editor.time}
          busy={st.busy}
          onSave={async (d, scope: EditScope) => { if (await S.saveEvent(d, editor.event, scope)) setEditor(null) }}
          onDelete={async (scope) => { if (editor.event && (await S.deleteEvent(editor.event, scope))) setEditor(null) }}
          onClose={() => setEditor(null)}
          onCopy={(d) => setEditor({ date: d.startDate, event: null, repeat: d.repeat, template: d, key: Date.now() })}
        />
      )}
    </div>
  )
}

function Legend({ names, showOther, showPhotos, big = false }: { names: string[]; showOther: boolean; showPhotos: boolean; big?: boolean }) {
  const item = (color: string, label: string, square = false) => (
    <div key={label + color} style={{ display: 'flex', alignItems: 'center', flex: 'none' }}>
      <span style={{ width: big ? 9 : 7, height: big ? 9 : 7, borderRadius: square ? 2 : '50%', background: color }} />
      <span style={{ ...body(big ? 13 : 10.5, 1.2), color: C.CocoaMuted, marginLeft: big ? 5 : 3, whiteSpace: 'nowrap' }}>{label}</span>
    </div>
  )
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: big ? 14 : 8, rowGap: 1 }}>
      {item(EventMine.accent, t('schedule_owner_me'))}
      {names.map((n, i) => item(memberTint(i).accent, n.slice(0, LEGEND_NAME_MAX)))}
      {showOther && item(EventShared.accent, t('schedule_owner_other'))}
      {showPhotos && item(levelColor(3), t('schedule_legend_photo'), true)}
    </div>
  )
}

/** 월 · 주 보기 바꾸기(웹 배치). */
function ViewToggle({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  return (
    <div role="tablist" style={{ display: 'flex', gap: 2, borderRadius: 999, background: C.Oat, padding: 3, marginRight: 8 }}>
      {([['Month', t('web_schedule_view_month')], ['Week', t('web_schedule_view_week')]] as const).map(([v, label]) => {
        const on = view === v
        return (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(v)}
            style={{ height: 34, minWidth: 46, borderRadius: 999, padding: '0 14px', background: on ? '#fff' : 'transparent', boxShadow: on ? '0 2px 6px rgba(225,170,150,0.3)' : 'none', ...jua(14), color: on ? C.Cocoa : C.CocoaMuted }}
          >
            {label}
          </button>
        )
      })}
    </div>
  )
}

/** "오전 9시" · "오후 1시" · 0시는 "오전 12시". */
function hourLabel(h: number): string {
  const ap = h < 12 ? '오전' : '오후'
  const n = h % 12 === 0 ? 12 : h % 12
  return `${ap} ${n}시`
}

/** 분 → "오후 3:30"(일정 칸 안 시각). */
function minuteLabel(min: number): string {
  return timeLabel(`${Math.floor(min / 60) % 24}:${min % 60}`)
}

/**
 * 웹 배치 주간 보기: 위에 날짜 머리 · 하루 종일 / 여러 날 일정 줄, 아래에 시간 칸(0~24시, 세로로 넘김).
 * 일정을 누르면 고치기, 빈 시간을 누르면 그 시각(30분 단위)으로 새 일정을 만듭니다.
 */
function WeekCalendar({ weekStart, selected, labels, photos, events, tintOf, onDay, onOpen, onCreateAt }: {
  weekStart: string; selected: string; labels: Map<string, Label[]>; photos: Map<string, Media[]>; events: CalendarEvent[]
  tintOf: (e: CalendarEvent) => Tint; onDay: (d: string) => void; onOpen: (e: CalendarEvent) => void; onCreateAt: (day: string, time: string) => void
}) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
  const today = todayKey()
  const segments = useMemo(() => layoutWeek(weekStart, events.filter((e) => !isTimed(e))), [weekStart, events])
  const lanes = segments.reduce((n, s) => Math.max(n, s.lane + 1), 0)
  const blocks = useMemo(() => days.map((d) => layoutTimes(events, d)), [weekStart, events])
  const scroller = useRef<HTMLDivElement>(null)
  // 그 주 가장 이른 일정(없으면 오전 8시) 한 시간 앞으로 처음 위치를 맞춥니다.
  useEffect(() => {
    const first = Math.min(8 * 60, ...blocks.flat().map((b) => b.start))
    scroller.current?.scrollTo({ top: Math.max(0, (first / 60 - 1) * HOUR - 12) })
  }, [weekStart])
  // 지금 시각 선(1분마다)
  const [now, setNow] = useState(() => new Date())
  useEffect(() => { const h = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(h) }, [])
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const cols = `${GUTTER}px repeat(7, minmax(0, 1fr))`

  return (
    <div style={{ flex: 1, minWidth: 0, borderRadius: 24, background: '#fff', border: `1px solid ${C.Biscuit}`, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* 날짜 머리 */}
      <div style={{ display: 'grid', gridTemplateColumns: cols, padding: '12px 10px 6px 0', flex: 'none' }}>
        <div />
        {days.map((d, i) => {
          const on = d === selected
          const isToday = d === today
          const dayLabels = labels.get(d) ?? []
          const dayOff = dayLabels.some((l) => l.kind === 'DayOff')
          const color = dayOff ? C.HolidayRed : weekdayColor(i, C.Cocoa)
          const count = photos.get(d)?.length ?? 0
          return (
            <div
              key={d}
              role="button"
              data-day={d}
              className={on ? undefined : 'hover-row'}
              onClick={() => onDay(d)}
              style={{
                ['--hover-bg' as string]: C.Ivory, margin: '0 2px', borderRadius: 14, padding: '6px 4px 7px', cursor: 'pointer', minWidth: 0,
                background: on ? C.Oat : 'transparent', border: on ? `1px solid ${C.Pebble}` : '1px solid transparent', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3,
              }}
            >
              <span style={{ ...body(12.5, 1.1, true), color: weekdayColor(i, C.CocoaHint) }}>{WEEKDAYS[i]}</span>
              <span style={{ position: 'relative', width: 32, height: 32, borderRadius: '50%', background: isToday ? C.CoralPink : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', ...jua(17), color: isToday ? '#fff' : color }}>
                {Number(d.slice(8))}
                {count > 0 && (
                  <span title={t('schedule_sheet_photos', count)} style={{ position: 'absolute', right: -5, bottom: 0, width: 9, height: 9, borderRadius: 2.5, background: '#fff', padding: 1.5 }}>
                    <span style={{ display: 'block', width: '100%', height: '100%', borderRadius: 1.5, background: levelColor(Math.max(1, levelOf(count))) }} />
                  </span>
                )}
              </span>
              {dayLabels.slice(0, 2).map((l) => (
                <span key={l.text} title={l.text} style={{ maxWidth: '100%', display: 'flex', alignItems: 'center', gap: 2, color: l.kind === 'DayOff' ? C.HolidayRed : l.kind === 'Birthday' ? C.CoralText : C.CocoaHint }}>
                  {l.kind === 'Birthday' && <Icon name="Cake" size={11} color={C.CoralText} />}
                  <span className="one-line" style={{ ...body(11, 1.2, l.kind !== 'Observance') }}>{l.text}</span>
                </span>
              ))}
            </div>
          )
        })}
      </div>

      {/* 하루 종일 · 여러 날 일정 */}
      {lanes > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: cols, padding: '2px 10px 6px 0', borderTop: `1px solid ${C.Divider}`, flex: 'none' }}>
          <div style={{ ...body(11, 1.2), color: C.CocoaHint, textAlign: 'right', padding: '6px 8px 0 0' }}>{t('web_schedule_all_day_short')}</div>
          <div style={{ gridColumn: '2 / span 7', position: 'relative', height: lanes * 26 + 4, marginTop: 4 }}>
            {segments.map((sg) => {
              const tint = tintOf(sg.event)
              return (
                <div
                  key={sg.event.id + sg.start}
                  role="button"
                  className="press"
                  title={sg.event.title}
                  onClick={() => onOpen(sg.event)}
                  style={{
                    ['--press-scale' as string]: 0.98, position: 'absolute', top: sg.lane * 26, height: 22, cursor: 'pointer',
                    left: `calc(${(sg.start / 7) * 100}% + ${sg.left ? 0 : 3}px)`, width: `calc(${((sg.end - sg.start + 1) / 7) * 100}% - ${(sg.left ? 0 : 3) + (sg.right ? 0 : 3)}px)`,
                    borderRadius: `${sg.left ? 0 : 6}px ${sg.right ? 0 : 6}px ${sg.right ? 0 : 6}px ${sg.left ? 0 : 6}px`, background: tint.bg, display: 'flex', alignItems: 'center', overflow: 'hidden',
                  }}
                >
                  {!sg.left && <span style={{ width: 3, height: '100%', background: tint.accent, flex: 'none' }} />}
                  <span className="one-line" style={{ ...body(12, 1.2, true), color: tint.fg, padding: '0 7px' }}>{sg.event.title || t('schedule_untitled')}</span>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* 시간 칸 */}
      <div ref={scroller} className="scroll" style={{ flex: 1, minHeight: 0, borderTop: `1px solid ${C.Divider}` }}>
        <div style={{ display: 'grid', gridTemplateColumns: cols, position: 'relative', height: HOUR * 24 + 12, paddingRight: 10 }}>
          <div style={{ position: 'relative' }}>
            {Array.from({ length: 23 }, (_, i) => i + 1).map((h) => (
              <span key={h} style={{ position: 'absolute', right: 8, top: h * HOUR - 7, ...body(10.5, 1.2), color: C.CocoaHint, whiteSpace: 'nowrap' }}>{hourLabel(h)}</span>
            ))}
          </div>
          {days.map((d, i) => (
            <div
              key={d}
              onClick={(e) => {
                // 누른 곳의 시각(30분 단위)으로 새 일정
                const y = e.clientY - e.currentTarget.getBoundingClientRect().top
                const min = Math.max(0, Math.min(23 * 60 + 30, Math.floor((y / HOUR) * 2) * 30))
                onCreateAt(d, `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`)
              }}
              style={{
                position: 'relative', cursor: 'copy', borderLeft: `1px solid ${C.Divider}`,
                background: d === selected ? 'rgba(247,238,228,0.45)' : 'transparent',
                backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${HOUR - 1}px, ${C.Divider} ${HOUR - 1}px, ${C.Divider} ${HOUR}px)`,
              }}
            >
              {blocks[i].map((b) => {
                const tint = tintOf(b.event)
                const h = ((b.end - b.start) / 60) * HOUR
                const realEnd = Math.max(b.start, Math.round((b.event.end - b.event.start) / 60_000) + b.start)
                return (
                  <div
                    key={b.event.id}
                    role="button"
                    className="press hover-lift"
                    title={`${b.event.title} · ${minuteLabel(b.start)} ~ ${minuteLabel(Math.min(realEnd, 24 * 60 - 1))}`}
                    onClick={(e) => { e.stopPropagation(); onOpen(b.event) }}
                    style={{
                      ['--press-scale' as string]: 0.98, position: 'absolute', top: (b.start / 60) * HOUR + 1, height: h - 3, cursor: 'pointer',
                      left: `calc(${(b.col / b.cols) * 100}% + 3px)`, width: `calc(${100 / b.cols}% - 6px)`,
                      borderRadius: 8, background: tint.bg, borderLeft: `3px solid ${tint.accent}`, padding: '3px 6px', overflow: 'hidden',
                      display: 'flex', flexDirection: h >= HOUR * 0.9 ? 'column' : 'row', alignItems: h >= HOUR * 0.9 ? 'stretch' : 'center', gap: h >= HOUR * 0.9 ? 1 : 5,
                    }}
                  >
                    <span className="one-line" style={{ ...body(12, 1.25, true), color: tint.fg }}>{b.event.title || t('schedule_untitled')}</span>
                    <span className="one-line" style={{ ...body(10.5, 1.2), color: tint.fg, opacity: 0.8, flex: 'none' }}>{minuteLabel(b.start)}</span>
                    {h >= HOUR * 1.4 && b.event.location && <span className="one-line" style={{ ...body(10.5, 1.2), color: tint.fg, opacity: 0.75 }}>{b.event.location}</span>}
                  </div>
                )
              })}
              {d === today && (
                <div style={{ position: 'absolute', left: -1, right: 0, top: (nowMin / 60) * HOUR, height: 2, background: C.CoralDeep, pointerEvents: 'none', zIndex: 2 }}>
                  <span style={{ position: 'absolute', left: -4, top: -4, width: 10, height: 10, borderRadius: '50%', background: C.CoralDeep }} />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function NoticeCard({ title, desc, action, onAction }: { title: string; desc: string; action?: string; onAction?: () => void }) {
  return (
    <div style={{ borderRadius: 24, background: '#fff', border: `1px solid ${C.Biscuit}`, padding: 18, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ width: 40, height: 40, borderRadius: 14, background: C.CoralSoft, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="Calendar" size={20} color={C.CoralDeep} />
      </div>
      <div style={{ ...jua(17, 1.3), color: C.Cocoa }}>{title}</div>
      <div style={{ ...body(13, 1.5), color: C.CocoaMuted, whiteSpace: 'pre-line' }}>{desc}</div>
      {action && onAction && <PinkButton text={action} onClick={onAction} height={48} radius={16} textStyle={jua(15)} style={{ width: '100%', marginTop: 4 }} />}
    </div>
  )
}

/** 달력: 요일 머리 · 그 달의 주(4~6주가 높이를 나눠 가짐). 좌우로 밀면 달 이동. */
function MonthCalendar({ month, dir, days, selected, labels, photos, events, tintOf, onDay, onSwipe, big = false, style }: {
  month: string; dir: number; days: string[]; selected: string | null; labels: Map<string, Label[]>; photos: Map<string, Media[]>; events: CalendarEvent[]
  tintOf: (e: CalendarEvent) => Tint; onDay: (d: string) => void; onSwipe: (n: number) => void; big?: boolean; style: CSSProperties
}) {
  const metrics = big ? BIG : SMALL
  const weeks: string[][] = []
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7))
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const today = todayKey()
  return (
    <div style={{ borderRadius: 24, background: '#fff', border: `1px solid ${C.Biscuit}`, padding: big ? '14px 8px 8px' : '8px 4px', display: 'flex', flexDirection: 'column', gap: big ? 8 : 4, overflow: 'hidden', ...style }}>
      <div style={{ display: 'flex', flex: 'none' }}>
        {WEEKDAYS.map((w, i) => <div key={w} style={{ flex: 1, textAlign: 'center', ...body(metrics.weekday, undefined, true), color: weekdayColor(i, C.CocoaHint) }}>{w}</div>)}
      </div>
      <div
        onPointerDown={(e) => { swipe.current = { x: e.clientX, y: e.clientY } }}
        onPointerUp={(e) => {
          const s = swipe.current
          swipe.current = null
          if (!s) return
          const dx = e.clientX - s.x
          if (Math.abs(dx) >= 56 && Math.abs(dx) > Math.abs(e.clientY - s.y)) onSwipe(dx < 0 ? 1 : -1)
        }}
        style={{ flex: 1, minHeight: 0, position: 'relative', touchAction: 'pan-y' }}
      >
        <div key={month} style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', animation: dir ? `${dir > 0 ? 'month-in-right' : 'month-in-left'} 260ms ease both` : undefined }}>
          {weeks.map((week, i) => {
            const reserved = week.map((d) => labels.get(d)?.length ?? 0)
            return (
              <div key={week[0]} style={{ display: 'contents' }}>
                {i > 0 && <div style={{ height: 1, background: C.Divider, flex: 'none' }} />}
                <WeekRow
                  week={week}
                  month={month}
                  today={today}
                  selected={selected}
                  segments={layoutWeek(week[0], events, reserved)}
                  labels={labels}
                  photos={photos}
                  tintOf={tintOf}
                  onDay={onDay}
                  m={metrics}
                  hover={big}
                />
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function WeekRow({ week, month, today, selected, segments, labels, photos, tintOf, onDay, m, hover }: {
  week: string[]; month: string; today: string; selected: string | null; segments: Segment[]; labels: Map<string, Label[]>; photos: Map<string, Media[]>
  tintOf: (e: CalendarEvent) => Tint; onDay: (d: string) => void; m: Metrics; hover: boolean
}) {
  const { header: CELL_HEADER, lane: LANE, laneGap: LANE_GAP } = m
  // 주마다 남은 높이를 나눠 갖고(시트가 올라오면 함께 줄어듦), 내 크기를 재서 일정 줄 수를 정합니다.
  const ref = useRef<HTMLDivElement>(null)
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const cell = width / 7
  const maxLanes = Math.max(1, Math.floor((height - CELL_HEADER - LANE_GAP) / (LANE + LANE_GAP)))
  const dayLabels = week.map((d) => labels.get(d) ?? [])
  const overflow = segments.some((s) => s.lane >= maxLanes) || dayLabels.some((l) => l.length > maxLanes)
  const shown = overflow ? maxLanes - 1 : maxLanes
  const outside = week.map((d) => monthOf(d) !== month)
  const laneY = (l: number) => CELL_HEADER + (LANE + LANE_GAP) * l
  const abs = (col: number, lane: number, span = 1, pad = 2): CSSProperties => ({ position: 'absolute', left: cell * col + pad, top: laneY(lane), width: cell * span - pad * 2, height: LANE })
  const overlays: ReactNode[] = []

  if (maxLanes < COMPACT_LANES) {
    for (let col = 0; col < 7; col++) {
      const colors = [
        ...dayLabels[col].map((l): string | null => (l.kind === 'DayOff' ? C.HolidayRed : l.kind === 'Birthday' ? C.CoralText : null)).filter((x): x is string => !!x),
        ...segments.filter((s) => col >= s.start && col <= s.end).sort((a, b) => a.lane - b.lane).map((s) => tintOf(s.event).accent),
      ]
      if (!colors.length) continue
      overlays.push(
        <div key={'d' + col} style={{ position: 'absolute', left: cell * col, top: CELL_HEADER + 1, width: cell, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 2, opacity: outside[col] ? OUTSIDE : 1 }}>
          {colors.slice(0, COMPACT_DOTS).map((c, i) => <span key={i} style={{ width: m.dot, height: m.dot, borderRadius: '50%', background: c }} />)}
          {colors.length > COMPACT_DOTS && <span style={{ ...body(m.text - 0.5, 1, true), color: C.CocoaMuted }}>+</span>}
        </div>,
      )
    }
  } else {
    dayLabels.forEach((list, col) => list.forEach((l, i) => {
      if (i >= shown) return
      const color = l.kind === 'DayOff' ? C.HolidayRed : l.kind === 'Birthday' ? C.CoralText : C.CocoaHint
      overlays.push(
        <div key={`l${col}-${i}`} style={{ ...abs(col, i), display: 'flex', alignItems: 'center', gap: 1, opacity: outside[col] ? OUTSIDE : 1, overflow: 'hidden' }}>
          {l.kind === 'Birthday' && <Icon name="Cake" size={m.icon} color={color} />}
          <span style={{ ...body(m.text, 1.2, l.kind !== 'Observance'), color, whiteSpace: 'nowrap' }}>{l.text}</span>
        </div>,
      )
    }))
    segments.filter((s) => s.lane < shown).forEach((s) => {
      const tint = tintOf(s.event)
      const faded = outside.slice(s.start, s.end + 1).every(Boolean)
      const bar = s.event.allDay || s.end > s.start || s.left || s.right
      const title = s.event.title || t('schedule_untitled')
      if (!bar) {
        overlays.push(
          <div key={s.event.id + s.start} style={{ ...abs(s.start, s.lane), display: 'flex', alignItems: 'center', gap: 2, opacity: faded ? OUTSIDE : 1, overflow: 'hidden' }}>
            <span style={{ width: 3, height: LANE - 4, borderRadius: 999, background: tint.accent, flex: 'none' }} />
            <span style={{ ...body(m.text, 1.2), color: C.Cocoa, whiteSpace: 'nowrap' }}>{title}</span>
          </div>,
        )
        return
      }
      const sp = s.left ? 0 : 2
      const ep = s.right ? 0 : 2
      overlays.push(
        <div
          key={s.event.id + s.start}
          style={{
            position: 'absolute', left: cell * s.start + sp, top: laneY(s.lane), width: cell * (s.end - s.start + 1) - sp - ep, height: LANE, opacity: faded ? OUTSIDE : 1,
            borderRadius: `${s.left ? 0 : 4}px ${s.right ? 0 : 4}px ${s.right ? 0 : 4}px ${s.left ? 0 : 4}px`, background: tint.bg, display: 'flex', alignItems: 'center', overflow: 'hidden',
          }}
        >
          {!s.left && <span style={{ width: 2.5, height: '100%', background: tint.accent, flex: 'none' }} />}
          <span style={{ ...body(m.text, 1.2, true), color: tint.fg, whiteSpace: 'nowrap', padding: hover ? '0 5px' : '0 3px' }}>{title}</span>
        </div>,
      )
    })
    if (overflow) {
      for (let col = 0; col < 7; col++) {
        const hidden = Math.max(0, dayLabels[col].length - shown) + segments.filter((s) => s.lane >= shown && col >= s.start && col <= s.end).length
        if (hidden > 0) overlays.push(<div key={'o' + col} style={{ ...abs(col, shown, 1, 0), textAlign: 'center', ...body(m.text, undefined, true), color: C.CocoaMuted, opacity: outside[col] ? OUTSIDE : 1 }}>+{hidden}</div>)
      }
    }
  }

  return (
    <div ref={ref} style={{ position: 'relative', flex: 1, minHeight: 0, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, display: 'flex' }}>
        {week.map((d, col) => {
          const on = d === selected
          const dayOff = dayLabels[col].some((l) => l.kind === 'DayOff')
          const base = dayOff ? C.HolidayRed : weekdayColor(col, C.Cocoa)
          const count = photos.get(d)?.length ?? 0
          return (
            <div
              key={d}
              data-day={d}
              role="button"
              className={hover && !on ? 'hover-row' : undefined}
              onClick={() => onDay(d)}
              style={{
                ['--hover-bg' as string]: C.Ivory, flex: 1, margin: 1, borderRadius: hover ? 12 : 10, background: on ? C.Oat : 'transparent',
                border: on ? `1px solid ${C.Pebble}` : '1px solid transparent', display: 'flex', justifyContent: 'center', cursor: 'pointer',
              }}
            >
              <div style={{ position: 'relative', marginTop: hover ? 3 : 2, width: m.circle, height: m.circle }}>
                <div style={{ width: m.circle, height: m.circle, borderRadius: '50%', background: d === today ? C.CoralPink : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <span style={{ ...jua(m.num), color: d === today ? '#fff' : base, opacity: d === today ? 1 : outside[col] ? OUTSIDE : 1 }}>{Number(d.slice(8))}</span>
                </div>
                {count > 0 && (
                  <span style={{ position: 'absolute', right: -4, bottom: -1, width: 7, height: 7, borderRadius: 2, background: '#fff', padding: 1, opacity: outside[col] ? OUTSIDE : 1 }}>
                    <span style={{ display: 'block', width: '100%', height: '100%', borderRadius: 1.5, background: levelColor(Math.max(1, levelOf(count))) }} />
                  </span>
                )}
              </div>
            </div>
          )
        })}
      </div>
      <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>{overlays}</div>
    </div>
  )
}

/** "하루 종일" · "오후 3:00 ~ 오후 4:00" · 여러 날이면 "11월 22일 ~ 11월 24일". */
function timeText(e: CalendarEvent): string {
  const days = eventDays(e)
  const md = (k: string) => { const d = new Date(`${k}T00:00:00`); return `${d.getMonth() + 1}월 ${d.getDate()}일` }
  const hm = (ms: number) => { const d = new Date(ms); return timeLabel(`${d.getHours()}:${d.getMinutes()}`) }
  const mdt = (ms: number) => { const d = new Date(ms); return `${d.getMonth() + 1}월 ${d.getDate()}일 ${hm(ms)}` }
  if (e.allDay && days.length > 1) return t('schedule_range', md(days[0]), md(days[days.length - 1]))
  if (e.allDay) return t('schedule_all_day')
  if (days.length > 1) return t('schedule_range', mdt(e.start), mdt(e.end))
  return t('schedule_range', hm(e.start), hm(e.end))
}

/** 메모 속 링크(https:// · http:// · www.)는 눌러서 열 수 있게. */
function Linkified({ text }: { text: string }) {
  const parts: ReactNode[] = []
  let last = 0
  const re = /\b(?:https?:\/\/|www\.)[^\s<>"]+/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    const url = m[0].replace(/[.,)!?;:"'」』]+$/, '')
    parts.push(text.slice(last, m.index))
    parts.push(<a key={m.index} href={url.toLowerCase().startsWith('www.') ? `https://${url}` : url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} style={{ color: C.SkyText, textDecoration: 'underline', wordBreak: 'break-all' }}>{url}</a>)
    last = m.index + url.length
  }
  parts.push(text.slice(last))
  return <>{parts}</>
}

/** 그날 시트: 손잡이(끌어 크기 바꾸기 · 눌러 펼치기/접기), 날짜 머리, 기념일 · 공휴일, 일정, 그날의 사진. */
function DaySheet({ day, events, holidays, birthdays, photos, expanded, height, animate, ownerLabel, tintOf, onToggle, onDrag, onDragEnd, onClose, onAdd, onOpen, onOpenPhotos, bottom }: {
  day: string; events: CalendarEvent[]; holidays: Holiday[]; birthdays: { title: string; days: number }[]; photos: Media[]; expanded: boolean; height: number; animate: boolean; bottom: number
  ownerLabel: (e: CalendarEvent) => string; tintOf: (e: CalendarEvent) => Tint; onToggle: () => void; onDrag: (dy: number) => void; onDragEnd: (velocity: number) => void
  onClose: () => void; onAdd: () => void; onOpen: (e: CalendarEvent) => void; onOpenPhotos: (() => void) | null
}) {
  const today = todayKey()
  const d = new Date(`${day}T00:00:00`)
  const dayOff = holidays.some((h) => h.dayOff)
  const drag = useRef<{ y: number; last: number; t: number; v: number; moved: boolean } | null>(null)
  const relative = day === today ? t('schedule_today') : S.dDayText(daysBetween(today, day))
  return (
    <div
      style={{
        position: 'absolute', left: 0, right: 0, bottom: `calc(${bottom}px + var(--safe-b))`, height, zIndex: 15, background: '#fff', border: `1px solid ${C.Biscuit}`,
        borderRadius: '28px 28px 0 0', boxShadow: '0 -6px 24px rgba(74,58,48,0.18)', display: 'flex', flexDirection: 'column', overflow: 'hidden',
        transition: animate ? 'height 280ms cubic-bezier(0.2,0.9,0.3,1)' : 'none',
      }}
    >
      <div
        onPointerDown={(e) => { (e.target as Element).setPointerCapture?.(e.pointerId); drag.current = { y: e.clientY, last: e.clientY, t: performance.now(), v: 0, moved: false } }}
        onPointerMove={(e) => {
          const g = drag.current
          if (!g) return
          const dy = e.clientY - g.last
          if (Math.abs(e.clientY - g.y) > 4) g.moved = true
          if (!g.moved) return
          const now = performance.now()
          g.v = dy / Math.max(1, now - g.t)
          g.t = now
          g.last = e.clientY
          onDrag(dy)
        }}
        onPointerUp={() => { const g = drag.current; drag.current = null; if (!g) return; if (g.moved) onDragEnd(g.v); else onToggle() }}
        style={{ paddingBottom: 10, touchAction: 'none', cursor: 'grab', flex: 'none' }}
      >
        <div aria-label={t('schedule_sheet_handle')} style={{ margin: '8px auto 6px', width: expanded ? 28 : 38, height: 4, borderRadius: 999, background: C.Pebble }} />
        <div style={{ padding: '0 14px 0 20px', display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ ...jua(18, 1.25), color: dayOff || d.getDay() === 0 ? C.HolidayRed : C.Cocoa }}>
              {`${d.getMonth() + 1}월 ${d.getDate()}일 ${'일월화수목금토'[d.getDay()]}요일`}
            </div>
            <OneLine text={[relative, holidays.find((h) => h.dayOff)?.name].filter(Boolean).join(' · ')} style={{ ...body(12, 1.3), color: C.CocoaMuted }} />
          </div>
          <button type="button" className="press" onPointerDown={(e) => e.stopPropagation()} onClick={onAdd} style={{ height: 34, borderRadius: 999, background: C.CoralPink, padding: '0 12px', display: 'flex', alignItems: 'center', gap: 4 }}>
            <Icon name="Plus" size={13} color="#fff" />
            <span style={{ ...jua(13.5), color: '#fff' }}>{t('schedule_add')}</span>
          </button>
          <div onPointerDown={(e) => e.stopPropagation()}>
            <PmIconButton icon="Close" label={t('schedule_close')} onClick={onClose} size={34} iconSize={15} />
          </div>
        </div>
      </div>
      <div style={{ height: 1, background: C.Divider, flex: 'none' }} />
      <DayContent events={events} holidays={holidays} birthdays={birthdays} photos={photos} ownerLabel={ownerLabel} tintOf={tintOf} onOpen={onOpen} onOpenPhotos={onOpenPhotos} />
    </div>
  )
}

/** 그날 내용(생일 · 공휴일 · 일정 · 그날의 사진). 휴대폰 시트와 웹 그날 창이 함께 씁니다. [grid] 면 사진을 격자로(마우스로 옆으로 넘기기 어려움). */
function DayContent({ events, holidays, birthdays, photos, ownerLabel, tintOf, onOpen, onOpenPhotos, grid = false }: {
  events: CalendarEvent[]; holidays: Holiday[]; birthdays: { title: string; days: number }[]; photos: Media[]
  ownerLabel: (e: CalendarEvent) => string; tintOf: (e: CalendarEvent) => Tint; onOpen: (e: CalendarEvent) => void; onOpenPhotos: (() => void) | null; grid?: boolean
}) {
  const preview = grid ? PHOTO_PREVIEW - 1 : PHOTO_PREVIEW
  return (
    <div className="scroll" style={{ flex: 1, padding: grid ? '14px 16px 20px' : '12px 16px 20px', display: 'flex', flexDirection: 'column', gap: 10 }}>
      {birthdays.map((b) => <DayTag key={b.title} icon="Cake" text={b.title} trailing={S.dDayText(b.days)} background={C.CoralWash} color={C.CoralText} />)}
      {holidays.map((h) => (
        <DayTag key={h.name} icon="Calendar" text={h.name} trailing={h.dayOff ? t('schedule_holiday_off') : t('schedule_holiday_observance')} background={h.dayOff ? 'rgba(198,71,95,0.07)' : C.Oat} color={h.dayOff ? C.HolidayRed : C.CocoaMuted} />
      ))}
      {!events.length && <div style={{ ...body(13, 1.45), color: C.CocoaHint, padding: '6px 4px' }}>{t('schedule_day_empty_short')}</div>}
      {events.map((e) => {
        const tint = tintOf(e)
        return (
          <div key={e.id} role="button" className="press hover-row" onClick={() => onOpen(e)} style={{ ['--press-scale' as string]: 0.98, ['--hover-bg' as string]: C.Ivory, borderRadius: 18, background: '#fff', border: `1px solid ${C.Biscuit}`, padding: '12px 14px', display: 'flex', gap: 12, flex: 'none' }}>
            <span style={{ marginTop: 2, width: 4, height: 40, borderRadius: 999, background: tint.accent, flex: 'none' }} />
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ ...body(15, 1.35, true), color: C.Cocoa, minWidth: 0, wordBreak: 'break-word' }}>{e.title || t('schedule_untitled')}</span>
                <span style={{ ...jua(11), color: tint.fg, background: tint.bg, borderRadius: 999, padding: '2px 7px', whiteSpace: 'nowrap', flex: 'none' }}>{ownerLabel(e)}</span>
              </div>
              <div style={{ ...body(12.5), color: C.CocoaMuted }}>{timeText(e)}</div>
              {e.location && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                  <Icon name="MapPin" size={13} color={C.CocoaHint} />
                  <span style={{ ...body(12.5, 1.4), color: C.CocoaMuted }}>{e.location}</span>
                </div>
              )}
              {e.memo && (
                <div style={{ marginTop: 2, borderRadius: 12, background: 'rgba(255,233,237,0.5)', padding: '8px 10px', ...body(12.5, 1.45), color: C.Cocoa, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                  <Linkified text={e.memo} />
                </div>
              )}
              {e.seriesId && <div style={{ ...body(11.5), color: C.CocoaHint }}>{t('schedule_recurring')}</div>}
            </div>
            <Icon name="Edit" size={16} color={C.CocoaHint} style={{ marginTop: 2 }} label={t('schedule_edit_title')} />
          </div>
        )
      })}
      {photos.length > 0 && (
        <div style={{ paddingTop: 4, display: 'flex', flexDirection: 'column', gap: 8, flex: 'none' }}>
          <div style={{ padding: '0 4px', display: 'flex', alignItems: 'center' }}>
            <span style={{ width: 10, height: 10, borderRadius: 2.5, background: levelColor(Math.max(1, levelOf(photos.length))) }} />
            <span style={{ ...jua(14), color: C.Cocoa, marginLeft: 6, flex: 1 }}>{t('schedule_sheet_photos', photos.length)}</span>
            {onOpenPhotos && (
              <button type="button" onClick={onOpenPhotos} style={{ display: 'flex', alignItems: 'center', padding: '4px 0' }}>
                <span style={{ ...jua(12.5), color: C.CoralText }}>{t('schedule_sheet_photos_all')}</span>
                <Icon name="ChevronRight" size={13} color={C.CoralText} />
              </button>
            )}
          </div>
          <div
            className={grid ? undefined : 'scroll-x'}
            style={grid ? { display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8 } : { display: 'flex', gap: 8 }}
          >
            {photos.slice(0, preview).map((m) => (
              <div
                key={m.id}
                role="button"
                className="press hover-lift"
                onClick={() => onOpenPhotos?.()}
                style={{ position: 'relative', borderRadius: grid ? 14 : 16, overflow: 'hidden', background: C.MilkTeaSoft, flex: 'none', ...(grid ? { aspectRatio: '1' } : { width: 84, height: 84 }) }}
              >
                <Thumb media={m} size={300} />
                {m.isVideo && (
                  <div style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', width: 22, height: 22, borderRadius: '50%', background: 'rgba(32,24,18,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name="Play" size={12} color="#fff" />
                  </div>
                )}
              </div>
            ))}
            {photos.length > preview && (
              <div
                role="button"
                onClick={() => onOpenPhotos?.()}
                style={{
                  borderRadius: grid ? 14 : 16, background: C.Oat, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none', cursor: 'pointer',
                  ...(grid ? { aspectRatio: '1' } : { width: 84, height: 84 }), ...jua(16), color: C.CocoaMuted,
                }}
              >
                {t('schedule_sheet_photos_more', photos.length - preview)}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/** 웹(PC) 배치 오른쪽 그날 창: 늘 열려 있고, 끌거나 닫지 않습니다. */
function DayPanel({ day, onAdd, ...rest }: {
  day: string; events: CalendarEvent[]; holidays: Holiday[]; birthdays: { title: string; days: number }[]; photos: Media[]
  ownerLabel: (e: CalendarEvent) => string; tintOf: (e: CalendarEvent) => Tint; onAdd: () => void; onOpen: (e: CalendarEvent) => void; onOpenPhotos: (() => void) | null
}) {
  const today = todayKey()
  const d = new Date(`${day}T00:00:00`)
  const dayOff = rest.holidays.some((h) => h.dayOff)
  const relative = day === today ? t('schedule_today') : S.dDayText(daysBetween(today, day))
  return (
    <div
      style={{
        width: DAY_PANEL_WIDTH, flex: 'none', borderRadius: 24, background: '#fff', border: `1px solid ${C.Biscuit}`,
        display: 'flex', flexDirection: 'column', overflow: 'hidden',
      }}
    >
      <div style={{ padding: '18px 16px 14px 20px', display: 'flex', alignItems: 'center', gap: 10, flex: 'none' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ ...body(12, 1.3), color: C.CocoaHint }}>{t('web_schedule_day_title')}</div>
          <div style={{ ...jua(21, 1.25), color: dayOff || d.getDay() === 0 ? C.HolidayRed : C.Cocoa }}>
            {`${d.getMonth() + 1}월 ${d.getDate()}일 ${'일월화수목금토'[d.getDay()]}요일`}
          </div>
          <OneLine text={[relative, rest.holidays.find((h) => h.dayOff)?.name].filter(Boolean).join(' · ')} style={{ ...body(12.5, 1.3), color: C.CocoaMuted }} />
        </div>
        <button type="button" className="solid" onClick={onAdd} style={{ height: 38, borderRadius: 999, background: C.CoralPink, boxShadow: `0 3px 0 ${C.CoralPress}`, padding: '0 14px 0 12px', display: 'flex', alignItems: 'center', gap: 4, flex: 'none' }}>
          <Icon name="Plus" size={14} color="#fff" />
          <span style={{ ...jua(14), color: '#fff' }}>{t('schedule_add')}</span>
        </button>
      </div>
      <div style={{ height: 1, background: C.Divider, flex: 'none' }} />
      <DayContent {...rest} grid />
    </div>
  )
}

function DayTag({ icon, text, trailing, background, color }: { icon: IconName; text: string; trailing: string; background: string; color: string }) {
  return (
    <div style={{ borderRadius: 14, background, padding: '9px 12px', display: 'flex', alignItems: 'center', gap: 8, flex: 'none' }}>
      <Icon name={icon} size={15} color={color} />
      <OneLine text={text} style={{ ...jua(14), color, flex: 1 }} />
      <span style={{ ...jua(12.5), color, opacity: 0.85, whiteSpace: 'nowrap' }}>{trailing}</span>
    </div>
  )
}
