import { useEffect, useMemo, useRef, useState } from 'react'
import { C, body, jua } from '../theme'
import { Icon } from '../icons'
import { t } from '../strings'
import { useAuth } from '../lib/auth'
import { DriveException, driveErrorMessage, accountInfo, type Folder, type FolderRef, type Media } from '../lib/drive'
import { useBack } from '../lib/back'
import { BlossomLoader, ConfirmDialog, toast } from '../components/pm'
import { GroupBar, GroupEmptyState, GroupNoticeCard, openGroupEditor, useGroupUi } from '../components/GroupBar'
import {
  AddFab, AlbumHeader, AlbumShortcutTiles, DateHeader, EmptyState, ErrorBlock, FolderAlbumCard, FolderSectionHeader, FolderSummaryCard, HighlightsRow,
  LoadMoreFooter, LoadingBlock, MediaSectionHeader, MemoriesRow, MediaTile, MediaTypeChips, NoCardsBox, SelectionBottomBar, SelectionTopBar, SmallPill,
  SortMenu, SpacePathRow, SpaceSectionTitle, TransferCard, dateGroups, gridColumnsFor, isNew, uploaderName, useNavHeight, wideMediaGap,
} from '../components/gallery'
import { CONTENT_MAX, useWide } from '../lib/layout'
import { memoriesOn } from '../lib/memories'
import { today as todayKey } from '../lib/dates'
import {
  AddPhotosSheet, LocationPickerSheet, NewFolderSheet, RenameFolderDialog, RenameMediaDialog, ShareWithPersonDialog,
} from '../components/gallerySheets'
import * as A from '../store/album'
import { isOwner, loadFeed, loadMarks, nameOf, others, useGroups, useSelectedGroup } from '../store/groups'
import { uploadProfilePhoto } from '../store/groupActions'
import { MediaViewer, type ViewerAction } from './MediaViewer'
import { CommentFeedScreen } from './SubScreens'
import { MapAlbum, resetMapCamera } from './MapAlbum'

type LocPurpose = 'Add' | 'NewFolder' | 'MoveMedia' | 'CopyMedia' | 'MoveFolders'
type ViewerSource = 'grid' | 'highlights' | 'comments'

const nextColumns = (c: number) => (c >= 4 ? 2 : c + 1)

/** 사진 그리드를 한 번에 그리는 장 수(끝에 가까워지면 이만큼 더). */
const RENDER_STEP = 150

/** 앨범 머리 사진 수(예: 사진 1,234장 · 동영상 56개). 세는 중이면 null. */
function albumStats(photos: number, videos: number, capped: boolean, loading: boolean): string | null {
  if (photos + videos === 0 && loading) return null
  const p = photos.toLocaleString('ko-KR')
  const v = videos.toLocaleString('ko-KR')
  if (videos === 0) return capped ? t('album_header_photos_more', p) : t('album_header_photos', p)
  return capped ? t('album_header_counts_more', p, v) : t('album_header_counts', p, v)
}

function placeDateRange(media: Media[]): string | null {
  const times = media.map((m) => m.createdTime).filter((x): x is number => x !== undefined)
  if (!times.length) return null
  const f = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.` }
  const a = f(Math.min(...times))
  const b = f(Math.max(...times))
  return a === b ? a : `${a} ~ ${b}`
}

function dayLong(key: string) {
  const d = new Date(`${key}T00:00:00`)
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 (${'일월화수목금토'[d.getDay()]})`
}

function dayShort(key: string) {
  const d = new Date(`${key}T00:00:00`)
  return `${d.getMonth() + 1}월 ${d.getDate()}일`
}

