import { currentToken, gfetch } from './auth'
import { t } from '../strings'

/** Google Drive REST API v3 (예전 안드로이드 GoogleDriveApi · GalleryRepositoryImpl 과 같은 조회). */

const BASE = 'https://www.googleapis.com/drive/v3/'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'
export const FOLDER_MIME = 'application/vnd.google-apps.folder'
/** 앱 전용 폴더(프로필 사진 등). 갤러리 목록 · 하위 폴더 탐색 · 공간 목록에서는 숨깁니다. */
export const APP_FOLDER = '우리봄'
export const PROFILE_FOLDER = 'profile'

const MEDIA_FILTER = "(mimeType contains 'image/' or mimeType contains 'video/')"
const NOT_APP_FOLDER = `(mimeType != '${FOLDER_MIME}' or name != '${APP_FOLDER}')`
const FILE_FIELDS =
  'id, name, mimeType, thumbnailLink, createdTime, modifiedTime, size, parents, driveId, ' +
  'lastModifyingUser(displayName, emailAddress, photoLink), owners(displayName, emailAddress, photoLink), ' +
  'imageMediaMetadata(width, height, time, cameraMake, cameraModel, location), videoMediaMetadata(width, height, durationMillis)'
const LIST_FIELDS = `nextPageToken, files(${FILE_FIELDS})`

export type FolderKind = 'normal' | 'sharedDrive' | 'sharedWithMe' | 'sharedByMe'

export type Folder = {
  id: string
  name: string
  driveId?: string
  kind: FolderKind
  parentId?: string
  modifiedTime?: number
  ownerName?: string
}

export type Media = {
  id: string
  name: string
  mimeType: string
  /** Drive thumbnailLink(=s600). 없으면 null(원본을 대신 씀). */
  thumb: string | null
  width?: number
  height?: number
  /** 찍은 시각(EXIF 가 있으면 그것, 없으면 올린 시각, ms). */
  createdTime?: number
  sizeBytes?: number
  durationMs?: number
  parentId?: string
  driveId?: string
  uploaderName?: string
  uploaderEmail?: string
  uploaderPhoto?: string
  camera?: string
  lat?: number
  lng?: number
  md5?: string
  isVideo: boolean
}

export type DriveError =
  | { kind: 'Network' | 'Unauthorized' | 'Forbidden' | 'NotFound' | 'QuotaExceeded' | 'Unsupported' | 'Unknown' }
  | { kind: 'Server'; code: number }
  | { kind: 'InheritedShare'; folderName: string }

export class DriveException extends Error {
  constructor(readonly error: DriveError) {
    super(error.kind)
  }
}

export function driveErrorMessage(e: unknown): string {
  const err = e instanceof DriveException ? e.error : ({ kind: e instanceof TypeError ? 'Network' : 'Unknown' } as DriveError)
  switch (err.kind) {
    case 'Network': return t('gallery_view_model_061')
    case 'Unauthorized': return t('gallery_view_model_062')
    case 'Forbidden': return t('gallery_view_model_063')
    case 'NotFound': return t('gallery_view_model_064')
    case 'QuotaExceeded': return t('gallery_view_model_065')
    case 'Unsupported': return t('gallery_view_model_067')
    case 'Server': return t('gallery_view_model_068', err.code)
    case 'InheritedShare': return t('share_inherited', err.folderName)
    default: return t('gallery_view_model_069')
  }
}

async function errorOf(r: Response): Promise<DriveException> {
  const text = await r.text().catch(() => '')
  // 왜 거절됐는지(예: insufficientFilePermissions) 개발자 도구 콘솔에 남깁니다(토큰 · 파일 내용은 남기지 않음).
  const reason = /"reason"\s*:\s*"([^"]+)"/.exec(text)?.[1]
  console.warn(`Drive ${r.status}${reason ? ` ${reason}` : ''}: ${r.url.split('?')[0].replace(/files\/[^/]+/, 'files/…')}`)
  if (r.status === 401) return new DriveException({ kind: 'Unauthorized' })
  if (r.status === 403) return new DriveException({ kind: text.includes('storageQuotaExceeded') || text.includes('quotaExceeded') ? 'QuotaExceeded' : 'Forbidden' })
  if (r.status === 404) return new DriveException({ kind: 'NotFound' })
  return new DriveException({ kind: 'Server', code: r.status })
}

