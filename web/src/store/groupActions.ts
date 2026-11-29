import { api, GROUP_MAX_MEMBERS, GROUP_NAME_MAX, NICK_MAX, NICK_MIN } from '../lib/supabase'
import * as drive from '../lib/drive'
import {
  createSharedCalendar, isCalendarSharedWith, listCalendars, shareCalendar, unshareCalendar, calendarErrorText, CalendarException,
  ensureInMyList, type CalendarInfo,
} from '../lib/calendar'
import { hasCalendarScope, requestCalendarConsent, useAuth } from '../lib/auth'
import { t } from '../strings'
import { grantTargets, resourceChanged } from '../lib/groupLogic'
import { toast } from '../components/pm'
import { others, refreshGroups, showGroupError, useGroups, type Album, type Group, type GroupCalendar } from './groups'

/** 그룹 만들기 · 고치기 · 지우기 · 나가기와 앨범 · 캘린더 권한 맞추기(예전 GroupViewModel · GroupSharing 과 같은 순서). */

export const GroupRule = {
  normalizeName: (s: string) => s.trim(),
  isValidName: (s: string) => s.trim().length >= 1 && s.trim().length <= GROUP_NAME_MAX,
  normalizeEmail: (s: string) => s.trim().toLowerCase(),
  isValidEmail(input: string) {
    const e = input.trim().toLowerCase()
    if (e.length > 254 || /\s/.test(e)) return false
    const at = e.indexOf('@')
    if (at <= 0 || at !== e.lastIndexOf('@')) return false
    const domain = e.slice(at + 1)
    const dot = domain.lastIndexOf('.')
    return dot > 0 && dot < domain.length - 1
  },
}

export const NicknameRule = {
  normalize: (s: string) => s.trim(),
  isValid(s: string) {
    const n = s.trim()
    return n.length >= NICK_MIN && n.length <= NICK_MAX && !/[\s@]/.test(n)
  },
}

/** 그룹 앨범 · 캘린더를 어떻게 정할지: 새로 만들기 · 이미 있는 것. */
export type ResourceChoice = { kind: 'New' } | { kind: 'Existing'; id: string; name: string; driveId?: string }

const PARALLEL = 6

async function allLimited<T, R>(items: T[], fn: (x: T) => Promise<R>): Promise<R[]> {
  const run = drive.limiter(PARALLEL)
  return Promise.all(items.map((x) => run(() => fn(x))))
}

// region 후보 찾기

/** 앨범 후보: 내가 볼 수 있는 공간 중 [emails] 모두에게 이미 공유된 것. */
export async function albumCandidates(spaces: drive.Folder[], emails: string[]): Promise<drive.Folder[]> {
  if (!emails.length) return []
  const found = await allLimited(spaces, async (f) => {
    for (const e of emails) if (!(await drive.isSharedWith(f, e))) return null
    return f
  })
  return found.filter((f): f is drive.Folder => !!f)
}

/** 캘린더 후보: 내가 쓸 수 있는 캘린더 중 [emails] 모두와 함께 쓰는 것(기본 캘린더는 뺌). */
export async function calendarCandidates(emails: string[]): Promise<CalendarInfo[]> {
  const all = await listCalendars()
  if (!emails.length) return []
  const found = await allLimited(all.filter((c) => !c.primary), async (c) => {
    for (const e of emails) if (!(await isCalendarSharedWith(c, e))) return null
    return c
  })
  return found.filter((c): c is CalendarInfo => !!c)
}

// endregion

// region 권한

async function grantAlbum(album: Album, emails: string[]): Promise<string[]> {
  if (!emails.length) return []
  const existing = await drive.listPermissions(album.id).then((p) => p.map((x) => x.emailAddress?.toLowerCase())).catch(() => [] as (string | undefined)[])
  const failed: string[] = []
  for (const e of emails.map((x) => x.toLowerCase()).filter((x) => !existing.includes(x))) {
    try {
      await drive.createPermission(album.id, { type: 'user', role: 'writer', emailAddress: e })
    } catch {
      failed.push(e)
    }
  }
  return failed
}

