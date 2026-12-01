import { useState } from 'react'
import { C, body, jua } from '../theme'
import { Icon } from '../icons'
import { t } from '../strings'
import type { CalendarEvent, EditScope, EventDraft, Repeat } from '../lib/calendar'
import { addDays, daysBetween, dayKey, hhmm } from '../lib/dates'
import { config } from '../lib/config'
import { ConfirmDialog, Dialog, DialogButtons, DialogTitle, OutlineButton, PinkButton, Switch, TextField } from '../components/pm'
import { DatePickerDialog, TimePickDialog } from '../components/pickers'
import { loadMaps } from './MapAlbum'

const TITLE_MAX = 100
const LOCATION_MAX = 200
const MEMO_MAX = 2000

export function repeatLabel(r: Repeat): string {
  switch (r) {
    case 'None': return t('schedule_repeat_none')
    case 'Daily': return t('schedule_repeat_daily')
    case 'Weekly': return t('schedule_repeat_weekly')
    case 'Monthly': return t('schedule_repeat_monthly')
    case 'Yearly': return t('schedule_repeat_yearly')
    default: return t('schedule_repeat_custom')
  }
}

/** "M월 d일 (E)". */
function dateLabel(k: string) {
  const d = new Date(`${k}T00:00:00`)
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${'일월화수목금토'[d.getDay()]})`
}

/** "a h:mm"(오전 9:00). */
export function timeLabel(hm: string) {
  const [h, m] = hm.split(':').map(Number)
  return `${h < 12 ? t('schedule_am') : t('schedule_pm')} ${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')}`
}

function plusMinutes(hm: string, min: number) {
  const [h, m] = hm.split(':').map(Number)
  const total = (((h * 60 + m + min) % 1440) + 1440) % 1440
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

const toMin = (hm: string) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m }

type Pick = 'StartDate' | 'StartTime' | 'EndDate' | 'EndTime'