/** 하단 "앨범" 탭(고른 그룹의 앨범). [onBackToSchedule] 은 일정 탭에서 날짜별 보기를 열었을 때 뒤로 가기. */
export function AlbumTab({ active, dayFromSchedule, onBackToSchedule }: { active: boolean; dayFromSchedule: boolean; onBackToSchedule: () => void }) {
  const s = A.useAlbum()
  const group = useSelectedGroup()
  const groupsLoaded = useGroups((g) => g.loaded)
  const marks = useGroups((g) => g.marks)
  const feed = useGroups((g) => g.feed)
  const me = useAuth((a) => a.email)
  const v = A.view(s)
  const home = A.isSpaceHome(s)
  const detail = A.isFolderDetail(s)
  const anySel = A.anySelection(s)
  // 앨범이 보이는지 확인하는 동안에도(null) 기억해 둔 첫 화면 · 불러오는 중을 바로 보여 줍니다. 안 보이면(false) 안내 카드.
  const albumReady = !!group?.album && s.albumVisible !== false
  const scrollRef = useRef<HTMLDivElement>(null)

  const [sortOpen, setSortOpen] = useState(false)
  const [fabOpen, setFabOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [folderOpen, setFolderOpen] = useState(false)
  const [addTarget, setAddTarget] = useState<{ ref: FolderRef; name: string } | null>(null)
  const [folderTarget, setFolderTarget] = useState<{ ref: FolderRef; name: string } | null>(null)
  const [loc, setLoc] = useState<{ purpose: LocPurpose; media: Media[]; folders: Folder[] } | null>(null)
  const [viewer, setViewer] = useState<{ id: string; source: ViewerSource } | null>(null)
  const [feedOpen, setFeedOpen] = useState(false)
  const [confirmMedia, setConfirmMedia] = useState<Media[] | null>(null)
  const [confirmFolders, setConfirmFolders] = useState<Folder[] | null>(null)
  const [renameMedia, setRenameMedia] = useState<Media | null>(null)
  const [renameFolder, setRenameFolder] = useState<Folder | null>(null)
  const [shareItems, setShareItems] = useState<{ id: string; name: string }[] | null>(null)
  const [freeBytes, setFreeBytes] = useState<number | null>(null)
  const [pull, setPull] = useState(0)
  const [dropped, setDropped] = useState<{ files: File[]; key: number } | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const dragDepth = useRef(0)

  // 앨범 탭으로 올 때마다 하트 · 댓글 표시와 댓글 모아보기 미리보기를 새로 받습니다.
  useEffect(() => {
    if (!active) return
    loadMarks()
    if (group?.album) loadFeed()
  }, [active, group?.id, group?.album?.id])
  useEffect(() => { if (feed) A.resolveMedia([...new Set(feed.map((f) => f.fileId))]) }, [feed])

  // 뒤로 가기: 선택 해제 → 날짜별 보기 닫기 → 상위 폴더
  useBack(active && anySel, A.clearSelection)
  useBack(active && !anySel && A.canNavigateUp(s), () => {
    if (s.dayFilter && dayFromSchedule) {
      A.closeDay()
      onBackToSchedule()
    } else if (s.dayFilter) A.closeDay()
    else A.navigateUp()
  })
  useBack(fabOpen, () => setFabOpen(false))
  useBack(sortOpen, () => setSortOpen(false))

  // 사진이 많으면(전체 보기 등 수천 장) 처음 RENDER_STEP 장만 그리고, 끝에 가까워지면 더 그립니다.
  // 그린 것을 다 보면 다음 페이지를 Drive 에서 받습니다. 보는 곳(폴더 · 전체 · 날짜 · 필터)이 바뀌면 처음부터.
  const viewKey = [s.crumbs.map((c) => c.id).join('/'), s.allMedia, s.map, s.mapPlaceIds?.length, s.dayFilter, s.mediaType, s.selectedUploader].join('|')
  const [limit, setLimit] = useState(RENDER_STEP)
  useEffect(() => setLimit(RENDER_STEP), [viewKey])
  const moreToDraw = v.media.length > limit
  const sentinel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = sentinel.current
    if (!el || (!v.canLoadMore && !moreToDraw)) return
    const io = new IntersectionObserver((e) => {
      if (!e[0].isIntersecting) return
      if (moreToDraw) setLimit((n) => n + RENDER_STEP)
      else A.loadMore()
    }, { root: scrollRef.current, rootMargin: '800px' })
    io.observe(el)
    return () => io.disconnect()
  }, [v.canLoadMore, moreToDraw, v.media.length, limit, viewKey])

  const root = s.crumbs[0]
  const cur = A.current(s)
  const rootTarget = () => (cur ? { ref: { id: cur.id, driveId: cur.driveId }, name: cur.name } : root ? { ref: { id: root.id, driveId: root.driveId }, name: root.name } : null)
  const crumbsPath = (name: string) => [...s.crumbs.map((c) => c.name), name].join(' / ')

  const openAdd = (files?: File[]) => {
    if (files?.length) setDropped({ files, key: Date.now() })
    setFabOpen(false)
    setAddTarget(rootTarget())
    accountInfo().then((i) => setFreeBytes(i.limitBytes !== undefined && i.usageBytes !== undefined ? i.limitBytes - i.usageBytes : null), () => setFreeBytes(null))
    setAddOpen(true)
  }
  const openFolderSheet = () => {
    setFabOpen(false)
    setFolderTarget(rootTarget())
    setFolderOpen(true)
  }
  const openLocation = (purpose: LocPurpose, media: Media[] = [], folders: Folder[] = []) => setLoc({ purpose, media, folders })
  const pickLocation = (ref: FolderRef, name: string) => {
    const l = loc
    setLoc(null)
    if (!l) return
    if (l.purpose === 'Add') setAddTarget({ ref, name })
    else if (l.purpose === 'NewFolder') setFolderTarget({ ref, name })
    else if (l.purpose === 'MoveMedia') A.moveMedia(l.media, ref, name)
    else if (l.purpose === 'CopyMedia') A.copyMedia(l.media, ref, name)
    else A.moveFolders(l.folders, ref, name)
  }

  const commentMedia = useMemo(() => [...new Set((feed ?? []).map((f) => f.fileId))].map((id) => A.mediaById(id, s)).filter((m): m is Media => !!m), [feed, s.spaceMedia, s.extraMedia])
  const viewerItems = viewer?.source === 'comments' ? commentMedia : viewer?.source === 'highlights' ? v.highlights : v.media

  const share = async (items: Media[]) => {
    if (!(await A.shareFiles(items))) setShareItems(items.map((m) => ({ id: m.id, name: m.name })))
  }
  const onViewerAction = (a: ViewerAction, m: Media) => {
    if (a === 'Save') A.saveToDevice([m])
    else if (a === 'Share') share([m])
    else if (a === 'ShareWithPerson') setShareItems([{ id: m.id, name: m.name }])
    else if (a === 'SetProfile') uploadProfilePhoto(m)
    else if (a === 'Move') openLocation('MoveMedia', [m])
    else if (a === 'Copy') openLocation('CopyMedia', [m])
    else if (a === 'Rename') setRenameMedia(m)
    else setConfirmMedia([m])
  }

  // 당겨서 새로 고침 · 두 손가락으로 열 수 바꾸기
  const touch = useRef<{ y: number; d?: number; applied?: boolean } | null>(null)
  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const [a, b] = [e.touches[0], e.touches[1]]
      touch.current = { y: 0, d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) }
    } else if (scrollRef.current?.scrollTop === 0) touch.current = { y: e.touches[0].clientY }
    else touch.current = null
  }
  const onTouchMove = (e: React.TouchEvent) => {
    const tc = touch.current
    if (!tc) return
    if (tc.d && e.touches.length === 2) {
      const [a, b] = [e.touches[0], e.touches[1]]
      const r = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / tc.d
      if (!tc.applied && (r > 1.25 || r < 0.8)) {
        tc.applied = true
        A.setPrefs({ gridColumns: s.prefs.gridColumns + (r > 1.25 ? -1 : 1) })
        navigator.vibrate?.(10)
      }
    } else if (!tc.d) {
      setPull(Math.max(0, Math.min(110, (e.touches[0].clientY - tc.y) * 0.5)))
    }
  }
  const onTouchEnd = () => {
    if (pull > 60) A.refresh()
    setPull(0)
    touch.current = null
  }
  const onWheel = (e: React.WheelEvent) => {
    if (!e.ctrlKey) return
    A.setPrefs({ gridColumns: s.prefs.gridColumns + (e.deltaY < 0 ? -1 : 1) })
  }

  // 파일 끌어다 놓기(PC): 탐색기에서 사진 · 동영상을 끌어 오면 지금 보는 폴더에 올리는 창을 엽니다.
  // 사진 추가 창이 열려 있으면(창 위에 놓아도 여기로 올라옴) 그 창에 더합니다.
  const canDrop = albumReady && !s.map && !anySel && !viewer && !feedOpen && !loc && !folderOpen
  const hasFiles = (e: React.DragEvent) => [...e.dataTransfer.types].includes('Files')
  const dropHandlers = {
    onDragEnter: (e: React.DragEvent) => {
      if (!canDrop || !hasFiles(e)) return
      e.preventDefault()
      dragDepth.current++
      if (!addOpen) setDragOver(true)
    },
    onDragOver: (e: React.DragEvent) => {
      if (!canDrop || !hasFiles(e)) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
    },
    onDragLeave: () => {
      dragDepth.current = Math.max(0, dragDepth.current - 1)
      if (dragDepth.current === 0) setDragOver(false)
    },
    onDrop: (e: React.DragEvent) => {
      dragDepth.current = 0
      setDragOver(false)
      if (!canDrop || !hasFiles(e)) return
      e.preventDefault()
      const all = [...e.dataTransfer.files]
      const files = all.filter(A.isMediaFile)
      if (!files.length) return toast(t('web_drop_none'))
      if (files.length < all.length) toast(t('web_upload_skipped', all.length - files.length))
      if (addOpen) setDropped({ files, key: Date.now() })
      else openAdd(files)
    },
  }

  const showFab = !anySel && !v.loading && !s.map && albumReady
  const wide = useWide()
  const navH = useNavHeight()
  const overlayBottom = wide ? (anySel ? 112 : 108) : anySel ? navH + 100 : navH + 92
  // cols: 설정의 열 수(타일 모양 기준), drawCols: 실제로 그리는 열 수(웹 배치는 두 배)
  const cols = s.prefs.gridColumns
  const drawCols = gridColumnsFor(cols, wide)
  const folderCols = Math.min(cols, 3)
  const folderGap = wide ? 20 : folderCols === 2 ? 12 : 10
  const mediaGap = wide ? wideMediaGap(cols) : cols <= 2 ? 8 : cols === 3 ? 4 : 2
  // 웹 배치: 아주 넓은 화면에서도 본문이 너무 퍼지지 않게 가운데 정렬
  const wrap: React.CSSProperties | undefined = wide ? { maxWidth: CONTENT_MAX, margin: '0 auto', padding: '10px 24px 0' } : undefined

  // 공간 홈 머리에 보여 줄 멤버(나 → 넣은 순서)
  const headerMembers = group ? [...group.members].sort((a, b) => (a.email === me ? -1 : b.email === me ? 1 : 0)).map((m) => ({ email: m.email, name: m.displayName })) : []
  const sum = A.mapSummary(s)
  // 그때 오늘: 지난해 같은 날 찍은 사진(앨범 전체에서)
  const memories = useMemo(() => memoriesOn(s.spaceMedia, todayKey()), [s.spaceMedia])
  const spacePhotos = s.spaceMedia.filter((m) => !m.isVideo).length
  const spaceVideos = s.spaceMedia.length - spacePhotos

  const content = () => {
    if (v.loading) return <LoadingBlock text={t('gallery_screen_044')} />
    if (v.error && !v.folders.length && !v.media.length) {
      const msg = v.error instanceof DriveException ? driveErrorMessage(v.error) : driveErrorMessage(v.error)
      return <ErrorBlock message={msg} onRetry={() => A.loadCurrent(true)} />
    }
    const empty = !v.folders.length && !v.media.length && !v.canLoadMore
    if (empty && home) return <NoCardsBox text={t('gallery_screen_059')} />
    if (empty) {
      const up = A.canNavigateUp(s)
      return (
        <EmptyState
          title={t('gallery_screen_051')}
          text={t('gallery_screen_052')}
          cta={!s.allMedia && !s.map ? t('gallery_screen_054') : up ? t('gallery_screen_055') : null}
          onCta={() => (!s.allMedia && !s.map ? openAdd() : A.navigateUp())}
        />
      )
    }
    // 날짜 묶음 · 개수 · 묶음 전체 선택은 전체 사진으로, 그리기는 앞에서부터 limit 장까지만
    const groups: [string, Media[], Media[]][] = []
    let left = limit
    for (const [label, items] of dateGroups(v.media)) {
      if (left <= 0) break
      groups.push([label, items, items.slice(0, left)])
      left -= items.length
    }
    return (
      <>
        {!s.allMedia && !s.map && (v.folders.length > 0 || home) && (
          home ? (
            <SpaceSectionTitle
              title={t('space_folders_title')}
              trailing={<SmallPill text={s.prefs.folderSort === 'Name' ? t('space_sort_name') : s.prefs.folderSort === 'Recent' ? t('space_sort_newest') : t('space_sort_count')} onClick={() => setSortOpen(true)} icon="Sort" />}
            />
          ) : (
            <FolderSectionHeader
              count={v.folders.length}
              sortLabel={s.prefs.folderSort === 'Name' ? t('gallery_screen_056') : s.prefs.folderSort === 'Recent' ? t('gallery_screen_057') : t('gallery_screen_058')}
              onSort={() => setSortOpen(true)}
            />
          )
        )}
        {home && !v.folders.length && <NoCardsBox text={t('gallery_screen_059')} />}
        {v.folders.length > 0 && (
          <div
            style={{
              display: 'grid', gridTemplateColumns: wide ? 'repeat(auto-fill, minmax(190px, 1fr))' : `repeat(${folderCols}, minmax(0, 1fr))`,
              columnGap: folderGap, rowGap: folderGap + 6, padding: '0 16px',
            }}
          >
            {v.folders.map((f, i) => (
              <FolderAlbumCard
                key={f.id}
                folder={f}
                preview={s.previews[f.id]}
                tintIndex={i % 3}
                selectionMode={s.folderSelectionMode}
                selected={s.selectedFolders.includes(f.id)}
                showBadge
                compact={!wide && folderCols === 3}
                onClick={(e) => (e.ctrlKey || e.metaKey || e.shiftKey ? A.toggleFolderSelection(f) : A.openFolder(f))}
                onLongPress={() => A.longPressFolder(f)}
              />
            ))}
          </div>
        )}
        {v.media.length > 0 && (
          <>
            <MediaSectionHeader
              title={v.media.some((m) => m.isVideo) ? t('gallery_screen_060') : t('gallery_screen_061')}
              count={v.media.length}
              orderLabel={s.prefs.mediaOrder === 'OldestFirst' ? t('gallery_screen_062') : t('gallery_screen_063')}
              selectLabel={s.selectionMode ? t('gallery_screen_064') : t('gallery_screen_065')}
              columnsLabel={t('gallery_sheets_024', gridColumnsFor(nextColumns(cols), wide))}
              onOrder={() => setSortOpen(true)}
              onSelect={A.toggleSelectionMode}
              onColumns={() => A.setPrefs({ gridColumns: nextColumns(cols) })}
            />
            {groups.map(([label, items, drawn], gi) => (
              <div key={label + gi}>
                <DateHeader
                  label={label}
                  count={items.length}
                  selectionMode={s.selectionMode}
                  allSelected={items.every((m) => s.selected.includes(m.id))}
                  onSelectGroup={() => A.selectGroupOf(items)}
                  top={gi === 0 ? 0 : 18}
                />
                <div style={{ display: 'grid', gridTemplateColumns: `repeat(${drawCols}, minmax(0, 1fr))`, gap: mediaGap, padding: '0 16px', marginBottom: mediaGap }}>
                  {drawn.map((m) => (
                    <MediaTile
                      key={m.id}
                      media={m}
                      columns={cols}
                      mark={marks[m.id]}
                      selectionMode={s.selectionMode}
                      selected={s.selected.includes(m.id)}
                      onClick={(e) => {
                        // PC: Shift+클릭 범위 선택, Ctrl(⌘)+클릭 하나씩 더하기. 그 밖에는 고르는 중이면 고르기, 아니면 크게 보기.
                        if (e.shiftKey) A.selectRange(m, v.media)
                        else if (e.ctrlKey || e.metaKey) (s.selectionMode ? A.toggleMedia(m) : A.longPressMedia(m))
                        else if (s.selectionMode) A.toggleMedia(m)
                        else setViewer({ id: m.id, source: 'grid' })
                      }}
                      onLongPress={() => A.longPressMedia(m)}
                    />
                  ))}
                </div>
              </div>
            ))}
          </>
        )}
        {(v.loadingMore || v.canLoadMore || moreToDraw) && <div ref={sentinel}><LoadMoreFooter /></div>}
      </>
    )
  }

  const selCount = s.folderSelectionMode ? s.selectedFolders.length : s.selected.length
  const allSelected = s.folderSelectionMode ? v.folders.length > 0 && s.selectedFolders.length === v.folders.length : v.media.length > 0 && s.selected.length === v.media.length
  const selMedia = v.media.filter((m) => s.selected.includes(m.id))
  const selFolders = v.folders.filter((f) => s.selectedFolders.includes(f.id))
  const caps = selFolders.length === 1 ? s.capabilities[selFolders[0].id] : undefined

  // 키보드(PC): Ctrl+A 전체 고르기, Delete · Backspace 고른 것 지우기(확인 창). 글 입력 중이거나 다른 창이 떠 있으면 무시합니다.
  const groupUi = useGroupUi()
  const keysBlocked = !active || !!viewer || addOpen || folderOpen || !!loc || feedOpen || sortOpen || !!confirmMedia || !!confirmFolders
    || !!renameMedia || !!renameFolder || !!shareItems || groupUi.picker || !!groupUi.editor || !albumReady || s.map
  useEffect(() => {
    if (keysBlocked) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]')) return
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === 'KeyA') {
        if (!v.media.length && !v.folders.length) return
        e.preventDefault()
        A.selectEverything()
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (selMedia.length) { e.preventDefault(); setConfirmMedia(selMedia) }
        else if (selFolders.length && caps?.canTrash !== false) { e.preventDefault(); setConfirmFolders(selFolders) }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div {...dropHandlers} style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', background: C.Cream, paddingTop: 'var(--safe-t)' }}>
      {anySel && (
        <SelectionTopBar
          text={selCount === 0 ? t('gallery_screen_007') : s.folderSelectionMode ? t('gallery_screen_008', selCount) : t('gallery_screen_009', selCount)}
          allSelected={allSelected}
          onClose={A.clearSelection}
          onSelectAll={A.selectAll}
        />
      )}
      {!anySel && (home || !albumReady) && <GroupBar />}

      {!albumReady ? (
        <div className="scroll" style={{ flex: 1, ...(wide ? { padding: '48px 24px 0' } : null) }}>
          <div style={wide ? { maxWidth: 560, margin: '0 auto' } : undefined}>
          {!group ? (
            <GroupEmptyState />
          ) : !group.album ? (
            <GroupNoticeCard
              title={t('group_no_album_title')}
              desc={isOwner(group, me) ? t('group_no_album_desc_owner') : t('group_no_album_desc_member')}
              action={isOwner(group, me) ? t('group_edit_action') : undefined}
              onAction={() => openGroupEditor(group)}
            />
          ) : s.albumVisible === null || !groupsLoaded ? (
            <div style={{ padding: 60, display: 'flex', justifyContent: 'center' }}><BlossomLoader /></div>
          ) : (
            <GroupNoticeCard
              title={t('group_album_missing_title')}
              desc={t('group_album_missing_desc', group.album.name)}
              action={t('empty_space_refresh')}
              onAction={A.recheckAlbum}
            />
          )}
          </div>
        </div>
      ) : s.map && !s.mapPlaceIds ? (
        <>
          <SpacePathRow labels={[root?.name ?? '', t('nav_map')]} crumbCount={1} onClick={() => A.goHome()} />
          <MapAlbum media={s.spaceMedia} loading={s.spaceLoading} bottomInset={navH} onPlace={A.openMapPlace} />
        </>
      ) : (
        <div
          id="album-scroll"
          ref={scrollRef}
          className="scroll"
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
          onWheel={onWheel}
          style={{ flex: 1, paddingBottom: anySel ? 280 : 200 }}
        >
          <div style={wrap}>
          {(pull > 0 || s.refreshing) && (
            <div style={{ height: s.refreshing ? 56 : pull, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', transition: pull ? 'none' : 'height 200ms' }}>
              <div style={{ transform: `scale(${s.refreshing ? 0.8 : Math.min(1, pull / 60) * 0.8})`, opacity: s.refreshing ? 1 : Math.min(1, pull / 60) }}><BlossomLoader /></div>
            </div>
          )}
          {detail ? (
            <>
              <SpacePathRow
                labels={[
                  ...s.crumbs.map((c) => c.name),
                  ...(s.map && s.mapPlaceIds ? [t('nav_map'), t('map_place_label')] : s.dayFilter ? [t('space_all_media_title'), dayShort(s.dayFilter)] : s.allMedia ? [t('space_all_media_title')] : []),
                ]}
                crumbCount={s.crumbs.length}
                onClick={(i) => {
                  if (i < s.crumbs.length) A.openCrumb(i)
                  else if (s.map && s.mapPlaceIds) A.closeMapPlace()
                  else if (s.dayFilter && i === s.crumbs.length) A.openAllMedia()
                }}
              />
              <FolderSummaryCard
                title={s.map && s.mapPlaceIds ? t('map_place_title') : s.dayFilter ? dayLong(s.dayFilter) : s.allMedia ? t('space_all_media_title') : cur?.name ?? ''}
                photos={v.photoTotal}
                videos={v.videoTotal}
                more={v.canLoadMore}
                subtitle={s.map && s.mapPlaceIds ? placeDateRange(v.media) : s.dayFilter ? t('space_day_desc') : s.allMedia ? t('space_all_media_desc') : null}
              />
              <MediaTypeChips selected={s.mediaType} onSelect={A.setMediaType} />
            </>
          ) : (
            <>
              <AlbumHeader
                title={root?.name ?? ''}
                members={headerMembers}
                stats={albumStats(spacePhotos, spaceVideos, s.spaceMedia.length >= 5000, !s.spaceLoaded)}
                uploaders={A.uploaders(s).map((u) => ({ ...u, name: nameOf(u.key) || u.name }))}
                selected={s.selectedUploader}
                onSelect={A.setUploader}
              />
              <SpaceSectionTitle
                title={t('space_recent_title')}
                badge={v.highlights.filter(isNew).length > 0 ? t('space_recent_new', v.highlights.filter(isNew).length) : null}
                trailing={<SmallPill text={t('space_see_all')} onClick={A.openAllMedia} icon="ChevronRight" />}
              />
              <div style={{ paddingBottom: 18 }}>
                <HighlightsRow items={v.highlights} loading={!s.spaceLoaded} onOpen={(m) => setViewer({ id: m.id, source: 'highlights' })} />
              </div>
              <AlbumShortcutTiles
                placeCount={sum.placeCount}
                mapCover={sum.cover}
                onOpenMap={() => { resetMapCamera(); A.openMap() }}
                comments={{
                  latest: feed?.[0] ? `${feed[0].comment.mine ? t('photo_comment_me') : nameOf(feed[0].comment.authorEmail)} · ${feed[0].comment.body}` : null,
                  count: feed?.length ?? 0,
                  cover: feed?.[0] ? A.mediaById(feed[0].fileId, s) : undefined,
                  onOpen: () => { loadFeed(); setFeedOpen(true) },
                }}
              />
              {memories.length > 0 && (
                <>
                  <SpaceSectionTitle title={t('web_memories_title')} desc={t('web_memories_desc')} />
                  <MemoriesRow memories={memories} onOpen={A.openDay} />
                </>
              )}
            </>
          )}
          {content()}
          </div>
        </div>
      )}

      {sortOpen && (
        <SortMenu
          showFolderSort={v.folders.length > 0 || home}
          showMediaSort={v.media.length > 0 || !home}
          folderSort={s.prefs.folderSort}
          mediaOrder={s.prefs.mediaOrder}
          onFolderSort={(x) => { A.setPrefs({ folderSort: x }); setSortOpen(false) }}
          onMediaOrder={(x) => { A.setPrefs({ mediaOrder: x }); setSortOpen(false) }}
          onClose={() => setSortOpen(false)}
          top={60}
        />
      )}

      {showFab && <AddFab expanded={fabOpen} bottom={wide ? 32 : navH + 16} onToggle={() => setFabOpen(!fabOpen)} onNewFolder={openFolderSheet} onAddPhotos={() => openAdd()} />}

      {s.selectionMode && (
        <SelectionBottomBar
          bottom={wide ? 0 : navH - 26 + 10}
          enabled={selMedia.length > 0}
          actions={[
            { icon: 'FolderMove', label: t('gallery_screen_010'), onClick: () => openLocation('MoveMedia', selMedia) },
            { icon: 'Copy', label: t('gallery_screen_011'), onClick: () => openLocation('CopyMedia', selMedia) },
            { icon: 'Download', label: t('gallery_screen_012'), onClick: () => A.saveToDevice(selMedia), style: 'Save' },
            { icon: 'Shared', label: t('gallery_screen_013'), onClick: () => setShareItems(selMedia.map((m) => ({ id: m.id, name: m.name }))) },
            { icon: 'Trash', label: t('gallery_screen_014'), onClick: () => setConfirmMedia(selMedia), style: 'Delete' },
          ]}
        />
      )}
      {s.folderSelectionMode && (
        <SelectionBottomBar
          bottom={wide ? 0 : navH - 26 + 10}
          enabled={selFolders.length > 0}
          actions={[
            { icon: 'Edit', label: t('gallery_screen_015'), disabled: selFolders.length !== 1 || caps?.canRename === false, onClick: () => (selFolders.length !== 1 ? toast(t('gallery_screen_016')) : setRenameFolder(selFolders[0])) },
            { icon: 'Shared', label: t('gallery_screen_013'), disabled: caps?.canShare === false, onClick: () => setShareItems(selFolders.map((f) => ({ id: f.id, name: f.name }))) },
            { icon: 'FolderMove', label: t('gallery_screen_010'), disabled: caps?.canMove === false, onClick: () => openLocation('MoveFolders', [], selFolders) },
            { icon: 'Trash', label: t('gallery_screen_014'), disabled: caps?.canTrash === false, onClick: () => setConfirmFolders(selFolders), style: 'Delete' },
          ]}
        />
      )}

      {s.transfer && <TransferCard progress={s.transfer} onCancel={A.cancelTransfer} bottom={overlayBottom} />}
      {dragOver && <DropZone target={rootTarget()?.name ?? ''} />}

      <AddPhotosSheet
        open={addOpen}
        incoming={dropped}
        targetPath={addTarget ? crumbsPathFor(s, addTarget) : ''}
        lowSpaceText={freeBytes !== null && freeBytes < 1024 ** 3 ? t('gallery_screen_018', freeBytes < 1024 ** 3 ? `${Math.max(0, Math.floor(freeBytes / 1024 / 1024))}MB` : `${(freeBytes / 1024 ** 3).toFixed(1)}GB`) : null}
        onChangeLocation={() => openLocation('Add')}
        onNewFolder={() => openLocation('Add')}
        onConfirm={(files) => {
          const target = addTarget ?? rootTarget()
          setAddOpen(false)
          if (target) A.uploadFiles(files, target.ref, target.name)
        }}
        onClose={() => setAddOpen(false)}
      />
      <NewFolderSheet
        open={folderOpen}
        targetPath={folderTarget ? crumbsPathFor(s, folderTarget) : ''}
        onChangeLocation={() => openLocation('NewFolder')}
        onCreate={(name) => {
          const target = folderTarget ?? rootTarget()
          setFolderOpen(false)
          if (target) A.createFolder(target.ref, target.name, name)
        }}
        onClose={() => setFolderOpen(false)}
      />
      <LocationPickerSheet
        open={!!loc}
        title={loc?.purpose === 'MoveFolders' ? t('gallery_screen_019', loc.folders.length) : loc?.purpose === 'MoveMedia' ? t('gallery_screen_020', loc.media.length) : loc?.purpose === 'CopyMedia' ? t('gallery_screen_021', loc.media.length) : t('gallery_screen_022')}
        root={root ? { ref: { id: root.id, driveId: root.driveId }, name: root.name } : null}
        selectedId={loc?.purpose === 'Add' ? addTarget?.ref.id : loc?.purpose === 'NewFolder' ? folderTarget?.ref.id : undefined}
        createTitle={loc?.purpose === 'MoveMedia' || loc?.purpose === 'MoveFolders' ? t('location_new_folder_move') : loc?.purpose === 'CopyMedia' ? t('location_new_folder_copy') : undefined}
        onPick={pickLocation}
        onClose={() => setLoc(null)}
      />

      {feedOpen && (
        <CommentFeedScreen
          mediaOf={(id) => A.mediaById(id, s)}
          onBack={() => setFeedOpen(false)}
          onOpen={(m) => setViewer({ id: m.id, source: 'comments' })}
        />
      )}
      {viewer && viewerItems.length > 0 && (
        <MediaViewer
          key={viewer.source}
          items={viewerItems}
          startId={viewer.id}
          pathOf={(m) => crumbsPath(m.name)}
          onAction={onViewerAction}
          onClose={() => setViewer(null)}
          onMenuOpened={(m) => A.loadCapabilities(m.id)}
          capabilitiesOf={(m) => s.capabilities[m.id]}
          canSetProfile={useGroups.getState().configured}
          socialEnabled={!!group?.album}
          startWithComments={viewer.source === 'comments'}
          onPageChanged={(m) => setViewer((cur) => (cur && cur.id !== m.id ? { ...cur, id: m.id } : cur))}
        />
      )}

      {confirmMedia && (
        <ConfirmDialog
          title={t('gallery_screen_023', confirmMedia.length)}
          text={t('gallery_screen_024')}
          confirmLabel={t('gallery_screen_014')}
          icon="TrashLines"
          onClose={() => setConfirmMedia(null)}
          onConfirm={() => {
            const items = confirmMedia
            setConfirmMedia(null)
            A.deleteMedia(items, () => { if (viewer && viewerItems.length <= items.length) setViewer(null) })
          }}
        />
      )}
      {confirmFolders && (
        <ConfirmDialog
          title={confirmFolders.length === 1 ? t('gallery_screen_026', confirmFolders[0].name) : t('gallery_screen_027', confirmFolders.length)}
          text={t('gallery_screen_028')}
          confirmLabel={t('gallery_screen_014')}
          icon="TrashLines"
          onClose={() => setConfirmFolders(null)}
          onConfirm={() => { const f = confirmFolders; setConfirmFolders(null); A.deleteFolders(f) }}
        />
      )}
      {renameMedia && (
        <RenameMediaDialog
          initial={A.baseNameOf(renameMedia.name)}
          extension={A.extensionOf(renameMedia.name)}
          onClose={() => setRenameMedia(null)}
          onSave={(val) => { const m = renameMedia; setRenameMedia(null); A.renameMedia(m, val) }}
        />
      )}
      {renameFolder && (
        <RenameFolderDialog initial={renameFolder.name} onClose={() => setRenameFolder(null)} onSave={(val) => { const f = renameFolder; setRenameFolder(null); A.renameFolder(f, val) }} />
      )}
      {shareItems && <ShareWithPersonDialog items={shareItems} onClose={() => setShareItems(null)} onShared={A.clearSelection} />}
    </div>
  )
}

/** 파일을 끌고 있는 동안 앨범 위에 보이는 "여기에 놓기" 안내. */
function DropZone({ target }: { target: string }) {
  return (
    <div
      className="fade-in"
      style={{
        position: 'absolute', inset: 14, zIndex: 60, pointerEvents: 'none', borderRadius: 28, border: `3px dashed ${C.CoralPink}`,
        background: 'rgba(255,244,246,0.9)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12,
      }}
    >
      <div style={{ width: 84, height: 84, borderRadius: 28, background: '#fff', boxShadow: '0 6px 20px rgba(232,108,132,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="CloudUpload" size={42} color="#E86C84" />
      </div>
      <div style={{ ...jua(22, 1.3), color: C.Cocoa }}>{t('web_drop_title')}</div>
      <div style={{ ...body(14.5, 1.5), color: C.CocoaMuted, textAlign: 'center', padding: '0 24px', wordBreak: 'keep-all' }}>{t('web_drop_desc', target)}</div>
    </div>
  )
}

/** 저장 위치 표기(앨범 / 폴더 …). 지금 경로 안이면 경로를, 아니면 이름만. */
function crumbsPathFor(s: ReturnType<typeof A.useAlbum.getState>, target: { ref: FolderRef; name: string }): string {
  const i = s.crumbs.findIndex((c) => c.id === target.ref.id)
  if (i >= 0) return s.crumbs.slice(0, i + 1).map((c) => c.name).join(' / ')
  return `${s.crumbs[0]?.name ?? ''} / … / ${target.name}`
}

export { uploaderName, others }