async function call<T>(path: string, params: Record<string, string | number | boolean | undefined> = {}, init: RequestInit = {}): Promise<T> {
  const url = new URL(path.startsWith('http') ? path : BASE + path)
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null) url.searchParams.set(k, String(v)) })
  let r: Response
  try {
    r = await gfetch(url.toString(), init)
  } catch (e) {
    if (e instanceof TypeError) throw new DriveException({ kind: 'Network' })
    throw e
  }
  if (!r.ok) throw await errorOf(r)
  if (r.status === 204) return undefined as T
  const text = await r.text()
  return (text ? JSON.parse(text) : undefined) as T
}

const esc = (id: string) => id.replace(/\\/g, '\\\\').replace(/'/g, "\\'")

type FileDto = {
  id: string
  name?: string
  mimeType?: string
  thumbnailLink?: string
  createdTime?: string
  modifiedTime?: string
  size?: string
  quotaBytesUsed?: string
  md5Checksum?: string
  parents?: string[]
  driveId?: string
  shared?: boolean
  trashed?: boolean
  webViewLink?: string
  capabilities?: Record<string, boolean>
  lastModifyingUser?: { displayName?: string; emailAddress?: string; photoLink?: string }
  owners?: { displayName?: string; emailAddress?: string; photoLink?: string }[]
  imageMediaMetadata?: { width?: number; height?: number; time?: string; cameraMake?: string; cameraModel?: string; location?: { latitude?: number; longitude?: number } }
  videoMediaMetadata?: { width?: number; height?: number; durationMillis?: string }
}
type ListDto = { files?: FileDto[]; nextPageToken?: string }

/** `=s220` 같은 기본 크기를 [size] 로 바꿉니다(없으면 붙임). */
export function upscaleThumb(link: string, size = 600): string {
  return /=s\d+(?=$|[-?&])/.test(link) ? link.replace(/=s\d+(?=$|[-?&])/, `=s${size}`) : `${link}=s${size}`
}

/** EXIF 촬영 시각(`yyyy:MM:dd HH:mm:ss`, 기기 시간대) → ms. */
export function parseExif(text?: string): number | undefined {
  const m = text?.trim().match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/)
  if (!m || Number(m[1]) <= 1970) return undefined
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])).getTime()
}

const isFolderDto = (d: FileDto) => d.mimeType === FOLDER_MIME
const isMediaDto = (d: FileDto) => !!d.mimeType && (d.mimeType.startsWith('image/') || d.mimeType.startsWith('video/'))

export function toMedia(d: FileDto, parentDriveId?: string): Media {
  const who = d.lastModifyingUser ?? d.owners?.[0]
  const img = d.imageMediaMetadata
  const cameraParts = [img?.cameraMake?.trim(), img?.cameraModel?.trim()].filter((x): x is string => !!x)
  const camera = cameraParts.length === 2 && cameraParts[1].toLowerCase().startsWith(cameraParts[0].toLowerCase()) ? cameraParts[1] : cameraParts.join(' ')
  return {
    id: d.id,
    name: d.name ?? '',
    mimeType: d.mimeType ?? '',
    thumb: d.thumbnailLink ? upscaleThumb(d.thumbnailLink) : null,
    width: img?.width ?? d.videoMediaMetadata?.width,
    height: img?.height ?? d.videoMediaMetadata?.height,
    createdTime: parseExif(img?.time) ?? (d.createdTime ? Date.parse(d.createdTime) : undefined),
    sizeBytes: d.size ? Number(d.size) : undefined,
    durationMs: d.videoMediaMetadata?.durationMillis ? Number(d.videoMediaMetadata.durationMillis) : undefined,
    parentId: d.parents?.[0],
    driveId: d.driveId ?? parentDriveId,
    uploaderName: who?.displayName,
    uploaderEmail: who?.emailAddress?.toLowerCase(),
    uploaderPhoto: who?.photoLink,
    camera: camera || undefined,
    lat: img?.location?.latitude,
    lng: img?.location?.longitude,
    md5: d.md5Checksum,
    isVideo: (d.mimeType ?? '').startsWith('video/'),
  }
}

