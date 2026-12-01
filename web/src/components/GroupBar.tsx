import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { C, EventMine, body, jua, memberTint } from '../theme'
import { Icon, type IconName } from '../icons'
import { t } from '../strings'
import { useAuth } from '../lib/auth'
import * as drive from '../lib/drive'
import { CalendarException, type CalendarInfo } from '../lib/calendar'
import { groupErrorText, GroupException } from '../lib/supabase'
import {
  BlossomLoader, CardDivider, ConfirmDialog, Dialog, DialogButtons, DialogTitle, OneLine, OutlineButton, PinkButton, RingAvatar, TextField,
} from './pm'
import {
  isOwner, others, photoOf, profilesByEmail, refreshGroups, selectGroup, useGroups, useSelectedGroup, type Group,
} from '../store/groups'
import {
  GROUP_MAX_MEMBERS, GROUP_NAME_MAX, GroupRule, albumCandidates, calendarCandidates, deleteGroup, leaveGroup, saveGroup, type ResourceChoice,
} from '../store/groupActions'
import { hasCalendarScope, requestCalendarConsent } from '../lib/auth'
import { useWide } from '../lib/layout'
import { create } from 'zustand'

/** 그룹 고르기 띠 높이. */
export const GROUP_BAR_HEIGHT = 60

/** 그룹 창(목록 · 만들기 · 고치기)을 어디서든 엽니다. */
export const useGroupUi = create<{ picker: boolean; editor: Group | 'new' | null }>(() => ({ picker: false, editor: null }))
export const openGroupPicker = () => useGroupUi.setState({ picker: true })
export const openGroupEditor = (g: Group | null) => useGroupUi.setState({ editor: g ?? 'new', picker: false })

/**
 * 일정 · 앨범 탭 맨 위 그룹 고르기 띠: 고른 그룹의 멤버 프로필(겹침) · 이름 ▾ · 오른쪽 "+"(새 그룹).
 * 여기서 고른 그룹은 모든 탭이 함께 씁니다.
 * 웹(PC) 배치에서는 탭 맨 위 대신 왼쪽 사이드바에 한 번만 둡니다([inSidebar]).
 */
