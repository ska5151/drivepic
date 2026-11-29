import { getToken, refreshToken } from './auth'
import { config, supabaseConfigured } from './config'
import { t } from '../strings'

/**
 * Supabase RPC(supabase/schema.sql). 모든 함수는 Google 액세스 토큰(p_token)을 받아 서버가 Google 에 본인을 확인합니다.
 * 서버가 알린 오류(예: `GROUP_FULL`)는 [GroupException] 으로 돌려줍니다.
 */

export type GroupError =
  | 'NotConfigured' | 'AuthRequired' | 'Network' | 'ServerSetup' | 'GoogleUnavailable'
  | 'NicknameInvalid' | 'NicknameTaken' | 'GroupNameInvalid' | 'GroupFull' | 'GroupLimit' | 'EmailInvalid'
  | 'GroupNotFound' | 'NotMember' | 'NotOwner' | 'OwnerCannotLeave' | 'CommentInvalid' | 'Unknown'

export class GroupException extends Error {
  constructor(readonly error: GroupError) {
    super(error)
  }
}

const CODES: Record<string, GroupError> = {
  NOT_AUTHENTICATED: 'AuthRequired',
  NICKNAME_INVALID: 'NicknameInvalid',
  NICKNAME_TAKEN: 'NicknameTaken',
  GOOGLE_UNAVAILABLE: 'GoogleUnavailable',
  GROUP_NAME_INVALID: 'GroupNameInvalid',
  GROUP_FULL: 'GroupFull',
  GROUP_LIMIT: 'GroupLimit',
  EMAIL_INVALID: 'EmailInvalid',
  GROUP_NOT_FOUND: 'GroupNotFound',
  NOT_MEMBER: 'NotMember',
  NOT_OWNER: 'NotOwner',
  OWNER_CANNOT_LEAVE: 'OwnerCannotLeave',
  COMMENT_INVALID: 'CommentInvalid',
  PGRST202: 'ServerSetup',
  '42883': 'ServerSetup',
  '42P01': 'ServerSetup',
  '3F000': 'ServerSetup',
}

export const NICK_MIN = 2
export const NICK_MAX = 12
export const GROUP_MAX_MEMBERS = 5
export const GROUP_NAME_MAX = 30

export function groupErrorText(e: unknown): string {
  const err: GroupError = e instanceof GroupException ? e.error : e instanceof TypeError ? 'Network' : 'Unknown'
  switch (err) {
    case 'NotConfigured': return t('couple_error_not_configured')
    case 'AuthRequired': return t('couple_error_auth')
    case 'Network': return t('couple_error_network')
    case 'ServerSetup': return t('couple_error_server_setup')
    case 'GoogleUnavailable': return t('couple_error_google_unavailable')
    case 'NicknameInvalid': return t('couple_nickname_rule', NICK_MIN, NICK_MAX)
    case 'NicknameTaken': return t('couple_error_nickname_taken')
    case 'GroupNameInvalid': return t('group_error_name', GROUP_NAME_MAX)
    case 'GroupFull': return t('group_error_full', GROUP_MAX_MEMBERS)
    case 'GroupLimit': return t('group_error_limit')
    case 'EmailInvalid': return t('group_error_email_invalid')
    case 'GroupNotFound': return t('group_error_not_found')
    case 'NotMember': return t('group_error_not_member')
    case 'NotOwner': return t('group_error_not_owner')
    case 'OwnerCannotLeave': return t('group_error_owner_leave')
    case 'CommentInvalid': return t('photo_comment_invalid')
    default: return t('couple_error_unknown')
  }
}