function toFolder(d: FileDto, parentDriveId?: string, kind: FolderKind = 'normal'): Folder {
  const o = d.owners?.[0]
  return {
    id: d.id,
    name: d.name ?? '',
    driveId: d.driveId ?? parentDriveId,
    kind,
    parentId: d.parents?.[0],
    modifiedTime: d.modifiedTime ? Date.parse(d.modifiedTime) : undefined,
    ownerName: o?.displayName || o?.emailAddress?.split('@')[0],
  }
}

export type FolderRef = { id: string; driveId?: string }
export type MediaOrder = 'NewestFirst' | 'OldestFirst'

function listParams(ref: FolderRef) {
  return ref.driveId ? { corpora: 'drive', driveId: ref.driveId } : {}
}

const common = { supportsAllDrives: true, includeItemsFromAllDrives: true }

/** 폴더 바로 아래 폴더 + 사진 + 동영상(한 페이지). */
export async function listChildren(ref: FolderRef, order: MediaOrder, pageToken?: string) {
  const r = await call<ListDto>('files', {
    ...common,
    ...listParams(ref),
    q: `'${esc(ref.id)}' in parents and (mimeType = '${FOLDER_MIME}' or ${MEDIA_FILTER}) and ${NOT_APP_FOLDER} and trashed = false`,
    fields: LIST_FIELDS,
    orderBy: order === 'NewestFirst' ? 'folder, createdTime desc' : 'folder, createdTime',
    pageSize: pageToken ? 100 : 40,
    pageToken,
  })
  const files = r.files ?? []
  return {
    folders: files.filter(isFolderDto).map((d) => toFolder(d, ref.driveId)),
    media: files.filter(isMediaDto).map((d) => toMedia(d, ref.driveId)),
    next: r.nextPageToken,
  }
}

/** 동시에 보내는 요청 수를 묶는 작은 도우미. */
export function limiter(max: number) {
  let active = 0
  const queue: (() => void)[] = []
  return async function run<T>(fn: () => Promise<T>): Promise<T> {
    if (active >= max) await new Promise<void>((res) => queue.push(res))
    active++
    try {
      return await fn()
    } finally {
      active--
      queue.shift()?.()
    }
  }
}

export const MEDIA_VIEW_MAX_ITEMS = 5000

/**
 * 폴더와 하위 폴더의 사진 · 동영상을 모읍니다(단계별로 폴더를 30개씩 묶어 조회, 최대 8단계 · 폴더 400개 · 5,000개).
 * 모일 때마다 [onProgress] 로 지금까지 결과를 알려 화면이 먼저 보여 줄 수 있게 합니다.
 */
