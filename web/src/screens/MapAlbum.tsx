import { useEffect, useMemo, useRef, useState } from 'react'
import { C, body, jua } from '../theme'
import { Icon } from '../icons'
import { t } from '../strings'
import { config } from '../lib/config'
import type { Media } from '../lib/drive'
import { BlossomLoader } from '../components/pm'
import { thumbOf } from '../components/gallery'

/* eslint-disable @typescript-eslint/no-explicit-any */
type G = any

let mapsPromise: Promise<G> | null = null

/** Google Maps JavaScript API 를 한 번만 불러옵니다. */
export function loadMaps(): Promise<G> {
  const w = window as unknown as { google?: { maps?: G } }
  if (w.google?.maps?.Map) return Promise.resolve(w.google.maps)
  mapsPromise ??= new Promise((resolve, reject) => {
    const cb = '__uribomMaps'
    ;(window as unknown as Record<string, unknown>)[cb] = () => resolve((window as unknown as { google: { maps: G } }).google.maps)
    const s = document.createElement('script')
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(config.mapsApiKey)}&callback=${cb}&language=ko&region=KR&loading=async`
    s.async = true
    s.onerror = () => { mapsPromise = null; reject(new Error('maps')) }
    document.head.appendChild(s)
  })
  return mapsPromise
}

type Group = { key: string; lat: number; lng: number; photos: Media[] }

/** 화면에서 64px 안에 드는 사진끼리 묶습니다(메르카토르 격자, 확대할수록 풀림). */
function groupPhotos(photos: Media[], zoom: number): Group[] {
  const cell = (2 * Math.PI * 64) / (256 * Math.pow(2, zoom))
  const map = new Map<string, Media[]>()
  photos.forEach((m) => {
    const x = (m.lng! * Math.PI) / 180
    const lat = (Math.max(-85, Math.min(85, m.lat!)) * Math.PI) / 180
    const y = Math.log(Math.tan(Math.PI / 4 + lat / 2))
    const k = `${Math.floor(x / cell)}_${Math.floor(y / cell)}`
    map.set(k, [...(map.get(k) ?? []), m])
  })
  return [...map.entries()].map(([k, items]) => {
    const sorted = [...items].sort((a, b) => (b.createdTime ?? 0) - (a.createdTime ?? 0))
    return {
      key: `${k}_${sorted[0].id}`,
      lat: items.reduce((s, m) => s + m.lat!, 0) / items.length,
      lng: items.reduce((s, m) => s + m.lng!, 0) / items.length,
      photos: sorted,
    }
  })
}

function markerHtml(g: Group): HTMLElement {
  const cover = g.photos[0]
  const el = document.createElement('div')
  el.style.cssText = 'position:absolute;transform:translate(-50%,-100%);padding:8px 8px 0 0;cursor:pointer'
  const box = document.createElement('div')
  box.style.cssText = `width:54px;height:54px;border-radius:16px;overflow:hidden;background:${C.MilkTeaSoft};border:3px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,.25);position:relative;display:flex;align-items:center;justify-content:center`
  const img = document.createElement('img')
  img.src = thumbOf(cover, 200)
  img.referrerPolicy = 'no-referrer'
  img.style.cssText = 'width:100%;height:100%;object-fit:cover'
  box.appendChild(img)
  if (cover.isVideo) {
    const play = document.createElement('div')
    play.style.cssText = 'position:absolute;width:22px;height:22px;border-radius:50%;background:rgba(32,24,18,.6);display:flex;align-items:center;justify-content:center;color:#fff;font-size:10px'
    play.textContent = '▶'
    box.appendChild(play)
  }
  el.appendChild(box)
  if (g.photos.length > 1) {
    const badge = document.createElement('div')
    badge.textContent = g.photos.length > 999 ? '999+' : String(g.photos.length)
    badge.style.cssText = `position:absolute;top:0;right:0;font-family:Jua,sans-serif;font-size:11.5px;color:#fff;background:${C.CoralPink};border:2px solid #fff;border-radius:999px;padding:1px 7px`
    el.appendChild(badge)
  }
  return el
}

/** 지도 카메라를 탭 밖에서 기억합니다(위치 그리드를 보고 돌아와도 보던 곳 그대로). */
const camera: { center?: { lat: number; lng: number }; zoom?: number; following: boolean } = { following: true }
export function resetMapCamera() {
  camera.center = undefined
  camera.zoom = undefined
  camera.following = true
}

/**
 * 지도 앨범: 앨범(하위 폴더 포함) 사진 중 촬영 위치가 있는 것을 Google 지도에 찍습니다.
 * 마커를 누르면 그 위치의 사진 · 동영상을 그리드로 보여 줍니다([onPlace]).
 */
