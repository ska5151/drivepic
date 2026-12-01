import { create } from 'zustand'
import * as drive from '../lib/drive'
import type { Folder, FolderPreview, FolderRef, Media, MediaOrder } from '../lib/drive'
import { dayKey, today } from '../lib/dates'
import { isWide } from '../lib/layout'
import { buildZip, splitParts, uniqueNames, zipEntry, type ZipEntry } from '../lib/zip'
import { t } from '../strings'
import { toast } from '../components/pm'
import { selectedGroup, useGroups } from './groups'
import { readCache, writeCache } from '../lib/cache'
import { useAuth } from '../lib/auth'

/**
 * 앨범 탭 상태(예전 GalleryViewModel 의 그룹 앨범 부분).
 * 웹은 늘 고른 그룹의 앨범(공유 폴더 · 공유 드라이브) 안에서만 움직입니다: crumbs[0] = 앨범(공간 홈).
 */

export type Crumb = { id: string; driveId?: string; name: string }
export type FolderSort = 'Name' | 'Recent' | 'Count'
export type MediaType = 'All' | 'Photo' | 'Video'
export type Prefs = { gridColumns: number; folderSort: FolderSort; mediaOrder: MediaOrder }
export type Caps = drive.Capabilities

type Content = { folders: Folder[]; media: Media[]; next?: string; loading: boolean; loadingMore: boolean; error: unknown | null; loaded: boolean }

const PREFS_KEY = 'uribom.prefs'
const HIGHLIGHT_LIMIT = 20

function readPrefs(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Partial<Prefs>
    return { gridColumns: Math.min(4, Math.max(2, p.gridColumns ?? 2)), folderSort: p.folderSort ?? 'Name', mediaOrder: p.mediaOrder ?? 'NewestFirst' }
  } catch {
    return { gridColumns: 2, folderSort: 'Name', mediaOrder: 'NewestFirst' }
  }
}

type AlbumState = {
  /** 지금 앨범(고른 그룹의 앨범). 없으면 null. */
  rootId: string | null
  crumbs: Crumb[]
  allMedia: boolean
  map: boolean
  mapPlaceIds: string[] | null
  dayFilter: string | null
  selectedUploader: string | null
  mediaType: MediaType
  contents: Record<string, Content>
  previews: Record<string, FolderPreview>
  /** 앨범 전체 사진 · 동영상(하위 폴더 포함). 최근 추억 · 지도 · 날짜별 보기에 씁니다. */
  spaceMedia: Media[]
  spaceLoading: boolean
  spaceLoaded: boolean
  /** 앨범이 내 Drive 에서 보이는지(공유가 아직 반영되지 않았으면 false). null 이면 확인 중. */
  albumVisible: boolean | null
  prefs: Prefs
  selectionMode: boolean
  selected: string[]
  folderSelectionMode: boolean
  selectedFolders: string[]
  capabilities: Record<string, Caps>
  /** 댓글 단 사진(앨범 목록에 없어서 따로 받은 것). */
  extraMedia: Record<string, Media>
  transfer: Transfer | null
  refreshing: boolean
  /** 앨범 전체를 다 모으기 전까지 보여 줄 지난번 최근 추억(기억). */
  cachedHighlights: Media[]
}

export type Transfer = { kind: 'Add' | 'Save' | 'Copy' | 'Move'; total: number; done: number; fraction: number; targetName: string; toDrive: boolean }

export const useAlbum = create<AlbumState>(() => ({
  rootId: null,
  crumbs: [],
  allMedia: false,
  map: false,
  mapPlaceIds: null,
  dayFilter: null,
  selectedUploader: null,
  mediaType: 'All',
  contents: {},
  previews: {},
  spaceMedia: [],
  spaceLoading: false,
  spaceLoaded: false,
  albumVisible: null,
  prefs: readPrefs(),
  selectionMode: false,
  selected: [],
  folderSelectionMode: false,
  selectedFolders: [],
  capabilities: {},
  extraMedia: {},
  transfer: null,
  refreshing: false,
  cachedHighlights: [],
}))

const get = () => useAlbum.getState()
const set = useAlbum.setState

// region 파생 값

export const current = (s = get()): Crumb | undefined => s.crumbs[s.crumbs.length - 1]
export const rootRef = (s = get()): FolderRef | null => (s.crumbs[0] ? { id: s.crumbs[0].id, driveId: s.crumbs[0].driveId } : null)
export const isSpaceHome = (s = get()) => s.crumbs.length === 1 && !s.allMedia && !s.map
export const isFolderDetail = (s = get()) => s.crumbs.length > 1 || s.allMedia || (s.map && !!s.mapPlaceIds)
export const anySelection = (s = get()) => s.selectionMode || s.folderSelectionMode
export const canNavigateUp = (s = get()) => s.crumbs.length > 1 || s.allMedia || s.map

/** 이름 정렬: "IMG_2" 가 "IMG_10" 보다 앞. */
const collator = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' })