export function GroupBar({ inSidebar = false }: { inSidebar?: boolean }) {
  const configured = useGroups((s) => s.configured)
  const group = useSelectedGroup()
  const wide = useWide()
  if (!configured || wide !== inSidebar) return null
  return (
    <div style={{ height: inSidebar ? 52 : GROUP_BAR_HEIGHT, padding: inSidebar ? 0 : '8px 12px 8px 14px', display: 'flex', alignItems: 'center', gap: inSidebar ? 8 : 10, flex: 'none' }}>
      <button
        type="button"
        className="press"
        aria-label={t('group_bar_pick_desc')}
        onClick={() => (group ? openGroupPicker() : openGroupEditor(null))}
        style={{
          ['--press-scale' as string]: 0.98, flex: 1, minWidth: 0, height: '100%', borderRadius: 999, background: '#fff', border: `1px solid ${C.Biscuit}`,
          padding: '5px 12px 5px 6px', display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left',
        }}
      >
        {group ? (
          <>
            <MemberStack group={group} avatar={28} max={3} more />
            <GroupBarTitle name={group.name} members={group.members.length} />
            <Icon name="ChevronDown" size={18} color={C.MilkTeaText} />
          </>
        ) : (
          <>
            <div style={{ width: 30, height: 30, borderRadius: '50%', background: C.CoralSoft, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
              <Icon name="Plus" size={16} color={C.CoralDeep} />
            </div>
            <OneLine text={t('group_bar_empty')} style={{ ...jua(14.5), color: C.Cocoa, flex: 1 }} />
          </>
        )}
      </button>
      <button
        type="button"
        className="press"
        aria-label={t('group_new')}
        onClick={() => openGroupEditor(null)}
        style={{ ['--press-scale' as string]: 0.92, width: 38, height: 38, borderRadius: '50%', background: C.CoralSoft, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}
      >
        <Icon name="Plus" size={18} color={C.CoralDeep} />
      </button>
    </div>
  )
}

/**
 * 띠의 그룹 이름: 두 줄까지 보입니다. 한 줄에 들어가면 아래에 "멤버 N명"을, 두 줄로 넘어가면 그 줄을 숨겨
 * 띠 높이(GROUP_BAR_HEIGHT)를 그대로 둡니다.
 */
function GroupBarTitle({ name, members }: { name: string; members: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [twoLines, setTwoLines] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    // 한 줄 높이(15px × 1.12)의 1.5배를 넘으면 두 줄로 넘어간 것
    const check = () => setTwoLines(el.offsetHeight > 15 * 1.12 * 1.5)
    check()
    const ro = new ResizeObserver(check)
    ro.observe(el)
    return () => ro.disconnect()
  }, [name])
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div
        ref={ref}
        title={name}
        style={{
          ...jua(15, 1.12), color: C.Cocoa, wordBreak: 'keep-all', overflowWrap: 'anywhere',
          display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
        }}
      >
        {name}
      </div>
      {!twoLines && <OneLine text={t('group_bar_members', members)} style={{ ...body(11, 1.2), color: C.CocoaHint }} />}
    </div>
  )
}

/**
 * 그룹 멤버 프로필을 겹쳐 보여 줍니다(나 = 하늘, 다른 멤버 = 넣은 순서대로 색).
 * [more] 면 [max] 명을 넘는 멤버 수를 끝에 "+N" 으로 보여 줍니다.
 */
export function MemberStack({ group, avatar, max = 4, more = false }: { group: Group; avatar: number; max?: number; more?: boolean }) {
  const me = useAuth((s) => s.email)
  useGroups((s) => s.photoOverride)
  useGroups((s) => s.groups)
  const rest = others(group, me)
  const ordered = [...group.members].sort((a, b) => (a.email === me ? 0 : 1) - (b.email === me ? 0 : 1))
  const shown = ordered.slice(0, max)
  const step = avatar * 0.62
  const extra = more ? ordered.length - shown.length : 0
  return (
    <div style={{ position: 'relative', width: avatar + step * Math.max(0, shown.length - 1 + (extra > 0 ? 1 : 0)), height: avatar, flex: 'none' }}>
      {shown.map((m, i) => {
        const tint = m.email === me ? EventMine : memberTint(rest.findIndex((x) => x.email === m.email))
        return (
          <div key={m.email} style={{ position: 'absolute', left: step * i, top: 0 }}>
            <RingAvatar name={m.displayName} photo={photoOf(m.email)} size={avatar} tint={tint} />
          </div>
        )
      })}
      {extra > 0 && (
        <div
          style={{
            position: 'absolute', left: step * shown.length, top: 0, width: avatar, height: avatar, borderRadius: '50%', background: C.Oat,
            border: '1.5px solid #fff', display: 'flex', alignItems: 'center', justifyContent: 'center', ...jua(avatar * 0.4), color: C.MilkTeaText,
          }}
        >
          +{extra}
        </div>
      )}
    </div>
  )
}

/** 그룹 창들: 그룹 목록 · 만들기/고치기 · 지우기/나가기 확인. 앱에 한 번만 둡니다. */
export function GroupDialogs() {
  const { picker, editor } = useGroupUi()
  const [deleting, setDeleting] = useState<Group | null>(null)
  const [leaving, setLeaving] = useState<Group | null>(null)
  const close = () => useGroupUi.setState({ picker: false })
  return (
    <>
      {picker && (
        <GroupPickerDialog
          onSelect={(g) => { selectGroup(g.id); close() }}
          onEdit={(g) => openGroupEditor(g)}
          onDelete={setDeleting}
          onLeave={setLeaving}
          onCreate={() => openGroupEditor(null)}
          onClose={close}
        />
      )}
      {editor && <GroupEditorDialog key={editor === 'new' ? 'new' : editor.id} group={editor === 'new' ? null : editor} onClose={() => useGroupUi.setState({ editor: null })} />}
      {deleting && (
        <ConfirmDialog
          title={t('group_delete_title', deleting.name)}
          text={t('group_delete_text')}
          confirmLabel={t('group_delete')}
          icon="TrashLines"
          onConfirm={() => { const g = deleting; setDeleting(null); close(); deleteGroup(g) }}
          onClose={() => setDeleting(null)}
        />
      )}
      {leaving && (
        <ConfirmDialog
          title={t('group_leave_title', leaving.name)}
          text={t('group_leave_text')}
          confirmLabel={t('group_leave')}
          onConfirm={() => { const g = leaving; setLeaving(null); close(); leaveGroup(g) }}
          onClose={() => setLeaving(null)}
        />
      )}
    </>
  )
}

function SmallTag({ text }: { text: string }) {
  return (
    <span style={{ ...jua(10.5), color: C.CoralDeep, borderRadius: 999, background: C.CoralSoft, padding: '1px 6px', whiteSpace: 'nowrap', flex: 'none' }}>{text}</span>
  )
}

function IconAction({ icon, label, tint, onClick }: { icon: IconName; label: string; tint: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="press"
      aria-label={label}
      title={label}
      onClick={(e) => { e.stopPropagation(); onClick() }}
      style={{ ['--press-scale' as string]: 0.9, width: 30, height: 30, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}
    >
      <Icon name={icon} size={17} color={tint} />
    </button>
  )
}

/** 그룹 목록: 고르기 · (그룹장) 수정 · 삭제 · (멤버) 나가기 · 새 그룹 만들기. */
function GroupPickerDialog({ onSelect, onEdit, onDelete, onLeave, onCreate, onClose }: {
  onSelect: (g: Group) => void; onEdit: (g: Group) => void; onDelete: (g: Group) => void; onLeave: (g: Group) => void; onCreate: () => void; onClose: () => void
}) {
  const groups = useGroups((s) => s.groups)
  const selected = useSelectedGroup()
  const me = useAuth((s) => s.email)
  return (
    <Dialog onClose={onClose} centered={false} maxWidth={360}>
      <DialogTitle text={t('group_picker_title')} />
      {/* 그룹마다 카드 하나: 이름(길면 두 줄까지) · 그룹장 · 멤버 · 아래에 수정 · 삭제(그룹장) 또는 나가기 */}
      <div className="scroll" style={{ maxHeight: 400, display: 'flex', flexDirection: 'column', gap: 8, padding: 1 }}>
        {groups.map((g) => (
          <GroupCard
            key={g.id}
            group={g}
            on={g.id === selected?.id}
            owner={isOwner(g, me)}
            me={me}
            onSelect={() => onSelect(g)}
            onEdit={() => onEdit(g)}
            onDelete={() => onDelete(g)}
            onLeave={() => onLeave(g)}
          />
        ))}
      </div>
      <div
        role="button"
        onClick={onCreate}
        style={{
          borderRadius: 18, background: C.CoralMist, border: '1px solid rgba(255,143,163,0.45)', padding: '12px 14px',
          display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer',
        }}
      >
        <Icon name="Plus" size={18} color={C.CoralDeep} />
        <div style={{ flex: 1 }}>
          <div style={{ ...body(14.5, undefined, true), color: C.Cocoa }}>{t('group_picker_create')}</div>
          <div style={{ ...body(11.5, 1.35), color: C.CocoaHint }}>{t('group_picker_create_desc', GROUP_MAX_MEMBERS)}</div>
        </div>
      </div>
      <DialogButtons>
        <OutlineButton text={t('couple_close')} onClick={onClose} style={{ flex: 1 }} />
      </DialogButtons>
    </Dialog>
  )
}

/** 그룹 목록의 카드 한 장. 고른 그룹은 분홍 테두리 · 오른쪽 위 체크. */
function GroupCard({ group, on, owner, me, onSelect, onEdit, onDelete, onLeave }: {
  group: Group; on: boolean; owner: boolean; me: string | null; onSelect: () => void; onEdit: () => void; onDelete: () => void; onLeave: () => void
}) {
  const names = group.members.map((m) => (m.email === me ? t('group_me_badge') : m.displayName)).join(', ')
  return (
    <div
      role="button"
      aria-pressed={on}
      className="press"
      onClick={onSelect}
      style={{
        ['--press-scale' as string]: 0.98, position: 'relative', flex: 'none', borderRadius: 20, cursor: 'pointer',
        background: on ? C.CoralMist : '#fff', border: `1.5px solid ${on ? C.CoralPink : C.Biscuit}`,
        boxShadow: on ? '0 3px 10px rgba(255,143,163,0.22)' : 'none', padding: '12px 14px 10px',
        display: 'flex', flexDirection: 'column', gap: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, paddingRight: on ? 26 : 0 }}>
        <div
          style={{
            ...jua(16, 1.3), color: C.Cocoa, flex: 1, minWidth: 0, wordBreak: 'keep-all', overflowWrap: 'anywhere',
            display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
          }}
        >
          {group.name}
        </div>
        {owner && <span style={{ marginTop: 2 }}><SmallTag text={t('group_owner_badge')} /></span>}
      </div>
      {on && (
        <div style={{ position: 'absolute', top: 10, right: 10, width: 22, height: 22, borderRadius: '50%', background: C.CoralPink, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="Check" size={13} color="#fff" />
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
        <MemberStack group={group} avatar={26} max={5} />
        <OneLine text={names} style={{ ...body(12, 1.3), color: C.CocoaMuted, flex: 1 }} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
        {owner ? (
          <>
            <CardAction icon="Edit" label={t('web_group_edit_short')} aria={t('group_edit')} color={C.MilkTeaText} background={C.Oat} onClick={onEdit} />
            <CardAction icon="Trash" label={t('group_delete')} color={C.DangerText} background={C.CoralWash} onClick={onDelete} />
          </>
        ) : (
          <CardAction icon="Logout" label={t('group_leave')} color={C.DangerText} background={C.CoralWash} onClick={onLeave} />
        )}
      </div>
    </div>
  )
}

function CardAction({ icon, label, aria, color, background, onClick }: { icon: IconName; label: string; aria?: string; color: string; background: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="press"
      aria-label={aria ?? label}
      onClick={(e) => { e.stopPropagation(); onClick() }}
      style={{ ['--press-scale' as string]: 0.95, height: 30, borderRadius: 999, background, padding: '0 11px 0 9px', display: 'flex', alignItems: 'center', gap: 4, flex: 'none' }}
    >
      <Icon name={icon} size={14} color={color} />
      <span style={{ ...jua(12.5), color, whiteSpace: 'nowrap' }}>{label}</span>
    </button>
  )
}

function FieldLabel({ text, style }: { text: string; style?: React.CSSProperties }) {
  return <div style={{ ...jua(13.5), color: C.MilkTeaText, padding: '4px 0 0 4px', ...style }}>{text}</div>
}

/** 공유 공간 목록(앨범 후보 찾기용). 새로 공유받은 폴더도 보이도록 5분이 지나면 다시 받습니다. */
let spacesCache: { at: number; list: Promise<drive.Folder[]> } | null = null
function spaces(): Promise<drive.Folder[]> {
  if (!spacesCache || Date.now() - spacesCache.at > 5 * 60_000) {
    const list = drive.listSpaces()
    spacesCache = { at: Date.now(), list }
    list.catch(() => { spacesCache = null })
  }
  return spacesCache.list
}

/** 그룹 만들기 · 고치기 창: 이름 · 멤버(이메일) · 앨범 · 캘린더. */
function GroupEditorDialog({ group, onClose }: { group: Group | null; onClose: () => void }) {
  const myEmail = useAuth((s) => s.email)
  const me = useGroups((s) => s.me)
  const isNew = group === null
  const [name, setName] = useState(group?.name ?? '')
  const [emails, setEmails] = useState<string[]>(group ? others(group, myEmail).map((m) => m.email) : [])
  const [emailInput, setEmailInput] = useState('')
  const [emailError, setEmailError] = useState<string | null>(null)
  const [album, setAlbum] = useState<ResourceChoice>(group?.album ? { kind: 'Existing', id: group.album.id, name: group.album.name, driveId: group.album.driveId } : { kind: 'New' })
  const [calendar, setCalendar] = useState<ResourceChoice>(group?.calendar ? { kind: 'Existing', ...group.calendar } : { kind: 'New' })
  const [albumPicked, setAlbumPicked] = useState(!!group?.album)
  const [calendarPicked, setCalendarPicked] = useState(!!group?.calendar)
  const [albumCands, setAlbumCands] = useState<drive.Folder[] | null>(null)
  const [calCands, setCalCands] = useState<CalendarInfo[] | null>(null)
  const [needsConsent, setNeedsConsent] = useState(false)
  const [saving, setSaving] = useState(false)
  const [consentTick, setConsentTick] = useState(0)
  const picked = useRef({ albumPicked, calendarPicked })
  picked.current = { albumPicked, calendarPicked }
  const full = emails.length >= GROUP_MAX_MEMBERS - 1
  const canSave = !saving && GroupRule.isValidName(name)

  // 멤버가 바뀔 때마다 이미 멤버 모두와 공유된 앨범 · 캘린더를 다시 찾습니다(0.6초 뒤).
  useEffect(() => {
    let live = true
    setAlbumCands(null)
    setCalCands(null)
    const h = setTimeout(async () => {
      albumCandidates(await spaces().catch(() => []), emails).then((found) => {
        if (!live) return
        setAlbumCands(found)
        if (!picked.current.albumPicked) setAlbum(found[0] ? { kind: 'Existing', id: found[0].id, name: found[0].name, driveId: found[0].driveId } : { kind: 'New' })
      })
      calendarCandidates(emails).then(
        (found) => {
          if (!live) return
          setCalCands(found)
          setNeedsConsent(false)
          if (!picked.current.calendarPicked) setCalendar(found[0] ? { kind: 'Existing', id: found[0].id, name: found[0].name } : { kind: 'New' })
        },
        (e) => {
          if (!live) return
          setCalCands([])
          setNeedsConsent(e instanceof CalendarException && e.error === 'NeedsConsent')
        },
      )
    }, 600)
    return () => { live = false; clearTimeout(h) }
  }, [emails, consentTick])

  const addEmail = (): boolean => {
    const email = GroupRule.normalizeEmail(emailInput)
    if (!email) return true
    const error = !GroupRule.isValidEmail(email) ? t('group_error_email_invalid')
      : email === myEmail ? t('group_error_email_self')
        : emails.includes(email) ? t('group_error_email_duplicate')
          : full ? t('group_error_full', GROUP_MAX_MEMBERS) : null
    if (error) {
      setEmailError(error)
      return false
    }
    setEmails([...emails, email])
    setEmailInput('')
    setEmailError(null)
    return true
  }

  const save = async () => {
    if (!canSave) return
    let list = emails
    if (emailInput.trim()) {
      const email = GroupRule.normalizeEmail(emailInput)
      if (!addEmail()) return
      list = [...emails, email]
    }
    setSaving(true)
    // 캘린더 권한이 없으면 지금(버튼을 누른 직후) 동의를 받습니다. 저장 작업을 마친 뒤에 띄우면 브라우저가 창을 막습니다.
    if (!hasCalendarScope()) await requestCalendarConsent()
    const ok = await saveGroup({ groupId: group?.id ?? null, name, emails: list, album, calendar })
    setSaving(false)
    if (ok) onClose()
  }

  const profiles = profilesByEmail()
  const folderName = GroupRule.normalizeName(name) || t('group_editor_name_placeholder_short')
  return (
    <Dialog onClose={() => { if (!saving) onClose() }} centered={false} maxWidth={380}>
      <DialogTitle text={isNew ? t('group_editor_new_title') : t('group_editor_edit_title')} />
      <div className="scroll" style={{ maxHeight: 500, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <FieldLabel text={t('group_editor_name')} />
        <TextField
          value={name}
          onChange={(v) => setName(v.slice(0, GROUP_NAME_MAX + 4))}
          placeholder={t('group_editor_name_placeholder')}
          autoFocus={isNew}
          suffix={`${GroupRule.normalizeName(name).length}/${GROUP_NAME_MAX}`}
        />
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <FieldLabel text={t('group_editor_members')} style={{ flex: 1 }} />
          <span style={{ ...body(11.5), color: C.CocoaHint }}>{t('group_editor_members_count', emails.length + 1, GROUP_MAX_MEMBERS)}</span>
        </div>
        <div style={{ borderRadius: 16, border: `1px solid ${C.Biscuit}`, overflow: 'hidden', flex: 'none' }}>
          <MemberLine
            name={me?.displayName ?? ''}
            email={myEmail ?? ''}
            tag={isNew || isOwner(group, myEmail) ? t('group_owner_badge') : null}
            index={-1}
          />
          {emails.map((email, i) => {
            const p = group?.members.find((m) => m.email === email && m.registered) ?? (profiles.get(email)?.registered ? profiles.get(email) : undefined)
            return (
              <div key={email}>
                <CardDivider />
                <MemberLine
                  name={p?.displayName ?? email.split('@')[0]}
                  email={email}
                  note={p ? null : t('group_editor_not_registered')}
                  index={i}
                  onRemove={() => setEmails(emails.filter((x) => x !== email))}
                />
              </div>
            )
          })}
        </div>
        {!full && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <TextField
              value={emailInput}
              onChange={(v) => { setEmailInput(v.slice(0, 120)); setEmailError(null) }}
              placeholder={t('group_editor_email_placeholder')}
              type="email"
              inputMode="email"
              onEnter={addEmail}
            />
            <button
              type="button"
              className="press"
              disabled={!emailInput.trim()}
              onClick={addEmail}
              style={{
                height: 48, borderRadius: 16, padding: '0 16px', flex: 'none', background: emailInput.trim() ? C.CoralPink : C.Oat,
                color: emailInput.trim() ? '#fff' : C.CocoaHint, ...jua(14.5),
              }}
            >
              {t('group_editor_add')}
            </button>
          </div>
        )}
        {emailError && <div style={{ ...body(12, 1.35), color: C.DangerText, paddingLeft: 4 }}>{emailError}</div>}

        <FieldLabel text={t('group_editor_album')} />
        <ResourcePicker
          choice={album}
          currentId={group?.album?.id}
          candidates={albumCands?.map((f) => ({ id: f.id, name: f.name, driveId: f.driveId })) ?? null}
          newDesc={t('group_editor_new_folder_desc', folderName)}
          checkingText={t('group_editor_album_checking')}
          onChoose={(c) => { setAlbum(c); setAlbumPicked(true) }}
        />
        <FieldLabel text={t('group_editor_calendar')} />
        {needsConsent && (
          <div style={{ borderRadius: 14, background: C.WarnBg, padding: '8px 6px 8px 12px', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Icon name="Warn" size={16} color={C.WarnIcon} />
            <div style={{ ...body(12, 1.35), color: C.WarnText, flex: 1 }}>{t('group_editor_calendar_consent')}</div>
            <button
              type="button"
              onClick={async () => { if (await requestCalendarConsent()) setConsentTick((n) => n + 1) }}
              style={{ ...jua(13), color: C.CoralText, borderRadius: 999, padding: '6px 10px' }}
            >
              {t('group_editor_connect')}
            </button>
          </div>
        )}
        <ResourcePicker
          choice={calendar}
          currentId={group?.calendar?.id}
          candidates={calCands?.map((c) => ({ id: c.id, name: c.name })) ?? (needsConsent ? [] : null)}
          newDesc={t('group_editor_new_calendar_desc', folderName)}
          checkingText={t('group_editor_calendar_checking')}
          onChoose={(c) => { setCalendar(c); setCalendarPicked(true) }}
        />
        <div style={{ ...body(11.5, 1.45), color: C.CocoaHint, paddingLeft: 2 }}>{t('group_editor_note')}</div>
      </div>
      <DialogButtons>
        <OutlineButton text={t('couple_cancel')} onClick={() => { if (!saving) onClose() }} style={{ flex: 1 }} />
        <div style={{ flex: 1, opacity: canSave ? 1 : 0.45 }}>
          <PinkButton
            text={saving ? t('group_editor_saving') : isNew ? t('group_editor_save_new') : t('couple_save')}
            onClick={save}
            height={48}
            radius={16}
            textStyle={jua(15)}
            style={{ width: '100%' }}
          />
        </div>
      </DialogButtons>
    </Dialog>
  )
}

/** 멤버 한 줄(나 · 넣은 이메일). [index] 는 나를 뺀 몇 번째 멤버인지(나는 -1). */
function MemberLine({ name, email, tag, note, index, onRemove }: { name: string; email: string; tag?: string | null; note?: string | null; index: number; onRemove?: () => void }) {
  useGroups((s) => s.photoOverride)
  const tint = index < 0 ? EventMine : memberTint(index)
  return (
    <div style={{ padding: '9px 6px 9px 12px', display: 'flex', alignItems: 'center', gap: 10, background: '#fff' }}>
      <RingAvatar name={name} photo={photoOf(email)} size={32} tint={tint} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <OneLine text={name} style={{ ...body(13.5, undefined, true), color: C.Cocoa }} />
          {tag && <SmallTag text={tag} />}
        </div>
        <OneLine text={note ?? email} style={{ ...body(11.5, 1.3), color: note ? C.WarnText : C.CocoaHint }} />
      </div>
      {onRemove && <IconAction icon="Close" label={t('group_editor_remove')} tint={C.CocoaMuted} onClick={onRemove} />}
    </div>
  )
}

type Option = { id: string; name: string; driveId?: string }

/** 앨범 · 캘린더 고르기: "새로 만들기" + 멤버 모두와 이미 공유된 후보. [candidates] 가 null 이면 찾는 중. */
function ResourcePicker({ choice, currentId, candidates, newDesc, checkingText, onChoose }: {
  choice: ResourceChoice; currentId?: string; candidates: Option[] | null; newDesc: string; checkingText: string; onChoose: (c: ResourceChoice) => void
}) {
  const current = choice.kind === 'Existing' && choice.id === currentId ? choice : null
  const options: Option[] = []
  if (current) options.push({ id: current.id, name: current.name, driveId: current.driveId })
  ;(candidates ?? []).filter((c) => c.id !== current?.id).forEach((c) => options.push(c))
  if (choice.kind === 'Existing' && !options.some((o) => o.id === choice.id)) options.push({ id: choice.id, name: choice.name, driveId: choice.driveId })
  return (
    <div style={{ borderRadius: 16, border: `1px solid ${C.Biscuit}`, overflow: 'hidden', flex: 'none' }}>
      <ChoiceRow title={t('group_editor_new_folder')} desc={newDesc} on={choice.kind === 'New'} icon="Plus" onClick={() => onChoose({ kind: 'New' })} />
      {options.map((o) => (
        <div key={o.id}>
          <CardDivider />
          <ChoiceRow
            title={o.name || o.id.slice(0, 8)}
            desc={o.id === currentId ? t('group_editor_current_desc') : t('group_editor_existing_desc')}
            on={choice.kind === 'Existing' && choice.id === o.id}
            icon="Shared"
            onClick={() => onChoose({ kind: 'Existing', id: o.id, name: o.name, driveId: o.driveId })}
          />
        </div>
      ))}
      {candidates === null && (
        <>
          <CardDivider />
          <div style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 10, background: '#fff' }}>
            <div style={{ transform: 'scale(0.55)', transformOrigin: 'left center', width: 54, height: 14, display: 'flex', alignItems: 'center' }}><BlossomLoader /></div>
            <span style={{ ...body(12), color: C.CocoaHint }}>{checkingText}</span>
          </div>
        </>
      )}
    </div>
  )
}

function ChoiceRow({ title, desc, on, icon, onClick }: { title: string; desc: string; on: boolean; icon: IconName; onClick: () => void }) {
  return (
    <div role="button" onClick={onClick} style={{ background: on ? C.CoralMist : '#fff', padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
      <Icon name={icon} size={17} color={on ? C.CoralDeep : C.MilkTeaText} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <OneLine text={title} style={{ ...body(13.5, undefined, on), color: C.Cocoa }} />
        <div style={{ ...body(11.5, 1.3), color: C.CocoaHint }}>{desc}</div>
      </div>
      <div
        style={{
          width: 20, height: 20, borderRadius: '50%', background: on ? C.CoralPink : '#fff', border: `1.5px solid ${on ? C.CoralPink : C.Biscuit}`,
          display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none',
        }}
      >
        {on && <Icon name="Check" size={12} color="#fff" />}
      </div>
    </div>
  )
}

/** 그룹이 없을 때(또는 그룹 기능을 쓸 수 없을 때) 일정 · 앨범 탭에 보여 주는 안내. */
export function GroupEmptyState() {
  const { configured, error, loaded, loading } = useGroups()
  return (
    <div
      style={{
        margin: '12px 20px', borderRadius: 24, background: '#fff', border: `1px solid ${C.Biscuit}`, padding: 20,
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, textAlign: 'center',
      }}
    >
      {!configured ? (
        <>
          <div style={{ ...jua(17), color: C.Cocoa }}>{t('couple_not_configured_title')}</div>
          <div style={{ ...body(12.5, 1.5), color: C.CocoaMuted }}>{t('couple_not_configured_desc')}</div>
        </>
      ) : error && !loaded ? (
        <>
          <div style={{ ...jua(17), color: C.Cocoa }}>{t('group_load_failed')}</div>
          <div style={{ ...body(12.5, 1.5), color: C.CocoaMuted }}>{groupErrorText(new GroupException(error))}</div>
          <PinkButton
            text={loading ? t('schedule_retrying') : t('schedule_retry')}
            onClick={() => refreshGroups(true)}
            height={46}
            radius={16}
            enabled={!loading}
            style={{ width: '100%', marginTop: 4 }}
          />
        </>
      ) : !loaded ? (
        <>
          <BlossomLoader />
          <div style={{ ...body(12.5), color: C.CocoaHint }}>{t('group_loading')}</div>
        </>
      ) : (
        <>
          <div style={{ width: 54, height: 54, borderRadius: '50%', background: C.CoralSoft, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="Heart" size={26} color={C.CoralDeep} />
          </div>
          <div style={{ ...jua(18), color: C.Cocoa }}>{t('group_empty_title')}</div>
          <div style={{ ...body(12.5, 1.55), color: C.CocoaMuted }}>{t('group_empty_desc', GROUP_MAX_MEMBERS)}</div>
          <PinkButton text={t('group_empty_create')} onClick={() => openGroupEditor(null)} height={48} radius={16} style={{ width: '100%', marginTop: 4 }} />
        </>
      )}
    </div>
  )
}

/** 고른 그룹이 있어야 보이는 짧은 안내 카드(앨범 없음 등). */
export function GroupNoticeCard({ title, desc, action, onAction, children }: { title: string; desc: string; action?: string; onAction?: () => void; children?: ReactNode }) {
  return (
    <div style={{ margin: '12px 20px', borderRadius: 24, background: C.Cream, border: `1px solid ${C.Biscuit}`, padding: 18, display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ ...jua(16.5), color: C.Cocoa }}>{title}</div>
      <div style={{ ...body(12.5, 1.5), color: C.CocoaMuted }}>{desc}</div>
      {action && onAction && <PinkButton text={action} onClick={onAction} height={46} radius={16} style={{ width: '100%', marginTop: 6 }} />}
      {children}
    </div>
  )
}
