import { useEffect, useRef, useState, type ReactNode } from 'react'
import { C, EventMine, body, jua } from '../theme'
import { Icon, type IconName } from '../icons'
import { t } from '../strings'
import { signOut, useAuth } from '../lib/auth'
import { config } from '../lib/config'
import { accountInfo, type AccountInfo } from '../lib/drive'
import { api } from '../lib/supabase'
import { Avatar, CardDivider, Dialog, DialogButtons, DialogTitle, OneLine, OutlineButton, PinkButton, TextField, toast } from '../components/pm'
import { gridColumnsFor, useNavHeight } from '../components/gallery'
import { useWide } from '../lib/layout'
import { DatePickerDialog } from '../components/pickers'
import { photoOf, resetGroups, useGroups } from '../store/groups'
import { NICK_MAX, NICK_MIN, NicknameRule, saveBirthday, saveNickname, uploadProfilePhoto } from '../store/groupActions'
import { setPrefs, useAlbum } from '../store/album'
import { CleanupScreen } from './SubScreens'
import { promptInstall, useInstall } from '../lib/install'

const gb = (b: number) => (b / 1024 ** 3).toFixed(1)
const dotted = (k: string) => k.replace(/-/g, '.')

/** 하단 "설정" 탭: 내 프로필 → 내 정보 → 보기 → 저장 공간 → 앱(설치) → 계정 → 버전. */
export function SettingsTab({ scrollKey }: { scrollKey: number }) {
  const email = useAuth((a) => a.email)
  const { me, configured, profileUploading } = useGroups()
  useGroups((g) => g.photoOverride)
  const columns = useAlbum((a) => a.prefs.gridColumns)
  const wide = useWide()
  const navH = useNavHeight()
  // 웹 배치: 설정 칸을 가운데 알맞은 폭(720px)으로
  const side = wide ? 'max(32px, calc((100% - 720px) / 2))' : null
  const [info, setInfo] = useState<AccountInfo | null>(null)
  const [cleanup, setCleanup] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  useEffect(() => { accountInfo().then(setInfo, () => undefined) }, [])
  useEffect(() => { scroll.current?.scrollTo({ top: 0, behavior: 'smooth' }) }, [scrollKey])

  const usage = info?.usageBytes
  const limit = info?.limitBytes
  const warn = usage !== undefined && limit !== undefined && limit > 0 && usage / limit >= 0.9
  const name = me?.nickname ?? info?.displayName ?? email?.split('@')[0] ?? t('gallery_sheets_019')
  const canChangePhoto = configured && !!me

  return (
    <div style={{ position: 'absolute', inset: 0, background: C.Cream, paddingTop: 'var(--safe-t)', display: 'flex', flexDirection: 'column' }}>
      <div style={{ height: wide ? 84 : 56, padding: side ? `18px ${side} 0` : '0 14px 0 18px', display: 'flex', alignItems: 'center', gap: 10, flex: 'none' }}>
        <Icon name="Settings" size={wide ? 26 : 22} color={C.CoralPink} />
        <span style={{ ...jua(wide ? 26 : 20, 1.15), color: C.Cocoa }}>{t('nav_settings')}</span>
      </div>
      <div ref={scroll} className="scroll" style={{ flex: 1, padding: side ? `8px ${side} 48px` : `4px 18px ${navH + 24}px`, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* 내 프로필 카드 */}
        <div style={{ borderRadius: 24, background: C.ButterSoft, border: `1px solid ${C.ButterBorder}`, padding: 16, display: 'flex', alignItems: 'center', gap: 14, flex: 'none' }}>
          <button
            type="button"
            aria-label={t('settings_profile_photo_change')}
            disabled={!canChangePhoto || profileUploading}
            onClick={() => file.current?.click()}
            style={{ position: 'relative', width: 64, height: 64, flex: 'none', cursor: canChangePhoto ? 'pointer' : 'default' }}
          >
            <div style={{ width: 64, height: 64, borderRadius: '50%', background: EventMine.accent, padding: 3 }}>
              <Avatar name={name} photo={photoOf(email)} size={58} colors={[EventMine.bg, EventMine.fg]} />
            </div>
            {canChangePhoto && (
              <div style={{ position: 'absolute', right: 0, bottom: 0, width: 22, height: 22, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="Edit" size={12} color={C.MilkTeaText} />
              </div>
            )}
          </button>
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) uploadProfilePhoto(f) }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <OneLine text={name} style={{ ...jua(18, 1.2), color: C.Cocoa }} />
            <OneLine text={email ?? ''} style={{ ...body(13, 1.4), color: C.CocoaSoft }} />
            <div style={{ marginTop: 6, display: 'inline-flex', alignItems: 'center', gap: 5, borderRadius: 999, background: '#fff', padding: '5px 9px' }}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: C.ConnectedDot }} />
              <span style={{ ...jua(11.5), color: C.ConnectedGreen }}>{t('gallery_sheets_020')}</span>
            </div>
            {profileUploading && <div style={{ ...body(11.5, 1.35), color: C.CocoaMuted, marginTop: 6 }}>{t('couple_profile_photo_uploading')}</div>}
          </div>
        </div>

        {configured && me && <MyInfoSection />}

        <SettingsTitle text={t('settings_section_view')} />
        <SettingsCard>
          <SettingRow icon="Grid" title={t('gallery_sheets_023')} subtitle={wide ? t('web_grid_hint_wide') : t('settings_grid_hint')}>
            <div style={{ borderRadius: 999, background: C.Oat, padding: 3, display: 'flex', gap: 2 }}>
              {[2, 3, 4].map((n) => (
                <button key={n} type="button" onClick={() => setPrefs({ gridColumns: n })} style={{ height: 32, borderRadius: 999, background: columns === n ? C.CoralPink : 'transparent', padding: '0 13px', ...jua(13), color: columns === n ? '#fff' : C.MilkTeaText }}>
                  {t('gallery_sheets_024', gridColumnsFor(n, wide))}
                </button>
              ))}
            </div>
          </SettingRow>
        </SettingsCard>

        <SettingsTitle text={t('settings_section_storage')} />
        <SettingsCard>
          <div style={{ padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
            <IconTile icon="Cloud" warn={warn} />
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                <span style={{ ...body(15, undefined, true), color: C.Cocoa, flex: 1 }}>Google Drive</span>
                <span style={{ ...jua(12.5), color: warn ? C.WarnDeep : C.CocoaMuted }}>
                  {usage !== undefined && limit !== undefined ? `${gb(usage)}GB / ${gb(limit)}GB` : usage !== undefined ? t('gallery_sheets_034', gb(usage)) : t('gallery_sheets_035')}
                </span>
              </div>
              <div style={{ height: 8, borderRadius: 999, background: C.Oat, overflow: 'hidden' }}>
                {usage !== undefined && limit !== undefined && limit > 0 && (
                  <div style={{ width: `${Math.max(1, Math.min(100, (usage / limit) * 100))}%`, height: '100%', borderRadius: 999, background: warn ? 'linear-gradient(to right, #F6B35E, #E8742A)' : `linear-gradient(to right, #FFB3C1, ${C.CoralPink})` }} />
                )}
              </div>
              {usage !== undefined && limit !== undefined && (
                <div style={{ ...body(11.5), color: warn ? C.WarnDeep : C.CocoaMuted }}>{warn ? t('gallery_sheets_036', gb(Math.max(0, limit - usage))) : t('gallery_sheets_037', gb(limit - usage))}</div>
              )}
            </div>
          </div>
          <CardDivider />
          <div role="button" className="hover-row" onClick={() => setCleanup(true)} style={{ background: warn ? C.WarnBg : 'transparent', padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer' }}>
            <IconTile icon="CloudWarn" warn={warn} />
            <div style={{ flex: 1 }}>
              <div style={{ ...body(15, undefined, true), color: warn ? C.WarnText : C.Cocoa }}>{t('cleanup_screen_002')}</div>
              <div style={{ ...body(12), color: warn ? C.WarnText : C.CocoaMuted }}>{t('gallery_sheets_031')}</div>
            </div>
            <Icon name="ChevronRight" size={18} color="#B8A493" />
          </div>
        </SettingsCard>

        <InstallSection />

        <SettingsTitle text={t('settings_section_account')} />
        <SettingsCard>
          <div role="button" className="hover-row" onClick={() => { resetGroups(); signOut(); setTimeout(() => location.reload(), 200) }} style={{ padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer' }}>
            <IconTile icon="Logout" />
            <span style={{ ...body(15, undefined, true), color: C.Cocoa, flex: 1 }}>{t('gallery_sheets_032')}</span>
          </div>
        </SettingsCard>

        <div style={{ ...body(11.5), color: C.CocoaHint, textAlign: 'center', paddingTop: 6 }}>{t('web_version', t('app_name'), config.version)}</div>
      </div>
      {cleanup && <CleanupScreen onBack={() => setCleanup(false)} />}
    </div>
  )
}

function SettingsTitle({ text }: { text: string }) {
  return <div style={{ ...jua(16), color: C.CocoaMuted, padding: '2px 0 0 4px', flex: 'none' }}>{text}</div>
}

function SettingsCard({ children }: { children: ReactNode }) {
  return <div style={{ borderRadius: 24, background: '#fff', border: `1px solid ${C.Biscuit}`, overflow: 'hidden', flex: 'none' }}>{children}</div>
}

function IconTile({ icon, warn }: { icon: IconName; warn?: boolean }) {
  return (
    <div style={{ width: 36, height: 36, borderRadius: 12, background: warn ? C.WarnBg : C.Oat, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
      <Icon name={icon} size={18} color={warn ? C.WarnIcon : C.MilkTeaText} />
    </div>
  )
}

function SettingRow({ icon, title, subtitle, children }: { icon: IconName; title: string; subtitle?: string; children: ReactNode }) {
  return (
    // 오른쪽 버튼이 넓어 제목 자리가 모자라면(좁은 휴대폰) 버튼을 아래 줄 오른쪽으로 내립니다.
    <div style={{ padding: '14px 16px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 10 }}>
      <div style={{ flex: '1 1 150px', minWidth: 0, display: 'flex', alignItems: 'center', gap: 12 }}>
        <IconTile icon={icon} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ ...body(15, undefined, true), color: C.Cocoa }}>{title}</div>
          {subtitle && <div style={{ ...body(12), color: C.CocoaHint }}>{subtitle}</div>}
        </div>
      </div>
      <div style={{ marginLeft: 'auto', flex: 'none' }}>{children}</div>
    </div>
  )
}

/** 내 정보: 닉네임 · 생일. */
function MyInfoSection() {
  const me = useGroups((g) => g.me)
  const [nickOpen, setNickOpen] = useState(false)
  const [birthdayOpen, setBirthdayOpen] = useState(false)
  const row = (icon: IconName, title: string, subtitle: string, value: string, missing: boolean, onClick: () => void) => (
    <div role="button" className="hover-row" onClick={onClick} style={{ padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer' }}>
      <IconTile icon={icon} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ ...body(15, undefined, true), color: C.Cocoa }}>{title}</div>
        <div style={{ ...body(12), color: C.CocoaHint }}>{subtitle}</div>
      </div>
      <span style={{ ...jua(14), color: missing ? C.CoralText : C.Cocoa, whiteSpace: 'nowrap' }}>{value}</span>
      <Icon name="ChevronRight" size={18} color="#B8A493" />
    </div>
  )
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 'none' }}>
      <div style={{ ...jua(16), color: C.CocoaMuted, paddingLeft: 4 }}>{t('my_info_title')}</div>
      <SettingsCard>
        {row('Edit', t('couple_nickname'), t('couple_nickname_hint'), me?.nickname ?? t('couple_nickname_empty'), !me?.nickname, () => setNickOpen(true))}
        <CardDivider />
        {row('Cake', t('couple_birthday'), t('my_info_birthday_hint'), me?.birthday ? dotted(me.birthday) : t('couple_date_empty'), !me?.birthday, () => setBirthdayOpen(true))}
      </SettingsCard>
      {nickOpen && <NicknameDialog onClose={() => setNickOpen(false)} />}
      {birthdayOpen && (
        <DatePickerDialog
          initial={me?.birthday}
          onClose={() => setBirthdayOpen(false)}
          onPick={(d) => { setBirthdayOpen(false); saveBirthday(d) }}
        />
      )}
    </div>
  )
}

type Check = 'Idle' | 'Invalid' | 'Checking' | 'Available' | 'Taken' | 'Same' | 'Failed'

function NicknameDialog({ onClose }: { onClose: () => void }) {
  const me = useGroups((g) => g.me)
  const busy = useGroups((g) => g.busy)
  const [value, setValue] = useState(me?.nickname ?? '')
  const [check, setCheck] = useState<Check>('Idle')
  const seq = useRef(0)
  const onInput = (v: string) => {
    const cut = v.slice(0, NICK_MAX + 4)
    setValue(cut)
    const n = NicknameRule.normalize(cut)
    const id = ++seq.current
    if (!n) return setCheck('Idle')
    if (!NicknameRule.isValid(n)) return setCheck('Invalid')
    if (n === me?.nickname) return setCheck('Same')
    setCheck('Checking')
    setTimeout(async () => {
      if (id !== seq.current) return
      try {
        const ok = await api.nicknameAvailable(n)
        if (id === seq.current) setCheck(ok ? 'Available' : 'Taken')
      } catch {
        if (id === seq.current) setCheck('Failed')
      }
    }, 400)
  }
  const [text, color] = (() => {
    switch (check) {
      case 'Idle': return [t('couple_nickname_rule', NICK_MIN, NICK_MAX), C.CocoaHint]
      case 'Invalid': return [t('couple_nickname_rule', NICK_MIN, NICK_MAX), C.DangerText]
      case 'Checking': return [t('couple_nickname_checking'), C.CocoaHint]
      case 'Available': return [t('couple_nickname_available'), C.ConnectedGreen]
      case 'Taken': return [t('couple_nickname_taken'), C.DangerText]
      case 'Same': return [t('couple_nickname_same'), C.CocoaHint]
      default: return [t('couple_nickname_check_failed'), C.WarnText]
    }
  })()
  const canSave = !busy && !['Invalid', 'Taken', 'Idle'].includes(check)
  const save = async () => {
    if (!canSave) return
    const n = NicknameRule.normalize(value)
    if (!NicknameRule.isValid(n)) return setCheck('Invalid')
    const r = await saveNickname(n)
    if (r === 'ok') onClose()
    else if (r === 'taken') setCheck('Taken')
  }
  return (
    <Dialog onClose={onClose} centered={false}>
      <DialogTitle text={t('couple_nickname_title')} />
      <div style={{ ...body(12.5, 1.45), color: C.CocoaMuted }}>{t('couple_nickname_desc')}</div>
      <TextField value={value} onChange={onInput} placeholder={t('couple_nickname_placeholder')} autoFocus suffix={`${NicknameRule.normalize(value).length}/${NICK_MAX}`} onEnter={save} />
      <div style={{ ...body(12, 1.4), color, paddingLeft: 4 }}>{text}</div>
      <DialogButtons>
        <OutlineButton text={t('couple_cancel')} onClick={onClose} style={{ flex: 1 }} />
        <div style={{ flex: 1, opacity: canSave ? 1 : 0.45 }}>
          <PinkButton text={t('couple_save')} onClick={save} height={48} radius={16} textStyle={jua(15)} style={{ width: '100%' }} />
        </div>
      </DialogButtons>
    </Dialog>
  )
}

/**
 * 앱 설치(PWA 조건에 따라): 설치할 수 있으면 "설치" 버튼, iPhone 은 "홈 화면에 추가" 안내, 설치한 앱으로 열었으면 "설치됨".
 * 이 브라우저에서 설치할 수 없으면(앱 안 브라우저 · 파이어폭스 등) 칸을 숨깁니다.
 */
function InstallSection() {
  const state = useInstall((s) => s.state)
  const [guide, setGuide] = useState(false)
  if (state === 'unsupported') return null
  const installed = state === 'installed'
  return (
    <>
      <SettingsTitle text={t('web_section_app')} />
      <SettingsCard>
        <SettingRow icon="Download" title={t('web_install_title')} subtitle={installed ? t('web_install_installed_desc') : t('web_install_desc')}>
          {installed ? (
            <span style={{ ...jua(13.5), color: C.ConnectedGreen, whiteSpace: 'nowrap' }}>{t('web_install_installed')}</span>
          ) : (
            <button
              type="button"
              className="press"
              onClick={async () => {
                if (state === 'ios') return setGuide(true)
                if (await promptInstall()) toast(t('web_install_done'))
              }}
              style={{ height: 34, borderRadius: 999, background: C.CoralPink, padding: '0 14px', ...jua(13.5), color: '#fff', whiteSpace: 'nowrap', flex: 'none' }}
            >
              {state === 'ios' ? t('web_install_ios_button') : t('web_install_button')}
            </button>
          )}
        </SettingRow>
      </SettingsCard>
      {guide && (
        <Dialog onClose={() => setGuide(false)} centered={false}>
          <DialogTitle text={t('web_install_ios_title')} />
          {[t('web_install_ios_step1'), t('web_install_ios_step2'), t('web_install_ios_step3')].map((text, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ width: 32, height: 32, borderRadius: 12, background: [C.CoralSoft, C.ButterChip, C.SkySoft][i], display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
                {i === 0 ? <Icon name="Share" size={16} color={C.CoralDeep} /> : i === 1 ? <Icon name="Plus" size={16} color={C.ButterChipText} /> : <Icon name="Check" size={16} color={C.SkyText} />}
              </div>
              <span style={{ ...body(13.5, 1.45), color: C.Cocoa }}>{text}</span>
            </div>
          ))}
          <DialogButtons>
            <PinkButton text={t('couple_close')} onClick={() => setGuide(false)} height={48} radius={16} textStyle={jua(15)} style={{ flex: 1 }} />
          </DialogButtons>
        </Dialog>
      )}
    </>
  )
}