export function sortFolders(folders: Folder[], sort: FolderSort, previews: Record<string, FolderPreview>): Folder[] {
  const list = [...folders]
  if (sort === 'Name') list.sort((a, b) => collator.compare(a.name, b.name))
  else if (sort === 'Recent') list.sort((a, b) => (b.modifiedTime ?? 0) - (a.modifiedTime ?? 0))
  else list.sort((a, b) => (previews[b.id]?.mediaCount ?? -1) - (previews[a.id]?.mediaCount ?? -1))
  return list
}

/** 지금 화면에 보여 줄 폴더 · 사진(필터 · 정렬 반영). */
export function view(s = get()) {
  const cur = current(s)
  const content = cur ? s.contents[cur.id] : undefined
  const fromSpace = s.allMedia || s.map
  const base: Media[] = fromSpace ? s.spaceMedia : content?.media ?? []
  const placeIds = s.map && s.mapPlaceIds ? new Set(s.mapPlaceIds) : null
  const uploader = s.map ? null : s.selectedUploader
  const day = s.allMedia ? s.dayFilter : null
  const visible = base
    .filter((m) => !placeIds || placeIds.has(m.id))
    .filter((m) => !day || (m.createdTime !== undefined && dayKey(new Date(m.createdTime)) === day))
    .filter((m) => !uploader || m.uploaderEmail === uploader)
  const type = s.map && !placeIds ? 'All' : s.mediaType
  const media = visible
    .filter((m) => type === 'All' || (type === 'Photo' ? !m.isVideo : m.isVideo))
    .sort((a, b) => (s.prefs.mediaOrder === 'NewestFirst' ? (b.createdTime ?? 0) - (a.createdTime ?? 0) : (a.createdTime ?? 0) - (b.createdTime ?? 0)))
  const folders = fromSpace ? [] : sortFolders(content?.folders ?? [], s.prefs.folderSort, s.previews)
  const highlights = [...(s.spaceMedia.length || s.spaceLoaded ? s.spaceMedia : s.cachedHighlights)]
    .filter((m) => !uploader || m.uploaderEmail === uploader)
    .sort((a, b) => (b.createdTime ?? 0) - (a.createdTime ?? 0))
    .slice(0, HIGHLIGHT_LIMIT)
  return {
    folders,
    media,
    highlights,
    photoTotal: visible.filter((m) => !m.isVideo).length,
    videoTotal: visible.filter((m) => m.isVideo).length,
    loading: fromSpace ? !s.spaceLoaded && s.spaceMedia.length === 0 : !content || (content.loading && !content.loaded),
    error: fromSpace ? null : content?.error ?? null,
    canLoadMore: !fromSpace && !!content?.next,
    loadingMore: !fromSpace && !!content?.loadingMore,
  }
}

/** 올린 사람 목록(앨범 전체 + 지금 화면). */
export function uploaders(s = get()): { key: string; name: string; photo?: string }[] {
  const cur = current(s)
  const all = [...s.spaceMedia, ...(cur ? s.contents[cur.id]?.media ?? [] : [])]
  const seen = new Map<string, { key: string; name: string; photo?: string }>()
  all.forEach((m) => {
    if (m.uploaderEmail && !seen.has(m.uploaderEmail)) seen.set(m.uploaderEmail, { key: m.uploaderEmail, name: m.uploaderName ?? m.uploaderEmail.split('@')[0], photo: m.uploaderPhoto })
  })
  return [...seen.values()]
}

/** 찍은 날(yyyy-MM-dd) → 그날 사진(찍은 순). 일정 달력이 씁니다. */
export function dayMedia(s = get()): Map<string, Media[]> {
  const out = new Map<string, Media[]>()
  ;[...s.spaceMedia].filter((m) => m.createdTime !== undefined).sort((a, b) => a.createdTime! - b.createdTime!).forEach((m) => {
    const k = dayKey(new Date(m.createdTime!))
    out.set(k, [...(out.get(k) ?? []), m])
  })
  return out
}

/** 지도: 찍은 곳 수와 대표 사진. */
export function mapSummary(s = get()) {
  const geo = s.spaceMedia.filter((m) => m.lat !== undefined && m.lng !== undefined)
  const places = new Set(geo.map((m) => `${Math.round(m.lat! * 100)},${Math.round(m.lng! * 100)}`))
  const cover = geo.filter((m) => !m.isVideo).sort((a, b) => (b.createdTime ?? 0) - (a.createdTime ?? 0))[0]
  return { placeCount: places.size, cover }
}

export function mediaById(id: string, s = get()): Media | undefined {
  return s.spaceMedia.find((m) => m.id === id) ?? s.extraMedia[id] ?? Object.values(s.contents).flatMap((c) => c.media).find((m) => m.id === id)
}

// endregion

// region 앨범 열기 · 불러오기

let spaceAbort: AbortController | null = null