export async function collectMedia(root: FolderRef, onProgress?: (media: Media[]) => void, signal?: AbortSignal): Promise<Media[]> {
  const result = new Map<string, Media>()
  const visited = new Set<string>([root.id])
  const run = limiter(6)
  let level: FolderRef[] = [root]
  let depth = 0
  while (level.length && depth < 8 && result.size < MEDIA_VIEW_MAX_ITEMS) {
    if (signal?.aborted) break
    const next: FolderRef[] = []
    const groups = new Map<string, FolderRef[]>()
    level.forEach((r) => {
      const k = r.driveId ?? ''
      groups.set(k, [...(groups.get(k) ?? []), r])
    })
    const jobs: Promise<void>[] = []
    groups.forEach((refs, driveKey) => {
      for (let i = 0; i < refs.length; i += 30) {
        const ids = refs.slice(i, i + 30).map((r) => r.id)
        const scope = driveKey ? { corpora: 'drive', driveId: driveKey } : {}
        const parents = ids.map((id) => `'${esc(id)}' in parents`).join(' or ')
        jobs.push((async () => {
          const folders = visited.size >= 400 ? Promise.resolve({ files: [] } as ListDto) : run(() => call<ListDto>('files', {
            ...common, ...scope,
            q: `(${parents}) and mimeType = '${FOLDER_MIME}' and name != '${APP_FOLDER}' and trashed = false`,
            fields: 'files(id, driveId)', pageSize: 1000,
          }))
          let token: string | undefined
          let pages = 0
          do {
            const r = await run(() => call<ListDto>('files', {
              ...common, ...scope,
              q: `(${parents}) and ${MEDIA_FILTER} and trashed = false`,
              fields: LIST_FIELDS, orderBy: 'createdTime desc', pageSize: 1000, pageToken: token,
            }))
            ;(r.files ?? []).filter(isMediaDto).forEach((d) => { if (!result.has(d.id)) result.set(d.id, toMedia(d, driveKey || undefined)) })
            onProgress?.([...result.values()])
            token = r.nextPageToken
            pages++
          } while (token && pages < 5 && result.size < MEDIA_VIEW_MAX_ITEMS && !signal?.aborted)
          ;((await folders).files ?? []).forEach((f) => {
            if (!visited.has(f.id)) {
              visited.add(f.id)
              next.push({ id: f.id, driveId: f.driveId ?? (driveKey || undefined) })
            }
          })
        })())
      }
    })
    await Promise.all(jobs)
    level = next
    depth++
  }
  return [...result.values()]
}

export type FolderPreview = {
  covers: Media[]
  photoCount: number
  videoCount: number
  mediaCount: number
  folderCount: number
  /** 100개를 넘어 "+" 로 표시. */
  countCapped: boolean
}

const previewRun = limiter(8)
const previewCache = new Map<string, Promise<FolderPreview>>()

/** 폴더 카드 미리보기: 바로 아래 사진 · 동영상(최대 100개)과 하위 폴더 수. 바로 아래에 없으면 하위 폴더에서 대표 사진을 찾습니다(4단계). */
export function folderPreview(f: FolderRef, force = false): Promise<FolderPreview> {
  const key = f.id
  if (!force && previewCache.has(key)) return previewCache.get(key)!
  const p = (async (): Promise<FolderPreview> => {
    const scope = listParams(f)
    const [media, folders] = await Promise.all([
      previewRun(() => call<ListDto>('files', {
        ...common, ...scope,
        q: `'${esc(f.id)}' in parents and ${MEDIA_FILTER} and trashed = false`,
        fields: 'nextPageToken, files(id, name, mimeType, thumbnailLink, createdTime, imageMediaMetadata(time))',
        orderBy: 'createdTime desc', pageSize: 100,
      })),
      previewRun(() => call<ListDto>('files', {
        ...common, ...scope,
        q: `'${esc(f.id)}' in parents and mimeType = '${FOLDER_MIME}' and name != '${APP_FOLDER}' and trashed = false`,
        fields: 'files(id, driveId)', pageSize: 1000,
      })),
    ])
    const items = (media.files ?? []).map((d) => toMedia(d, f.driveId))
    let covers = items.filter((m) => m.thumb).slice(0, 3)
    let level: FolderRef[] = (folders.files ?? []).map((d) => ({ id: d.id, driveId: d.driveId ?? f.driveId }))
    let depth = 0
    while (covers.length === 0 && level.length && depth < 4) {
      const chunk = level.slice(0, 60)
      const parents = chunk.map((r) => `'${esc(r.id)}' in parents`).join(' or ')
      const [m, sub] = await Promise.all([
        previewRun(() => call<ListDto>('files', {
          ...common, ...scope,
          q: `(${parents}) and ${MEDIA_FILTER} and trashed = false`,
          fields: 'files(id, name, mimeType, thumbnailLink, createdTime)', orderBy: 'createdTime desc', pageSize: 3,
        })),
        previewRun(() => call<ListDto>('files', {
          ...common, ...scope,
          q: `(${parents}) and mimeType = '${FOLDER_MIME}' and name != '${APP_FOLDER}' and trashed = false`,
          fields: 'files(id, driveId)', pageSize: 1000,
        })),
      ])
      covers = (m.files ?? []).map((d) => toMedia(d, f.driveId)).filter((x) => x.thumb).slice(0, 3)
      level = (sub.files ?? []).map((d) => ({ id: d.id, driveId: d.driveId ?? f.driveId }))
      depth++
    }
    const videoCount = items.filter((m) => m.isVideo).length
    return {
      covers,
      photoCount: items.length - videoCount,
      videoCount,
      mediaCount: items.length,
      folderCount: (folders.files ?? []).length,
      countCapped: !!media.nextPageToken,
    }
  })()
  previewCache.set(key, p)
  p.catch(() => previewCache.delete(key))
  return p
}

