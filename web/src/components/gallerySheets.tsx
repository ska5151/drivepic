import { useEffect, useMemo, useRef, useState } from 'react'
import { C, body, jua, mono } from '../theme'
import { Icon } from '../icons'
import { t } from '../strings'
import * as drive from '../lib/drive'
import type { FolderRef, Media, Permission } from '../lib/drive'
import {
  CardDivider, CheckDot, Dialog, DialogButtons, LocationButton, OneLine, OutlineButton, PillChip, PinkButton, PmIconButton, SelectAllDot, Sheet, SheetHeader, TextField, toast,
} from './pm'
import { CountPill, DurationChip } from './gallery'

/** 앨범 시트 · 다이얼로그(예전 GallerySheets.kt 와 같은 모양). */

// region 사진 추가

/** 07 사진 추가: 웹은 기기 파일 고르기(여러 장) → 미리보기 → 올리기. */
export function AddPhotosSheet({ open, incoming, targetPath, lowSpaceText, onChangeLocation, onNewFolder, onConfirm, onClose }: {
  open: boolean; incoming?: { files: File[]; key: number } | null; targetPath: string; lowSpaceText?: string | null
  onChangeLocation: () => void; onNewFolder: () => void; onConfirm: (files: File[]) => void; onClose: () => void
}) {
  const [files, setFiles] = useState<File[]>([])
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { if (!open) { setFiles([]); setSelected(new Set()) } }, [open])
  /** 고른(또는 끌어다 놓은) 파일을 더하고 모두 고른 상태로(한 번에 100개까지). */
  const add = (more: File[]) => {
    const list = more.slice(0, Math.max(0, 100 - files.length))
    if (!list.length) return
    const start = files.length
    setFiles([...files, ...list])
    setSelected(new Set([...selected, ...list.map((_, i) => start + i)]))
  }
  // 앨범에 파일을 끌어다 놓으면 그 파일을 넣은 채로 열립니다.
  useEffect(() => { if (open && incoming) add(incoming.files) }, [open, incoming?.key])
  const urls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files])
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls])
  const pick = () => input.current?.click()
  const chosen = files.filter((_, i) => selected.has(i))
  return (
    <Sheet open={open} onClose={onClose}>
      <SheetHeader title={t('gallery_chrome_018')} subtitle={t('gallery_sheets_001')} onClose={onClose} />
      <LocationButton label={t('gallery_sheets_002')} path={targetPath} onClick={onChangeLocation} />
      <button
        type="button"
        className="press"
        onClick={onNewFolder}
        style={{ alignSelf: 'flex-start', borderRadius: 999, background: C.ButterSoft, padding: '8px 13px 8px 10px', display: 'flex', alignItems: 'center', gap: 6 }}
      >
        <Icon name="FolderPlus" size={18} color={C.FolderGold} />
        <span style={{ ...jua(13.5), color: C.Cocoa }}>{t('gallery_sheets_003')}</span>
      </button>
      {lowSpaceText && (
        <div style={{ borderRadius: 16, background: C.WarnBg, border: `1px solid ${C.WarnBorder}`, padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10 }}>
          <Icon name="Warn" size={18} color={C.WarnIcon} />
          <span style={{ ...body(12.5, 1.45), color: C.WarnText }}>{lowSpaceText}</span>
        </div>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*,video/*,.heic,.heif,.dng,.mov,.mkv"
        multiple
        hidden
        onChange={(e) => {
          const list = [...(e.target.files ?? [])]
          e.target.value = ''
          add(list)
        }}
      />
      <div style={{ display: 'flex', gap: 6 }}>
        <PillChip text={t('web_add_selected')} onClick={() => undefined} background={C.CoralPink} color="#fff" />
        <PillChip text={t('gallery_sheets_008')} onClick={pick} background={C.Oat} color={C.MilkTeaText} />
      </div>
      {files.length > 0 ? (
        <div className="scroll" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, maxHeight: 330 }}>
          {files.map((f, i) => {
            const on = selected.has(i)
            return (
              <div
                key={i}
                role="button"
                className="press"
                onClick={() => { const n = new Set(selected); if (on) n.delete(i); else n.add(i); setSelected(n) }}
                style={{ ['--press-scale' as string]: 0.95, position: 'relative', aspectRatio: '1', borderRadius: 12, overflow: 'hidden', background: C.MilkTeaSoft }}
              >
                {f.type.startsWith('video/') ? (
                  <video src={urls[i]} muted playsInline preload="metadata" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  <img src={urls[i]} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                )}
                {f.type.startsWith('video/') && <DurationChip small style={{ position: 'absolute', left: 5, bottom: 5 }} />}
                <CheckDot selected={on} size={22} style={{ position: 'absolute', top: 6, right: 6 }} />
                {on && <div style={{ position: 'absolute', inset: 0, border: `3px solid ${C.CoralPink}`, borderRadius: 12 }} />}
              </div>
            )
          })}
        </div>
      ) : (
        <div style={{ borderRadius: 18, border: '1.5px solid #EADBC8', padding: 16, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
          <div style={{ ...body(13, 1.5), color: C.CocoaMuted, textAlign: 'center' }}>{t('web_add_pick_desc')}</div>
          <PillChip text={t('gallery_sheets_008')} onClick={pick} background={C.CoralSoft} color={C.CoralDeep} />
        </div>
      )}
      <PinkButton
        text={chosen.length ? t('gallery_sheets_009', chosen.length) : t('gallery_sheets_010')}
        onClick={() => onConfirm(chosen)}
        enabled={chosen.length > 0}
        style={{ width: '100%', flex: 'none' }}
      />
    </Sheet>
  )
}

// endregion

// region 새 폴더

export function NewFolderSheet({ open, targetPath, onChangeLocation, onCreate, onClose }: {
  open: boolean; targetPath: string; onChangeLocation: () => void; onCreate: (name: string) => void; onClose: () => void
}) {
  const [name, setName] = useState('')
  useEffect(() => { if (open) setName('') }, [open])
  return (
    <Sheet open={open} onClose={onClose}>
      <SheetHeader title={t('gallery_view_model_016')} subtitle={t('gallery_sheets_011')} onClose={onClose} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ ...body(12.5), color: C.CocoaSoft }}>{t('gallery_sheets_012')}</div>
        <TextField value={name} onChange={setName} placeholder={t('gallery_sheets_013')} autoFocus onEnter={() => onCreate(name)} />
      </div>
      <LocationButton label={t('gallery_sheets_014')} path={targetPath} onClick={onChangeLocation} />
      <PinkButton text={t('gallery_sheets_015')} onClick={() => onCreate(name)} style={{ width: '100%', flex: 'none' }} />
    </Sheet>
  )
}

export function NewFolderForAddDialog({ parentName, title, onCreate, onClose }: { parentName: string; title?: string; onCreate: (name: string) => void; onClose: () => void }) {
  const [value, setValue] = useState('')
  return (
    <Dialog onClose={onClose} centered={false} maxWidth={320}>
      <div style={{ ...jua(19, 1.3), color: C.Cocoa }}>{title ?? t('gallery_sheets_003')}</div>
      <div style={{ ...body(12.5, 1.45), color: C.CocoaMuted }}>{t('gallery_sheets_061', parentName)}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ ...body(12.5), color: C.CocoaSoft }}>{t('gallery_sheets_012')}</div>
        <TextField value={value} onChange={setValue} placeholder={t('gallery_sheets_013')} autoFocus onEnter={() => onCreate(value)} />
      </div>
      <DialogButtons>
        <OutlineButton text={t('transfer_service_007')} onClick={onClose} style={{ flex: 1 }} />
        <PinkButton text={t('gallery_sheets_062')} onClick={() => onCreate(value)} height={48} radius={16} textStyle={jua(15)} style={{ flex: 1 }} />
      </DialogButtons>
    </Dialog>
  )
}

export function RenameMediaDialog({ initial, extension, onSave, onClose }: { initial: string; extension: string; onSave: (v: string) => void; onClose: () => void }) {
  const [value, setValue] = useState(initial)
  return (
    <Dialog onClose={onClose} centered={false} maxWidth={320}>
      <div style={{ ...jua(19, 1.3), color: C.Cocoa }}>{t('gallery_screen_015')}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ ...body(12.5), color: C.CocoaSoft }}>{t('gallery_sheets_063')}</div>
        <TextField value={value} onChange={setValue} autoFocus textStyle={mono(15)} suffix={extension || undefined} onEnter={() => onSave(value)} />
      </div>
      <DialogButtons>
        <OutlineButton text={t('transfer_service_007')} onClick={onClose} style={{ flex: 1 }} />
        <PinkButton text={t('gallery_screen_012')} onClick={() => onSave(value)} height={48} radius={16} textStyle={jua(15)} style={{ flex: 1 }} />
      </DialogButtons>
    </Dialog>
  )
}

export function RenameFolderDialog({ initial, onSave, onClose }: { initial: string; onSave: (v: string) => void; onClose: () => void }) {
  const [value, setValue] = useState(initial)
  return (
    <Dialog onClose={onClose} centered={false} maxWidth={320}>
      <div style={{ ...jua(19, 1.3), color: C.Cocoa }}>{t('gallery_sheets_064')}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ ...body(12.5), color: C.CocoaSoft }}>{t('gallery_sheets_063')}</div>
        <TextField value={value} onChange={setValue} autoFocus onEnter={() => onSave(value)} />
      </div>
      <DialogButtons>
        <OutlineButton text={t('transfer_service_007')} onClick={onClose} style={{ flex: 1 }} />
        <PinkButton text={t('gallery_screen_012')} onClick={() => onSave(value)} height={48} radius={16} textStyle={jua(15)} style={{ flex: 1 }} />
      </DialogButtons>
    </Dialog>
  )
}

// endregion

// region 위치 선택

type Row = { ref: FolderRef; name: string; depth: number; isGroup: boolean; expanded: boolean; loading: boolean }

/** 10 위치 선택: 그룹 앨범부터 하위 폴더를 펼쳐 고릅니다. 폴더 안에 새 폴더를 만들어 바로 고를 수도 있습니다. */
export function LocationPickerSheet({ open, title, root, selectedId, onPick, onClose, createTitle }: {
  open: boolean; title: string; root: { ref: FolderRef; name: string } | null; selectedId?: string; onPick: (ref: FolderRef, name: string) => void; onClose: () => void; createTitle?: string
}) {
  const [children, setChildren] = useState<Record<string, { id: string; driveId?: string; name: string }[]>>({})
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState<Set<string>>(new Set())
  const [createIn, setCreateIn] = useState<Row | null>(null)

  const load = async (ref: FolderRef) => {
    setLoading((s) => new Set(s).add(ref.id))
    try {
      const all: drive.Folder[] = []
      let next: string | undefined
      let pages = 0
      do {
        const r = await drive.listChildren(ref, 'NewestFirst', next)
        all.push(...r.folders)
        next = r.next
      } while (next && ++pages < 5 && all.length < 300)
      const sorted = all.sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }))
      setChildren((c) => ({ ...c, [ref.id]: sorted.map((f) => ({ id: f.id, driveId: f.driveId ?? ref.driveId, name: f.name })) }))
    } catch (e) {
      toast(drive.driveErrorMessage(e))
    } finally {
      setLoading((s) => { const n = new Set(s); n.delete(ref.id); return n })
    }
  }

  useEffect(() => {
    if (!open || !root) return
    setExpanded(new Set([root.ref.id]))
    load(root.ref)
  }, [open, root?.ref.id])

  const toggle = (row: Row) => {
    const n = new Set(expanded)
    if (n.has(row.ref.id)) n.delete(row.ref.id)
    else {
      n.add(row.ref.id)
      if (!children[row.ref.id]) load(row.ref)
    }
    setExpanded(n)
  }

  const rows: Row[] = []
  const walk = (ref: FolderRef, name: string, depth: number, isGroup: boolean) => {
    const ex = expanded.has(ref.id)
    rows.push({ ref, name, depth, isGroup, expanded: ex, loading: loading.has(ref.id) })
    if (ex) (children[ref.id] ?? []).forEach((c) => walk({ id: c.id, driveId: c.driveId }, c.name, depth + 1, false))
  }
  if (root) walk(root.ref, root.name, 0, true)

  return (
    <>
      <Sheet open={open} onClose={onClose} topOffset={120} padding="18px 14px 24px" spacing={10} scrim="transparent">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 4px' }}>
          <PmIconButton icon="Back" label={t('cleanup_screen_001')} onClick={onClose} size={36} iconSize={18} />
          <span style={{ ...jua(19, 1.2), color: C.Cocoa }}>{title}</span>
        </div>
        <div className="scroll" style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
          {rows.map((row) => {
            const on = row.ref.id === selectedId
            return (
              <div
                key={row.ref.id + '@' + row.depth}
                role="button"
                onClick={() => onPick(row.ref, row.name)}
                style={{
                  minHeight: 46, borderRadius: 14, background: on ? C.CoralMist : 'transparent', padding: `0 6px 0 ${14 + row.depth * 20}px`,
                  display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', flex: 'none',
                }}
              >
                {row.isGroup ? <Icon name="Album" size={19} color="#E86C84" /> : <Icon name="Folder" size={18} color={C.FolderGoldDeep} />}
                <OneLine text={row.name} style={{ ...jua(15, 1.2), color: on ? C.CoralDeep : C.Cocoa, flex: 1 }} />
                {on && <span style={{ ...jua(14), color: C.CoralDeep }}>✓</span>}
                <button
                  type="button"
                  aria-label={t('location_new_folder_in', row.name)}
                  onClick={(e) => { e.stopPropagation(); setCreateIn(row) }}
                  style={{ width: 36, height: 36, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <Icon name="FolderPlus" size={19} color={C.FolderGold} />
                </button>
                <button
                  type="button"
                  aria-label={row.expanded ? t('gallery_sheets_016') : t('gallery_sheets_017')}
                  onClick={(e) => { e.stopPropagation(); toggle(row) }}
                  style={{ width: 36, height: 36, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  {row.loading ? (
                    <span style={{ ...jua(14), color: C.CocoaMuted }}>…</span>
                  ) : (
                    <Icon name="ChevronRight" size={16} color="#B8A493" style={{ transform: `rotate(${row.expanded ? 90 : 0}deg)`, transition: 'transform 150ms' }} />
                  )}
                </button>
              </div>
            )
          })}
        </div>
      </Sheet>
      {createIn && (
        <NewFolderForAddDialog
          parentName={createIn.name}
          title={createTitle}
          onClose={() => setCreateIn(null)}
          onCreate={async (name) => {
            const row = createIn
            setCreateIn(null)
            const clean = name.trim().replace(/[\\/:*?"<>|]/g, '_')
            if (!clean) return toast(t('gallery_view_model_013'))
            try {
              const f = await drive.createFolder(row.ref, clean)
              toast(t('gallery_view_model_018', row.name, clean))
              onPick({ id: f.id, driveId: f.driveId ?? row.ref.driveId }, f.name)
            } catch (e) {
              toast(drive.driveErrorMessage(e))
            }
          }}
        />
      )}
    </>
  )
}

// endregion

// region 사람에게 공유

type ShareRole = 'reader' | 'writer'
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const roleOf = (r: string): ShareRole | null => (r === 'reader' || r === 'commenter' ? 'reader' : r === 'writer' || r === 'fileOrganizer' ? 'writer' : null)
const roleLabel = (r: ShareRole) => (r === 'writer' ? t('gallery_view_model_033') : t('gallery_view_model_034'))

/** Drive 공유 다이얼로그: 이메일 + 역할(뷰어 · 편집자), 항목 하나면 공유 중인 사람 · 링크 복사까지. */
export function ShareWithPersonDialog({ items, onClose, onShared }: { items: { id: string; name: string }[]; onClose: () => void; onShared?: () => void }) {
  const single = items.length === 1 ? items[0] : null
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<ShareRole>('reader')
  const [sending, setSending] = useState(false)
  const [people, setPeople] = useState<Permission[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState<Set<string>>(new Set())
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)
  const [link, setLink] = useState<string | null>(null)
  const [linkMessage, setLinkMessage] = useState<string | null>(null)
  const [makingLink, setMakingLink] = useState(false)
  const [removing, setRemoving] = useState<Permission | null>(null)

  const loadPeople = async () => {
    if (!single) return
    try {
      setPeople(await drive.listPermissions(single.id))
      setFailed(false)
    } catch {
      setFailed(true)
      setPeople((p) => p ?? [])
    }
    drive.shareLinkOf(single.id).then(setLink, () => undefined)
  }
  useEffect(() => { loadPeople() }, [single?.id])

  const labelOf = (p: Permission) => (p.type === 'anyone' ? t('web_share_anyone') : p.displayName || p.emailAddress || p.type)
  const linkOn = !!people?.some((p) => p.type === 'anyone')

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url)
      setLinkMessage(t('share_link_copied'))
    } catch {
      setLinkMessage(t('share_link_copy_failed'))
    }
  }

  const copyLink = async () => {
    if (!single || makingLink) return
    if (linkOn && link) return copy(link)
    setMakingLink(true)
    setLinkMessage(null)
    try {
      const url = await drive.createShareLink(single.id)
      setLink(url)
      await copy(url)
      loadPeople()
    } catch (e) {
      setLinkMessage(e instanceof drive.DriveException && e.error.kind === 'Forbidden' ? t('gallery_view_model_032') : drive.driveErrorMessage(e))
    } finally {
      setMakingLink(false)
    }
  }

  const share = async () => {
    const e = email.trim()
    if (!EMAIL.test(e)) return toast(t('gallery_view_model_038'))
    setSending(true)
    try {
      for (const it of items) await drive.createPermission(it.id, { type: 'user', role, emailAddress: e })
      const what = single ? `'${single.name}'` : t('gallery_view_model_004', items.length)
      toast(t('gallery_view_model_041', what, e, roleLabel(role)))
      onShared?.()
      if (single) { setEmail(''); loadPeople() } else onClose()
    } catch (err) {
      const k = err instanceof drive.DriveException ? err.error : null
      if (k?.kind === 'Server' && k.code === 400) toast(t('gallery_view_model_038'))
      else if (k?.kind === 'Forbidden') toast(t('gallery_view_model_042'))
      else toast(drive.driveErrorMessage(err))
    } finally {
      setSending(false)
    }
  }

  const updatePerson = async (p: Permission, run: () => Promise<void>, ok: string) => {
    if (!single) return
    setBusy((b) => new Set(b).add(p.id))
    try {
      await run()
      setMessage({ text: ok, error: false })
      loadPeople()
    } catch (e) {
      setMessage({ text: e instanceof drive.DriveException && e.error.kind === 'Forbidden' ? t('gallery_view_model_037') : drive.driveErrorMessage(e), error: true })
    } finally {
      setBusy((b) => { const n = new Set(b); n.delete(p.id); return n })
    }
  }

  return (
    <>
      <Dialog onClose={() => { if (!sending) onClose() }} centered={false} maxWidth={360}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 40, height: 40, borderRadius: 14, background: C.CoralSoft, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
            <Icon name="Shared" size={22} color={C.CoralDeep} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ ...jua(19, 1.3), color: C.Cocoa }}>{t('gallery_sheets_038')}</div>
            <OneLine text={single ? single.name : t('gallery_screen_029', items.length)} style={{ ...body(12.5, 1.4), color: C.CocoaMuted }} />
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ ...body(12.5), color: C.CocoaSoft }}>{t('gallery_sheets_039')}</div>
          <TextField value={email} onChange={setEmail} placeholder={t('gallery_sheets_040')} type="email" inputMode="email" onEnter={share} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ ...body(12.5), color: C.CocoaSoft }}>{t('gallery_sheets_041')}</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <RoleOption label={t('gallery_view_model_034')} desc={t('gallery_sheets_042')} selected={role === 'reader'} onClick={() => setRole('reader')} />
            <RoleOption label={t('gallery_view_model_033')} desc={t('gallery_sheets_043')} selected={role === 'writer'} onClick={() => setRole('writer')} />
          </div>
        </div>
        <div style={{ ...body(11.5, 1.45), color: C.CocoaMuted }}>{t('gallery_sheets_044')}</div>
        {single && (
          <div style={{ borderRadius: 16, background: C.ButterSoft }}>
            <div style={{ padding: '8px 8px 8px 12px', display: 'flex', alignItems: 'center', gap: 10 }}>
              <Icon name="Share" size={18} color={C.FolderGold} />
              <div style={{ flex: 1 }}>
                <div style={{ ...jua(14), color: C.Cocoa }}>{t('gallery_sheets_045')}</div>
                <div style={{ ...body(11.5, 1.35), color: C.CocoaMuted }}>{linkOn ? t('gallery_sheets_046') : t('gallery_sheets_047')}</div>
              </div>
              <button type="button" className="press" disabled={makingLink} onClick={copyLink} style={{ ...jua(13), color: '#fff', borderRadius: 999, background: C.CoralPink, padding: '8px 12px', flex: 'none' }}>
                {makingLink ? t('gallery_sheets_048') : t('gallery_sheets_049')}
              </button>
            </div>
            {linkOn && link && <div style={{ ...mono(11.5), color: C.CocoaSoft, padding: '0 12px 0 40px', wordBreak: 'break-all', userSelect: 'text' }}>{link}</div>}
            <div style={{ padding: '4px 8px 8px 40px', display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ flex: 1, ...body(12, 1.35), color: C.CoralDeep }}>{linkMessage}</div>
              {linkOn && link && (navigator as Navigator).share && (
                <button type="button" className="press" onClick={() => navigator.share({ url: link, title: single.name }).catch(() => undefined)} style={{ ...jua(12.5), color: C.MilkTeaText, background: '#fff', borderRadius: 999, padding: '6px 12px' }}>
                  {t('gallery_screen_002')}
                </button>
              )}
            </div>
          </div>
        )}
        {single && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {message && (
              <div style={{ ...body(12.5, 1.45), color: message.error ? C.DangerText : C.ConnectedGreen, borderRadius: 12, background: message.error ? C.CoralWash : '#EFF7F0', padding: '8px 12px' }}>
                {message.text}
              </div>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ ...body(12.5), color: C.CocoaSoft }}>{t('gallery_sheets_052')}</span>
              {!!people?.length && <CountPill text={String(people.length)} bg={C.CoralSoft} fg={C.CoralDeep} />}
            </div>
            <div className="scroll" style={{ maxHeight: 220, borderRadius: 16, background: '#fff', border: `1px solid ${C.Biscuit}` }}>
              {people === null ? (
                <div style={{ ...body(12.5), color: C.CocoaMuted, padding: 14 }}>{t('gallery_sheets_029')}</div>
              ) : failed && !people.length ? (
                <div style={{ ...body(12.5), color: C.CocoaMuted, padding: 14 }}>{t('gallery_sheets_053')}</div>
              ) : !people.length ? (
                <div style={{ ...body(12.5), color: C.CocoaMuted, padding: 14 }}>{t('gallery_sheets_054')}</div>
              ) : (
                people.map((p, i) => (
                  <div key={p.id}>
                    {i > 0 && <CardDivider />}
                    <PersonRow
                      name={labelOf(p)}
                      sub={p.displayName && p.emailAddress && p.emailAddress !== p.displayName ? p.emailAddress : undefined}
                      role={p.role}
                      busy={busy.has(p.id)}
                      onRole={(r) => {
                        if (roleOf(p.role) === r) return
                        updatePerson(p, () => drive.updatePermission(single!.id, p.id, r), t('gallery_view_model_035', labelOf(p), roleLabel(r)))
                      }}
                      onRemove={() => setRemoving(p)}
                    />
                  </div>
                ))
              )}
            </div>
          </div>
        )}
        <DialogButtons>
          <OutlineButton text={t('pm_components_001')} onClick={() => { if (!sending) onClose() }} style={{ flex: 1 }} />
          <PinkButton text={sending ? t('gallery_sheets_050') : t('gallery_sheets_051')} onClick={share} height={48} radius={16} textStyle={jua(15)} enabled={!sending && !!email.trim()} style={{ flex: 1 }} />
        </DialogButtons>
      </Dialog>
      {removing && single && (
        <Dialog onClose={() => setRemoving(null)}>
          <div style={{ ...jua(19, 1.3), color: C.Cocoa, textAlign: 'center' }}>{t('gallery_screen_033', labelOf(removing))}</div>
          <div style={{ ...body(13, 1.55), color: C.CocoaSoft, textAlign: 'center' }}>{t('gallery_screen_034', single.name)}</div>
          <DialogButtons>
            <OutlineButton text={t('transfer_service_007')} onClick={() => setRemoving(null)} style={{ flex: 1 }} />
            <button
              type="button"
              className="press"
              onClick={() => {
                const p = removing
                setRemoving(null)
                updatePerson(p, () => drive.deletePermission(single.id, p.id), t('gallery_view_model_036', labelOf(p)))
              }}
              style={{ flex: 1, height: 48, borderRadius: 16, background: C.DangerRose, color: '#fff', ...jua(15) }}
            >
              {t('gallery_screen_035')}
            </button>
          </DialogButtons>
        </Dialog>
      )}
    </>
  )
}