async function revokeAlbum(album: Album, emails: string[]): Promise<string[]> {
  if (!emails.length) return []
  const targets = new Set(emails.map((e) => e.toLowerCase()))
  let perms: drive.Permission[]
  try {
    perms = await drive.listPermissions(album.id)
  } catch {
    return emails
  }
  const failed: string[] = []
  for (const p of perms.filter((p) => targets.has(p.emailAddress?.toLowerCase() ?? '') && p.role !== 'owner' && p.role !== 'organizer')) {
    try {
      await drive.deletePermission(album.id, p.id)
    } catch {
      failed.push(p.emailAddress!.toLowerCase())
    }
  }
  return failed
}

async function createAlbum(name: string, emails: string[]): Promise<{ album: Album; failed: string[] }> {
  const created = await drive.createFolder({ id: 'root' }, name.trim())
  const album: Album = { id: created.id, name: created.name || name.trim() }
  return { album, failed: await grantAlbum(album, emails) }
}

/** 앨범을 정하고 권한을 맞춥니다. 문제가 생기면 [problems] 에 안내를 더합니다. */
async function applyAlbum(groupId: string, name: string, choice: ResourceChoice, current: Album | undefined, grantTo: string[], revokeFrom: string[], problems: string[]) {
  let album: Album
  if (choice.kind === 'New') {
    try {
      const r = await createAlbum(name, grantTo)
      album = r.album
      if (r.failed.length) problems.push(t('group_problem_album_share', r.failed.length))
    } catch {
      problems.push(t('group_problem_album_create'))
      return
    }
  } else {
    album = { id: choice.id, driveId: choice.driveId, name: choice.name }
    const failed = await grantAlbum(album, grantTo)
    if (failed.length) problems.push(t('group_problem_album_share', failed.length))
  }
  // 뺀 멤버는 지금(그대로 쓰는) 앨범 · 예전 앨범 모두에서 공유를 해제합니다.
  for (const a of [album, ...(current && current.id !== album.id ? [current] : [])]) {
    if ((await revokeAlbum(a, revokeFrom)).length) problems.push(t('group_problem_album_revoke'))
  }
  if (current?.id !== album.id || current.name !== album.name) {
    try {
      await api.setAlbum(groupId, album)
    } catch {
      problems.push(t('group_problem_album_save'))
    }
  }
}

/** 캘린더를 정하고 권한을 맞춥니다. 결과는 따로 안내합니다. */
async function applyCalendar(groupId: string, name: string, choice: ResourceChoice, current: GroupCalendar | undefined, grantTo: string[], revokeFrom: string[]) {
  let cal: GroupCalendar
  if (choice.kind === 'New') {
    try {
      const r = await createSharedCalendar(name, grantTo)
      if (r.failed.length) toast(t('group_problem_calendar_share', r.failed.length))
      cal = { id: r.calendar.id, name: r.calendar.name }
    } catch (e) {
      toast(t('group_problem_calendar_create', calendarErrorText(e)))
      return
    }
  } else {
    cal = { id: choice.id, name: choice.name }
    let failed = 0
    for (const e of grantTo) if (!(await shareCalendar(cal.id, e))) failed++
    if (failed) toast(t('group_problem_calendar_share_owner'))
  }
  for (const c of [cal, ...(current && current.id !== cal.id ? [current] : [])]) {
    for (const e of revokeFrom) await unshareCalendar(c.id, e)
  }
  if (current?.id !== cal.id || current.name !== cal.name) {
    try {
      await api.setCalendar(groupId, cal)
    } catch {
      toast(t('group_problem_calendar_save'))
    }
  }
}

/** 캘린더 권한이 있으면 [block] 을 바로, 없으면 동의 창을 띄운 뒤 실행합니다. */
async function requireCalendar(block: () => Promise<void>) {
  if (!hasCalendarScope() && !(await requestCalendarConsent())) return toast(t('group_problem_calendar_consent'))
  try {
    await block()
  } catch (e) {
    if (e instanceof CalendarException && e.error === 'NeedsConsent') toast(t('group_problem_calendar_consent'))
    else throw e
  }
}