export function invalidatePreview(id?: string) {
  if (id) previewCache.delete(id)
  else previewCache.clear()
}

/**
 * 내가 볼 수 있는 공유 공간(그룹 앨범 후보): 공유 드라이브 · 내가 다른 사람과 공유한 폴더 · 나와 공유된 폴더.
 * 개인 계정은 공유 드라이브가 없는 경우가 많아 공유 폴더도 함께 봅니다.
 */
export async function listSpaces(): Promise<Folder[]> {
  const drives: Folder[] = []
  let token: string | undefined
  do {
    const r = await call<{ drives?: { id: string; name: string }[]; nextPageToken?: string }>('drives', {
      pageSize: 100, pageToken: token, fields: 'nextPageToken, drives(id, name)',
    })
    ;(r.drives ?? []).forEach((d) => drives.push({ id: d.id, name: d.name, driveId: d.id, kind: 'sharedDrive' }))
    token = r.nextPageToken
  } while (token)
  const shared = await call<ListDto>('files', {
    ...common,
    q: `sharedWithMe = true and mimeType = '${FOLDER_MIME}' and name != '${APP_FOLDER}' and trashed = false`,
    fields: 'files(id, name, parents, driveId, modifiedTime, owners(displayName, emailAddress))',
    orderBy: 'sharedWithMeTime desc', pageSize: 200,
  })
  const mine: FileDto[] = []
  token = undefined
  let pages = 0
  do {
    const r: ListDto = await call<ListDto>('files', {
      q: `'me' in owners and mimeType = '${FOLDER_MIME}' and name != '${APP_FOLDER}' and trashed = false`,
      fields: 'nextPageToken, files(id, name, parents, modifiedTime, shared)', pageSize: 1000, pageToken: token,
    })
    mine.push(...(r.files ?? []))
    token = r.nextPageToken
    pages++
  } while (token && pages < 5)
  const sharedIds = new Set(mine.filter((f) => f.shared).map((f) => f.id))
  const byMe = mine.filter((f) => f.shared && !sharedIds.has(f.parents?.[0] ?? '')).map((d) => toFolder(d, undefined, 'sharedByMe'))
  return [...byMe, ...drives, ...(shared.files ?? []).map((d) => toFolder(d, undefined, 'sharedWithMe'))]
}

export async function getFolder(id: string): Promise<Folder | null> {
  try {
    const d = await call<FileDto>(`files/${id}`, { supportsAllDrives: true, fields: 'id, name, driveId, parents, modifiedTime' })
    return toFolder(d)
  } catch {
    return null
  }
}

export async function createFolder(parent: FolderRef, name: string): Promise<Folder> {
  const d = await call<FileDto>('files', { supportsAllDrives: true, fields: 'id, name, parents, driveId' }, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: FOLDER_MIME, parents: [parent.id] }),
  })
  return toFolder(d, parent.driveId)
}

