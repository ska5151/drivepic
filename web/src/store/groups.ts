import { create } from 'zustand'
import { api, groupErrorText, GroupException, type GroupDto, type GroupError, type MemberDto } from '../lib/supabase'
import { supabaseConfigured } from '../lib/config'
import { mediaUrl } from '../lib/drive'
import { EventMine, memberTint, type Tint } from '../theme'
import { toast } from '../components/pm'
import { readCache, writeCache } from '../lib/cache'

/** 그룹 멤버 한 사람(나 포함). 앱에 로그인한 적이 없으면 [registered] 가 false 이고 이메일만 있습니다. */
export type Member = {
  email: string
  id?: string
  nickname?: string
  googleName?: string
  birthday?: string
  photoFileId?: string
  photoUpdatedAt?: string
  owner: boolean
  registered: boolean
  displayName: string
}

export type Album = { id: string; driveId?: string; name: string }
export type GroupCalendar = { id: string; name: string }

export type Group = {
  id: string
  name: string
  ownerEmail: string
  members: Member[]
  album?: Album
  calendar?: GroupCalendar
}

export type PhotoComment = { id: string; body: string; mine: boolean; createdAt?: number; authorEmail?: string }
export type PhotoSocial = { myHeart: boolean; otherHearts: string[]; comments: PhotoComment[] }
export type PhotoMark = { myHeart: boolean; otherHeart: boolean; comments: number }
export type FeedComment = { fileId: string; comment: PhotoComment }

function toMember(d: MemberDto): Member {
  const nickname = d.nickname?.trim() || undefined
  const googleName = d.google_name?.trim() || undefined
  return {
    email: d.email.toLowerCase(),
    id: d.id ?? undefined,
    nickname,
    googleName,
    birthday: d.birthday ?? undefined,
    photoFileId: d.photo_file_id ?? undefined,
    photoUpdatedAt: d.photo_updated_at ?? undefined,
    owner: !!d.owner,
    registered: !!d.id,
    displayName: nickname ?? googleName ?? d.email.split('@')[0],
  }
}

function toGroup(d: GroupDto): Group {
  return {
    id: d.id,
    name: d.name,
    ownerEmail: d.owner_email.toLowerCase(),
    members: (d.members ?? []).map(toMember),
    album: d.album_id ? { id: d.album_id, driveId: d.album_drive_id ?? undefined, name: d.album_name ?? '' } : undefined,
    calendar: d.calendar_id ? { id: d.calendar_id, name: d.calendar_name ?? '' } : undefined,
  }
}

const SELECTED_KEY = 'uribom.group'

type GroupsState = {
  configured: boolean
  loaded: boolean
  loading: boolean
  error: GroupError | null
  me: Member | null
  groups: Group[]
  selectedId: string | null
  busy: boolean
  profileUploading: boolean
  /** 방금 바꾼 내 사진(서버 상태를 다시 받기 전에도 바로 보이게): 이메일 → 주소. */
  photoOverride: Record<string, string>
  social: Record<string, PhotoSocial>
  marks: Record<string, PhotoMark>
  feed: FeedComment[] | null
  feedLoading: boolean
  commentSending: boolean
}

export const useGroups = create<GroupsState>(() => ({
  configured: supabaseConfigured,
  loaded: false,
  loading: false,
  error: null,
  me: null,
  groups: [],
  selectedId: localStorage.getItem(SELECTED_KEY),
  busy: false,
  profileUploading: false,
  photoOverride: {},
  social: {},
  marks: {},
  feed: null,
  feedLoading: false,
  commentSending: false,
}))

// region 읽기 도우미

export function selectedGroup(s: GroupsState = useGroups.getState()): Group | null {
  return s.groups.find((g) => g.id === s.selectedId) ?? s.groups[0] ?? null
}

export function useSelectedGroup(): Group | null {
  return useGroups((s) => s.groups.find((g) => g.id === s.selectedId) ?? s.groups[0] ?? null)
}

export function isOwner(g: Group | null | undefined, email: string | null | undefined): boolean {
  return !!g && !!email && g.ownerEmail === email.toLowerCase()
}

export function others(g: Group | null | undefined, myEmail: string | null | undefined): Member[] {
  return (g?.members ?? []).filter((m) => m.email !== myEmail?.toLowerCase())
}