/** 고른 그룹이 바뀌면 그 그룹 앨범으로 처음부터 엽니다. */
export async function syncAlbum() {
  const g = selectedGroup()
  const album = g?.album
  if (!album) {
    spaceAbort?.abort()
    return set({ rootId: null, crumbs: [], spaceMedia: [], spaceLoaded: false, albumVisible: null })
  }
  if (get().rootId === album.id) return
  spaceAbort?.abort()
  clearSelection()
  // 지난번에 본 이 앨범의 첫 화면(폴더 · 사진 · 최근 추억)을 먼저 보여 주고 뒤에서 새로 받습니다.
  const snap = readCache<AlbumSnapshot>(snapshotKey(album.id), SNAPSHOT_MAX_AGE)
  set({
    rootId: album.id, crumbs: [{ id: album.id, driveId: album.driveId, name: snap?.name ?? album.name }], allMedia: false, map: false, mapPlaceIds: null,
    dayFilter: null, selectedUploader: null, mediaType: 'All', spaceMedia: [], spaceLoaded: false, albumVisible: null, extraMedia: {},
    contents: snap ? { [album.id]: { folders: snap.folders, media: snap.media, next: snap.next, loading: false, loadingMore: false, error: null, loaded: true } } : {},
    previews: snap?.previews ?? {},
    cachedHighlights: snap?.highlights ?? [],
  })
  // 앨범이 보이는지 확인 · 폴더 목록 · 앨범 전체 훑기를 동시에 시작합니다(차례로 기다리지 않음).
  const folderCheck = drive.getFolder(album.id)
  loadCurrent()
  loadSpace()
  const folder = await folderCheck
  if (get().rootId !== album.id) return
  set({ albumVisible: !!folder })
  if (!folder) return spaceAbort?.abort()
  if (folder.name && folder.name !== get().crumbs[0]?.name) set((s) => ({ crumbs: [{ ...s.crumbs[0], name: folder.name }, ...s.crumbs.slice(1)] }))
}

// region 첫 화면 기억

type AlbumSnapshot = {
  name: string
  folders: Folder[]
  media: Media[]
  next?: string
  previews: Record<string, FolderPreview>
  highlights: Media[]
}

/** Drive 썸네일 주소는 몇 시간 뒤 끝나므로 기억은 3시간까지만 씁니다. */
const SNAPSHOT_MAX_AGE = 3 * 3_600_000
const snapshotKey = (rootId: string) => `album.${useAuth.getState().email ?? ''}.${rootId}`

/** 앨범 첫 화면(맨 위 폴더 내용 · 그 폴더 카드 미리보기 · 최근 추억)을 기억합니다. */
function saveSnapshot() {
  const s = get()
  const root = s.crumbs[0]
  const c = root && s.contents[root.id]
  if (!root || !c?.loaded) return
  const highlights = [...(s.spaceLoaded ? s.spaceMedia : s.cachedHighlights)].sort((a, b) => (b.createdTime ?? 0) - (a.createdTime ?? 0)).slice(0, HIGHLIGHT_LIMIT)
  writeCache<AlbumSnapshot>(snapshotKey(root.id), {
    name: root.name,
    folders: c.folders,
    media: c.media.slice(0, 60),
    next: c.media.length > 60 ? undefined : c.next,
    previews: Object.fromEntries(c.folders.map((f) => [f.id, s.previews[f.id]]).filter(([, p]) => !!p)),
    highlights,
  })
}

// endregion

/** 앨범이 아직 안 보일 때 "새로 고침". */
export async function recheckAlbum() {
  set({ rootId: null })
  await syncAlbum()
}

export async function loadSpace() {
  const root = rootRef()
  if (!root) return
  spaceAbort?.abort()
  const abort = new AbortController()
  spaceAbort = abort
  set({ spaceLoading: true })
  try {
    // 모으는 중간 결과는 0.4초에 한 번만 화면에 넘깁니다(폴더가 많으면 수십 번 다시 그리는 것을 막음).
    let last = 0
    const all = await drive.collectMedia(root, (partial) => {
      if (abort.signal.aborted || Date.now() - last < 400) return
      last = Date.now()
      set({ spaceMedia: partial })
    }, abort.signal)
    if (!abort.signal.aborted) {
      set({ spaceMedia: all, spaceLoaded: true, spaceLoading: false })
      saveSnapshot()
    }
  } catch {
    if (!abort.signal.aborted) set({ spaceLoaded: true, spaceLoading: false })
  }
}

function setContent(id: string, patch: Partial<Content>) {
  set((s) => {
    const prev = s.contents[id] ?? { folders: [], media: [], loading: false, loadingMore: false, error: null, loaded: false }
    return { contents: { ...s.contents, [id]: { ...prev, ...patch } } }
  })
}

/**
 * 지금 폴더를 불러옵니다. 이미 받아 둔 폴더면 그 내용을 먼저 보여 주고 뒤에서 조용히 새로 받습니다
 * (다른 곳에서 옮기거나 복사해 넣은 사진 · 다른 멤버가 올린 사진이 보이도록). [force] 면 미리보기(사진 수 · 대표 사진)도 새로.
 */
export async function loadCurrent(force = false) {
  const cur = current()
  if (!cur) return
  const c = get().contents[cur.id]
  const quiet = !!c?.loaded
  if (!quiet) setContent(cur.id, { loading: true, error: null })
  try {
    const r = await drive.listChildren({ id: cur.id, driveId: cur.driveId }, get().prefs.mediaOrder)
    setContent(cur.id, { folders: r.folders, media: r.media, next: r.next, loading: false, loaded: true, error: null })
    r.folders.forEach((f) => loadPreview(f, force))
    if (cur.id === get().rootId) saveSnapshot()
  } catch (e) {
    // 조용히 새로 받다 실패하면 받아 둔 내용을 그대로 둡니다.
    if (!quiet) setContent(cur.id, { loading: false, error: e })
  }
}

