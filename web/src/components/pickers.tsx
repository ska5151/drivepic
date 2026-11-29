import { useEffect, useRef, useState } from 'react'
import { C, body, jua } from '../theme'
import { Icon } from '../icons'
import { t } from '../strings'
import { addMonths, dayKey, monthRange, today as todayKey, WEEKDAYS } from '../lib/dates'
import { Dialog, DialogButtons, DialogTitle, OutlineButton, PinkButton } from './pm'

/** 날짜 고르기(예전 Material3 DatePicker 와 같은 색: 고른 날 분홍, 오늘 분홍 테두리). [allowFuture] 가 false 면 오늘까지. */
export function DatePickerDialog({ initial, onPick, onClose, allowFuture = false, clearable = !!initial }: {
  initial?: string | null; onPick: (d: string | null) => void; onClose: () => void; allowFuture?: boolean; clearable?: boolean
}) {
  const today = todayKey()
  const [picked, setPicked] = useState<string | null>(initial ?? null)
  const [month, setMonth] = useState((initial ?? today).slice(0, 7))
  const [yearMode, setYearMode] = useState(false)
  const [first, last] = monthRange(month)
  const lead = new Date(`${first}T00:00:00`).getDay()
  const count = Number(last.slice(8))
  const cells = [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)]
  const [y, m] = month.split('-').map(Number)
  const maxYear = new Date().getFullYear() + (allowFuture ? 20 : 0)
  const yearsRef = useRef<HTMLDivElement>(null)
  useEffect(() => { if (yearMode) yearsRef.current?.querySelector('[data-on="true"]')?.scrollIntoView({ block: 'center' }) }, [yearMode])
  const fmt = (k: string) => { const d = new Date(`${k}T00:00:00`); return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일` }
  return (
    <Dialog onClose={onClose} centered={false} maxWidth={340}>
      <div style={{ ...body(13), color: C.CocoaMuted }}>{t('web_pick_date')}</div>
      <div style={{ ...jua(24), color: C.Cocoa }}>{picked ? fmt(picked) : '—'}</div>
      <div style={{ display: 'flex', alignItems: 'center' }}>
        <button type="button" onClick={() => setYearMode(!yearMode)} style={{ ...jua(15), color: C.CocoaDark, display: 'flex', alignItems: 'center', gap: 4, flex: 1 }}>
          {y}년 {m}월 <Icon name="ChevronDown" size={16} color={C.CocoaMuted} style={{ transform: yearMode ? 'rotate(180deg)' : undefined }} />
        </button>
        {!yearMode && (
          <>
            <button type="button" aria-label={t('schedule_prev_month')} onClick={() => setMonth(addMonths(month, -1))} style={{ width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="ChevronRight" size={16} color={C.CocoaDark} style={{ transform: 'rotate(180deg)' }} />
            </button>
            <button
              type="button"
              aria-label={t('schedule_next_month')}
              disabled={!allowFuture && month >= today.slice(0, 7)}
              onClick={() => setMonth(addMonths(month, 1))}
              style={{ width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: !allowFuture && month >= today.slice(0, 7) ? 0.3 : 1 }}
            >
              <Icon name="ChevronRight" size={16} color={C.CocoaDark} />
            </button>
          </>
        )}
      </div>
      {yearMode ? (
        <div ref={yearsRef} className="scroll" style={{ height: 260, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, alignContent: 'start' }}>
          {Array.from({ length: maxYear - 1920 + 1 }, (_, i) => maxYear - i).reverse().map((yy) => (
            <button
              key={yy}
              type="button"
              data-on={yy === y}
              onClick={() => { setMonth(`${yy}-${String(m).padStart(2, '0')}`); setYearMode(false) }}
              style={{ height: 38, borderRadius: 999, background: yy === y ? C.CoralPink : 'transparent', color: yy === y ? '#fff' : C.Cocoa, ...jua(15) }}
            >
              {yy}
            </button>
          ))}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', rowGap: 2 }}>
          {WEEKDAYS.map((w) => <div key={w} style={{ ...body(12, undefined, true), color: C.CocoaHint, textAlign: 'center', padding: '4px 0' }}>{w}</div>)}
          {cells.map((k, i) => {
            if (!k) return <div key={'e' + i} />
            const disabled = !allowFuture && k > today
            const on = k === picked
            return (
              <button
                key={k}
                type="button"
                disabled={disabled}
                onClick={() => setPicked(k)}
                style={{
                  aspectRatio: '1', borderRadius: '50%', margin: 2, background: on ? C.CoralPink : 'transparent', border: !on && k === today ? `1.5px solid ${C.CoralPink}` : '1.5px solid transparent',
                  color: on ? '#fff' : k === today ? C.CoralDeep : C.Cocoa, opacity: disabled ? 0.3 : 1, ...jua(14),
                }}
              >
                {Number(k.slice(8))}
              </button>
            )
          })}
        </div>
      )}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 4 }}>
        {clearable && <button type="button" onClick={() => onPick(null)} style={{ ...jua(15), color: C.DangerText, padding: '10px 12px', marginRight: 'auto' }}>{t('couple_date_clear')}</button>}
        <button type="button" onClick={onClose} style={{ ...jua(15), color: C.MilkTeaText, padding: '10px 12px' }}>{t('couple_cancel')}</button>
        <button type="button" onClick={() => (picked ? onPick(picked) : onClose())} style={{ ...jua(15), color: C.CoralDeep, padding: '10px 12px' }}>{t('couple_date_pick_ok')}</button>
      </div>
    </Dialog>
  )
}

const ITEM = 40
const VISIBLE = 5

/** 굴려서 고르는 칸 하나(5칸이 보이고 가운데가 고른 값, 손을 떼면 가까운 칸에 맞춤). */
function Wheel({ count, initial, loop, label, onChange }: { count: number; initial: number; loop: boolean; label: (i: number) => string; onChange: (i: number) => void }) {
  const loops = loop ? 40 : 1
  const total = count * loops
  const start = loop ? Math.floor(loops / 2) * count + initial : initial
  const ref = useRef<HTMLDivElement>(null)
  const [center, setCenter] = useState(start)
  useEffect(() => { if (ref.current) ref.current.scrollTop = start * ITEM }, [])
  return (
    <div
      ref={ref}
      className="scroll wheel"
      onScroll={(e) => {
        const i = Math.round(e.currentTarget.scrollTop / ITEM)
        if (i !== center) { setCenter(i); onChange(((i % count) + count) % count) }
      }}
      style={{ flex: 1, height: ITEM * VISIBLE, scrollSnapType: 'y mandatory', position: 'relative', zIndex: 1 }}
    >
      <div style={{ height: ITEM * Math.floor(VISIBLE / 2) }} />
      {Array.from({ length: total }, (_, i) => {
        const d = Math.abs(i - center)
        return (
          <div key={i} style={{ height: ITEM, scrollSnapAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center', ...(d === 0 ? jua(20) : jua(16)), color: d === 0 ? C.CoralDeep : d === 1 ? 'rgba(74,58,48,0.55)' : 'rgba(74,58,48,0.25)' }}>
            {label(i % count)}
          </div>
        )
      })}
      <div style={{ height: ITEM * Math.floor(VISIBLE / 2) }} />
    </div>
  )
}

/** 시간 고르기: 오전/오후 · 시 · 분(5분 단위)을 위아래로 굴려 고릅니다. 값은 `HH:mm`. */
export function TimePickDialog({ initial, onPick, onClose }: { initial: string; onPick: (v: string) => void; onClose: () => void }) {
  const [h0, m0] = initial.split(':').map(Number)
  const [pm, setPm] = useState(h0 >= 12)
  const [hour12, setHour12] = useState(((h0 + 11) % 12) + 1)
  const [minute, setMinute] = useState(Math.floor(m0 / 5) * 5)
  return (
    <Dialog onClose={onClose} maxWidth={340}>
      <DialogTitle text={t('schedule_pick_time')} />
      <div style={{ position: 'relative', width: '100%', display: 'flex', alignItems: 'center' }}>
        <div style={{ position: 'absolute', left: 0, right: 0, top: '50%', marginTop: -ITEM / 2, height: ITEM, borderRadius: 14, background: C.CoralMist }} />
        <Wheel count={2} initial={pm ? 1 : 0} loop={false} label={(i) => (i === 0 ? t('schedule_am') : t('schedule_pm'))} onChange={(i) => setPm(i === 1)} />
        <Wheel count={12} initial={hour12 - 1} loop label={(i) => String(i + 1)} onChange={(i) => setHour12(i + 1)} />
        <span style={{ ...jua(20), color: C.Cocoa, position: 'relative', zIndex: 1 }}>:</span>
        <Wheel count={12} initial={minute / 5} loop label={(i) => String(i * 5).padStart(2, '0')} onChange={(i) => setMinute(i * 5)} />
      </div>
      <DialogButtons>
        <OutlineButton text={t('couple_cancel')} onClick={onClose} style={{ flex: 1 }} />
        <PinkButton
          text={t('schedule_ok')}
          onClick={() => onPick(`${String((hour12 % 12) + (pm ? 12 : 0)).padStart(2, '0')}:${String(minute).padStart(2, '0')}`)}
          height={48}
          radius={16}
          textStyle={jua(15)}
          style={{ flex: 1 }}
        />
      </DialogButtons>
    </Dialog>
  )
}

export { dayKey }