/** 나와 모든 그룹 멤버(이메일 → 프로필). 같은 사람이 여러 그룹에 있으면 로그인한 쪽 정보를 씁니다. */
export function profilesByEmail(s: GroupsState = useGroups.getState()): Map<string, Member> {
  const out = new Map<string, Member>()
  ;[...(s.me ? [s.me] : []), ...s.groups.flatMap((g) => g.members)].forEach((p) => {
    if (p.email && !out.get(p.email)?.registered) out.set(p.email, p)
  })
  return out
}

/** [email] 의 화면 이름(멤버가 아니면 이메일 앞부분). */
export function nameOf(email?: string | null, s: GroupsState = useGroups.getState()): string {
  if (!email) return ''
  return profilesByEmail(s).get(email.toLowerCase())?.displayName ?? email.split('@')[0]
}

/** [email] 의 프로필 사진 주소(없으면 null). 사진을 바꿀 때마다 주소 끝(v=)이 달라져 새로 받습니다. */
export function photoOf(email?: string | null, s: GroupsState = useGroups.getState()): string | null {
  if (!email) return null
  const e = email.toLowerCase()
  if (s.photoOverride[e]) return s.photoOverride[e]
  const p = profilesByEmail(s).get(e)
  return p?.photoFileId ? `${mediaUrl(p.photoFileId)}&v=${encodeURIComponent(p.photoUpdatedAt ?? '')}` : null
}

/** 멤버 색: 나 = 하늘, 다른 멤버 = 그룹에 넣은 순서대로(그룹에 없으면 null). */
export function tintOf(email: string | null | undefined, g: Group | null | undefined, myEmail: string | null | undefined): Tint | null {
  if (!email) return null
  const e = email.toLowerCase()
  if (e === myEmail?.toLowerCase()) return EventMine
  const i = others(g, myEmail).findIndex((m) => m.email === e)
  return i >= 0 ? memberTint(i) : null
}

// endregion

// region 서버 상태

let lastRefresh = 0

/** 서버 상태(내 프로필 · 그룹)를 다시 받습니다. 처음 부르면 서버에 내 프로필이 만들어집니다. */
export async function refreshGroups(force = false) {
  if (!supabaseConfigured) return useGroups.setState({ configured: false, loaded: true })
  if (!force && Date.now() - lastRefresh < 15_000) return
  lastRefresh = Date.now()
  const before = selectedGroup()?.id
  useGroups.setState({ loading: true })
  try {
    const st = await api.state()
    const groups = (st.groups ?? []).map(toGroup)
    const sel = useGroups.getState().selectedId
    const me = st.me ? toMember(st.me) : null
    useGroups.setState({
      me,
      groups,
      selectedId: groups.some((g) => g.id === sel) ? sel : groups[0]?.id ?? null,
      loaded: true,
      loading: false,
      error: null,
    })
    if (me) writeCache<GroupsCache>('groups.' + me.email, { me, groups })
  } catch (e) {
    useGroups.setState({ loading: false, error: e instanceof GroupException ? e.error : 'Unknown' })
  }
  if (selectedGroup()?.id !== before) clearSocial()
  loadMarks()
}

type GroupsCache = { me: Member; groups: Group[] }

/**
 * 앱을 열 때: 서버에서 받기 전에 지난번 그룹 상태를 먼저 보여 줍니다(그룹 앨범 · 캘린더를 바로 열 수 있게).
 * 바로 뒤에 refreshGroups 가 서버 상태로 바꿉니다.
 */
export function hydrateGroups(email: string) {
  if (useGroups.getState().loaded) return
  const c = readCache<GroupsCache>('groups.' + email.toLowerCase())
  if (!c) return
  const sel = useGroups.getState().selectedId
  useGroups.setState({
    me: c.me,
    groups: c.groups,
    selectedId: c.groups.some((g) => g.id === sel) ? sel : c.groups[0]?.id ?? null,
    loaded: true,
  })
}

export function selectGroup(id: string) {
  if (selectedGroup()?.id === id) return
  localStorage.setItem(SELECTED_KEY, id)
  useGroups.setState({ selectedId: id })
  clearSocial()
  loadMarks()
}

function clearSocial() {
  useGroups.setState({ social: {}, marks: {}, feed: null })
}

export function resetGroups() {
  useGroups.setState({ loaded: false, me: null, groups: [], error: null, social: {}, marks: {}, feed: null, photoOverride: {} })
}