export async function loadMore() {
  const cur = current()
  if (!cur) return
  const c = get().contents[cur.id]
  if (!c?.next || c.loadingMore || c.loading) return
  setContent(cur.id, { loadingMore: true })
  try {
    const r = await drive.listChildren({ id: cur.id, driveId: cur.driveId }, get().prefs.mediaOrder, c.next)
    const before = get().contents[cur.id]
    const ids = new Set(before.media.map((m) => m.id))
    const fids = new Set(before.folders.map((f) => f.id))
    setContent(cur.id, {
      folders: [...before.folders, ...r.folders.filter((f) => !fids.has(f.id))],
      media: [...before.media, ...r.media.filter((m) => !ids.has(m.id))],
      next: r.next,
      loadingMore: false,
    })
    r.folders.forEach((f) => loadPreview(f))
  } catch (e) {
    setContent(cur.id, { loadingMore: false, error: e })
  }
}

/** 미리보기 세대: 작업 뒤(refresh) 올려서, 그 전에 받은 미리보기는 다음에 보일 때 새로 받습니다(받는 동안은 예전 값을 보여 줌). */
let previewGen = 0
const previewGenOf = new Map<string, number>()

function loadPreview(f: Folder, force = false) {
  const stale = (previewGenOf.get(f.id) ?? -1) < previewGen
  if (!force && !stale && get().previews[f.id]) return
  previewGenOf.set(f.id, previewGen)
  drive.folderPreview({ id: f.id, driveId: f.driveId }, force || stale).then((p) => {
    set((s) => ({ previews: { ...s.previews, [f.id]: p } }))
    scheduleSnapshot()
  }, () => undefined)
}

/** 폴더 카드 미리보기가 하나씩 들어올 때마다 기억하지 않고, 1초 모아서 한 번 기억합니다. */
let snapshotTimer: number | undefined
function scheduleSnapshot() {
  window.clearTimeout(snapshotTimer)
  snapshotTimer = window.setTimeout(saveSnapshot, 1000)
}

/**
 * 당겨서 새로 고침([includeSpace] · 위 로딩 표시) · 작업 뒤 다시 받기([quiet]).
 * 앨범 전체 목록(최근 추억 · 지도 · 날짜별)은 폴더가 많으면 요청이 많아, 사진이 늘어나는 작업(올리기 · 복사) 뒤에만 다시 모읍니다.
 */
export async function refresh(includeSpace = true, quiet = false) {
  if (!quiet) set({ refreshing: true })
  drive.invalidatePreview()
  // 다른 폴더의 미리보기(사진 수 · 대표 사진)는 "다시 받아야 함"으로 두어 그 폴더 카드가 보일 때 새로 받습니다.
  // 받아 둔 폴더 내용은 그대로 두고, 그 폴더를 열 때 뒤에서 새로 받습니다(loadCurrent).
  previewGen++
  await loadCurrent(true)
  if (!quiet) set({ refreshing: false })
  if (includeSpace) loadSpace()
}

/** 작업 뒤: 바로 한 번, Drive 목록에 늦게 반영되는 경우를 위해 1.5초 뒤 한 번 더 조용히 새로 받습니다. */
function refreshAfterChange(includeSpace: boolean) {
  refresh(false, true)
  setTimeout(() => refresh(includeSpace, true), 1500)
}

// endregion

// region 이동(폴더 · 전체 미디어 · 지도 · 날짜)

function nav(patch: Partial<AlbumState>) {
  clearSelection()
  set(patch)
  if (!patch.allMedia && !patch.map) loadCurrent()
  document.getElementById('album-scroll')?.scrollTo({ top: 0 })
}

export function openFolder(f: Folder) {
  if (get().folderSelectionMode) return toggleFolder(f.id)
  const s = get()
  if (current(s)?.id === f.id && !s.allMedia && !s.map) return
  nav({ crumbs: [...s.crumbs, { id: f.id, driveId: f.driveId ?? s.crumbs[0]?.driveId, name: f.name }], allMedia: false, map: false, mapPlaceIds: null })
}

/** 경로 알약 [index](0 = 공간 홈). */
export function openCrumb(index: number) {
  const s = get()
  if (index < 0 || index >= s.crumbs.length) return
  if (index === s.crumbs.length - 1 && !s.allMedia && !s.map) return
  nav({ crumbs: s.crumbs.slice(0, index + 1), allMedia: false, map: false, mapPlaceIds: null, dayFilter: null })
}

export function goHome() {
  const s = get()
  if (isSpaceHome(s)) return document.getElementById('album-scroll')?.scrollTo({ top: 0, behavior: 'smooth' })
  nav({ crumbs: s.crumbs.slice(0, 1), allMedia: false, map: false, mapPlaceIds: null, dayFilter: null })
}

export function openAllMedia() {
  const s = get()
  if (s.dayFilter && s.allMedia) return set({ dayFilter: null, selectionMode: false, selected: [] })
  if (s.allMedia && s.crumbs.length === 1) return
  nav({ crumbs: s.crumbs.slice(0, 1), allMedia: true, map: false, mapPlaceIds: null })
}