async function post(name: string, token: string, args: Record<string, unknown>): Promise<Response> {
  const headers: Record<string, string> = { apikey: config.supabaseAnonKey, 'Content-Type': 'application/json' }
  // 예전 anon 키(JWT)는 Authorization 에도 넣어야 합니다. 새 publishable 키(sb_publishable_…)는 apikey 만.
  if (config.supabaseAnonKey.startsWith('eyJ')) headers.Authorization = `Bearer ${config.supabaseAnonKey}`
  return fetch(`${config.supabaseUrl}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify({ p_token: token, ...args }) })
}

async function codeOf(r: Response): Promise<string> {
  try {
    const j = (await r.json()) as { message?: string; code?: string }
    const msg = j.message?.trim() ?? ''
    if (/^[A-Z_]+$/.test(msg)) return msg
    return j.code ?? ''
  } catch {
    return ''
  }
}

/** RPC 부르기. 서버가 토큰을 거절하면(NOT_AUTHENTICATED) 한 번 새 토큰으로 다시 보냅니다. */
export async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!supabaseConfigured) throw new GroupException('NotConfigured')
  let token: string
  try {
    token = await getToken()
  } catch {
    throw new GroupException('AuthRequired')
  }
  let r: Response
  try {
    r = await post(name, token, args)
    if (!r.ok) {
      const code = await codeOf(r.clone())
      if (code === 'NOT_AUTHENTICATED') {
        const renewed = await refreshToken(token).catch(() => null)
        if (!renewed) throw new GroupException('AuthRequired')
        r = await post(name, renewed, args)
      }
    }
  } catch (e) {
    if (e instanceof GroupException) throw e
    throw new GroupException('Network')
  }
  if (!r.ok) {
    const code = await codeOf(r)
    throw new GroupException(CODES[code] ?? (r.status === 404 ? 'ServerSetup' : 'Unknown'))
  }
  const text = await r.text()
  return (text ? JSON.parse(text) : null) as T
}

// region 서버 응답 모양

export type MemberDto = {
  email: string
  id?: string | null
  nickname?: string | null
  google_name?: string | null
  birthday?: string | null
  photo_file_id?: string | null
  photo_path?: string | null
  photo_updated_at?: string | null
  owner?: boolean
}

export type GroupDto = {
  id: string
  name: string
  owner_email: string
  album_id?: string | null
  album_drive_id?: string | null
  album_name?: string | null
  calendar_id?: string | null
  calendar_name?: string | null
  members: MemberDto[]
}

export type StateDto = { me: MemberDto | null; groups: GroupDto[] }

export type CommentDto = { id: string; body: string; mine: boolean; email?: string; created_at?: string; file_id?: string }
export type SocialDto = { hearts: { mine: boolean; email?: string }[]; comments: CommentDto[] }
export type MarkDto = { file_id: string; my_heart: boolean; other_heart: boolean; comments: number }

// endregion

export const api = {
  state: () => rpc<StateDto>('get_my_state'),
  nicknameAvailable: (nickname: string) => rpc<boolean>('is_nickname_available', { p_nickname: nickname }),
  setNickname: (nickname: string) => rpc<void>('set_nickname', { p_nickname: nickname }),
  setBirthday: (date: string | null) => rpc<void>('set_birthday', { p_date: date }),
  setProfilePhoto: (fileId: string | null, path: string | null) => rpc<void>('set_profile_photo', { p_file_id: fileId, p_path: path }),
  createGroup: (name: string, emails: string[]) => rpc<string>('group_create', { p_name: name, p_emails: emails }),
  updateGroup: (id: string, name: string, emails: string[]) =>
    rpc<{ added: string[]; removed: string[] }>('group_update', { p_group: id, p_name: name, p_emails: emails }),
  deleteGroup: (id: string) => rpc<void>('group_delete', { p_group: id }),
  leaveGroup: (id: string) => rpc<void>('group_leave', { p_group: id }),
  setAlbum: (id: string, album: { id: string; driveId?: string; name: string } | null) =>
    rpc<void>('group_set_album', { p_group: id, p_album_id: album?.id ?? null, p_album_drive_id: album?.driveId ?? null, p_album_name: album?.name ?? null }),
  setCalendar: (id: string, cal: { id: string; name: string } | null) =>
    rpc<void>('group_set_calendar', { p_group: id, p_calendar_id: cal?.id ?? null, p_calendar_name: cal?.name ?? null }),
  photoSocial: (group: string, fileId: string) => rpc<SocialDto>('get_photo_social', { p_group: group, p_file_id: fileId }),
  photoMarks: (group: string) => rpc<MarkDto[]>('get_photo_marks', { p_group: group }),
  recentComments: (group: string, limit = 200) => rpc<CommentDto[]>('get_recent_comments', { p_group: group, p_limit: limit }),
  setHeart: (group: string, fileId: string, on: boolean) => rpc<void>('set_photo_heart', { p_group: group, p_file_id: fileId, p_on: on }),
  addComment: (group: string, fileId: string, body: string) => rpc<string>('add_photo_comment', { p_group: group, p_file_id: fileId, p_body: body }),
  deleteComment: (id: string) => rpc<void>('delete_photo_comment', { p_id: id }),
}