export function showGroupError(e: unknown) {
  toast(groupErrorText(e))
}

// endregion

// region 사진 하트 · 댓글(고른 그룹, 그룹 앨범이 있을 때만)

function socialGroupId(): string | null {
  const g = selectedGroup()
  return g?.album ? g.id : null
}

function markOf(s: PhotoSocial): PhotoMark {
  return { myHeart: s.myHeart, otherHeart: s.otherHearts.length > 0, comments: s.comments.length }
}

function withMark(marks: Record<string, PhotoMark>, fileId: string, s: PhotoSocial) {
  const m = markOf(s)
  const next = { ...marks }
  if (!m.myHeart && !m.otherHeart && m.comments === 0) delete next[fileId]
  else next[fileId] = m
  return next
}

export async function loadMarks() {
  const id = socialGroupId()
  if (!id) return useGroups.setState({ marks: {} })
  try {
    const list = await api.photoMarks(id)
    if (socialGroupId() !== id) return
    const marks: Record<string, PhotoMark> = {}
    ;(list ?? []).forEach((m) => { marks[m.file_id] = { myHeart: m.my_heart, otherHeart: m.other_heart, comments: m.comments } })
    useGroups.setState({ marks })
  } catch {
    // 표시만 빠집니다.
  }
}

export async function loadSocial(fileId: string) {
  const id = socialGroupId()
  if (!id) return
  try {
    const r = await api.photoSocial(id, fileId)
    if (socialGroupId() !== id) return
    const social: PhotoSocial = {
      myHeart: r.hearts.some((h) => h.mine),
      otherHearts: r.hearts.filter((h) => !h.mine).map((h) => (h.email ?? '').toLowerCase()),
      comments: r.comments.map((c) => ({ id: c.id, body: c.body, mine: c.mine, createdAt: c.created_at ? Date.parse(c.created_at) : undefined, authorEmail: c.email?.toLowerCase() })),
    }
    useGroups.setState((s) => ({ social: { ...s.social, [fileId]: social }, marks: withMark(s.marks, fileId, social) }))
  } catch {
    // 하트 · 댓글 없이 봅니다.
  }
}

/** 하트 켜기 · 끄기. 누르자마자 화면에 반영하고, 실패하면 되돌립니다. */
export async function toggleHeart(fileId: string) {
  const id = socialGroupId()
  if (!id) return
  const before = useGroups.getState().social[fileId] ?? { myHeart: false, otherHearts: [], comments: [] }
  const after = { ...before, myHeart: !before.myHeart }
  useGroups.setState((s) => ({ social: { ...s.social, [fileId]: after }, marks: withMark(s.marks, fileId, after) }))
  try {
    await api.setHeart(id, fileId, after.myHeart)
  } catch (e) {
    useGroups.setState((s) => ({ social: { ...s.social, [fileId]: before }, marks: withMark(s.marks, fileId, before) }))
    showGroupError(e)
  }
}

export async function addComment(fileId: string, text: string): Promise<boolean> {
  const id = socialGroupId()
  if (!id || useGroups.getState().commentSending) return false
  useGroups.setState({ commentSending: true })
  try {
    await api.addComment(id, fileId, text)
    loadSocial(fileId)
    if (useGroups.getState().feed) loadFeed()
    return true
  } catch (e) {
    showGroupError(e)
    return false
  } finally {
    useGroups.setState({ commentSending: false })
  }
}

export async function deleteComment(fileId: string, commentId: string) {
  try {
    await api.deleteComment(commentId)
    loadSocial(fileId)
    if (useGroups.getState().feed) loadFeed()
  } catch (e) {
    showGroupError(e)
  }
}

export async function loadFeed() {
  const id = socialGroupId()
  if (!id) return useGroups.setState({ feed: [], feedLoading: false })
  useGroups.setState({ feedLoading: true })
  try {
    const list = await api.recentComments(id, 200)
    if (socialGroupId() !== id) return
    useGroups.setState({
      feed: (list ?? []).map((c) => ({
        fileId: c.file_id ?? '',
        comment: { id: c.id, body: c.body, mine: c.mine, createdAt: c.created_at ? Date.parse(c.created_at) : undefined, authorEmail: c.email?.toLowerCase() },
      })),
      feedLoading: false,
    })
  } catch (e) {
    useGroups.setState({ feedLoading: false })
    showGroupError(e)
  }
}

// endregion