export async function renameFile(id: string, name: string) {
  await call(`files/${id}`, { supportsAllDrives: true, fields: 'id' }, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) })
}

export async function moveFile(id: string, from: string | undefined, to: string) {
  await call(`files/${id}`, { supportsAllDrives: true, addParents: to, removeParents: from, fields: 'id' }, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{}',
  })
}

export async function copyFile(id: string, to: string, name?: string) {
  await call(`files/${id}/copy`, { supportsAllDrives: true, fields: 'id' }, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ parents: [to], ...(name ? { name } : {}) }),
  })
}

/** 휴지통을 거치지 않는 영구 삭제(이미 없으면 그대로 성공). */
export async function deleteFile(id: string) {
  try {
    await call(`files/${id}`, { supportsAllDrives: true }, { method: 'DELETE' })
  } catch (e) {
    if (e instanceof DriveException && e.error.kind === 'NotFound') return
    throw e
  }
}

export type Capabilities = { canRename: boolean; canTrash: boolean; canShare: boolean; canMove: boolean }

export async function capabilitiesOf(id: string): Promise<Capabilities> {
  const d = await call<FileDto>(`files/${id}`, { supportsAllDrives: true, fields: 'id, capabilities(canRename, canTrash, canShare, canMoveItemWithinDrive)' })
  const c = d.capabilities ?? {}
  return { canRename: c.canRename !== false, canTrash: c.canTrash !== false, canShare: c.canShare !== false, canMove: c.canMoveItemWithinDrive !== false }
}

export type Permission = { id: string; type: string; role: string; emailAddress?: string; displayName?: string; photoLink?: string }

export async function listPermissions(id: string): Promise<Permission[]> {
  const r = await call<{ permissions?: Permission[] }>(`files/${id}/permissions`, {
    supportsAllDrives: true, fields: 'permissions(id, type, role, emailAddress, displayName, photoLink)',
  })
  return r.permissions ?? []
}

export async function createPermission(id: string, p: { type: string; role: string; emailAddress?: string }) {
  await call(`files/${id}/permissions`, { supportsAllDrives: true, fields: 'id' }, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p),
  })
}

export async function updatePermission(id: string, permissionId: string, role: string) {
  await call(`files/${id}/permissions/${permissionId}`, { supportsAllDrives: true, fields: 'id, role' }, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role }),
  })
}

export async function deletePermission(id: string, permissionId: string) {
  try {
    await call(`files/${id}/permissions/${permissionId}`, { supportsAllDrives: true }, { method: 'DELETE' })
  } catch (e) {
    if (e instanceof DriveException && e.error.kind === 'NotFound') return
    if (e instanceof DriveException && e.error.kind === 'Forbidden') await explainInherited(id, permissionId)
    throw e
  }
}

/** 권한 해제가 403 이면 상위 폴더에서 물려받은 것인지 찾아 알려 줍니다. */
async function explainInherited(id: string, permissionId: string) {
  try {
    let parent = (await call<FileDto>(`files/${id}`, { supportsAllDrives: true, fields: 'id, parents' })).parents?.[0]
    let depth = 0
    while (parent && depth < 8) {
      const p = await call<FileDto>(`files/${parent}`, { supportsAllDrives: true, fields: 'id, name, parents' })
      const perms = await listPermissions(parent)
      if (perms.some((x) => x.id === permissionId || (permissionId.startsWith('anyone') && x.type === 'anyone'))) {
        throw new DriveException({ kind: 'InheritedShare', folderName: p.name ?? '' })
      }
      parent = p.parents?.[0]
      depth++
    }
  } catch (e) {
    if (e instanceof DriveException && e.error.kind === 'InheritedShare') throw e
  }
}

/** "링크가 있는 모든 사용자" 보기 권한을 켜고 링크를 돌려줍니다. */
export async function createShareLink(id: string): Promise<string> {
  const perms = await listPermissions(id)
  if (!perms.some((p) => p.type === 'anyone')) await createPermission(id, { type: 'anyone', role: 'reader' })
  return (await shareLinkOf(id)) ?? ''
}