export function openMap() {
  nav({ crumbs: get().crumbs.slice(0, 1), allMedia: false, map: true, mapPlaceIds: null })
}

export function openMapPlace(ids: string[]) {
  if (!ids.length) return
  clearSelection()
  set({ mapPlaceIds: ids, mediaType: 'All' })
}

export function closeMapPlace() {
  clearSelection()
  set({ mapPlaceIds: null })
}

/** 일정 탭 "그날의 사진 모두 보기": 전체 미디어를 그날 것만. */
export function openDay(day: string) {
  nav({ crumbs: get().crumbs.slice(0, 1), allMedia: true, map: false, mapPlaceIds: null, dayFilter: day, selectedUploader: null, mediaType: 'All' })
}

export function closeDay() {
  nav({ dayFilter: null, allMedia: false, map: false, crumbs: get().crumbs.slice(0, 1) })
}

/** 뒤로: 위치 그리드 → 지도, 전체 미디어 · 지도 → 홈, 폴더 → 상위 폴더. */
export function navigateUp() {
  const s = get()
  if (s.map && s.mapPlaceIds) return closeMapPlace()
  if (s.allMedia || s.map) return nav({ allMedia: false, map: false, dayFilter: null, crumbs: s.crumbs.slice(0, 1) })
  if (s.crumbs.length <= 1) return
  nav({ crumbs: s.crumbs.slice(0, -1) })
}

export function setUploader(key: string | null) {
  set((s) => ({ selectedUploader: s.selectedUploader === key ? null : key }))
}

export function setMediaType(type: MediaType) {
  set({ mediaType: type })
}

export function setPrefs(patch: Partial<Prefs>) {
  const reload = patch.mediaOrder && patch.mediaOrder !== get().prefs.mediaOrder
  const prefs = { ...get().prefs, ...patch }
  prefs.gridColumns = Math.min(4, Math.max(2, prefs.gridColumns))
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))
  set({ prefs })
  if (reload) loadCurrent(true)
}

// endregion

// region 선택

/** Shift+클릭 범위 선택의 기준(마지막으로 하나 고른 사진). */
let anchorId: string | null = null

export function longPressMedia(m: Media) {
  anchorId = m.id
  set((s) => ({ selectionMode: true, selected: s.selected.includes(m.id) ? s.selected : [...s.selected, m.id], folderSelectionMode: false, selectedFolders: [] }))
}

export function toggleMedia(m: Media) {
  anchorId = m.id
  set((s) => {
    const next = s.selected.includes(m.id) ? s.selected.filter((x) => x !== m.id) : [...s.selected, m.id]
    return { selected: next, selectionMode: next.length > 0 }
  })
}

export function toggleSelectionMode() {
  set((s) => (s.selectionMode ? { selectionMode: false, selected: [] } : { selectionMode: true, folderSelectionMode: false, selectedFolders: [] }))
}

export function selectGroupOf(items: Media[]) {
  set((s) => {
    const ids = items.map((m) => m.id)
    const all = ids.every((id) => s.selected.includes(id))
    const next = all ? s.selected.filter((x) => !ids.includes(x)) : [...new Set([...s.selected, ...ids])]
    return { selected: next, selectionMode: next.length > 0 }
  })
}

export function selectAll() {
  const s = get()
  const v = view(s)
  if (s.folderSelectionMode) {
    const all = v.folders.map((f) => f.id)
    set({ selectedFolders: all.every((id) => s.selectedFolders.includes(id)) ? [] : all })
  } else {
    const all = v.media.map((m) => m.id)
    set({ selected: all.every((id) => s.selected.includes(id)) ? [] : all })
  }
}

export function longPressFolder(f: Folder) {
  set((s) => ({ folderSelectionMode: true, selectedFolders: s.selectedFolders.includes(f.id) ? s.selectedFolders : [...s.selectedFolders, f.id], selectionMode: false, selected: [] }))
  loadCapabilities(f.id)
}

/**
 * Shift+클릭: 기준 사진부터 [m] 까지([list] 순서) 모두 고른 것에 더합니다. 기준이 없으면 [m] 하나만 고릅니다.
 */
export function selectRange(m: Media, list: Media[]) {
  const a = anchorId ? list.findIndex((x) => x.id === anchorId) : -1
  const b = list.findIndex((x) => x.id === m.id)
  if (a < 0 || b < 0) return get().selectionMode ? toggleMedia(m) : longPressMedia(m)
  const ids = list.slice(Math.min(a, b), Math.max(a, b) + 1).map((x) => x.id)
  set((s) => ({ selectionMode: true, selected: [...new Set([...s.selected, ...ids])], folderSelectionMode: false, selectedFolders: [] }))
}

/** Ctrl+A: 폴더를 고르는 중이면 폴더 전부, 아니면 지금 보이는 사진 전부(없으면 폴더 전부)를 고릅니다. */
export function selectEverything() {
  const s = get()
  const v = view(s)
  if ((s.folderSelectionMode || !v.media.length) && v.folders.length) {
    set({ folderSelectionMode: true, selectedFolders: v.folders.map((f) => f.id), selectionMode: false, selected: [] })
  } else if (v.media.length) {
    set({ selectionMode: true, selected: v.media.map((m) => m.id), folderSelectionMode: false, selectedFolders: [] })
  }
}