/** 일정 추가 · 수정 창: 제목 · 하루 종일 또는 시간 · 장소(주소 찾기) · 메모 · 반복. */
export function EventEditorDialog({ date, editing, initialRepeat, busy, onSave, onDelete, onClose, template, onCopy, initialTime }: {
  date: string
  /** 새 일정 시작 시각(`HH:mm`, 주간 보기에서 빈 시간을 눌렀을 때). 없으면 지금 다음 정각. */
  initialTime?: string
  editing: CalendarEvent | null
  initialRepeat: Repeat
  busy: boolean
  onSave: (d: EventDraft, scope: EditScope) => void
  onDelete: (scope: EditScope) => void
  onClose: () => void
  template?: EventDraft
  onCopy?: (d: EventDraft) => void
}) {
  const nowH = initialTime ?? `${String((new Date().getHours() + 1) % 24).padStart(2, '0')}:00`
  const copied = editing ? undefined : template
  const [title, setTitle] = useState(copied?.title ?? editing?.title ?? '')
  const [location, setLocation] = useState(copied?.location ?? editing?.location ?? '')
  const [memo, setMemo] = useState(copied?.memo ?? editing?.memo ?? '')
  const [allDay, setAllDay] = useState(copied?.allDay ?? editing?.allDay ?? false)
  const [startDate, setStartDate] = useState(copied?.startDate ?? (editing ? dayKey(new Date(editing.start)) : date))
  const [startTime, setStartTime] = useState(copied?.startTime ?? (editing && !editing.allDay ? hhmm(editing.start) : nowH))
  const [endDate, setEndDate] = useState(
    copied?.endDate ?? (!editing ? date : editing.allDay ? (() => { const e = addDays(dayKey(new Date(editing.end)), -1); const s = dayKey(new Date(editing.start)); return e < s ? s : e })() : dayKey(new Date(editing.end))),
  )
  const [endTime, setEndTime] = useState(copied?.endTime ?? (editing && !editing.allDay ? hhmm(editing.end) : plusMinutes(nowH, 60)))
  const [repeat, setRepeat] = useState<Repeat>(copied?.repeat && copied.repeat !== 'Custom' ? copied.repeat : initialRepeat)
  const [picking, setPicking] = useState<Pick | null>(null)
  const [askScope, setAskScope] = useState<'Save' | 'Delete' | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const end = endDate < startDate ? startDate : endDate
  const draft = (): EventDraft => ({ title, location, allDay, startDate, startTime, endDate: end, endTime, repeat, memo })
  const canSave = !busy && !!title.trim()
  const recurring = !!editing?.seriesId
  const options: Repeat[] = ['None', 'Daily', 'Weekly', 'Monthly', 'Yearly', ...(initialRepeat === 'Custom' ? ['Custom' as Repeat] : [])]

  return (
    <>
      <Dialog onClose={onClose} centered={false} maxWidth={380}>
        <DialogTitle text={editing ? t('schedule_edit_title') : copied ? t('schedule_copy_title') : t('schedule_add_title')} />
        <div className="scroll" style={{ maxHeight: `calc(100vh - ${editing ? 330 : 270}px)`, minHeight: 220, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <TextField value={title} onChange={(v) => setTitle(v.slice(0, TITLE_MAX))} placeholder={t('schedule_title_placeholder')} autoFocus={!editing} />
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <span style={{ ...body(15, undefined, true), color: C.Cocoa, flex: 1 }}>{t('schedule_all_day')}</span>
            <Switch checked={allDay} onChange={setAllDay} label={t('schedule_all_day')} />
          </div>
          <TimeRow label={t('schedule_start')} date={startDate} time={allDay ? null : startTime} onDate={() => setPicking('StartDate')} onTime={() => setPicking('StartTime')} />
          <TimeRow label={t('schedule_end')} date={end} time={allDay ? null : endTime} onDate={() => setPicking('EndDate')} onTime={() => setPicking('EndTime')} />
          <LocationField value={location} onChange={(v) => setLocation(v.slice(0, LOCATION_MAX))} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ ...body(13, undefined, true), color: C.MilkTeaText, paddingLeft: 2 }}>{t('schedule_memo')}</span>
            <textarea
              className="pm-input"
              value={memo}
              rows={3}
              placeholder={t('schedule_memo_placeholder')}
              onChange={(e) => setMemo(e.target.value.slice(0, MEMO_MAX))}
              style={{ minHeight: 84, borderRadius: 16, background: '#fff', border: `1px solid ${C.Biscuit}`, padding: '12px 14px', outline: 'none', resize: 'vertical', color: C.Cocoa, caretColor: C.CoralPink, ...body(14, 1.45) }}
            />
          </div>
          <span style={{ ...body(13, undefined, true), color: C.MilkTeaText, paddingLeft: 2 }}>{t('schedule_repeat')}</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {options.map((r) => (
              <button key={r} type="button" onClick={() => setRepeat(r)} style={{ borderRadius: 999, background: r === repeat ? C.CoralPink : C.Oat, padding: '8px 13px', ...jua(13), color: r === repeat ? '#fff' : C.MilkTeaText }}>
                {repeatLabel(r)}
              </button>
            ))}
          </div>
        </div>
        <DialogButtons>
          <OutlineButton text={t('couple_cancel')} onClick={onClose} style={{ flex: 1 }} />
          <div style={{ flex: 1, opacity: canSave ? 1 : 0.45 }}>
            <PinkButton
              text={busy ? t('schedule_saving') : t('couple_save')}
              onClick={() => { if (canSave) { if (recurring) setAskScope('Save'); else onSave(draft(), 'ThisOnly') } }}
              height={48}
              radius={16}
              textStyle={jua(15)}
              style={{ width: '100%' }}
            />
          </div>
        </DialogButtons>
        {editing && (
          <div style={{ display: 'flex', gap: 8 }}>
            {onCopy && (
              <button type="button" onClick={() => { if (!busy) onCopy(draft()) }} style={{ flex: 1, height: 48, borderRadius: 16, background: '#fff', border: `1.5px solid ${C.Biscuit}`, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <Icon name="Copy" size={18} color={C.Cocoa} />
                <span style={{ ...jua(15), color: C.Cocoa }}>{t('schedule_copy')}</span>
              </button>
            )}
            <button type="button" onClick={() => { if (!busy) setConfirmDelete(true) }} style={{ flex: 1, height: 48, borderRadius: 16, background: C.CoralWash, border: `1.5px solid ${C.CoralBorder}`, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              <Icon name="Trash" size={18} color={C.DangerText} />
              <span style={{ ...jua(15), color: C.DangerText }}>{t('schedule_delete')}</span>
            </button>
          </div>
        )}
      </Dialog>

      {(picking === 'StartDate' || picking === 'EndDate') && (
        <DatePickerDialog
          initial={picking === 'StartDate' ? startDate : end}
          allowFuture
          clearable={false}
          onClose={() => setPicking(null)}
          onPick={(p) => {
            const isStart = picking === 'StartDate'
            setPicking(null)
            if (!p) return
            if (isStart) {
              // 시작을 옮기면 기간은 그대로 두고 끝도 함께 옮깁니다.
              const span = daysBetween(startDate, end)
              setStartDate(p)
              setEndDate(addDays(p, span))
            } else setEndDate(p < startDate ? startDate : p)
          }}
        />
      )}
      {(picking === 'StartTime' || picking === 'EndTime') && (
        <TimePickDialog
          initial={picking === 'StartTime' ? startTime : endTime}
          onClose={() => setPicking(null)}
          onPick={(v) => {
            const isStart = picking === 'StartTime'
            setPicking(null)
            if (isStart) {
              const length = toMin(endTime) - toMin(startTime)
              setStartTime(v)
              if (length >= 0 && end === startDate) setEndTime(plusMinutes(v, length))
            } else setEndTime(v)
          }}
        />
      )}
      {askScope && (
        <Dialog onClose={() => setAskScope(null)}>
          <DialogTitle text={askScope === 'Delete' ? t('schedule_scope_delete_title') : t('schedule_scope_edit_title')} />
          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {(['ThisOnly', 'AllInSeries'] as const).map((sc) => (
              <OutlineButton
                key={sc}
                text={sc === 'ThisOnly' ? t('schedule_scope_this') : t('schedule_scope_all')}
                onClick={() => { const p = askScope; setAskScope(null); if (p === 'Save') onSave(draft(), sc); else onDelete(sc) }}
                style={{ width: '100%' }}
              />
            ))}
            <OutlineButton text={t('couple_cancel')} onClick={() => setAskScope(null)} style={{ width: '100%' }} />
          </div>
        </Dialog>
      )}
      {confirmDelete && (
        <ConfirmDialog
          title={t('schedule_delete_title')}
          text={t('schedule_delete_text', title.trim() || editing?.title || '')}
          confirmLabel={t('schedule_delete')}
          icon="Trash"
          onClose={() => setConfirmDelete(false)}
          onConfirm={() => { setConfirmDelete(false); if (recurring) setAskScope('Delete'); else onDelete('ThisOnly') }}
        />
      )}
    </>
  )
}

function TimeRow({ label, date, time, onDate, onTime }: { label: string; date: string; time: string | null; onDate: () => void; onTime: () => void }) {
  const chip = (text: string, onClick: () => void) => (
    <button type="button" onClick={onClick} style={{ borderRadius: 12, background: '#fff', border: `1px solid ${C.Biscuit}`, padding: '9px 12px', ...jua(14), color: C.Cocoa, whiteSpace: 'nowrap' }}>{text}</button>
  )
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <span style={{ ...body(14, undefined, true), color: C.Cocoa, flex: 1 }}>{label}</span>
      {chip(dateLabel(date), onDate)}
      {time && chip(timeLabel(time), onTime)}
    </div>
  )
}

/** 주소를 찾아 고릅니다(Google 지오코딩). 지도 키가 없으면 직접 쓰기만. */
async function searchPlaces(q: string): Promise<string[]> {
  if (!config.mapsApiKey) return []
  try {
    const maps = await loadMaps()
    const geocoder = new maps.Geocoder()
    const r = await geocoder.geocode({ address: q, region: 'KR', language: 'ko' })
    return [...new Set((r.results ?? []).slice(0, 5).map((x: { formatted_address: string }) => x.formatted_address.replace(/^대한민국 /, '')))] as string[]
  } catch {
    return []
  }
}

function LocationField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [results, setResults] = useState<string[] | null>(null)
  const [searching, setSearching] = useState(false)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <TextField value={value} onChange={(v) => { onChange(v); setResults(null) }} placeholder={t('schedule_location_placeholder')} />
        {config.mapsApiKey && (
          <button
            type="button"
            onClick={async () => {
              if (!value.trim() || searching) return
              setSearching(true)
              setResults(await searchPlaces(value))
              setSearching(false)
            }}
            style={{ borderRadius: 14, background: value.trim() ? C.CoralMist : C.Oat, padding: 12, ...jua(13), color: value.trim() ? C.CoralDeep : C.CocoaHint, whiteSpace: 'nowrap', flex: 'none' }}
          >
            {searching ? t('schedule_location_searching') : t('schedule_location_search')}
          </button>
        )}
      </div>
      {results && !results.length && <div style={{ ...body(12), color: C.CocoaHint, paddingLeft: 4 }}>{t('schedule_location_none')}</div>}
      {results?.map((a) => (
        <button
          key={a}
          type="button"
          onClick={() => { onChange(a); setResults(null) }}
          style={{ borderRadius: 12, background: '#fff', border: `1px solid ${C.Biscuit}`, padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left' }}
        >
          <Icon name="MapPin" size={16} color={C.CoralDeep} />
          <span style={{ ...body(13, 1.35), color: C.CocoaMuted }}>{a}</span>
        </button>
      ))}
    </div>
  )
}