function PersonRow({ name, sub, role, busy, onRole, onRemove }: { name: string; sub?: string; role: string; busy: boolean; onRole: (r: ShareRole) => void; onRemove: () => void }) {
  const [menu, setMenu] = useState(false)
  const owner = role === 'owner' || role === 'organizer'
  const label = owner ? t('gallery_sheets_055') : roleOf(role) === 'writer' ? t('gallery_view_model_033') : role === 'commenter' ? t('gallery_sheets_056') : t('gallery_view_model_034')
  return (
    <div style={{ padding: '9px 12px', display: 'flex', alignItems: 'center', gap: 10, position: 'relative' }}>
      <div style={{ width: 34, height: 34, borderRadius: '50%', background: C.ButterSoft, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
        <span style={{ ...jua(15), color: '#6B4F3F' }}>{name.slice(0, 1).toUpperCase()}</span>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <OneLine text={name} style={{ ...jua(14, 1.25), color: C.Cocoa }} />
        {sub && <OneLine text={sub} style={{ ...body(11.5, 1.3), color: C.CocoaMuted }} />}
      </div>
      {owner ? (
        <span style={{ ...jua(12.5), color: C.CocoaMuted }}>{label}</span>
      ) : (
        <div style={{ position: 'relative' }}>
          <button type="button" className="press" disabled={busy} onClick={() => setMenu(true)} style={{ ...jua(12.5), color: C.MilkTeaText, background: C.Oat, borderRadius: 999, padding: '6px 8px 6px 10px', whiteSpace: 'nowrap' }}>
            {busy ? t('gallery_sheets_057') : `${label} ▾`}
          </button>
          {menu && (
            <>
              <div onClick={() => setMenu(false)} style={{ position: 'fixed', inset: 0, zIndex: 1 }} />
              <div className="pop" style={{ position: 'absolute', right: 0, top: 34, zIndex: 2, background: '#fff', borderRadius: 16, boxShadow: '0 6px 20px rgba(0,0,0,0.15)', padding: '6px 0', minWidth: 150 }}>
                {(['reader', 'writer'] as const).map((r) => {
                  const on = roleOf(role) === r
                  return (
                    <button key={r} type="button" onClick={() => { setMenu(false); onRole(r) }} style={{ display: 'block', width: '100%', textAlign: 'left', padding: '10px 16px', ...jua(14), color: on ? C.CoralDeep : C.Cocoa }}>
                      {(on ? '✓ ' : '') + (r === 'reader' ? t('gallery_sheets_058') : t('gallery_sheets_059'))}
                    </button>
                  )
                })}
                <button type="button" onClick={() => { setMenu(false); onRemove() }} style={{ display: 'block', width: '100%', textAlign: 'left', padding: '10px 16px', ...jua(14), color: C.DangerText }}>
                  {t('gallery_sheets_060')}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

function RoleOption({ label, desc, selected, onClick }: { label: string; desc: string; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className="press"
      onClick={onClick}
      style={{
        ['--press-scale' as string]: 0.97, flex: 1, textAlign: 'left', borderRadius: 16, background: selected ? C.CoralMist : '#fff', border: `1.5px solid ${selected ? C.CoralPink : C.SandDeep}`,
        padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 3,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <SelectAllDot selected={selected} size={16} />
        <span style={{ ...jua(15), color: selected ? C.CoralDeep : C.Cocoa }}>{label}</span>
      </div>
      <span style={{ ...body(11.5, 1.35), color: C.CocoaMuted }}>{desc}</span>
    </button>
  )
}

// endregion

export type { Media }
