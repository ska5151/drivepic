import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { C, EventMine, FolderTints, body, jua, mono, type Tint } from '../theme'
import { Icon, type IconName } from '../icons'
import { t } from '../strings'
import { mediaUrl, upscaleThumb, type Folder, type FolderPreview, type Media } from '../lib/drive'
import { useAuth } from '../lib/auth'
import { useWide } from '../lib/layout'
import type { Memory } from '../lib/memories'
import { Avatar, BlossomLoader, CheckDot, Clamp, OneLine, PillChip, PmIconButton, SelectAllDot } from './pm'
import { photoOf, tintOf, useGroups, useSelectedGroup, type PhotoMark } from '../store/groups'
import type { Transfer } from '../store/album'

/** 앨범 화면 부품(예전 SpaceChrome · GalleryChrome · MediaTile · FolderCard 와 같은 모양). */

// region 썸네일 · 길게 누르기

/** 썸네일 주소(없으면 원본). [size] 는 Drive 썸네일 크기. */
export function thumbOf(m: Media, size = 600): string {
  return m.thumb ? upscaleThumb(m.thumb, size) : mediaUrl(m.id)
}

export function Thumb({ media, size = 600, style }: { media: Media; size?: number; style?: CSSProperties }) {
  const [failed, setFailed] = useState(false)
  // 썸네일 주소가 새로 바뀌면(기억해 둔 주소가 끝나 다시 받음) 원본 대신 새 썸네일을 다시 시도합니다.
  useEffect(() => setFailed(false), [media.thumb])
  const src = failed || !media.thumb ? (media.isVideo ? '' : mediaUrl(media.id)) : thumbOf(media, size)
  if (!src) return <div style={{ width: '100%', height: '100%', background: C.MilkTeaSoft, ...style }} />
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', ...style }}
    />
  )
}

/** 짧게 누르기 · 길게 누르기(0.45초, 손가락이 움직이면 취소) · 우클릭. */
export function usePress(onClick: (e: React.MouseEvent) => void, onLongPress: () => void) {
  const timer = useRef<number | undefined>(undefined)
  const fired = useRef(false)
  const start = useRef<{ x: number; y: number } | null>(null)
  const clear = () => { window.clearTimeout(timer.current); timer.current = undefined }
  return {
    onPointerDown: (e: React.PointerEvent) => {
      fired.current = false
      start.current = { x: e.clientX, y: e.clientY }
      clear()
      timer.current = window.setTimeout(() => {
        fired.current = true
        navigator.vibrate?.(15)
        onLongPress()
      }, 450)
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) clear()
    },
    onPointerUp: clear,
    onPointerCancel: clear,
    onPointerLeave: clear,
    onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); if (!fired.current) { fired.current = true; clear(); onLongPress() } },
    onClick: (e: React.MouseEvent) => { if (fired.current) { fired.current = false; return } onClick(e) },
  }
}

// endregion

// region 멤버 프로필

/** 멤버 색 테두리를 두른 프로필. 그룹 멤버가 아니면 흰 테두리입니다. */
export function MemberAvatar({ name, email, photo, size, ring = 2, style }: { name: string; email?: string; photo?: string | null; size: number; ring?: number; style?: CSSProperties }) {
  const me = useAuth((s) => s.email)
  const group = useSelectedGroup()
  useGroups((s) => s.photoOverride)
  const tint: Tint | null = tintOf(email, group, me)
  const pic = photoOf(email) ?? photo
  return (
    <div style={{ width: size, height: size, borderRadius: '50%', background: tint?.accent ?? '#fff', padding: ring, flex: 'none', ...style }}>
      <Avatar name={name} photo={pic} size={size - ring * 2} colors={tint ? [tint.bg, tint.fg] : undefined} />
    </div>
  )
}

/** 올린 사람 화면 이름(닉네임 우선). */
export function uploaderName(m: Media): string | null {
  if (!m.uploaderEmail && !m.uploaderName) return null
  const st = useGroups.getState()
  const p = [st.me, ...st.groups.flatMap((g) => g.members)].find((x) => x && x.email === m.uploaderEmail)
  return p?.nickname ?? m.uploaderName ?? m.uploaderEmail?.split('@')[0] ?? null
}

export function UploaderBadge({ media, size = 20 }: { media: Media; size?: number }) {
  const name = uploaderName(media)
  if (!name) return null
  return <MemberAvatar name={name} email={media.uploaderEmail} photo={media.uploaderPhoto} size={size} ring={size < 18 ? 1.5 : 2} style={{ boxShadow: '0 1px 3px rgba(0,0,0,0.25)' }} />
}

// endregion

// region 사진 칸

export const mediaGridGap = (cols: number) => (cols <= 2 ? 8 : cols === 3 ? 4 : 2)

/**
 * 실제로 그리는 사진 열 수. 설정의 열 수(2 · 3 · 4)는 휴대폰 기준이라, 웹(PC) 배치에서는 두 배(4 · 6 · 8열)로 그립니다.
 * 타일 모서리 · 배지 크기는 설정의 열 수로 정해 휴대폰과 같은 느낌을 유지합니다.
 */
export const gridColumnsFor = (pref: number, wide: boolean) => (wide ? pref * 2 : pref)

/** 웹 배치 사진 간격(휴대폰보다 조금 넉넉하게). */
export const wideMediaGap = (pref: number) => (pref <= 2 ? 12 : pref === 3 ? 8 : 5)
export const mediaTileRadius = (cols: number) => (cols <= 2 ? 14 : cols === 3 ? 8 : 4)