export async function shareLinkOf(id: string): Promise<string | null> {
  const d = await call<FileDto>(`files/${id}`, { supportsAllDrives: true, fields: 'id, webViewLink' })
  return d.webViewLink ?? null
}

export async function mediaByIds(ids: string[]): Promise<Media[]> {
  const run = limiter(6)
  const found = await Promise.all(
    [...new Set(ids)].map((id) => run(async () => {
      try {
        const d = await call<FileDto>(`files/${id}`, { supportsAllDrives: true, fields: FILE_FIELDS + ', trashed' })
        return isMediaDto(d) && !d.trashed ? toMedia(d) : null
      } catch {
        return null
      }
    })),
  )
  return found.filter((m): m is Media => !!m)
}

export type AccountInfo = { displayName?: string; email?: string; usageBytes?: number; limitBytes?: number }

export async function accountInfo(): Promise<AccountInfo> {
  const r = await call<{ user?: { displayName?: string; emailAddress?: string }; storageQuota?: { limit?: string; usage?: string } }>('about', {
    fields: 'user(displayName, emailAddress), storageQuota(limit, usage)',
  })
  return {
    displayName: r.user?.displayName,
    email: r.user?.emailAddress?.toLowerCase(),
    usageBytes: r.storageQuota?.usage ? Number(r.storageQuota.usage) : undefined,
    limitBytes: r.storageQuota?.limit ? Number(r.storageQuota.limit) : undefined,
  }
}

/** 용량 정리: 내가 가진 사진 · 동영상 중 큰 순 [limit] 개와 그 안의 똑같은(md5) 묶음(첫 항목 = 가장 오래된 원본). */
export async function cleanupCandidates(limit = 300): Promise<{ large: Media[]; duplicates: Media[][] }> {
  const r = await call<ListDto>('files', {
    q: `'me' in owners and ${MEDIA_FILTER} and trashed = false`,
    fields: `files(${FILE_FIELDS}, quotaBytesUsed, md5Checksum)`, orderBy: 'quotaBytesUsed desc', pageSize: limit,
  })
  const pairs = (r.files ?? []).map((d) => ({ d, m: { ...toMedia(d), sizeBytes: Number(d.quotaBytesUsed ?? d.size ?? 0) || undefined } }))
  const large = pairs.map((p) => p.m).filter((m) => (m.sizeBytes ?? 0) > 0)
  const groups = new Map<string, Media[]>()
  pairs.forEach(({ d, m }) => { if (d.md5Checksum) groups.set(d.md5Checksum, [...(groups.get(d.md5Checksum) ?? []), m]) })
  const duplicates = [...groups.values()]
    .filter((g) => g.length > 1)
    .map((g) => [...g].sort((a, b) => (a.createdTime ?? 0) - (b.createdTime ?? 0)))
    .sort((a, b) => b.slice(1).reduce((s, m) => s + (m.sizeBytes ?? 0), 0) - a.slice(1).reduce((s, m) => s + (m.sizeBytes ?? 0), 0))
  return { large, duplicates }
}

/** 원본 주소(토큰을 붙여 `<img>` · `<video>` 가 바로 읽게 함). 토큰이 바뀌면 주소도 바뀝니다. */
export function mediaUrl(id: string): string {
  const token = currentToken()
  // 미디어 서비스 워커(public/media-sw.js)가 이 페이지를 맡고 있으면 그쪽으로(토큰을 Authorization 헤더로 옮겨 Drive 로 보냄)
  if (typeof navigator !== 'undefined' && navigator.serviceWorker?.controller) {
    return `/__drive/${encodeURIComponent(id)}?t=${encodeURIComponent(token ?? '')}`
  }
  return `${BASE}files/${id}?alt=media&supportsAllDrives=true${token ? `&access_token=${encodeURIComponent(token)}` : ''}`
}