export function MapAlbum({ media, loading, bottomInset, onPlace }: { media: Media[]; loading: boolean; bottomInset: number; onPlace: (ids: string[]) => void }) {
  const photos = useMemo(() => media.filter((m) => m.lat !== undefined && m.lng !== undefined), [media])
  const el = useRef<HTMLDivElement>(null)
  const mapRef = useRef<G>(null)
  const overlay = useRef<G>(null)
  const [zoom, setZoom] = useState(camera.zoom ?? 3)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!config.mapsApiKey) return
    let live = true
    loadMaps().then((maps) => {
      if (!live || !el.current) return
      const map = new maps.Map(el.current, {
        center: camera.center ?? { lat: 36.5, lng: 127.8 },
        zoom: camera.zoom ?? 6,
        disableDefaultUI: true,
        gestureHandling: 'greedy',
        clickableIcons: false,
      })
      mapRef.current = map
      map.addListener('idle', () => {
        const c = map.getCenter()
        camera.center = { lat: c.lat(), lng: c.lng() }
        camera.zoom = map.getZoom()
        setZoom(map.getZoom())
      })
      map.addListener('dragstart', () => { camera.following = false })
      map.addListener('zoom_changed', () => { if (map.__userZoom) camera.following = false })
      el.current.addEventListener('wheel', () => { camera.following = false }, { passive: true })
      el.current.addEventListener('touchstart', (e) => { if (e.touches.length > 1) camera.following = false }, { passive: true })

      class Markers extends maps.OverlayView {
        groups: Group[] = []
        els: { el: HTMLElement; g: Group }[] = []
        onAdd() {}
        draw() {
          const proj = this.getProjection()
          if (!proj) return
          this.els.forEach(({ el, g }) => {
            const p = proj.fromLatLngToDivPixel(new maps.LatLng(g.lat, g.lng))
            el.style.left = `${p.x}px`
            el.style.top = `${p.y}px`
          })
        }
        onRemove() { this.clear() }
        clear() { this.els.forEach(({ el }) => el.remove()); this.els = [] }
        setGroups(groups: Group[]) {
          this.clear()
          const pane = this.getPanes()?.overlayMouseTarget
          if (!pane) return
          this.els = groups.map((g) => {
            const node = markerHtml(g)
            node.addEventListener('click', (e) => { e.stopPropagation(); onPlaceRef.current(g.photos.map((m) => m.id)) })
            pane.appendChild(node)
            return { el: node, g }
          })
          this.draw()
        }
      }
      const o = new Markers()
      o.setMap(map)
      overlay.current = o
      setReady(true)
    }, () => live && setFailed(true))
    return () => { live = false; overlay.current?.setMap(null); mapRef.current = null }
  }, [])

  const onPlaceRef = useRef(onPlace)
  onPlaceRef.current = onPlace

  // 처음(또는 사용자가 움직이기 전까지)은 모든 사진이 보이도록 맞춥니다.
  useEffect(() => {
    const map = mapRef.current
    const maps = (window as unknown as { google?: { maps?: G } }).google?.maps
    if (!ready || !map || !maps || !photos.length || !camera.following) return
    if (photos.length === 1) {
      map.setCenter({ lat: photos[0].lat!, lng: photos[0].lng! })
      map.setZoom(14)
    } else {
      const b = new maps.LatLngBounds()
      photos.forEach((m) => b.extend({ lat: m.lat!, lng: m.lng! }))
      map.fitBounds(b, { top: 64, left: 64, right: 64, bottom: 64 + bottomInset })
    }
  }, [ready, photos.length])

  const groups = useMemo(() => groupPhotos(photos, zoom), [photos, zoom])
  useEffect(() => {
    if (!ready || !overlay.current) return
    // 지도가 처음 그려질 때는 패널이 아직 없을 수 있어 한 박자 늦게 그립니다.
    const h = setTimeout(() => overlay.current?.setGroups(groups), 0)
    return () => clearTimeout(h)
  }, [groups, ready])

  if (!config.mapsApiKey || failed) {
    return (
      <div style={{ position: 'relative', flex: 1, background: C.Ivory }}>
        <Notice title={t('map_no_key_title')} desc={t('map_no_key_desc')} />
      </div>
    )
  }
  return (
    <div style={{ position: 'relative', flex: 1, background: C.Ivory }}>
      <div ref={el} style={{ position: 'absolute', inset: 0, paddingBottom: bottomInset }} />
      <div style={{ position: 'absolute', top: 12, left: 12, borderRadius: 999, background: C.Cream, boxShadow: '0 3px 10px rgba(0,0,0,0.15)', padding: '8px 14px', display: 'flex', alignItems: 'center', gap: 6 }}>
        <Icon name="MapPin" size={16} color={C.CoralPink} />
        <span style={{ ...jua(13.5), color: C.Cocoa }}>{t('map_count', photos.length)}</span>
        {loading && <span style={{ ...body(11.5), color: C.CocoaHint }}>{t('map_collecting')}</span>}
      </div>
      {!photos.length && loading && <div style={{ position: 'absolute', left: '50%', top: '45%', transform: 'translate(-50%, -50%)' }}><BlossomLoader /></div>}
      {!photos.length && !loading && <Notice title={t('map_empty_title')} desc={t('map_empty_desc')} />}
    </div>
  )
}

function Notice({ title, desc }: { title: string; desc: string }) {
  return (
    <div
      style={{
        position: 'absolute', left: 24, right: 24, top: '40%', transform: 'translateY(-50%)', borderRadius: 24, background: C.Cream, boxShadow: '0 3px 14px rgba(0,0,0,0.15)',
        padding: '18px 20px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, textAlign: 'center',
      }}
    >
      <Icon name="MapPin" size={28} color={C.CoralPink} />
      <div style={{ ...jua(17, 1.3), color: C.Cocoa }}>{title}</div>
      <div style={{ ...body(12.5, 1.5), color: C.CocoaMuted, whiteSpace: 'pre-line' }}>{desc}</div>
    </div>
  )
}