export function formatDuration(ms?: number): string {
  const total = Math.max(0, Math.floor((ms ?? 0) / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}

/** 동영상 길이 칩(▶ 0:42). */
export function DurationChip({ ms, small, style }: { ms?: number; small?: boolean; style?: CSSProperties }) {
  return (
    <div style={{ borderRadius: 999, background: 'rgba(30,22,18,0.62)', padding: `4px ${small ? 6 : 7}px 4px 6px`, display: 'flex', alignItems: 'center', gap: small ? 3 : 4, ...style }}>
      <Icon name="Play" size={small ? 9 : 10} color="#fff" />
      <span style={{ ...jua(small ? 10.5 : 11), color: '#fff' }}>{formatDuration(ms)}</span>
    </div>
  )
}

function MarkBadge({ mark, small }: { mark: PhotoMark; small: boolean }) {
  const s = small ? 11 : 13
  return (
    <div style={{ position: 'absolute', top: 6, left: 6, borderRadius: 999, background: 'rgba(30,22,18,0.6)', padding: small ? '3px 5px' : '4px 6px', display: 'flex', alignItems: 'center', gap: 4 }}>
      {(mark.myHeart || mark.otherHeart) && <Icon name="Heart" size={s} color={C.CoralPink} label={t('photo_heart')} />}
      {mark.comments > 0 && <Icon name="Chat" size={s} color="#fff" label={t('photo_comments')} />}
    </div>
  )
}

/** 사진 · 동영상 타일(1:1). 선택 모드면 오른쪽 위 체크, 동영상이면 길이 칩, 왼쪽 아래 올린 사람. */
export function MediaTile({
  media, selectionMode, selected, onClick, onLongPress, columns, mark, showUploader = true,
}: { media: Media; selectionMode: boolean; selected: boolean; onClick: (e: React.MouseEvent) => void; onLongPress: () => void; columns: number; mark?: PhotoMark; showUploader?: boolean }) {
  const radius = mediaTileRadius(columns)
  const press = usePress(onClick, onLongPress)
  const uploader = showUploader && !selectionMode
  return (
    <div
      {...press}
      className="press no-select hover-lift"
      role="button"
      aria-label={t('media_tile_001', media.name)}
      style={{ ['--press-scale' as string]: 0.95, position: 'relative', aspectRatio: '1', borderRadius: radius, overflow: 'hidden', background: C.MilkTeaSoft, touchAction: 'manipulation' }}
    >
      <Thumb media={media} size={columns >= 3 ? 400 : 600} />
      {uploader && (
        <div style={{ position: 'absolute', left: columns >= 4 ? 4 : 6, bottom: columns >= 4 ? 4 : 6 }}>
          <UploaderBadge media={media} size={columns >= 4 ? 16 : 20} />
        </div>
      )}
      {media.isVideo && <DurationChip ms={media.durationMs} small={uploader} style={{ position: 'absolute', bottom: 6, ...(uploader ? { right: 6 } : { left: 6 }) }} />}
      {mark && (mark.myHeart || mark.otherHeart || mark.comments > 0) && <MarkBadge mark={mark} small={columns >= 4} />}
      {selectionMode && <CheckDot selected={selected} style={{ position: 'absolute', top: 7, right: 7 }} />}
      {selected && <div style={{ position: 'absolute', inset: 0, border: `3px solid ${C.CoralPink}`, borderRadius: radius }} />}
    </div>
  )
}

// endregion

// region 폴더 카드

function FolderIllustration({ fg, deep, showTab, compact }: { fg: string; deep: string; showTab: boolean; compact: boolean }) {
  return (
    <div style={{ position: 'absolute', left: '50%', top: '50%', transform: `translate(-50%, -50%) ${compact ? 'scale(0.7)' : ''}`, paddingTop: 10 }}>
      <div style={{ position: 'relative', width: 96, height: 70 }}>
        {showTab && <div style={{ position: 'absolute', left: 6, top: -10, width: 42, height: 22, borderRadius: 8, background: deep }} />}
        <div style={{ position: 'absolute', inset: 0, borderRadius: 16, background: fg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="Blossom" size={28} color="rgba(255,255,255,0.9)" />
        </div>
      </div>
    </div>
  )
}

function folderBadges(f: Folder, p: FolderPreview | undefined, compact: boolean): string {
  const tag = f.kind === 'sharedDrive' ? t('gallery_models_003') : f.kind === 'sharedWithMe' ? t('folder_card_006') : f.kind === 'sharedByMe' ? t('folder_tag_shared_by_me') : null
  if (!p) return [t('folder_card_001'), compact ? null : tag].filter(Boolean).join(' · ')
  const plus = p.countCapped ? '+' : ''
  const first = p.videoCount > 0 && compact ? t('folder_card_002', p.mediaCount, plus)
    : p.videoCount > 0 ? t('folder_card_003', p.photoCount, plus, p.videoCount)
      : p.mediaCount > 0 ? t('folder_card_004', p.photoCount, plus)
        : p.folderCount > 0 ? t('gallery_view_model_009', p.folderCount)
          : t('folder_card_005')
  const second = tag ?? (p.mediaCount > 0 && p.folderCount > 0 ? t('gallery_view_model_009', p.folderCount) : null)
  return [first, compact ? null : second].filter(Boolean).join(' · ')
}

/** 폴더 앨범 카드: 정사각형 커버(0장 일러스트 · 1~2장 단일 · 3장 콜라주) + 이름 · 개수. */
export function FolderAlbumCard({
  folder, preview, tintIndex, selectionMode, selected, showBadge, compact, onClick, onLongPress,
}: { folder: Folder; preview?: FolderPreview; tintIndex: number; selectionMode: boolean; selected: boolean; showBadge: boolean; compact: boolean; onClick: (e: React.MouseEvent) => void; onLongPress: () => void }) {
  const tint = FolderTints[tintIndex % FolderTints.length]
  const radius = compact ? 14 : 20
  const covers = preview?.covers ?? []
  const press = usePress(onClick, onLongPress)
  const cover = (m: Media, style: CSSProperties) => (
    <div style={{ background: 'rgba(0,0,0,0.08)', overflow: 'hidden', ...style }}><Thumb media={m} size={400} /></div>
  )
  return (
    <div {...press} className="press no-select" role="button" style={{ ['--press-scale' as string]: 0.96, touchAction: 'manipulation', minWidth: 0 }}>
      <div className="hover-lift" style={{ position: 'relative', aspectRatio: '1', borderRadius: radius, overflow: 'hidden', background: tint.bg }}>
        {covers.length >= 3 ? (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', gap: 2, background: C.Cream }}>
            {cover(covers[0], { flex: 1.35 })}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
              {cover(covers[1], { flex: 1 })}
              {cover(covers[2], { flex: 1 })}
            </div>
          </div>
        ) : covers.length > 0 ? (
          cover(covers[0], { position: 'absolute', inset: 0 })
        ) : (
          <FolderIllustration fg={tint.fg} deep={tint.deep} showTab={showBadge} compact={compact} />
        )}
        {selectionMode && <CheckDot selected={selected} size={compact ? 22 : 26} style={{ position: 'absolute', top: compact ? 6 : 8, left: compact ? 6 : 8 }} />}
        {selected && <div style={{ position: 'absolute', inset: 0, border: `3px solid ${C.CoralPink}`, borderRadius: radius }} />}
      </div>
      <div style={{ padding: `${compact ? 6 : 8}px 2px 0` }}>
        {/* 폴더 이름은 세 줄까지(아주 길면 세 줄 끝에서 줄임) */}
        <div
          title={folder.name}
          style={{
            ...jua(compact ? 13.5 : 15.5, 1.2), color: C.Cocoa, wordBreak: 'keep-all', overflowWrap: 'anywhere',
            display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden',
          }}
        >
          {folder.name}
        </div>
        <OneLine text={folderBadges(folder, preview, compact)} style={{ ...body(compact ? 11 : 12, 1.3), color: C.CocoaHint, marginTop: 1 }} />
      </div>
    </div>
  )
}

// endregion

// region 머리글 · 칩

export function CountPill({ text, bg, fg }: { text: string; bg: string; fg: string }) {
  return <span style={{ ...jua(12), color: fg, background: bg, borderRadius: 999, padding: '3px 8px', whiteSpace: 'nowrap' }}>{text}</span>
}

/** 섹션 제목(제목 · 배지 · 설명 · 오른쪽 버튼). */
export function SpaceSectionTitle({ title, desc, badge, trailing, padding = '6px 16px 10px 18px' }: { title: string; desc?: string; badge?: string | null; trailing?: ReactNode; padding?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', padding }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ ...jua(17, 1.2), color: C.Cocoa }}>{title}</span>
          {badge && <span style={{ ...jua(11), color: C.CoralDeep, background: C.CoralSoft, borderRadius: 999, padding: '2px 8px' }}>{badge}</span>}
        </div>
        {desc && <div style={{ ...body(11.5, 1.3), color: C.CocoaHint, marginTop: 2 }}>{desc}</div>}
      </div>
      {trailing}
    </div>
  )
}

/** 작은 알약 버튼(정렬 · 전체보기 ›). */
export function SmallPill({ text, onClick, icon }: { text: string; onClick: () => void; icon?: IconName }) {
  return (
    <PillChip onClick={onClick} background={C.Oat} color={C.MilkTeaText} textStyle={jua(12.5)}>
      {icon && <Icon name={icon} size={13} color={C.MilkTeaText} />}
      {text}
    </PillChip>
  )
}

export type HeaderMember = { email: string; name: string }
export type UploaderUi = { key: string; name: string; photo?: string }

/** 앨범 머리: 그룹 멤버 프로필(겹침) · 앨범 이름 · 사진 수, 아래에 올린 사람 고르기. */
export function AlbumHeader({ title, members, stats, uploaders, selected, onSelect }: {
  title: string; members: HeaderMember[]; stats: string | null; uploaders: UploaderUi[]; selected: string | null; onSelect: (k: string | null) => void
}) {
  // 앨범 이름 자리를 넓히려고 프로필은 3명까지만 겹치고, 넘으면 "+N"
  const shown = members.slice(0, 3)
  const extra = members.length - shown.length
  const avatar = shown.length > 2 ? 36 : 40
  const step = shown.length > 2 ? 20 : 26
  const slots = shown.length + (extra > 0 ? 1 : 0)
  const wide = useWide()
  return (
    <div style={{ padding: wide ? '22px 16px 20px 18px' : '14px 16px 16px 18px' }}>
      <div style={{ display: 'flex', alignItems: 'center' }}>
        {shown.length > 0 && (
          <div style={{ position: 'relative', width: avatar + step * (slots - 1), height: avatar, marginRight: 12, flex: 'none' }}>
            {shown.map((m, i) => (
              <MemberAvatar key={m.email} name={m.name} email={m.email} size={avatar} ring={2.5} style={{ position: 'absolute', left: step * i, top: 0 }} />
            ))}
            {extra > 0 && (
              <div
                style={{
                  position: 'absolute', left: step * shown.length, top: 0, width: avatar, height: avatar, borderRadius: '50%', background: C.Oat,
                  border: '2.5px solid #fff', display: 'flex', alignItems: 'center', justifyContent: 'center', ...jua(14), color: C.MilkTeaText,
                }}
              >
                +{extra}
              </div>
            )}
          </div>
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          {/* 앨범 이름은 세 줄까지(아주 길면 세 줄 끝에서 줄임) */}
          <div
            title={title}
            style={{
              ...jua(wide ? 28 : 22, 1.2), color: C.Cocoa, wordBreak: 'keep-all', overflowWrap: 'anywhere',
              display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden',
            }}
          >
            {title}
          </div>
          <OneLine text={stats ?? t('album_header_counting')} style={{ ...body(wide ? 14 : 12.5, 1.3), color: C.CocoaHint, marginTop: wide ? 4 : 2 }} />
        </div>
      </div>
      {uploaders.length > 0 && <MemberSegments uploaders={uploaders} selected={selected} onSelect={onSelect} />}
    </div>
  )
}

function MemberSegments({ uploaders, selected, onSelect }: { uploaders: UploaderUi[]; selected: string | null; onSelect: (k: string | null) => void }) {
  const me = useAuth((s) => s.email)
  const group = useSelectedGroup()
  const order = (k: string) => {
    if (k === me) return 0
    const i = (group?.members ?? []).filter((m) => m.email !== me).findIndex((m) => m.email === k)
    return i >= 0 ? 1 + i : 100
  }
  const ordered = [...uploaders].sort((a, b) => order(a.key) - order(b.key))
  // 웹 배치에서는 띠를 화면 끝까지 늘리지 않고 글자만큼만
  const wide = useWide()
  const fill = ordered.length <= 3 && !wide
  return (
    <div
      className="scroll-x"
      aria-label={t('album_header_filter_desc')}
      style={{ marginTop: wide ? 18 : 14, borderRadius: 999, background: C.Oat, padding: 3, display: wide ? 'inline-flex' : 'flex', maxWidth: '100%', gap: 2 }}
    >
      <Segment label={t('space_filter_all_chip')} on={selected === null} fill={fill} onClick={() => onSelect(null)} />
      {ordered.map((u) => (
        <Segment key={u.key} label={u.key === me ? t('space_filter_me') : u.name} uploader={u} on={selected === u.key} fill={fill} onClick={() => onSelect(u.key)} />
      ))}
    </div>
  )
}

function Segment({ label, uploader, on, fill, onClick }: { label: string; uploader?: UploaderUi; on: boolean; fill: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      className="press"
      onClick={() => { if (!on) onClick() }}
      style={{
        // 셋 이하이면 칸을 똑같이 늘리되 글자보다 좁아지지는 않게(좁은 휴대폰에서는 옆으로 넘김)
        ['--press-scale' as string]: 0.96, flex: fill ? '1 0 auto' : 'none', height: 38, borderRadius: 999, background: on ? '#fff' : 'transparent',
        boxShadow: on ? '0 2px 6px rgba(225,170,150,0.3)' : 'none', padding: '0 12px 0 5px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
      }}
    >
      {uploader ? (
        <MemberAvatar name={uploader.name} email={uploader.key} photo={uploader.photo} size={26} />
      ) : (
        <div style={{ width: 26, height: 26, borderRadius: '50%', background: C.CoralPink, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
          <Icon name="Blossom" size={14} color="#fff" />
        </div>
      )}
      <OneLine text={label} style={{ ...jua(13.5), color: on ? C.Cocoa : C.CocoaMuted }} />
    </button>
  )
}

/** 찍은 날 짧은 표기: 오늘 · 어제 · M월 d일(올해가 아니면 yyyy. M. d.). */
export function dayLabel(ms?: number): string | null {
  if (ms === undefined) return null
  const d = new Date(ms)
  const now = new Date()
  const same = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
  const y = new Date(now)
  y.setDate(now.getDate() - 1)
  if (same(d, now)) return t('gallery_screen_069')
  if (same(d, y)) return t('gallery_screen_070')
  if (d.getFullYear() === now.getFullYear()) return t('space_day_md', d.getMonth() + 1, d.getDate())
  return t('space_day_ymd', d.getFullYear(), d.getMonth() + 1, d.getDate())
}

/** 최근 3일 안에 찍었거나 올린 항목. */
export const isNew = (m: Media) => m.createdTime !== undefined && Date.now() - m.createdTime < 3 * 86_400_000

/** 최근 올라온 추억(가로로 넘기는 카드). */
export function HighlightsRow({ items, loading, onOpen }: { items: Media[]; loading: boolean; onOpen: (m: Media) => void }) {
  const wide = useWide()
  if (!items.length && loading) {
    return (
      <div style={{ height: 120, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
        <BlossomLoader />
        <div style={{ ...body(12), color: C.CocoaHint }}>{t('space_recent_loading')}</div>
      </div>
    )
  }
  if (!items.length) {
    return (
      <div style={{ margin: '0 16px', borderRadius: 20, background: '#fff', border: `1px solid ${C.Biscuit}`, padding: 22, ...body(12.5, 1.4), color: C.CocoaHint, textAlign: 'center' }}>
        {t('space_recent_empty')}
      </div>
    )
  }
  if (wide) {
    // 웹 배치: 마우스로 옆으로 넘기기 어려우니, 한 줄에 들어가는 만큼만(첫 카드는 두 칸) 보여 줍니다. 넘치는 줄은 높이 0으로 숨김.
    return (
      <div
        style={{
          display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gridTemplateRows: '210px', gridAutoRows: 0,
          columnGap: 12, rowGap: 0, height: 210, overflow: 'hidden', margin: '0 16px',
        }}
      >
        {items.map((m, i) => <HighlightCard key={m.id} media={m} featured={i === 0} fill onClick={() => onOpen(m)} />)}
      </div>
    )
  }
  return (
    <div className="scroll-x" style={{ display: 'flex', gap: 10, padding: '0 16px' }}>
      {items.map((m, i) => <HighlightCard key={m.id} media={m} featured={i === 0} onClick={() => onOpen(m)} />)}
    </div>
  )
}

function HighlightCard({ media, featured, fill = false, onClick }: { media: Media; featured: boolean; fill?: boolean; onClick: () => void }) {
  const name = uploaderName(media)
  const kind = media.isVideo ? t('space_video') : t('space_photo')
  return (
    <div
      role="button"
      className="press hover-lift"
      onClick={onClick}
      style={{
        ['--press-scale' as string]: fill ? 0.98 : 0.96, position: 'relative', borderRadius: 22, overflow: 'hidden', background: C.MilkTeaSoft, border: '1px solid #fff',
        ...(fill ? { gridColumn: featured ? 'span 2' : undefined, height: '100%', minWidth: 0 } : { width: featured ? 236 : 132, height: 176, flex: 'none' }),
      }}
    >
      <Thumb media={media} size={featured || fill ? 600 : 400} />
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to bottom, transparent 45%, rgba(32,24,18,0.65))' }} />
      {isNew(media) && <span style={{ position: 'absolute', top: 8, left: 8, ...jua(10.5), color: '#fff', background: C.CoralPink, borderRadius: 999, padding: '2px 7px' }}>{t('space_new_badge')}</span>}
      {media.isVideo && <DurationChip ms={media.durationMs} small style={{ position: 'absolute', top: 7, right: 7 }} />}
      {featured ? (
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '11px 12px', display: 'flex', alignItems: 'center', gap: 8 }}>
          {name && <MemberAvatar name={name} email={media.uploaderEmail} photo={media.uploaderPhoto} size={30} />}
          <div style={{ flex: 1, minWidth: 0 }}>
            {name && <Clamp text={name} lines={2} style={{ ...jua(14, 1.2), color: '#fff' }} />}
            <OneLine text={[dayLabel(media.createdTime), kind].filter(Boolean).join(' · ')} style={{ ...body(11.5, 1.3), color: 'rgba(255,255,255,0.88)' }} />
          </div>
        </div>
      ) : (
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 9, display: 'flex', alignItems: 'flex-end', gap: 5 }}>
          {name ? (
            <>
              <MemberAvatar name={name} email={media.uploaderEmail} photo={media.uploaderPhoto} size={22} />
              {/* 작은 카드에서도 닉네임(최대 12자)이 보이도록 두 줄까지 */}
              <Clamp text={name} lines={2} style={{ ...jua(11.5, 1.2), color: '#fff', flex: 1, alignSelf: 'center' }} />
            </>
          ) : <div style={{ flex: 1 }} />}
          <span style={{ ...body(10.5), color: 'rgba(255,255,255,0.85)', flex: 'none' }}>{kind}</span>
        </div>
      )}
    </div>
  )
}

/** "그때 오늘": 지난해 같은 날 찍은 사진 묶음 카드(해마다 하나). 누르면 그날 사진 보기. */
export function MemoriesRow({ memories, onOpen }: { memories: Memory[]; onOpen: (day: string) => void }) {
  const wide = useWide()
  const cards = memories.map((m) => <MemoryCard key={m.day} memory={m} fill={wide} onClick={() => onOpen(m.day)} />)
  return wide ? (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12, padding: '0 16px', marginBottom: 26 }}>{cards}</div>
  ) : (
    <div className="scroll-x" style={{ display: 'flex', gap: 10, padding: '0 16px', marginBottom: 18 }}>{cards}</div>
  )
}

function MemoryCard({ memory, fill, onClick }: { memory: Memory; fill: boolean; onClick: () => void }) {
  const d = new Date(`${memory.day}T00:00:00`)
  const covers = memory.items.slice(0, 3)
  return (
    <div
      role="button"
      className="press hover-lift"
      onClick={onClick}
      style={{
        ['--press-scale' as string]: 0.97, position: 'relative', height: fill ? 168 : 150, borderRadius: 22, overflow: 'hidden', background: C.MilkTeaSoft,
        border: '1px solid #fff', ...(fill ? { minWidth: 0 } : { width: 220, flex: 'none' }),
      }}
    >
      {/* 사진이 여러 장이면 큰 한 장 + 작은 두 장 */}
      <div style={{ position: 'absolute', inset: 0, display: 'flex', gap: 2 }}>
        <div style={{ flex: 1.6, minWidth: 0 }}><Thumb media={covers[0]} size={600} /></div>
        {covers.length >= 3 && (
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div style={{ flex: 1, minHeight: 0 }}><Thumb media={covers[1]} size={300} /></div>
            <div style={{ flex: 1, minHeight: 0 }}><Thumb media={covers[2]} size={300} /></div>
          </div>
        )}
      </div>
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to bottom, rgba(32,24,18,0.05) 35%, rgba(32,24,18,0.7))' }} />
      <div style={{ position: 'absolute', top: 9, left: 9, display: 'flex', alignItems: 'center', gap: 4, borderRadius: 999, background: 'rgba(255,255,255,0.92)', padding: '4px 9px 4px 7px' }}>
        <Icon name="Blossom" size={12} color={C.CoralPink} />
        <span style={{ ...jua(11.5), color: C.CoralText }}>{t('web_memories_count', memory.items.length)}</span>
      </div>
      <div style={{ position: 'absolute', left: 12, right: 12, bottom: 10 }}>
        <div style={{ ...jua(17, 1.2), color: '#fff' }}>{t('web_memories_years', memory.yearsAgo)}</div>
        <div style={{ ...body(12, 1.3), color: 'rgba(255,255,255,0.88)' }}>{`${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`}</div>
      </div>
    </div>
  )
}

/** 지도로 보기 · 댓글 모아보기 타일. */
export function AlbumShortcutTiles({ placeCount, mapCover, onOpenMap, comments }: {
  placeCount: number; mapCover?: Media; onOpenMap: () => void; comments: { latest: string | null; count: number; cover?: Media; onOpen: () => void } | null
}) {
  const wide = useWide()
  return (
    <div style={{ display: 'flex', gap: wide ? 12 : 10, height: wide ? 140 : 124, padding: '0 16px', marginBottom: wide ? 26 : 18 }}>
      <ShortcutTile
        title={t('space_map_view')}
        subtitle={placeCount > 0 ? t('album_tile_places', placeCount) : t('album_tile_places_empty')}
        icon="MapPin" iconTint={C.SkyText} emptyBg={C.SkySoft} cover={mapCover} onClick={onOpenMap}
      />
      {comments && (
        <ShortcutTile
          title={t('comment_feed_title')}
          badge={comments.count > 0 ? t('comment_feed_count', comments.count) : undefined}
          subtitle={comments.latest ?? t('comment_feed_entry_empty')}
          icon="Chat" iconTint={C.CoralDeep} emptyBg={C.CoralMist} cover={comments.cover} onClick={comments.onOpen}
        />
      )}
    </div>
  )
}

function ShortcutTile({ title, badge, subtitle, icon, iconTint, emptyBg, cover, onClick }: {
  title: string; badge?: string; subtitle: string; icon: IconName; iconTint: string; emptyBg: string; cover?: Media; onClick: () => void
}) {
  const onPhoto = !!cover
  return (
    <div
      role="button"
      className="press hover-lift"
      onClick={onClick}
      style={{ ['--press-scale' as string]: 0.97, position: 'relative', flex: 1, minWidth: 0, borderRadius: 22, overflow: 'hidden', background: emptyBg, border: `1px solid ${onPhoto ? '#fff' : C.Biscuit}` }}
    >
      {cover && (
        <>
          <Thumb media={cover} size={400} />
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to bottom, transparent 20%, rgba(32,24,18,0.7))' }} />
        </>
      )}
      <div style={{ position: 'absolute', top: 10, left: 10, width: 32, height: 32, borderRadius: '50%', background: onPhoto ? 'rgba(255,255,255,0.92)' : '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={17} color={iconTint} />
      </div>
      <div style={{ position: 'absolute', left: 12, right: 12, bottom: 11 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <OneLine text={title} style={{ ...jua(15), color: onPhoto ? '#fff' : C.Cocoa }} />
          {badge && <span style={{ ...body(11.5), color: onPhoto ? 'rgba(255,255,255,0.85)' : C.CocoaHint, whiteSpace: 'nowrap' }}>{badge}</span>}
        </div>
        <OneLine text={subtitle} style={{ ...body(12, 1.3), color: onPhoto ? 'rgba(255,255,255,0.9)' : C.CocoaMuted }} />
      </div>
    </div>
  )
}

/** 경로 알약(🌸 앨범 › 폴더 › …). 마지막이 현재 위치. */
export function SpacePathRow({ labels, crumbCount, onClick }: { labels: string[]; crumbCount: number; onClick: (i: number) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.scrollTo({ left: ref.current.scrollWidth, behavior: 'smooth' }) }, [labels.length])
  const extra = labels.length - crumbCount
  return (
    <div ref={ref} className="scroll-x" style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 16px 12px' }}>
      {labels.map((name, i) => {
        const active = i === labels.length - 1
        const fg = active ? '#fff' : C.MilkTeaText
        const icon: IconName = i === 0 ? 'Blossom' : i >= crumbCount ? (extra > 1 ? 'MapPin' : 'Album') : 'Folder'
        return (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 'none' }}>
            {i > 0 && <Icon name="ChevronRight" size={14} color={C.Pebble} />}
            <button
              type="button"
              className="press"
              onClick={() => { if (!active) onClick(i) }}
              style={{
                height: 34, borderRadius: 999, background: active ? C.CoralPink : '#fff', border: `1.5px solid ${active ? C.CoralPink : C.Sand}`,
                padding: '0 13px 0 10px', display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap',
              }}
            >
              <Icon name={icon} size={15} color={fg} />
              <span style={{ ...jua(14), color: fg }}>{name}</span>
            </button>
          </div>
        )
      })}
    </div>
  )
}

/** 폴더 요약 카드(이름 · 사진 N장 · 동영상 M개). */
export function FolderSummaryCard({ title, photos, videos, more, subtitle }: { title: string; photos: number; videos: number; more: boolean; subtitle?: string | null }) {
  return (
    <div style={{ margin: '0 16px 12px', borderRadius: 24, background: '#fff', border: `1px solid ${C.Biscuit}`, padding: '14px 16px' }}>
      <OneLine text={title} style={{ ...jua(19, 1.25), color: C.Cocoa }} />
      <div style={{ ...body(12.5, 1.3), color: C.CocoaHint, marginTop: 3 }}>{more ? t('space_summary_more', photos, videos) : t('space_summary', photos, videos)}</div>
      {subtitle && <div style={{ ...body(11.5, 1.3), color: C.CoralText, marginTop: 2 }}>{subtitle}</div>}
    </div>
  )
}

/** 전체 · 사진만 · 동영상만. */
export function MediaTypeChips({ selected, onSelect }: { selected: string; onSelect: (v: 'All' | 'Photo' | 'Video') => void }) {
  return (
    <div style={{ display: 'flex', gap: 6, padding: '0 16px 12px' }}>
      {([['All', t('space_type_all')], ['Photo', t('space_type_photo')], ['Video', t('space_type_video')]] as const).map(([k, label]) => (
        <button
          key={k}
          type="button"
          className="press"
          onClick={() => onSelect(k)}
          style={{ borderRadius: 12, background: k === selected ? C.Cocoa : C.Oat, color: k === selected ? '#fff' : C.CocoaMuted, padding: '7px 12px', ...jua(13) }}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

/** "사진·동영상 N · [최신순 ▾] [선택] [3열]" 머리글. */
export function MediaSectionHeader({ title, count, orderLabel, selectLabel, columnsLabel, onOrder, onSelect, onColumns }: {
  title: string; count: number; orderLabel: string; selectLabel: string; columnsLabel: string; onOrder: () => void; onSelect: () => void; onColumns: () => void
}) {
  const wide = useWide()
  return (
    <div style={{ display: 'flex', alignItems: 'center', padding: '22px 16px 10px' }}>
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
        <span style={{ ...jua(16), color: C.Cocoa, whiteSpace: 'nowrap' }}>{title}</span>
        <CountPill text={String(count)} bg={C.ButterChip} fg={C.ButterChipText} />
      </div>
      <div style={{ display: 'flex', gap: 6 }}>
        <PillChip text={`${orderLabel} ▾`} onClick={onOrder} background={C.Oat} color={C.MilkTeaText} />
        <PillChip text={selectLabel} onClick={onSelect} background={C.CoralSoft} color="#B8475F" title={wide ? t('web_select_tip') : undefined} />
        <PillChip text={columnsLabel} onClick={onColumns} background={C.Oat} color={C.MilkTeaText} />
      </div>
    </div>
  )
}

/** "폴더 N · 꾹 눌러 편집 · 이름순 ▾" 머리글. */
export function FolderSectionHeader({ count, sortLabel, onSort }: { count: number; sortLabel: string; onSort: () => void }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', padding: '0 16px 10px' }}>
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{ ...jua(16), color: C.Cocoa }}>{t('gallery_chrome_010')}</span>
        <CountPill text={String(count)} bg={C.CoralSoft} fg={C.CoralDeep} />
        <span style={{ ...body(11.5), color: C.CocoaMuted, marginLeft: 2 }}>{t('gallery_chrome_011')}</span>
      </div>
      <button type="button" onClick={onSort} style={{ ...body(12.5), color: C.CocoaHint, padding: 4, borderRadius: 8 }}>{sortLabel} ▾</button>
    </div>
  )
}

/** 날짜 머리글(오늘 · 어제 · 2026년 4월 + 개수). 선택 모드면 그룹 전체 선택 점. */
export function DateHeader({ label, count, selectionMode, allSelected, onSelectGroup, top }: { label: string; count: number; selectionMode: boolean; allSelected: boolean; onSelectGroup: () => void; top: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: `${top}px 16px 8px` }}>
      {selectionMode && (
        <button type="button" onClick={onSelectGroup} style={{ width: 28, height: 28, marginLeft: -4, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <SelectAllDot selected={allSelected} />
        </button>
      )}
      <span style={{ ...jua(15, 1.2), color: C.CocoaDark }}>{label}</span>
      <span style={{ ...body(12), color: C.CocoaMuted }}>{count}</span>
    </div>
  )
}

/** 날짜 머리글로 묶기(오늘 · 어제 · 2026년 4월). 순서는 그대로. */
export function dateGroups(media: Media[]): [string, Media[]][] {
  const today = new Date()
  const yest = new Date(today)
  yest.setDate(today.getDate() - 1)
  const same = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
  const out = new Map<string, Media[]>()
  media.forEach((m) => {
    const d = m.createdTime !== undefined ? new Date(m.createdTime) : null
    const label = !d ? t('gallery_screen_068') : same(d, today) ? t('gallery_screen_069') : same(d, yest) ? t('gallery_screen_070') : t('gallery_screen_071', d.getFullYear(), d.getMonth() + 1)
    out.set(label, [...(out.get(label) ?? []), m])
  })
  return [...out.entries()]
}

// endregion

// region 빈 화면 · 안내

export function LoadingBlock({ text }: { text: string }) {
  return (
    <div style={{ height: 420, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
      <BlossomLoader />
      <div style={{ ...jua(15), color: C.CocoaHint }}>{text}</div>
    </div>
  )
}

export function EmptyState({ title, text, cta, onCta }: { title: string; text: string; cta?: string | null; onCta?: () => void }) {
  return (
    <div style={{ padding: '24px 32px 0', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
      <div style={{ position: 'relative', paddingRight: 18 }}>
        <img src="/img/mascot_sprout_solo.webp" alt="" style={{ width: 157, height: 192, objectFit: 'contain' }} />
        <span style={{ position: 'absolute', right: 0, top: 18, ...jua(28), color: C.CoralPink }}>?</span>
      </div>
      <div style={{ ...jua(19, 1.3), color: C.Cocoa, marginTop: 14 }}>{title}</div>
      <div style={{ ...body(14, 1.6), color: '#8C7A6B', marginTop: 8, whiteSpace: 'pre-line' }}>{text}</div>
      {cta && onCta && (
        <button type="button" className="solid" onClick={onCta} style={{ marginTop: 20, height: 46, borderRadius: 999, background: C.CoralPink, boxShadow: `0 4px 0 ${C.CoralPress}`, padding: '0 22px', ...jua(15), color: '#fff' }}>
          {cta}
        </button>
      )}
    </div>
  )
}

export function NoCardsBox({ text }: { text: string }) {
  return <div style={{ margin: '0 16px', borderRadius: 18, border: '1.5px solid #EADBC8', padding: 16, ...body(13), color: C.CocoaMuted, textAlign: 'center' }}>{text}</div>
}

export function ErrorBlock({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div style={{ padding: '40px 32px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, textAlign: 'center' }}>
      <img src="/img/mascot_sprout_solo.webp" alt="" style={{ width: 125, height: 153, objectFit: 'contain' }} />
      <div style={{ ...jua(19, 1.3), color: C.Cocoa }}>{t('gallery_chrome_021')}</div>
      <div style={{ ...body(14, 1.6), color: '#8C7A6B' }}>{message}</div>
      <PillChip text={t('gallery_chrome_022')} onClick={onRetry} background={C.CoralPink} color="#fff" textStyle={jua(15)} padding="13px 22px" style={{ marginTop: 6 }} />
    </div>
  )
}

export function LoadMoreFooter() {
  return <div style={{ padding: '20px 0', display: 'flex', justifyContent: 'center' }}><BlossomLoader /></div>
}

// endregion

// region 상단 · 하단 바

/** 선택 모드 상단 바: × · N개 선택 · 전체 선택. */
export function SelectionTopBar({ text, allSelected, onClose, onSelectAll }: { text: string; allSelected: boolean; onClose: () => void; onSelectAll: () => void }) {
  // 웹 배치: 마우스 · 키보드로 고르는 방법을 제목 옆에 알려 줍니다.
  const wide = useWide()
  return (
    <>
      <div style={{ height: 62, background: C.Cream, padding: wide ? '0 24px 0 12px' : '0 12px', display: 'flex', alignItems: 'center', gap: 8, flex: 'none' }}>
        <PmIconButton icon="Close" label={t('gallery_chrome_004')} onClick={onClose} iconSize={18} />
        <OneLine text={text} style={{ ...jua(19, 1.2), color: C.Cocoa, flex: wide ? 'none' : 1 }} />
        {wide && <OneLine text={t('web_select_hint')} style={{ ...body(12.5, 1.3), color: C.CocoaHint, flex: 1, marginLeft: 10 }} />}
        <button
          type="button"
          className="press"
          onClick={onSelectAll}
          style={{
            height: 40, borderRadius: 999, background: allSelected ? C.CoralMist : '#fff', border: `1.5px solid ${allSelected ? C.CoralPink : C.SandDeep}`,
            padding: '0 12px 0 10px', display: 'flex', alignItems: 'center', gap: 6,
          }}
        >
          <SelectAllDot selected={allSelected} />
          <span style={{ ...jua(14), color: allSelected ? C.CoralText : C.CocoaDark }}>{t('gallery_chrome_005')}</span>
        </button>
      </div>
      <div style={{ height: 1, background: C.Biscuit, flex: 'none' }} />
    </>
  )
}

export type BarAction = { icon: IconName; label: string; onClick: () => void; style?: 'Normal' | 'Save' | 'Delete'; disabled?: boolean }

/** 선택 하단 바(코코아 64px): 이동 · 복사 · 저장 · 삭제 등. */
export function SelectionBottomBar({ actions, enabled, bottom }: { actions: BarAction[]; enabled: boolean; bottom: number }) {
  // 바 폭이 버튼마다 "아이콘 + 글자"를 한 줄로 넣기에 모자라면(작은 휴대폰 · 긴 이름), 아이콘을 위 · 글자를 아래로 세웁니다.
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    setWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  const longest = Math.max(...actions.map((a) => a.label.length))
  const rowNeed = (longest * 15 + 18 + 6 + 14) * actions.length + 6 * (actions.length - 1) + 16
  const stacked = width > 0 && width < rowNeed
  const wide = useWide()
  return (
    <div
      ref={ref}
      style={{
        position: 'absolute', bottom: `calc(${bottom + 26}px + var(--safe-b))`, height: 64,
        // 웹 배치: 본문 가운데에 알맞은 폭으로
        ...(wide ? { left: '50%', transform: 'translateX(-50%)', width: 'min(760px, calc(100% - 48px))' } : { left: 12, right: 12 }), borderRadius: 24, background: C.Cocoa,
        boxShadow: '0 8px 24px rgba(60,40,30,0.3)', padding: '0 8px', display: 'flex', alignItems: 'center', gap: 6, zIndex: 30,
      }}
    >
      {actions.map((a) => {
        const [bg, fg] = a.style === 'Save' ? [C.ButterYellow, C.Cocoa] : a.style === 'Delete' ? [C.DangerBar, '#fff'] : ['rgba(255,255,255,0.12)', C.Milk]
        const on = enabled && !a.disabled
        return (
          <button
            key={a.label}
            type="button"
            className="press"
            aria-label={a.label}
            onClick={on ? a.onClick : undefined}
            style={{
              ['--press-scale' as string]: 0.96, flex: 1, minWidth: 0, height: 48, borderRadius: 18, background: bg, opacity: on ? 1 : 0.45,
              padding: stacked ? '0 2px' : '0 6px', display: 'flex', flexDirection: stacked ? 'column' : 'row', alignItems: 'center', justifyContent: 'center', gap: stacked ? 2 : 6,
            }}
          >
            <Icon name={a.icon} size={stacked ? 17 : 18} color={fg} />
            <span style={{ ...jua(stacked ? 12 : 15, stacked ? 1.1 : undefined), color: fg, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' }}>{a.label}</span>
          </button>
        )
      })}
    </div>
  )
}

/** 추가 FAB(60px) + 펼침 메뉴(새 폴더 · 사진 추가). */
export function AddFab({ expanded, bottom, onToggle, onNewFolder, onAddPhotos }: { expanded: boolean; bottom: number; onToggle: () => void; onNewFolder: () => void; onAddPhotos: () => void }) {
  const right = useWide() ? 36 : 20
  return (
    <>
      {expanded && <div className="fade-in" onClick={onToggle} style={{ position: 'absolute', inset: 0, background: 'rgba(255,253,249,0.7)', zIndex: 35 }} />}
      {expanded && (
        <div className="pop" style={{ position: 'absolute', right, bottom: `calc(${bottom + 70}px + var(--safe-b))`, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 10, zIndex: 36, transformOrigin: 'right bottom' }}>
          <FabMenuItem icon="FolderPlus" tint={C.FolderGold} label={t('gallery_view_model_016')} onClick={onNewFolder} />
          <FabMenuItem icon="PhotoAdd" tint="#E86C84" label={t('gallery_chrome_018')} onClick={onAddPhotos} />
        </div>
      )}
      <button
        type="button"
        className="solid"
        aria-label={t('gallery_chrome_019')}
        onClick={onToggle}
        style={{
          position: 'absolute', right, bottom: `calc(${bottom}px + var(--safe-b))`, width: 60, height: 60, borderRadius: '50%', background: C.CoralPink, zIndex: 36,
          boxShadow: `0 5px 0 ${C.CoralPress}, 0 10px 22px rgba(232,108,132,0.3)`, display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}
      >
        <Icon name="Plus" size={26} color="#fff" style={{ transform: `rotate(${expanded ? 45 : 0}deg)`, transition: 'transform 200ms' }} />
      </button>
    </>
  )
}

function FabMenuItem({ icon, tint, label, onClick }: { icon: IconName; tint: string; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="press"
      onClick={onClick}
      style={{ height: 48, borderRadius: 999, background: '#fff', border: `1.5px solid ${C.Sand}`, boxShadow: '0 4px 14px rgba(120,80,64,0.16)', padding: '0 18px 0 14px', display: 'flex', alignItems: 'center', gap: 8 }}
    >
      <Icon name={icon} size={20} color={tint} />
      <span style={{ ...jua(15), color: C.Cocoa }}>{label}</span>
    </button>
  )
}

/** 업로드 · 저장 진행 카드("3개 중 2개 올리는 중…" · 진행 막대 · 취소). */
export function TransferCard({ progress, onCancel, bottom }: { progress: Transfer; onCancel: () => void; bottom: number }) {
  const verb = progress.kind === 'Save' ? t('transfer_service_002') : progress.kind === 'Move' ? t('transfer_service_003') : progress.kind === 'Copy' ? t('transfer_service_004') : t('transfer_service_005')
  const cur = Math.min(progress.done + 1, progress.total)
  const wide = useWide()
  return (
    <div
      style={{
        position: 'absolute', ...(wide ? { right: 36, width: 420 } : { left: 14, right: 14 }), bottom: `calc(${bottom}px + var(--safe-b))`, zIndex: 40, borderRadius: 22, background: '#fff', border: `1px solid ${C.Biscuit}`,
        boxShadow: '0 8px 24px rgba(120,80,64,0.2)', padding: '12px 10px 12px 14px', display: 'flex', alignItems: 'center', gap: 12,
      }}
    >
      <div style={{ width: 40, height: 40, borderRadius: 14, background: C.CoralSoft, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
        <Icon name="CloudUpload" size={22} color="#E86C84" />
      </div>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ display: 'flex', alignItems: 'flex-end' }}>
          <OneLine text={t('transfer_service_006', progress.total, cur, verb)} style={{ ...jua(14.5, 1.2), color: C.Cocoa, flex: 1 }} />
          <span style={{ ...mono(12), color: C.CocoaMuted }}>{Math.round(progress.fraction * 100)}%</span>
        </div>
        <div style={{ position: 'relative', height: 7, borderRadius: 999, background: C.Oat, overflow: 'hidden' }}>
          <div style={{ width: `${Math.max(2, Math.min(100, progress.fraction * 100))}%`, height: '100%', borderRadius: 999, background: `linear-gradient(to right, #FFB3C1, ${C.CoralPink})`, transition: 'width 200ms' }} />
          {/* 파일 하나를 처리하는 동안(Drive 가 진행률을 주지 않음)에도 일하는 중임을 보여 주는 빛 */}
          <div className="bar-shimmer" />
        </div>
        <OneLine text={`${progress.toDrive ? 'Google Drive' : t('web_this_device')} · '${progress.targetName}'`} style={{ ...body(11.5, 1.2), color: C.CocoaMuted }} />
      </div>
      <PmIconButton icon="Close" label={t('gallery_chrome_020')} onClick={onCancel} size={34} iconSize={16} tint={C.MilkTeaText} />
    </div>
  )
}

/** 앱바 아래 오른쪽 정렬 메뉴. */
export function SortMenu({ showFolderSort, showMediaSort, folderSort, mediaOrder, onFolderSort, onMediaOrder, onClose, top }: {
  showFolderSort: boolean; showMediaSort: boolean; folderSort: string; mediaOrder: string; onFolderSort: (s: 'Name' | 'Recent' | 'Count') => void; onMediaOrder: (o: 'NewestFirst' | 'OldestFirst') => void; onClose: () => void; top: number
}) {
  const radio = (label: string, on: boolean, onClick: () => void) => (
    <button key={label} type="button" onClick={onClick} style={{ height: 40, borderRadius: 14, background: on ? C.CoralMist : 'transparent', padding: '0 12px', display: 'flex', alignItems: 'center', width: '100%' }}>
      <span style={{ ...body(14), color: on ? C.CoralDeep : C.CocoaDark, flex: 1, textAlign: 'left' }}>{label}</span>
      {on && <span style={{ ...jua(12), color: C.CoralDeep }}>✓</span>}
    </button>
  )
  const section = (text: string) => <div style={{ ...jua(11.5), color: C.CocoaMuted, padding: '8px 12px 4px' }}>{text}</div>
  return (
    <>
      <div onClick={onClose} style={{ position: 'absolute', inset: 0, zIndex: 45 }} />
      <div
        className="pop"
        style={{
          position: 'absolute', top: `calc(${top}px + var(--safe-t))`, right: 14, width: 184, zIndex: 46, borderRadius: 20, background: '#fff', border: `1px solid ${C.Sand}`,
          boxShadow: '0 8px 28px rgba(120,80,64,0.16)', padding: 6, display: 'flex', flexDirection: 'column', gap: 2, transformOrigin: 'right top',
        }}
      >
        {showFolderSort && (
          <>
            {section(t('gallery_chrome_006'))}
            {radio(t('gallery_screen_056'), folderSort === 'Name', () => onFolderSort('Name'))}
            {radio(t('gallery_screen_057'), folderSort === 'Recent', () => onFolderSort('Recent'))}
            {radio(t('gallery_screen_058'), folderSort === 'Count', () => onFolderSort('Count'))}
          </>
        )}
        {showMediaSort && (
          <>
            {showFolderSort && <div style={{ margin: '4px 8px', height: 1, background: C.Divider }} />}
            {section(t('gallery_chrome_007'))}
            {radio(t('gallery_screen_063'), mediaOrder === 'NewestFirst', () => onMediaOrder('NewestFirst'))}
            {radio(t('gallery_screen_062'), mediaOrder === 'OldestFirst', () => onMediaOrder('OldestFirst'))}
          </>
        )}
      </div>
    </>
  )
}

// endregion

// region 하단 탭

export type Tab = 'Schedule' | 'Albums' | 'Settings'
export const NAV_HEIGHT = 84

/** 하단 탭이 차지하는 높이. 웹(PC) 배치는 하단 탭 대신 왼쪽 사이드바라 0. */
export function useNavHeight(): number {
  return useWide() ? 0 : NAV_HEIGHT
}

/** 하단 탭: 일정 · 앨범 · 설정. */
export function BottomNav({ current, onTab, settingsDot }: { current: Tab | null; onTab: (t: Tab) => void; settingsDot: boolean }) {
  const item = (tab: Tab, icon: IconName, label: string, dot = false) => {
    const on = current === tab
    const fg = on ? C.CoralText : C.CocoaMuted
    return (
      <button key={tab} type="button" className="press" onClick={() => onTab(tab)} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3 }}>
        <div style={{ position: 'relative', width: 56, height: 30, borderRadius: 999, background: on ? C.CoralSoft : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon} size={21} color={fg} />
          {dot && <span style={{ position: 'absolute', top: 3, right: 14, width: 7, height: 7, borderRadius: '50%', background: C.CoralPink }} />}
        </div>
        <span style={{ ...jua(12.5, 1.1), color: fg }}>{label}</span>
      </button>
    )
  }
  return (
    <nav style={{ position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 20, background: C.Cream, paddingBottom: 'var(--safe-b)' }}>
      <div style={{ height: 1, background: C.Biscuit }} />
      <div style={{ height: 78, padding: '6px 10px 14px', display: 'flex' }}>
        {item('Schedule', 'Calendar', t('nav_schedule'))}
        {item('Albums', 'Album', t('nav_albums'))}
        {item('Settings', 'Settings', t('nav_settings'), settingsDot)}
      </div>
    </nav>
  )
}

// endregion

export { EventMine }