export async function downloadBlob(id: string, signal?: AbortSignal): Promise<Blob> {
  const r = await gfetch(`${BASE}files/${id}?alt=media&supportsAllDrives=true`, { signal })
  if (!r.ok) throw await errorOf(r)
  return r.blob()
}

/**
 * 파일 올리기(이어 올리기 세션 + XHR 로 진행률). [onProgress] 는 0..1.
 * 같은 이름이 있으면 Drive 는 새 파일을 하나 더 만듭니다(덮어쓰지 않음).
 */
export async function uploadFile(
  file: Blob,
  name: string,
  parent: FolderRef,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<Media> {
  const init = await gfetch(`${UPLOAD}?uploadType=resumable&supportsAllDrives=true&fields=${encodeURIComponent(FILE_FIELDS)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': file.type || 'application/octet-stream' },
    body: JSON.stringify({ name, parents: [parent.id] }),
    signal,
  })
  if (!init.ok) throw await errorOf(init)
  const session = init.headers.get('Location')
  if (!session) throw new DriveException({ kind: 'Unknown' })
  const text = await new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', session)
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream')
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total) }
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve(xhr.responseText) : reject(new DriveException(xhr.status === 403 ? { kind: 'Forbidden' } : { kind: 'Server', code: xhr.status })))
    xhr.onerror = () => reject(new DriveException({ kind: 'Network' }))
    xhr.onabort = () => reject(new DOMException('aborted', 'AbortError'))
    signal?.addEventListener('abort', () => xhr.abort())
    xhr.send(file)
  })
  return toMedia(JSON.parse(text) as FileDto, parent.driveId)
}

/** 같은 내용으로 바꾸기(프로필 사진 다시 고르기). */
export async function replaceContent(id: string, file: Blob): Promise<FileDto> {
  const r = await gfetch(`${UPLOAD}/${id}?uploadType=media&supportsAllDrives=true&fields=id,modifiedTime`, {
    method: 'PATCH', headers: { 'Content-Type': file.type }, body: file,
  })
  if (!r.ok) throw await errorOf(r)
  return (await r.json()) as FileDto
}

/** 앨범 안 앱 폴더(예: 내 드라이브 `우리봄/profile`) ID. [create] 면 없을 때 만듭니다. */
export async function appFolder(root: FolderRef, path: string[], create: boolean): Promise<string | null> {
  let parent = root.id
  for (const name of path) {
    const r = await call<ListDto>('files', {
      ...common, ...listParams(root),
      q: `'${esc(parent)}' in parents and mimeType = '${FOLDER_MIME}' and name = '${esc(name)}' and trashed = false`,
      fields: 'files(id)', orderBy: 'createdTime', pageSize: 10,
    })
    const found = r.files?.[0]?.id
    if (found) parent = found
    else if (create) parent = (await createFolder({ id: parent, driveId: root.driveId }, name)).id
    else return null
  }
  return parent
}

export async function findChildImage(folderId: string, name: string): Promise<string | null> {
  const r = await call<ListDto>('files', {
    ...common,
    q: `'${esc(folderId)}' in parents and mimeType contains 'image/' and trashed = false`, fields: 'files(id, name)', pageSize: 100,
  })
  return r.files?.find((f) => f.name?.toLowerCase() === name.toLowerCase())?.id ?? null
}

/** [email] 이 이 공간에 공유돼 있는지(공유 대상 · 소유자). */
export async function isSharedWith(folder: Folder, email: string): Promise<boolean> {
  const e = email.toLowerCase()
  try {
    if ((await listPermissions(folder.id)).some((p) => p.emailAddress?.toLowerCase() === e)) return true
  } catch {
    // 보기 권한만 있으면 공유 대상 목록을 못 볼 수 있습니다.
  }
  try {
    const d = await call<FileDto>(`files/${folder.id}`, { supportsAllDrives: true, fields: 'owners(emailAddress)' })
    return (d.owners ?? []).some((o) => o.emailAddress?.toLowerCase() === e)
  } catch {
    return false
  }
}