/** Ctrl+클릭: 폴더를 하나씩 더하거나 뺍니다(고르는 중이 아니면 고르기 시작). */
export function toggleFolderSelection(f: Folder) {
  if (get().folderSelectionMode) toggleFolder(f.id)
  else longPressFolder(f)
}

function toggleFolder(id: string) {
  set((s) => ({ selectedFolders: s.selectedFolders.includes(id) ? s.selectedFolders.filter((x) => x !== id) : [...s.selectedFolders, id] }))
}

export function clearSelection() {
  anchorId = null
  set({ selectionMode: false, selected: [], folderSelectionMode: false, selectedFolders: [] })
}

export function loadCapabilities(id: string) {
  if (get().capabilities[id]) return
  drive.capabilitiesOf(id).then((c) => set((s) => ({ capabilities: { ...s.capabilities, [id]: c } })), () => undefined)
}

// endregion

// region 작업(삭제 · 이름 · 새 폴더 · 이동 · 복사 · 저장 · 올리기)

let transferAbort: AbortController | null = null

function showError(e: unknown) {
  toast(drive.driveErrorMessage(e))
}

async function op(run: () => Promise<void>, done: () => void) {
  try {
    await run()
    clearSelection()
    done()
  } catch (e) {
    showError(e)
  }
  refreshAfterChange(false)
}

export async function deleteMedia(items: Media[], after?: () => void) {
  if (!items.length) return
  await op(async () => { for (const m of items) await drive.deleteFile(m.id) }, () => {
    set((s) => ({ spaceMedia: s.spaceMedia.filter((m) => !items.some((x) => x.id === m.id)) }))
    after?.()
    toast(t('gallery_view_model_005', t('gallery_view_model_004', items.length)))
  })
}

export async function deleteFolders(folders: Folder[]) {
  if (!folders.length) return
  const label = folders.length === 1 ? `'${folders[0].name}'` : t('gallery_view_model_009', folders.length)
  await op(async () => { for (const f of folders) await drive.deleteFile(f.id) }, () => toast(t('gallery_view_model_005', label)))
}

export function extensionOf(name: string) {
  const i = name.lastIndexOf('.')
  return i > 0 ? name.slice(i) : ''
}

export function baseNameOf(name: string) {
  const ext = extensionOf(name)
  return ext ? name.slice(0, -ext.length) : name
}

export async function renameMedia(m: Media, base: string) {
  const b = base.trim()
  if (!b) return toast(t('gallery_view_model_011'))
  const name = b + extensionOf(m.name)
  if (name === m.name) return
  await op(() => drive.renameFile(m.id, name), () => {
    set((s) => ({ spaceMedia: s.spaceMedia.map((x) => (x.id === m.id ? { ...x, name } : x)) }))
    toast(t('gallery_view_model_012', name))
  })
}

export async function renameFolder(f: Folder, raw: string) {
  const name = raw.trim()
  if (!name) return toast(t('gallery_view_model_013'))
  if (name === f.name) return clearSelection()
  await op(() => drive.renameFile(f.id, name), () => {
    set((s) => ({ crumbs: s.crumbs.map((c) => (c.id === f.id ? { ...c, name } : c)) }))
    toast(t('gallery_view_model_015', name))
  })
}

