import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { C, body, jua, mono } from '../theme'
import { Icon, type IconName } from '../icons'
import { t } from '../strings'
import { mediaUrl, type Media } from '../lib/drive'
import { useBack } from '../lib/back'
import { Avatar, Clamp, Overlay, useLayer } from '../components/pm'
import { Thumb, formatDuration, thumbOf, uploaderName } from '../components/gallery'
import { useWide } from '../lib/layout'
import { addComment, deleteComment, loadSocial, nameOf, photoOf, toggleHeart, useGroups, type PhotoSocial } from '../store/groups'
import type { Caps } from '../store/album'

/** 뷰어 ⋯ 메뉴에서 고른 동작. */
export type ViewerAction = 'Save' | 'Share' | 'ShareWithPerson' | 'SetProfile' | 'Move' | 'Copy' | 'Rename' | 'Delete'

export function formatSize(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  return `${(bytes / 1024).toFixed(0)} KB`
}

const SLIDESHOW_MS = 3000

/**
 * 04 풀스크린 뷰어. 좌우로 넘기기 · 두 번 눌러 확대 · 두 손가락 줌, 동영상은 하단 컨트롤 바로 재생합니다.
 */
export function MediaViewer({
  items, startId, pathOf, onAction, onClose, onMenuOpened, capabilitiesOf, canSetProfile, socialEnabled, startWithComments, onPageChanged,
}: {
  items: Media[]
  startId: string
  pathOf: (m: Media) => string
  onAction: (a: ViewerAction, m: Media) => void
  onClose: () => void
  onMenuOpened?: (m: Media) => void
  capabilitiesOf?: (m: Media) => Caps | undefined
  canSetProfile: boolean
  socialEnabled: boolean
  startWithComments?: boolean
  onPageChanged?: (m: Media) => void
}) {
  const [index, setIndex] = useState(() => Math.max(0, items.findIndex((m) => m.id === startId)))
  const [fullscreen, setFullscreen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)
  const [commentsOpen, setCommentsOpen] = useState(!!startWithComments)
  const [slideshow, setSlideshow] = useState(false)
  const [zoomed, setZoomed] = useState(false)
  const [drag, setDrag] = useState(0)
  const first = useRef(true)
  const social = useGroups((s) => s.social)
  const wide = useWide()

  useBack(true, onClose)
  useBack(fullscreen, () => setFullscreen(false))
  const layer = useLayer()

  // 지운 뒤 목록이 바뀌면 같은 사진(없으면 가까운 칸)을 봅니다.
  const current = items[Math.min(index, items.length - 1)]
  useEffect(() => { if (!items.length) onClose() }, [items.length])
  useEffect(() => {
    if (!current) return
    onPageChanged?.(current)
    setMenuOpen(false)
    setZoomed(false)
    if (first.current) first.current = false
    else setCommentsOpen(false)
    if (socialEnabled) loadSocial(current.id)
  }, [current?.id])

  const go = (i: number) => setIndex(Math.max(0, Math.min(items.length - 1, i)))
  const next = () => go(index + 1)
  const prev = () => go(index - 1)

  // 키보드: ← → Esc
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'TEXTAREA' || (e.target as HTMLElement).tagName === 'INPUT') return
      if (e.key === 'ArrowRight') next()
      if (e.key === 'ArrowLeft') prev()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // 슬라이드쇼: 사진은 3초마다, 동영상은 끝나면 다음으로(마지막이면 처음으로).
  useEffect(() => {
    if (!slideshow || !current || current.isVideo) return
    const h = setTimeout(() => setIndex((i) => (i >= items.length - 1 ? 0 : i + 1)), SLIDESHOW_MS)
    return () => clearTimeout(h)
  }, [slideshow, index, current?.isVideo])

  // 브라우저 전체 화면
  useEffect(() => {
    const el = document.getElementById('frame')
    if (fullscreen && !document.fullscreenElement) el?.requestFullscreen?.().catch(() => undefined)
    if (!fullscreen && document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined)
  }, [fullscreen])
  useEffect(() => {
    const onChange = () => { if (!document.fullscreenElement) setFullscreen(false) }
    document.addEventListener('fullscreenchange', onChange)
    return () => { document.removeEventListener('fullscreenchange', onChange); if (document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined) }
  }, [])

  // 한 손가락 좌우 넘기기(확대 중이 아닐 때)
  const swipe = useRef<{ x: number; y: number; id: number } | null>(null)
  const onPointerDown = (e: React.PointerEvent) => {
    if (zoomed || e.pointerType === 'mouse') return
    swipe.current = { x: e.clientX, y: e.clientY, id: e.pointerId }
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const s = swipe.current
    if (!s || s.id !== e.pointerId) return
    const dx = e.clientX - s.x
    if (Math.abs(dx) > Math.abs(e.clientY - s.y)) setDrag(dx)
  }
  const onPointerUp = () => {
    if (!swipe.current) return
    if (drag < -60) next()
    else if (drag > 60) prev()
    swipe.current = null
    setDrag(0)
  }

  if (!current) return null
  const caps = capabilitiesOf?.(current)
  const ps = social[current.id]
  // 웹 배치: 아래쪽 썸네일 줄(높이 약 80px) 위로 창 · 버튼을 올립니다.
  const strip = wide && items.length > 1 ? 84 : 0
  const bottomPad = (current.isVideo ? 110 : 44) + strip
  const radius = fullscreen ? 0 : zoomed ? 4 : 18

  return (
    <Overlay>
      <div className="fade-in" style={{ position: 'absolute', inset: 0, zIndex: layer, background: fullscreen ? '#000' : C.ViewerBg, overflow: 'hidden', touchAction: 'none' }}>
        {!fullscreen && (
          <img src={thumbOf(current, 400)} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(40px)', opacity: 0.35, transform: 'scale(1.1)' }} />
        )}
        <div
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', transform: `translateX(${drag}px)`, transition: drag ? 'none' : 'transform 200ms ease' }}
        >
          {current.isVideo ? (
            <VideoStage
              key={current.id}
              media={current}
              fullscreen={fullscreen}
              radius={radius}
              showControls={!slideshow && !fullscreen}
              onEnded={() => { if (slideshow) setIndex((i) => (i >= items.length - 1 ? 0 : i + 1)) }}
              onExitFullscreen={() => setFullscreen(false)}
              onFullscreen={() => setFullscreen(true)}
              autoPlay
            />
          ) : (
            <ZoomImage
              key={current.id}
              media={current}
              heightFraction={fullscreen ? 1 : 0.72}
              radius={radius}
              onZoom={setZoomed}
              onTap={() => { if (slideshow) setSlideshow(false); else setFullscreen((f) => !f) }}
            />
          )}
        </div>

        {!slideshow && !fullscreen && (
          <>
            {index > 0 && <GlassButton icon="Back" label={t('media_viewer_001')} style={{ left: 10 }} onClick={prev} />}
            {index < items.length - 1 && <GlassButton icon="ChevronRight" label={t('media_viewer_002')} style={{ right: 10 }} onClick={next} />}
            <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', pointerEvents: 'none', paddingTop: 'var(--safe-t)', paddingBottom: 'var(--safe-b)' }}>
              <div
                className="viewer-bar"
                style={{
                  pointerEvents: 'auto', margin: '10px 12px 0', minHeight: 52, borderRadius: 999, background: C.PillGlass, border: '1px solid rgba(255,255,255,0.08)',
                  padding: '0 8px 0 6px', display: 'flex', alignItems: 'center', gap: 10,
                }}
              >
                <RoundGlass icon="Back" label={t('cleanup_screen_001')} onClick={onClose} />
                {/* 긴 파일 이름(예: KakaoTalk_20251129_….jpg)도 보이도록 세 줄까지 */}
                <Clamp text={current.name} lines={3} breakAll style={{ ...mono(13.5), lineHeight: 1.25, color: C.ViewerText, flex: 1 }} />
                <RoundGlass icon="Fullscreen" label={t('viewer_fullscreen')} onClick={() => { setMenuOpen(false); setInfoOpen(false); setFullscreen(true) }} />
                <RoundGlass icon="More" label={t('media_viewer_004')} iconSize={22} bg={`rgba(255,255,255,${menuOpen ? 0.22 : 0.1})`} onClick={() => { setMenuOpen(!menuOpen); if (!menuOpen) onMenuOpened?.(current) }} />
              </div>
              <div style={{ position: 'relative', flex: 1 }}>
                {infoOpen && <InfoPanel media={current} path={pathOf(current)} style={{ bottom: bottomPad }} />}
                {socialEnabled && (commentsOpen ? (
                  <CommentsPanel fileId={current.id} social={ps} onClose={() => setCommentsOpen(false)} style={{ bottom: bottomPad }} />
                ) : !infoOpen && (
                  <SocialButtons social={ps} onHeart={() => toggleHeart(current.id)} onComments={() => { setMenuOpen(false); setCommentsOpen(true) }} style={{ bottom: (current.isVideo ? 110 : 48) + strip }} />
                ))}
                {strip ? (
                  <Filmstrip items={items} index={index} onPick={go} />
                ) : (
                  <div style={{ position: 'absolute', left: '50%', bottom: 4, transform: 'translateX(-50%)', ...jua(12), color: C.ViewerText, borderRadius: 999, background: 'rgba(255,255,255,0.12)', padding: '6px 12px' }}>
                    {index + 1} / {items.length}
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {fullscreen && <FadingHint text={t('viewer_fullscreen_hint')} ms={2000} bottom={32} />}
        {slideshow && (
          <>
            <div onClick={() => setSlideshow(false)} style={{ position: 'absolute', inset: 0 }} />
            <FadingHint text={t('media_viewer_008')} ms={2500} bottom={40} />
          </>
        )}

        {menuOpen && (
          <>
            <div onClick={() => setMenuOpen(false)} style={{ position: 'absolute', inset: 0 }} />
            <div
              className="pop"
              style={{
                position: 'absolute', top: 'calc(68px + var(--safe-t))', right: 12, width: 180, borderRadius: 20, background: C.PillGlassStrong, border: '1px solid rgba(255,255,255,0.1)',
                boxShadow: '0 8px 28px rgba(0,0,0,0.35)', padding: 6, display: 'flex', flexDirection: 'column', gap: 2, transformOrigin: 'right top',
              }}
            >
              <MenuItem icon="Info" label={infoOpen ? t('media_viewer_009') : t('media_viewer_010')} highlighted={infoOpen} onClick={() => { setInfoOpen(!infoOpen); setCommentsOpen(false); setMenuOpen(false) }} />
              <MenuItem icon="PlayBig" label={t('media_viewer_011')} onClick={() => { setMenuOpen(false); setInfoOpen(false); setSlideshow(true) }} />
              <MenuItem icon="Download" label={t('gallery_screen_012')} onClick={() => { setMenuOpen(false); onAction('Save', current) }} />
              <MenuItem icon="Share" label={t('gallery_screen_013')} onClick={() => { setMenuOpen(false); onAction('Share', current) }} />
              <MenuItem icon="Shared" label={t('gallery_sheets_038')} enabled={caps?.canShare !== false} onClick={() => { setMenuOpen(false); onAction('ShareWithPerson', current) }} />
              {canSetProfile && !current.isVideo && <MenuItem icon="HeartLine" label={t('couple_profile_photo_set_from_drive')} onClick={() => { setMenuOpen(false); onAction('SetProfile', current) }} />}
              <MenuDivider />
              <MenuItem icon="FolderMove" label={t('gallery_screen_010')} enabled={caps?.canMove !== false} onClick={() => { setMenuOpen(false); onAction('Move', current) }} />
              <MenuItem icon="Copy" label={t('gallery_screen_011')} onClick={() => { setMenuOpen(false); onAction('Copy', current) }} />
              <MenuItem icon="Edit" label={t('gallery_screen_015')} enabled={caps?.canRename !== false} onClick={() => { setMenuOpen(false); onAction('Rename', current) }} />
              <MenuDivider />
              <MenuItem icon="Trash" label={t('gallery_screen_014')} color="#FF9DB0" enabled={caps?.canTrash !== false} onClick={() => { setMenuOpen(false); onAction('Delete', current) }} />
            </div>
          </>
        )}
      </div>
    </Overlay>
  )
}

/** 웹 배치 뷰어 아래 썸네일 줄: 지금 사진 앞뒤로 몇 장씩 보여 주고, 눌러서(또는 휠로) 바로 넘어갑니다. */
const STRIP_SIDE = 7

function Filmstrip({ items, index, onPick }: { items: Media[]; index: number; onPick: (i: number) => void }) {
  const count = STRIP_SIDE * 2 + 1
  const from = Math.max(0, Math.min(index - STRIP_SIDE, items.length - count))
  const shown = items.slice(from, from + count)
  const lastWheel = useRef(0)
  return (
    <div
      aria-label={t('web_filmstrip')}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => {
        // 트랙패드는 휠 이벤트가 잇달아 오니 0.12초에 한 장씩만
        const now = performance.now()
        if (now - lastWheel.current < 120) return
        const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX
        if (!d) return
        lastWheel.current = now
        onPick(index + (d > 0 ? 1 : -1))
      }}
      style={{
        position: 'absolute', left: '50%', bottom: 14, transform: 'translateX(-50%)', maxWidth: 'calc(100% - 48px)', pointerEvents: 'auto',
        display: 'flex', alignItems: 'center', gap: 6, padding: '6px 8px 6px 6px', borderRadius: 22, background: C.PillGlass, border: '1px solid rgba(255,255,255,0.08)',
      }}
    >
      <span style={{ ...jua(12.5), color: C.ViewerText, padding: '0 8px 0 10px', whiteSpace: 'nowrap', minWidth: 64, textAlign: 'center' }}>{index + 1} / {items.length}</span>
      {shown.map((m, i) => {
        const j = from + i
        const on = j === index
        return (
          <button
            key={m.id}
            type="button"
            aria-label={m.name}
            aria-current={on || undefined}
            onClick={() => onPick(j)}
            className="press"
            style={{
              ['--press-scale' as string]: 0.92, position: 'relative', width: on ? 60 : 48, height: on ? 60 : 48, flex: 'none', borderRadius: on ? 14 : 11, overflow: 'hidden',
              background: 'rgba(255,255,255,0.08)', outline: on ? `2.5px solid ${C.CoralPink}` : 'none', outlineOffset: -2.5, opacity: on ? 1 : 0.62,
              transition: 'width 160ms ease, height 160ms ease, opacity 160ms ease',
            }}
          >
            <Thumb media={m} size={200} />
            {m.isVideo && (
              <span style={{ position: 'absolute', right: 3, bottom: 3, width: 16, height: 16, borderRadius: '50%', background: 'rgba(30,22,18,0.62)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="Play" size={8} color="#fff" />
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

function FadingHint({ text, ms, bottom }: { text: string; ms: number; bottom: number }) {
  const [on, setOn] = useState(true)
  useEffect(() => { const h = setTimeout(() => setOn(false), ms); return () => clearTimeout(h) }, [])
  return (
    <div style={{ position: 'absolute', left: '50%', bottom: `calc(${bottom}px + var(--safe-b))`, transform: 'translateX(-50%)', opacity: on ? 1 : 0, transition: 'opacity 300ms', pointerEvents: 'none', ...jua(13), color: C.ViewerText, background: C.PillGlass, borderRadius: 999, padding: '8px 14px', whiteSpace: 'nowrap' }}>
      {text}
    </div>
  )
}

/** 사진: 썸네일을 먼저 보여 주고 원본이 오면 바꿉니다. 두 번 눌러 2.5배, 두 손가락으로 확대 · 확대 중 끌어서 이동. */
function ZoomImage({ media, heightFraction, radius, onZoom, onTap }: { media: Media; heightFraction: number; radius: number; onZoom: (z: boolean) => void; onTap: () => void }) {
  const [full, setFull] = useState(false)
  const [tf, setTf] = useState({ s: 1, x: 0, y: 0 })
  const pts = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ d: number; s: number } | null>(null)
  const pan = useRef<{ x: number; y: number; tx: number; ty: number } | null>(null)
  const lastTap = useRef(0)
  const tapTimer = useRef<number | undefined>(undefined)
  const moved = useRef(false)
  useEffect(() => onZoom(tf.s > 1.01), [tf.s > 1.01])
  const set = (s: number, x: number, y: number) => setTf(s <= 1 ? { s: 1, x: 0, y: 0 } : { s: Math.min(5, s), x, y })

  const down = (e: React.PointerEvent) => {
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    moved.current = false
    if (pts.current.size === 2) {
      const [a, b] = [...pts.current.values()]
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), s: tf.s }
    } else if (tf.s > 1) {
      pan.current = { x: e.clientX, y: e.clientY, tx: tf.x, ty: tf.y }
    }
    if (tf.s > 1 || pts.current.size > 1) e.stopPropagation()
  }
  const move = (e: React.PointerEvent) => {
    if (!pts.current.has(e.pointerId)) return
    const prev = pts.current.get(e.pointerId)!
    if (Math.hypot(e.clientX - prev.x, e.clientY - prev.y) > 4) moved.current = true
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pinch.current && pts.current.size === 2) {
      const [a, b] = [...pts.current.values()]
      set(pinch.current.s * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.d), tf.x, tf.y)
      e.stopPropagation()
    } else if (pan.current && tf.s > 1) {
      setTf({ s: tf.s, x: pan.current.tx + (e.clientX - pan.current.x), y: pan.current.ty + (e.clientY - pan.current.y) })
      e.stopPropagation()
    }
  }
  const up = (e: React.PointerEvent) => {
    pts.current.delete(e.pointerId)
    if (pts.current.size < 2) pinch.current = null
    pan.current = null
    if (moved.current) return
    const now = Date.now()
    if (now - lastTap.current < 280) {
      window.clearTimeout(tapTimer.current)
      lastTap.current = 0
      if (tf.s > 1) set(1, 0, 0)
      else setTf({ s: 2.5, x: 0, y: 0 })
    } else {
      lastTap.current = now
      tapTimer.current = window.setTimeout(onTap, 280)
    }
  }
  const wheel = (e: React.WheelEvent) => set(tf.s * (e.deltaY < 0 ? 1.15 : 0.87), tf.x, tf.y)

  return (
    <div onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onWheel={wheel} style={{ width: '100%', height: `${heightFraction * 100}%`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ position: 'relative', maxWidth: '100%', maxHeight: '100%', display: 'flex', transform: `translate(${tf.x}px, ${tf.y}px) scale(${tf.s})`, transition: pinch.current || pan.current ? 'none' : 'transform 180ms ease' }}>
        <img
          src={thumbOf(media, 1600)}
          alt={media.name}
          draggable={false}
          style={{ maxWidth: '100%', maxHeight: `${heightFraction * 100}vh`, objectFit: 'contain', borderRadius: radius, display: full ? 'none' : 'block' }}
        />
        <img
          src={mediaUrl(media.id)}
          alt={media.name}
          draggable={false}
          onLoad={() => setFull(true)}
          style={{ maxWidth: '100%', maxHeight: `${heightFraction * 100}vh`, objectFit: 'contain', borderRadius: radius, display: full ? 'block' : 'none' }}
        />
      </div>
    </div>
  )
}

/** 동영상: 원본을 바로 재생(브라우저 플레이어), 아래에 우리봄 컨트롤 바. */
function VideoStage({ media, fullscreen, radius, showControls, onEnded, onFullscreen, onExitFullscreen, autoPlay }: {
  media: Media; fullscreen: boolean; radius: number; showControls: boolean; onEnded: () => void; onFullscreen: () => void; onExitFullscreen: () => void; autoPlay: boolean
}) {
  const ref = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [pos, setPos] = useState(0)
  const [dur, setDur] = useState(media.durationMs ?? 0)
  const [seek, setSeek] = useState<number | null>(null)
  const [aspect, setAspect] = useState(media.width && media.height ? media.width / media.height : 16 / 9)
  const [failed, setFailed] = useState(false)
  const toggle = () => { const v = ref.current; if (!v) return; if (v.paused) v.play().catch(() => undefined); else v.pause() }
  return (
    <>
      <div style={{ width: '100%', height: fullscreen ? '100%' : '72%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div
          onClick={() => (fullscreen ? onExitFullscreen() : toggle())}
          style={{ aspectRatio: String(aspect), maxWidth: '100%', maxHeight: '100%', width: aspect >= 1 ? '100%' : 'auto', height: aspect < 1 ? '100%' : 'auto', borderRadius: radius, overflow: 'hidden', background: '#000', boxShadow: fullscreen ? 'none' : '0 10px 40px rgba(0,0,0,0.4)' }}
        >
          <video
            ref={ref}
            src={mediaUrl(media.id)}
            poster={media.thumb ? thumbOf(media, 1200) : undefined}
            autoPlay={autoPlay}
            playsInline
            muted={muted}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onTimeUpdate={(e) => setPos(e.currentTarget.currentTime * 1000)}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget
              if (v.duration && isFinite(v.duration)) setDur(v.duration * 1000)
              if (v.videoWidth && v.videoHeight) setAspect(v.videoWidth / v.videoHeight)
            }}
            onEnded={(e) => { e.currentTarget.currentTime = 0; setPlaying(false); onEnded() }}
            onError={() => { setFailed(true); setPlaying(false) }}
            style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
          />
        </div>
      </div>
      {failed && (
        <div
          style={{
            position: 'absolute', left: 24, right: 24, top: '50%', transform: 'translateY(-50%)', borderRadius: 20, background: C.PillGlassStrong,
            padding: '16px 18px', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 6, pointerEvents: 'none',
          }}
        >
          <span style={{ ...jua(15), color: C.ViewerText }}>{t('web_video_failed')}</span>
          <span style={{ ...body(12.5, 1.45), color: C.ViewerMuted }}>{t('web_video_failed_desc')}</span>
        </div>
      )}
      {showControls && !playing && !failed && (
        <button
          type="button"
          className="press"
          aria-label={t('media_viewer_003')}
          onClick={(e) => { e.stopPropagation(); ref.current?.play().catch(() => undefined) }}
          style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', width: 72, height: 72, borderRadius: '50%', background: 'rgba(255,143,163,0.92)', boxShadow: '0 6px 20px rgba(0,0,0,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="PlayBig" size={32} color="#fff" style={{ marginLeft: 4 }} />
        </button>
      )}
      {showControls && (
        <div
          className="viewer-controls"
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            position: 'absolute', left: 12, right: 12, bottom: 'calc(36px + var(--safe-b))', height: 58, borderRadius: 999, background: 'rgba(48,41,36,0.78)',
            border: '1px solid rgba(255,255,255,0.08)', padding: '0 10px 0 6px', display: 'flex', alignItems: 'center', gap: 8, zIndex: 2,
          }}
        >
          <button type="button" className="press" aria-label={playing ? t('media_viewer_005') : t('media_viewer_003')} onClick={toggle} style={{ width: 44, height: 44, borderRadius: '50%', background: C.CoralPink, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
            <Icon name={playing ? 'Pause' : 'PlayBig'} size={20} color="#fff" style={{ marginLeft: playing ? 0 : 1 }} />
          </button>
          <span style={{ ...mono(12), color: C.ViewerText, minWidth: 34 }}>{formatDuration(seek ?? pos)}</span>
          <input
            type="range"
            className="pm-slider viewer-slider"
            min={0}
            max={Math.max(1, dur)}
            value={Math.min(seek ?? pos, Math.max(1, dur))}
            onChange={(e) => setSeek(Number(e.target.value))}
            onPointerUp={() => { if (seek !== null && ref.current) ref.current.currentTime = seek / 1000; setSeek(null) }}
            onKeyUp={() => { if (seek !== null && ref.current) ref.current.currentTime = seek / 1000; setSeek(null) }}
            style={{ flex: 1, minWidth: 0 }}
          />
          <span style={{ ...mono(12), color: C.ViewerMuted, minWidth: 34 }}>{formatDuration(dur)}</span>
          <RoundGlass icon={muted ? 'Muted' : 'SoundOn'} label={muted ? t('media_viewer_006') : t('media_viewer_007')} size={38} iconSize={19} onClick={() => setMuted(!muted)} />
          <RoundGlass icon="Fullscreen" label={t('viewer_fullscreen')} size={38} iconSize={19} onClick={onFullscreen} />
        </div>
      )}
    </>
  )
}

function GlassButton({ icon, label, style, onClick }: { icon: IconName; label: string; style: CSSProperties; onClick: () => void }) {
  return (
    <button type="button" className="press" aria-label={label} onClick={onClick} style={{ position: 'absolute', top: '50%', marginTop: -20, width: 40, height: 40, borderRadius: '50%', background: 'rgba(255,255,255,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1, ...style }}>
      <Icon name={icon} size={20} color={C.ViewerText} />
    </button>
  )
}

function RoundGlass({ icon, label, onClick, size = 40, iconSize = 20, bg = 'rgba(255,255,255,0.1)' }: { icon: IconName; label: string; onClick: () => void; size?: number; iconSize?: number; bg?: string }) {
  return (
    <button type="button" className="press" aria-label={label} title={label} onClick={onClick} style={{ width: size, height: size, borderRadius: '50%', background: bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
      <Icon name={icon} size={iconSize} color={C.ViewerText} />
    </button>
  )
}

function MenuItem({ icon, label, onClick, color = C.ViewerText, highlighted, enabled = true }: { icon: IconName; label: string; onClick: () => void; color?: string; highlighted?: boolean; enabled?: boolean }) {
  const fg = highlighted ? '#5A4410' : color
  return (
    <button
      type="button"
      disabled={!enabled}
      onClick={onClick}
      style={{ height: 44, borderRadius: 14, background: highlighted ? C.ButterYellow : 'transparent', opacity: enabled ? 1 : 0.4, padding: '0 12px', display: 'flex', alignItems: 'center', gap: 10, width: '100%' }}
    >
      <Icon name={icon} size={19} color={fg} />
      <span style={{ ...jua(14), color: fg }}>{label}</span>
    </button>
  )
}

function MenuDivider() {
  return <div style={{ margin: '2px 8px', height: 1, background: 'rgba(255,255,255,0.1)' }} />
}

function pad(n: number) {
  return String(n).padStart(2, '0')
}

function InfoPanel({ media, path, style }: { media: Media; path: string; style?: CSSProperties }) {
  const unknown = t('media_viewer_013')
  const d = media.createdTime !== undefined ? new Date(media.createdTime) : null
  const rows: [string, string][] = [
    [t('media_viewer_012'), media.width && media.height ? `${media.width} × ${media.height}` : unknown],
    [t('media_viewer_014'), media.sizeBytes ? formatSize(media.sizeBytes) : unknown],
    ...(media.isVideo ? [[t('media_viewer_015'), formatDuration(media.durationMs)] as [string, string]] : []),
    [t('media_viewer_016'), d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}` : unknown],
    [t('media_viewer_017'), path],
  ]
  const tail: [string, string][] = [
    ...(media.camera ? [[t('viewer_camera'), media.camera] as [string, string]] : []),
    ...(media.lat !== undefined && media.lng !== undefined ? [[t('viewer_location'), `${media.lat.toFixed(5)}, ${media.lng.toFixed(5)}`] as [string, string]] : []),
  ]
  const name = uploaderName(media) ?? media.uploaderEmail
  const row = ([label, value]: [string, string]) => (
    <div key={label} style={{ display: 'flex', gap: 16 }}>
      <span style={{ ...body(13, 1.35), color: C.ViewerMuted, width: 58, flex: 'none' }}>{label}</span>
      <span style={{ ...body(13, 1.35), color: C.ViewerText, wordBreak: 'break-all' }}>{value}</span>
    </div>
  )
  return (
    <div className="viewer-panel" style={{ position: 'absolute', left: 12, right: 12, pointerEvents: 'auto', borderRadius: 24, background: 'rgba(48,41,36,0.9)', border: '1px solid rgba(255,255,255,0.08)', padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 9, ...style }}>
      {rows.map(row)}
      {name && (
        <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
          <span style={{ ...body(13, 1.35), color: C.ViewerMuted, width: 58, flex: 'none' }}>{t('viewer_uploader')}</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <Avatar name={name} photo={photoOf(media.uploaderEmail) ?? media.uploaderPhoto} size={22} />
            <span style={{ ...body(13, 1.35), color: C.ViewerText }}>{name}</span>
          </div>
        </div>
      )}
      {tail.map(row)}
    </div>
  )
}

/** 오른쪽 아래 하트 · 댓글 버튼(세로). */
function SocialButtons({ social, onHeart, onComments, style }: { social?: PhotoSocial; onHeart: () => void; onComments: () => void; style?: CSSProperties }) {
  const mine = !!social?.myHeart
  const others = social?.otherHearts ?? []
  const partner = others.length > 0
  const count = social?.comments.length ?? 0
  const circle: CSSProperties = { width: 48, height: 48, borderRadius: '50%', background: C.PillGlass, border: '1px solid rgba(255,255,255,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }
  const tag: CSSProperties = { ...jua(11), borderRadius: 999, background: C.PillGlass, padding: '2px 7px', whiteSpace: 'nowrap' }
  return (
    <div style={{ position: 'absolute', right: 14, pointerEvents: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, ...style }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
        <button type="button" className="press" aria-label={t('photo_heart')} onClick={onHeart} style={{ ...circle, ['--press-scale' as string]: 0.9 }}>
          <Icon name={mine ? 'Heart' : 'HeartLine'} size={24} color={mine ? C.CoralPink : '#fff'} />
        </button>
        {(mine || partner) && (
          <span style={{ ...tag, color: partner ? C.CoralPink : C.ViewerText }}>
            {mine && partner ? t('photo_hearts_me_and', others.length) : others.length === 1 ? t('photo_hearts_partner', nameOf(others[0])) : partner ? t('photo_hearts_others', nameOf(others[0]), others.length - 1) : '1'}
          </span>
        )}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
        <button type="button" className="press" aria-label={t('photo_comments')} onClick={onComments} style={{ ...circle, ['--press-scale' as string]: 0.9 }}>
          <Icon name="Chat" size={23} color="#fff" />
        </button>
        {count > 0 && <span style={{ ...tag, color: C.ViewerText }}>{count}</span>}
      </div>
    </div>
  )
}

/** 댓글 목록 · 입력. 내 댓글만 지울 수 있습니다. */
function CommentsPanel({ fileId, social, onClose, style }: { fileId: string; social?: PhotoSocial; onClose: () => void; style?: CSSProperties }) {
  const [text, setText] = useState('')
  const sending = useGroups((s) => s.commentSending)
  const comments = social?.comments ?? []
  const canSend = !sending && !!text.trim()
  const send = async () => { if (canSend && (await addComment(fileId, text))) setText('') }
  const fmt = (ms: number) => { const d = new Date(ms); return `${d.getMonth() + 1}.${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}` }
  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="viewer-panel"
      style={{ position: 'absolute', left: 12, right: 12, pointerEvents: 'auto', borderRadius: 24, background: 'rgba(48,41,36,0.95)', border: '1px solid rgba(255,255,255,0.08)', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10, ...style }}
    >
      <div style={{ display: 'flex', alignItems: 'center' }}>
        <span style={{ ...jua(15), color: C.ViewerText, flex: 1 }}>{t('photo_comments_title')}</span>
        <button type="button" className="press" onClick={onClose} style={{ width: 30, height: 30, borderRadius: '50%', background: 'rgba(255,255,255,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="Close" size={15} color={C.ViewerText} />
        </button>
      </div>
      <div className="scroll" style={{ maxHeight: 240, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {!comments.length && <div style={{ ...body(13, 1.45), color: C.ViewerMuted }}>{t('photo_comments_empty')}</div>}
        {comments.map((c) => (
          <div key={c.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ ...jua(12.5), color: c.mine ? C.ViewerText : C.CoralPink }}>{c.mine ? t('photo_comment_me') : nameOf(c.authorEmail)}</span>
                {c.createdAt && <span style={{ ...body(11), color: C.ViewerMuted }}>{fmt(c.createdAt)}</span>}
              </div>
              <div style={{ ...body(14, 1.45), color: C.ViewerText, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{c.body}</div>
            </div>
            {c.mine && (
              <button type="button" className="press" aria-label={t('photo_comment_delete')} onClick={() => deleteComment(fileId, c.id)} style={{ width: 26, height: 26, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="Close" size={13} color={C.ViewerMuted} />
              </button>
            )}
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <textarea
          className="pm-input viewer-input"
          value={text}
          rows={1}
          maxLength={200}
          placeholder={t('photo_comment_placeholder')}
          onChange={(e) => setText(e.target.value.slice(0, 200))}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }}
          style={{ flex: 1, resize: 'none', borderRadius: 16, background: 'rgba(255,255,255,0.08)', border: 0, outline: 'none', padding: '11px 12px', color: C.ViewerText, caretColor: C.CoralPink, ...body(14), maxHeight: 80 }}
        />
        <button type="button" onClick={send} style={{ borderRadius: 16, background: C.CoralPink, opacity: canSend ? 1 : 0.45, padding: '11px 14px', ...jua(14), color: '#fff', flex: 'none' }}>
          {t('photo_comment_send')}
        </button>
      </div>
    </div>
  )
}
