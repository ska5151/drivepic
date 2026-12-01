import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { create } from 'zustand'
import { C, body, jua, mono } from '../theme'
import { Icon, type IconName } from '../icons'
import { t } from '../strings'
import { useBack } from '../lib/back'
import { useWide } from '../lib/layout'

/** 공통 컴포넌트(예전 안드로이드 ui/common/PmComponents.kt 와 같은 크기 · 색 · 모서리). */

type Base = { style?: CSSProperties; className?: string }

/** 분홍 주요 버튼(54px, 하단 단단한 그림자). */
export function PinkButton({
  text, onClick, height = 54, radius = 20, enabled = true, textStyle, style, children,
}: Base & { text?: string; onClick: () => void; height?: number; radius?: number; enabled?: boolean; textStyle?: CSSProperties; children?: ReactNode }) {
  return (
    <button
      type="button"
      className="solid"
      disabled={!enabled}
      onClick={enabled ? onClick : undefined}
      style={{
        height, borderRadius: radius, background: C.CoralPink, color: '#fff', opacity: enabled ? 1 : 0.45,
        boxShadow: `0 4px 0 ${C.CoralPress}`, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
        whiteSpace: 'nowrap', cursor: enabled ? 'pointer' : 'default', ...jua(17), ...textStyle, ...style,
      }}
    >
      {children}
      {text}
    </button>
  )
}

/** 흰 바탕 테두리 버튼(취소 등). */
export function OutlineButton({
  text, onClick, height = 48, radius = 16, color = C.CocoaDark, borderColor = C.SandDeep, background = '#fff', leading, style,
}: Base & { text: string; onClick: () => void; height?: number; radius?: number; color?: string; borderColor?: string; background?: string; leading?: ReactNode }) {
  return (
    <button
      type="button"
      className="press"
      onClick={onClick}
      style={{
        ['--press-scale' as string]: 0.97, height, borderRadius: radius, background, border: `1.5px solid ${borderColor}`, color,
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, whiteSpace: 'nowrap', ...jua(15), ...style,
      }}
    >
      {leading}
      {text}
    </button>
  )
}

/** 빨간 삭제 확인 버튼. */
export function DangerButton({ text, onClick, style }: Base & { text: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="press"
      onClick={onClick}
      style={{ ['--press-scale' as string]: 0.97, height: 48, borderRadius: 16, background: C.DangerRose, color: '#fff', ...jua(15), ...style }}
    >
      {text}
    </button>
  )
}