// endregion

// region 만들기 · 고치기 · 지우기 · 나가기

export type EditorInput = {
  groupId: string | null
  name: string
  emails: string[]
  album: ResourceChoice
  calendar: ResourceChoice
}

/** 만들기 · 고치기 저장: 서버에 그룹을 저장한 뒤 앨범 · 캘린더를 정하고 멤버 권한을 맞춥니다. 성공하면 true. */
export async function saveGroup(e: EditorInput): Promise<boolean> {
  const name = GroupRule.normalizeName(e.name)
  if (!e.groupId) {
    let groupId: string
    try {
      groupId = await api.createGroup(name, e.emails)
    } catch (err) {
      showGroupError(err)
      return false
    }
    const problems: string[] = []
    await applyAlbum(groupId, name, e.album, undefined, e.emails, [], problems)
    toast(problems.length ? t('group_saved_with_problems', problems.join(' · ')) : t('group_created', name))
    // 새로 만든 그룹을 고릅니다.
    localStorage.setItem('uribom.group', groupId)
    useGroups.setState({ selectedId: groupId })
    await refreshGroups(true)
    await requireCalendar(() => applyCalendar(groupId, name, e.calendar, undefined, e.emails, []))
    await refreshGroups(true)
    return true
  }
  const groupId = e.groupId
  const before = useGroups.getState().groups.find((g) => g.id === groupId)
  let change: { added: string[]; removed: string[] }
  try {
    change = await api.updateGroup(groupId, name, e.emails)
  } catch (err) {
    showGroupError(err)
    return false
  }
  const problems: string[] = []
  // 앨범을 바꾸거나 새로 만들면 모든 멤버에게, 그대로면 새로 넣은 멤버에게만
  const albumChanged = resourceChanged(e.album, before?.album?.id)
  await applyAlbum(groupId, name, e.album, before?.album, grantTargets(albumChanged, e.emails, change.added), change.removed, problems)
  toast(problems.length ? t('group_saved_with_problems', problems.join(' · ')) : t('group_saved', name))
  await refreshGroups(true)
  const calendarChanged = resourceChanged(e.calendar, before?.calendar?.id)
  if (calendarChanged || change.added.length || change.removed.length) {
    await requireCalendar(() => applyCalendar(groupId, name, e.calendar, before?.calendar, grantTargets(calendarChanged, e.emails, change.added), change.removed))
    await refreshGroups(true)
  }
  return true
}

async function runBusy(block: () => Promise<void>) {
  if (useGroups.getState().busy) return
  useGroups.setState({ busy: true })
  try {
    await block()
  } finally {
    useGroups.setState({ busy: false })
  }
}

/** 그룹 지우기(그룹장만): 서버에서 지운 뒤 앨범 · 캘린더의 멤버 공유를 해제합니다(파일 · 일정은 남음). */
export function deleteGroup(g: Group) {
  return runBusy(async () => {
    const rest = others(g, useAuth.getState().email).map((m) => m.email)
    try {
      await api.deleteGroup(g.id)
    } catch (e) {
      return showGroupError(e)
    }
    toast(t('group_deleted', g.name))
    await refreshGroups(true)
    if (g.album) await revokeAlbum(g.album, rest)
    if (g.calendar && hasCalendarScope()) for (const e of rest) await unshareCalendar(g.calendar.id, e)
  })
}

export function leaveGroup(g: Group) {
  return runBusy(async () => {
    try {
      await api.leaveGroup(g.id)
      toast(t('group_left', g.name))
      await refreshGroups(true)
    } catch (e) {
      showGroupError(e)
    }
  })
}

/** 공유받은 그룹 캘린더를 내 Google 캘린더 목록에도 넣습니다. */
export function ensureGroupCalendarListed(g: Group | null) {
  if (g?.calendar && hasCalendarScope() && !isOwnerOf(g)) ensureInMyList(g.calendar.id)
}

function isOwnerOf(g: Group) {
  return g.ownerEmail === useAuth.getState().email
}

// endregion