export async function createFolder(parent: FolderRef, parentName: string, raw: string): Promise<Folder | null> {
  const name = raw.trim().replace(/[\\/:*?"<>|]/g, '_') || t('gallery_view_model_016')
  try {
    const f = await drive.createFolder(parent, name)
    toast(t('gallery_view_model_018', parentName, name))
    refreshAfterChange(false)
    return f
  } catch (e) {
    showError(e)
    return null
  }
}

/**
 * 여러 항목을 하나씩 처리하며 진행 카드(로딩 막대)를 보여 줍니다. 취소하면 남은 항목은 건너뜁니다.
 * 처리한 항목을 돌려줍니다(중간에 실패하면 그 오류를 그대로 던지고, [onPartial] 로 그때까지 처리한 항목을 알려 줌).
 */
async function runTransfer<T>(kind: Transfer['kind'], targetName: string, items: T[], step: (x: T) => Promise<void>, onPartial?: (done: T[]) => void): Promise<{ done: T[]; cancelled: boolean }> {
  transferAbort = new AbortController()
  const signal = transferAbort.signal
  const done: T[] = []
  const show = () => set({ transfer: { kind, total: items.length, done: done.length, fraction: done.length / items.length, targetName, toDrive: true } })
  show()
  try {
    for (const x of items) {
      if (signal.aborted) break
      await step(x)
      done.push(x)
      show()
    }
    return { done, cancelled: signal.aborted }
  } catch (e) {
    onPartial?.(done)
    throw e
  } finally {
    set({ transfer: null })
  }
}

export async function moveMedia(items: Media[], target: FolderRef, targetName: string) {
  if (!items.length) return
  if (items.every((m) => m.parentId === target.id)) return toast(t('gallery_view_model_022'))
  const origins: Record<string, string | undefined> = Object.fromEntries(items.map((m) => [m.id, m.parentId]))
  const setParents = (ids: string[], parentOf: (id: string) => string | undefined) =>
    set((s) => ({ spaceMedia: s.spaceMedia.map((m) => (ids.includes(m.id) ? { ...m, parentId: parentOf(m.id) ?? m.parentId } : m)) }))
  const undo = (moved: Media[]) => async () => {
    try {
      const back = moved.filter((m) => origins[m.id])
      await runTransfer('Move', t('web_move_back'), back, (m) => drive.moveFile(m.id, target.id, origins[m.id]!))
      setParents(back.map((m) => m.id), (id) => origins[id])
      toast(t('gallery_view_model_025'))
    } catch (e) {
      showError(e)
    }
    refreshAfterChange(false)
  }
  try {
    const { done, cancelled } = await runTransfer('Move', targetName, items, (m) => drive.moveFile(m.id, m.parentId, target.id), (partial) => {
      setParents(partial.map((m) => m.id), () => target.id)
    })
    clearSelection()
    setParents(done.map((m) => m.id), () => target.id)
    if (done.length) toast(cancelled ? t('web_move_stopped', done.length) : t('transfer_service_012', done.length, targetName), t('gallery_view_model_007'), undo(done))
    else toast(t('web_transfer_cancelled'))
  } catch (e) {
    showError(e)
  }
  refreshAfterChange(false)
}

export async function copyMedia(items: Media[], target: FolderRef, targetName: string) {
  if (!items.length) return
  try {
    const { done, cancelled } = await runTransfer('Copy', targetName, items, (m) => drive.copyFile(m.id, target.id))
    clearSelection()
    toast(cancelled ? (done.length ? t('web_copy_stopped', done.length) : t('web_transfer_cancelled')) : t('transfer_service_011', done.length, targetName))
  } catch (e) {
    showError(e)
  }
  refreshAfterChange(true)
}

export async function moveFolders(folders: Folder[], target: FolderRef, targetName: string) {
  if (!folders.length) return
  if (folders.some((f) => f.id === target.id)) return toast(t('gallery_view_model_027'))
  if (folders.every((f) => f.parentId === target.id)) return toast(t('gallery_view_model_022'))
  try {
    const { done, cancelled } = await runTransfer('Move', targetName, folders, (f) => drive.moveFile(f.id, f.parentId, target.id))
    clearSelection()
    toast(cancelled ? (done.length ? t('web_move_stopped', done.length) : t('web_transfer_cancelled')) : t('gallery_view_model_028', done.length, targetName))
  } catch (e) {
    showError(e)
  }
  refreshAfterChange(false)
}

export function cancelTransfer() {
  transferAbort?.abort()
}

/** 원본을 이 기기로 내려받습니다(브라우저 다운로드). */
/** 브라우저 다운로드로 파일 하나를 내려 줍니다. */
function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** zip 이름: 지금 보는 폴더(없으면 앨범) 이름 + 오늘 날짜. 1GB 넘게 나뉘면 _1 · _2 … */
function zipName(part: number, parts: number): string {
  const s = get()
  const base = (current(s)?.name ?? s.crumbs[0]?.name ?? t('app_name')).replace(/[\\/:*?"<>|]/g, '_').trim() || t('app_name')
  return `${base}_${today()}${parts > 1 ? `_${part + 1}` : ''}.zip`
}

/**
 * PC(웹 배치)에서 여러 개를 저장하면 파일마다 다운로드 창이 뜨지 않게 zip 하나로 묶습니다(1GB 마다 나눔).
 * 휴대폰은 사진 앱에서 바로 보이도록 지금처럼 하나씩 받습니다.
 */
async function saveAsZip(items: Media[]) {
  transferAbort = new AbortController()
  const signal = transferAbort.signal
  const parts = splitParts(items, (m) => m.sizeBytes ?? 0)
  const names = uniqueNames(items.map((m) => m.name))
  const nameOf = new Map(items.map((m, i) => [m, names[i]]))
  let done = 0
  const progress = (frac = 0) => set({ transfer: { kind: 'Save', total: items.length, done, fraction: (done + frac) / items.length, targetName: zipName(0, 1), toDrive: false } })
  progress()
  try {
    for (let p = 0; p < parts.length && !signal.aborted; p++) {
      const entries: ZipEntry[] = []
      for (const m of parts[p]) {
        if (signal.aborted) break
        const blob = await drive.downloadBlob(m.id, signal)
        entries.push(await zipEntry(nameOf.get(m)!, blob, new Date(m.createdTime ?? Date.now())))
        done++
        progress()
      }
      if (signal.aborted) break
      downloadBlob(buildZip(entries), zipName(p, parts.length))
    }
    toast(signal.aborted ? (done > 0 ? t('transfer_service_013', done) : t('transfer_service_014')) : t('web_saved_zip', zipName(0, 1), done))
  } catch (e) {
    if (!signal.aborted) showError(e)
    else toast(done > 0 ? t('transfer_service_013', done) : t('transfer_service_014'))
  } finally {
    set({ transfer: null })
  }
}

export async function saveToDevice(items: Media[]) {
  if (!items.length) return
  clearSelection()
  if (items.length > 1 && isWide()) return saveAsZip(items)
  transferAbort = new AbortController()
  const signal = transferAbort.signal
  let done = 0
  set({ transfer: { kind: 'Save', total: items.length, done: 0, fraction: 0, targetName: t('web_downloads'), toDrive: false } })
  try {
    for (const m of items) {
      if (signal.aborted) break
      downloadBlob(await drive.downloadBlob(m.id, signal), m.name)
      done++
      set({ transfer: { kind: 'Save', total: items.length, done, fraction: done / items.length, targetName: t('web_downloads'), toDrive: false } })
    }
    toast(signal.aborted ? (done > 0 ? t('transfer_service_013', done) : t('transfer_service_014')) : t('web_saved_downloads', done))
  } catch (e) {
    if (!signal.aborted) showError(e)
    else toast(done > 0 ? t('transfer_service_013', done) : t('transfer_service_014'))
  } finally {
    set({ transfer: null })
  }
}

/** 다른 앱으로 보내기(휴대폰 공유 창). 지원하지 않는 브라우저면 링크 공유로 안내합니다. */
export async function shareFiles(items: Media[]): Promise<boolean> {
  if (!items.length) return false
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  if (!nav.share) return false
  toast(t('gallery_view_model_030'))
  try {
    const files = await Promise.all(items.map(async (m) => new File([await drive.downloadBlob(m.id)], m.name, { type: m.mimeType })))
    if (nav.canShare && !nav.canShare({ files })) return false
    await nav.share({ files })
    return true
  } catch (e) {
    const name = (e as DOMException).name
    // 큰 파일을 받는 사이 누른 동작이 만료되면 브라우저가 공유 창을 막습니다 → 사람에게 공유 창으로 안내
    if (name === 'NotAllowedError' || name === 'TypeError') return false
    if (name !== 'AbortError') showError(e)
    return true
  }
}

/** 파일 올리기(사진 추가 시트에서 고른 파일). */
const EXT_TYPES: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif',
  bmp: 'image/bmp', tif: 'image/tiff', tiff: 'image/tiff', dng: 'image/x-adobe-dng', avif: 'image/avif',
  mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/x-m4v', webm: 'video/webm', '3gp': 'video/3gpp', avi: 'video/x-msvideo', mkv: 'video/x-matroska',
}

/** 사진 · 동영상이면 형식이 붙은 파일, 아니면 null(브라우저가 형식을 모르면 확장자로 판단, 예: PC 의 HEIC). */
function withMediaType(f: File): File | null {
  if (f.type.startsWith('image/') || f.type.startsWith('video/')) return f
  const type = EXT_TYPES[f.name.split('.').pop()?.toLowerCase() ?? '']
  return type ? new File([f], f.name, { type, lastModified: f.lastModified }) : null
}

/** 올릴 수 있는 사진 · 동영상 파일인지(끌어다 놓은 파일 거르기). */
export const isMediaFile = (f: File) => withMediaType(f) !== null

export async function uploadFiles(files: File[], target: FolderRef, targetName: string) {
  const list = files.map(withMediaType).filter((f): f is File => !!f)
  if (list.length < files.length) toast(t('web_upload_skipped', files.length - list.length))
  if (!list.length) return
  transferAbort = new AbortController()
  const signal = transferAbort.signal
  const total = list.length
  const totalBytes = list.reduce((s, f) => s + f.size, 0) || 1
  let doneBytes = 0
  let done = 0
  set({ transfer: { kind: 'Add', total, done: 0, fraction: 0, targetName, toDrive: true } })
  try {
    for (const f of list) {
      if (signal.aborted) break
      await drive.uploadFile(f, f.name, target, (frac) => {
        set({ transfer: { kind: 'Add', total, done, fraction: (doneBytes + f.size * frac) / totalBytes, targetName, toDrive: true } })
      }, signal)
      doneBytes += f.size
      done++
    }
    if (!signal.aborted) toast(t('gallery_view_model_044', targetName, done))
    else toast(done > 0 ? t('transfer_service_013', done) : t('transfer_service_014'))
  } catch (e) {
    if (signal.aborted) toast(done > 0 ? t('transfer_service_013', done) : t('transfer_service_014'))
    else showError(e)
  } finally {
    set({ transfer: null })
    refreshAfterChange(true)
  }
}

/** 댓글 단 사진 중 앨범 목록에 없는 것을 Drive 에서 받아 둡니다. */
export async function resolveMedia(ids: string[]) {
  const missing = ids.filter((id) => !mediaById(id))
  if (!missing.length) return
  const found = await drive.mediaByIds(missing)
  set((s) => ({ extraMedia: { ...s.extraMedia, ...Object.fromEntries(found.map((m) => [m.id, m])) } }))
}

// endregion

// 고른 그룹 · 그룹 앨범이 바뀌면 앨범을 다시 엽니다.
let lastAlbum: string | undefined
useGroups.subscribe((s) => {
  const id = (s.groups.find((g) => g.id === s.selectedId) ?? s.groups[0])?.album?.id
  if (id !== lastAlbum) {
    lastAlbum = id
    syncAlbum()
  }
})