/** 둥근 아이콘 버튼(기본 40px, Oat 배경). */
export function PmIconButton({
  icon, label, onClick, size = 40, iconSize = 20, background = C.Oat, tint = C.CocoaDark, style,
}: Base & { icon: IconName; label?: string; onClick: () => void; size?: number; iconSize?: number; background?: string; tint?: string }) {
  return (
    <button
      type="button"
      className="press"
      aria-label={label}
      title={label}
      onClick={onClick}
      style={{ ['--press-scale' as string]: 0.92, width: size, height: size, borderRadius: '50%', background, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none', ...style }}
    >
      <Icon name={icon} size={iconSize} color={tint} />
    </button>
  )
}

/** 둥근 알약 모양 작은 칩 버튼(정렬 · 선택 · 열 바꾸기). */
export function PillChip({
  text, onClick, background, color, textStyle, padding = '7px 11px', title, style, children,
}: Base & { text?: string; onClick: () => void; background: string; color: string; textStyle?: CSSProperties; padding?: string; title?: string; children?: ReactNode }) {
  return (
    <button
      type="button"
      className="press"
      title={title}
      onClick={onClick}
      style={{ borderRadius: 999, background, color, padding, whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, flex: 'none', ...jua(12), ...textStyle, ...style }}
    >
      {children}
      {text}
    </button>
  )
}

/** 원형 선택 체크(사진 타일 · 폴더 카드). */
export function CheckDot({ selected, size = 24, style }: Base & { selected: boolean; size?: number }) {
  return (
    <div
      style={{
        width: size, height: size, borderRadius: '50%', boxShadow: '0 1px 4px rgba(0,0,0,0.25)',
        background: selected ? C.CoralPink : 'rgba(255,255,255,0.85)', border: '2px solid #fff',
        display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none', ...style,
      }}
    >
      {selected && <Icon name="Check" size={size * 0.58} color="#fff" />}
    </div>
  )
}

/** 날짜 그룹 · 전체 선택 버튼 안의 작은 체크 원. */
export function SelectAllDot({ selected, size = 20 }: { selected: boolean; size?: number }) {
  return (
    <div
      style={{
        width: size, height: size, borderRadius: '50%', background: selected ? C.CoralPink : '#fff',
        border: `2px solid ${selected ? C.CoralPink : C.Pebble}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none',
      }}
    >
      <Icon name="Check" size={size * 0.6} color="#fff" />
    </div>
  )
}

/** 구글 "G" 원형 배지. */
export function GoogleBadge({ size = 30 }: { size?: number }) {
  return (
    <div style={{ width: size, height: size, borderRadius: '50%', background: C.Ivory, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
      <span style={{ fontSize: size * 0.57, fontWeight: 700, color: '#4285F4', fontFamily: 'Arial, sans-serif' }}>G</span>
    </div>
  )
}

/** 벚꽃 세 송이가 번갈아 통통 튀는 로딩 표시. */
export function BlossomLoader({ style }: Base) {
  return (
    <div style={{ display: 'flex', gap: 12, ...style }} role="progressbar">
      {[
        [C.CoralPink, 0],
        ['#F2C94C', 180],
        ['#D4B08C', 360],
      ].map(([color, delay]) => (
        <span key={String(delay)} className="hop" style={{ animationDelay: `${delay}ms`, display: 'block' }}>
          <Icon name="Blossom" size={24} color={String(color)} />
        </span>
      ))}
    </div>
  )
}

/**
 * 겹쳐 뜨는 창(시트 · 다이얼로그 · 뷰어 · 하위 화면)의 z-index. 창마다 숫자를 정해 두면
 * 나중에 연 창이 먼저 연 창 뒤에 깔릴 수 있어(예: 일정 편집 창 뒤에 뜬 삭제 확인 창), 연 순서대로 매깁니다.
 * [active] 가 false → true 가 될 때마다 새 번호를 받습니다. 토스트 · 로그인 만료 띠는 늘 이보다 위(LAYER_TOP)입니다.
 */
let layerSeq = 0
export const LAYER_TOP = 1_000_000

export function useLayer(active = true): number {
  return useMemo(() => (active ? 1000 + (++layerSeq) * 2 : 0), [active])
}

/** 시트 · 다이얼로그를 앱 틀 위에 겹쳐 그립니다. */
export function Overlay({ children }: { children: ReactNode }) {
  const target = document.getElementById('frame')
  return target ? createPortal(children, target) : <>{children}</>
}

/**
 * 화면 아래에서 올라오는 시트(위쪽 32px 라운드). 바깥을 누르거나 뒤로 가기로 닫힙니다.
 * [topOffset] 을 주면 그 높이부터 화면 끝까지 채웁니다.
 * 웹(PC) 배치에서는 화면 가운데 뜨는 창(최대 520px)으로 보여 줍니다.
 */
export function Sheet({
  open, onClose, children, topOffset, padding = '18px 18px 30px', spacing = 14, scrim = 'rgba(74,50,36,0.38)', style,
}: Base & { open: boolean; onClose: () => void; children: ReactNode; topOffset?: number; padding?: string; spacing?: number; scrim?: string }) {
  useBack(open, onClose)
  const z = useLayer(open)
  const wide = useWide()
  if (!open) return null
  if (wide) {
    return (
      <Overlay>
        <div
          className="fade-in"
          onClick={onClose}
          style={{ position: 'absolute', inset: 0, zIndex: z, background: 'rgba(74,50,36,0.38)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 32 }}
        >
          <div
            className="pop sheet-card"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%', maxWidth: 520, maxHeight: '86%', height: topOffset === undefined ? undefined : 'min(720px, 86%)',
              background: C.Cream, borderRadius: 32, boxShadow: '0 18px 60px rgba(60,40,30,0.28)', padding,
              display: 'flex', flexDirection: 'column', gap: spacing, overflowY: 'auto', ...style,
            }}
          >
            {children}
          </div>
        </div>
      </Overlay>
    )
  }
  return (
    <Overlay>
      <div className="fade-in" onClick={onClose} style={{ position: 'absolute', inset: 0, background: scrim, zIndex: z }} />
      <div
        className="slide-up"
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'absolute', left: 0, right: 0, bottom: 0, top: topOffset, zIndex: z + 1, maxHeight: topOffset === undefined ? '92%' : undefined,
          background: C.Cream, borderRadius: '32px 32px 0 0', boxShadow: '0 -6px 24px rgba(90,60,40,0.15)',
          padding, paddingBottom: `calc(${padding.split(' ')[2] ?? '30px'} + var(--safe-b))`,
          display: 'flex', flexDirection: 'column', gap: spacing, overflowY: 'auto', ...style,
        }}
      >
        {children}
      </div>
    </Overlay>
  )
}

/** 시트 머리글(제목 · 설명 · 닫기). */
export function SheetHeader({ title, subtitle, onClose }: { title: string; subtitle?: string | null; onClose: () => void }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ ...jua(20), color: C.Cocoa }}>{title}</div>
        {subtitle && <div style={{ ...body(12.5), color: C.CocoaMuted, marginTop: 3 }}>{subtitle}</div>}
      </div>
      <PmIconButton icon="Close" label={t('pm_components_001')} onClick={onClose} size={36} iconSize={18} tint={C.MilkTeaText} />
    </div>
  )
}

/** 가운데 뜨는 확인 다이얼로그 카드(28px 라운드). */
export function Dialog({
  open = true, onClose, centered = true, maxWidth = 310, children,
}: { open?: boolean; onClose: () => void; centered?: boolean; maxWidth?: number; children: ReactNode }) {
  useBack(open, onClose)
  const z = useLayer(open)
  if (!open) return null
  return (
    <Overlay>
      <div
        className="fade-in"
        onClick={onClose}
        style={{ position: 'absolute', inset: 0, zIndex: z, background: 'rgba(0,0,0,0.32)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
      >
        <div
          className="pop"
          onClick={(e) => e.stopPropagation()}
          style={{
            width: '100%', maxWidth, maxHeight: '90%', overflowY: 'auto', borderRadius: 28, background: C.Cream, boxShadow: '0 10px 40px rgba(0,0,0,0.25)',
            padding: '22px 20px 18px', display: 'flex', flexDirection: 'column', alignItems: centered ? 'center' : 'stretch', gap: centered ? 8 : 12,
          }}
        >
          {children}
        </div>
      </div>
    </Overlay>
  )
}

export function DialogIcon({ icon, background, tint }: { icon: IconName; background: string; tint: string }) {
  return (
    <div style={{ width: 52, height: 52, borderRadius: 18, background, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
      <Icon name={icon} size={26} color={tint} />
    </div>
  )
}

export function DialogTitle({ text, style }: Base & { text: string }) {
  return <div style={{ ...jua(19, 1.3), color: C.Cocoa, textAlign: 'center', ...style }}>{text}</div>
}

export function DialogText({ text }: { text: string }) {
  return <div style={{ ...body(13, 1.55), color: C.CocoaSoft, textAlign: 'center', whiteSpace: 'pre-line' }}>{text}</div>
}

export function DialogButtons({ children }: { children: ReactNode }) {
  return <div style={{ display: 'flex', gap: 8, paddingTop: 10, width: '100%' }}>{children}</div>
}

/** 삭제 · 영구 삭제처럼 한 번 더 묻는 확인 다이얼로그. */
export function ConfirmDialog({
  title, text, confirmLabel, onConfirm, onClose, icon, iconBackground = '#FFE3E8', iconTint = '#D45C75',
}: { title: string; text: string; confirmLabel: string; onConfirm: () => void; onClose: () => void; icon?: IconName; iconBackground?: string; iconTint?: string }) {
  return (
    <Dialog onClose={onClose}>
      {icon && <DialogIcon icon={icon} background={iconBackground} tint={iconTint} />}
      <DialogTitle text={title} style={{ marginTop: icon ? 4 : 0 }} />
      <DialogText text={text} />
      <DialogButtons>
        <OutlineButton text={t('transfer_service_007')} onClick={onClose} style={{ flex: 1 }} />
        <DangerButton text={confirmLabel} onClick={onConfirm} style={{ flex: 1 }} />
      </DialogButtons>
    </Dialog>
  )
}

// region 토스트

type ToastState = { id: number; text: string; action?: string; onAction?: () => void } | null

export const useToast = create<{ toast: ToastState }>(() => ({ toast: null }))
let toastId = 0

/** 화면 아래 짧은 안내. [action] 을 주면 오른쪽에 버튼(예: 되돌리기)을 붙입니다. */
export function toast(text: string, action?: string, onAction?: () => void) {
  useToast.setState({ toast: { id: ++toastId, text, action, onAction } })
}

/** 화면 아래 토스트(3초, 버튼이 있으면 4.5초 뒤 사라짐). */
export function ToastHost({ bottom }: { bottom: number }) {
  const current = useToast((s) => s.toast)
  useEffect(() => {
    if (!current) return
    const id = current.id
    const h = setTimeout(() => { if (useToast.getState().toast?.id === id) useToast.setState({ toast: null }) }, current.action ? 4500 : 3000)
    return () => clearTimeout(h)
  }, [current])
  if (!current) return null
  return (
    <div style={{ position: 'absolute', left: 16, right: 16, bottom: `calc(${bottom}px + var(--safe-b))`, zIndex: LAYER_TOP + 2, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
      <div
        key={current.id}
        style={{
          animation: 'toast-in 220ms ease both', pointerEvents: 'auto', maxWidth: 350, borderRadius: 999, background: C.Cocoa,
          boxShadow: '0 6px 18px rgba(0,0,0,0.2)', padding: '9px 10px 9px 16px', display: 'flex', alignItems: 'center', gap: 8,
        }}
      >
        <Icon name="Blossom" size={16} color="#FFB3C1" />
        <span style={{ ...body(13.5, 1.3), color: C.Milk, padding: '2px 6px 2px 0' }}>{current.text}</span>
        {current.action && current.onAction && (
          <button
            type="button"
            className="press"
            onClick={() => { current.onAction?.(); useToast.setState({ toast: null }) }}
            style={{ height: 32, borderRadius: 999, background: C.ButterYellow, padding: '0 12px', ...jua(13.5), color: C.Cocoa, flex: 'none' }}
          >
            {current.action}
          </button>
        )}
      </div>
    </div>
  )
}

// endregion

/**
 * [lines] 줄까지 보이고, 넘치면 마지막 줄 끝을 "…"로 줄이는 글. 띄어쓰기 없는 긴 낱말(파일 이름 등)은 [breakAll] 로 아무 데서나 끊습니다.
 */
export function Clamp({ text, lines, style, breakAll = false }: { text: string; lines: number; style?: CSSProperties; breakAll?: boolean }) {
  return (
    <div
      title={text}
      style={{
        minWidth: 0, wordBreak: breakAll ? 'break-all' : 'keep-all', overflowWrap: 'anywhere',
        display: '-webkit-box', WebkitLineClamp: lines, WebkitBoxOrient: 'vertical', overflow: 'hidden', ...style,
      }}
    >
      {text}
    </div>
  )
}

/** 한 줄 말줄임 텍스트. */
export function OneLine({ text, style }: { text: string; style?: CSSProperties }) {
  return <div className="one-line" style={style} title={text}>{text}</div>
}

/** 설정 카드 안 구분선. */
export function CardDivider() {
  return <div style={{ margin: '0 16px', height: 1, background: C.Divider }} />
}

/** 시트 안의 "저장 위치 · 변경 ›" 버튼. */
export function LocationButton({ label, path, onClick }: { label: string; path: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="press"
      onClick={onClick}
      style={{
        ['--press-scale' as string]: 0.98, width: '100%', borderRadius: 18, background: '#fff', border: `1.5px solid ${C.Sand}`,
        padding: '11px 14px', display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left',
      }}
    >
      <Icon name="Folder" size={22} color={C.FolderGold} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ ...body(11.5, 1.3), color: C.CocoaMuted }}>{label}</div>
        <OneLine text={path} style={{ ...jua(14.5, 1.3), color: C.Cocoa }} />
      </div>
      <span style={{ ...jua(12.5), color: C.CoralText }}>{t('pm_components_002')}</span>
    </button>
  )
}

/** 우리봄 로고: 리본 마크 + '우리봄'(주아체 그라데이션). */
export function UribomLogo({ markSize, fontSize, gap = 6, style }: Base & { markSize: number; fontSize: number; gap?: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap, ...style }}>
      <img src="/img/uribom_mark.png" alt="" width={markSize} height={markSize} />
      <span
        style={{
          ...jua(fontSize, 1.1), letterSpacing: fontSize / 25,
          background: 'linear-gradient(135deg, #EE5F8C, #F7894F, #F2A93B)', WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent',
          filter: `drop-shadow(0 ${fontSize / 8}px ${fontSize / 8}px rgba(212,92,117,0.2))`,
        }}
      >
        {t('transfer_service_016')}
      </span>
    </div>
  )
}

/** 입력창(예전 PmTextField: 50px, 분홍 테두리, 오른쪽 글자 수). */
export function TextField({
  value, onChange, placeholder, autoFocus, maxLength, onEnter, style, type = 'text', inputMode, suffix, textStyle,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  autoFocus?: boolean
  maxLength?: number
  onEnter?: () => void
  style?: CSSProperties
  type?: string
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode']
  suffix?: string
  textStyle?: CSSProperties
}) {
  return (
    <label
      style={{
        width: '100%', height: 50, borderRadius: 16, background: '#fff', border: `1.5px solid ${C.CoralBorder}`,
        padding: '0 14px', display: 'flex', alignItems: 'center', gap: 8, flex: 'none', ...style,
      }}
    >
      <input
        className="pm-input"
        value={value}
        type={type}
        inputMode={inputMode}
        autoFocus={autoFocus}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) onEnter?.() }}
        style={{ flex: 1, minWidth: 0, border: 0, outline: 'none', background: 'transparent', color: C.Cocoa, caretColor: C.CoralPink, ...body(16), ...textStyle }}
      />
      {suffix && <span style={{ ...mono(14), color: C.CocoaMuted }}>{suffix}</span>}
    </label>
  )
}

/** Kotlin String.hashCode 와 같은 값(이름별 아바타 색을 안드로이드와 똑같이 고름). */
function javaHash(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0
  return h
}

/** 사진 · 이름 첫 글자 원형 아바타. [colors] 가 없으면 이름으로 색을 고릅니다. */
export function Avatar({ name, photo, size, colors, style }: { name: string; photo?: string | null; size: number; colors?: [string, string]; style?: CSSProperties }) {
  const [broken, setBroken] = useState(false)
  useEffect(() => setBroken(false), [photo])
  const palette: [string, string][] = [[C.CoralSoft, C.CoralDeep], [C.ButterChip, C.ButterChipText], [C.SkySoft, C.SkyText], [C.MilkTeaSoft, C.MilkTeaText]]
  const [bg, fg] = colors ?? palette[(javaHash(name) & 0x7fffffff) % palette.length]
  return (
    <div
      style={{
        position: 'relative', width: size, height: size, borderRadius: '50%', overflow: 'hidden', flex: 'none', background: bg,
        display: 'flex', alignItems: 'center', justifyContent: 'center', ...style,
      }}
    >
      <span style={{ ...jua(size * 0.45), color: fg }}>{name.trim().slice(0, 1) || '?'}</span>
      {photo && !broken && (
        <img src={photo} alt={name} onError={() => setBroken(true)} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
      )}
    </div>
  )
}

/** 테두리 색 고리를 두른 아바타(멤버 색). */
export function RingAvatar({ name, photo, size, tint }: { name: string; photo?: string | null; size: number; tint: { bg: string; fg: string; accent: string } }) {
  return (
    <div style={{ width: size, height: size, borderRadius: '50%', background: tint.accent, padding: 1.5, flex: 'none' }}>
      <Avatar name={name} photo={photo} size={size - 3} colors={[tint.bg, tint.fg]} />
    </div>
  )
}

/** 스위치. */
export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className="pm-switch"
      onClick={() => onChange(!checked)}
      style={{ background: checked ? C.CoralPink : C.SandDeep }}
    />
  )
}