// region 내 정보

export async function saveNickname(n: string): Promise<'ok' | 'taken' | 'fail'> {
  const name = NicknameRule.normalize(n)
  if (name === useGroups.getState().me?.nickname) return 'ok'
  let result: 'ok' | 'taken' | 'fail' = 'fail'
  await runBusy(async () => {
    try {
      await api.setNickname(name)
      toast(t('couple_nickname_saved', name))
      await refreshGroups(true)
      result = 'ok'
    } catch (e) {
      if ((e as { error?: string }).error === 'NicknameTaken') result = 'taken'
      showGroupError(e)
    }
  })
  return result
}

export function saveBirthday(date: string | null) {
  return runBusy(async () => {
    try {
      await api.setBirthday(date)
      toast(t('couple_birthday_saved'))
      await refreshGroups(true)
    } catch (e) {
      showGroupError(e)
    }
  })
}

/** 사진을 가운데 정사각형으로 잘라 512px JPEG 로 줄입니다. */
async function squareJpeg(blob: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' } as ImageBitmapOptions)
  const side = Math.min(bmp.width, bmp.height)
  const size = Math.min(512, side)
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  canvas.getContext('2d')!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, size, size)
  bmp.close()
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('jpeg'))), 'image/jpeg', 0.9))
}

/**
 * 내 프로필 사진 바꾸기: 내 드라이브 `우리봄/profile/<내 이메일>.jpg` 에 저장하고(있으면 내용만 바꿈),
 * 다른 그룹 멤버도 볼 수 있게 이 사진 파일에만 링크 보기 권한을 준 뒤 경로를 서버에 남깁니다.
 */
export async function uploadProfilePhoto(source: Blob | drive.Media) {
  const email = useGroups.getState().me?.email
  if (!email) return toast(t('couple_profile_photo_failed'))
  if (useGroups.getState().profileUploading) return toast(t('couple_profile_photo_uploading'))
  useGroups.setState({ profileUploading: true })
  toast(t('couple_profile_photo_uploading'))
  try {
    const raw = source instanceof Blob ? source : await drive.downloadBlob(source.id)
    const jpeg = await squareJpeg(raw).catch(() => {
      throw new drive.DriveException({ kind: 'Unsupported' })
    })
    const folderId = (await drive.appFolder({ id: 'root' }, [drive.APP_FOLDER, drive.PROFILE_FOLDER], true))!
    const name = `${email}.jpg`
    const existing = await drive.findChildImage(folderId, name)
    let fileId: string
    let version: string
    if (existing) {
      const r = await drive.replaceContent(existing, new Blob([jpeg], { type: 'image/jpeg' }))
      fileId = existing
      version = r.modifiedTime ?? String(Date.now())
    } else {
      const m = await drive.uploadFile(new Blob([jpeg], { type: 'image/jpeg' }), name, { id: folderId })
      fileId = m.id
      version = String(Date.now())
    }
    try {
      const perms = await drive.listPermissions(fileId)
      if (!perms.some((p) => p.type === 'anyone')) await drive.createPermission(fileId, { type: 'anyone', role: 'reader' })
    } catch {
      // 공유를 못 해도 내 화면에는 보입니다.
    }
    useGroups.setState((s) => ({ photoOverride: { ...s.photoOverride, [email]: `${drive.mediaUrl(fileId)}&v=${encodeURIComponent(version)}` } }))
    try {
      await api.setProfilePhoto(fileId, [drive.APP_FOLDER, drive.PROFILE_FOLDER, name].join('/'))
      toast(t('couple_profile_photo_saved'))
      refreshGroups(true)
    } catch {
      toast(t('couple_profile_photo_db_failed'))
    }
  } catch (e) {
    toast(e instanceof drive.DriveException ? t('couple_profile_photo_failed_reason', drive.driveErrorMessage(e)) : t('couple_profile_photo_failed'))
  } finally {
    useGroups.setState({ profileUploading: false })
  }
}

// endregion

export { GROUP_MAX_MEMBERS, GROUP_NAME_MAX, NICK_MAX, NICK_MIN }
