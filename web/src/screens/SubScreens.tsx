import { useEffect, useState } from 'react'
import { C, body, jua } from '../theme'
import { Icon } from '../icons'
import { t } from '../strings'
import * as drive from '../lib/drive'
import type { Media } from '../lib/drive'
import { useBack } from '../lib/back'
import { useWide } from '../lib/layout'
import { BlossomLoader, CheckDot, Clamp, ConfirmDialog, DangerButton, OneLine, Overlay, PillChip, PmIconButton, toast, useLayer } from '../components/pm'
import { DurationChip, Thumb } from '../components/gallery'
import { nameOf, useGroups, type FeedComment } from '../store/groups'
import { formatSize } from './MediaViewer'

/** 오른쪽에서 밀려 들어오는 전체 화면(댓글 모아보기 · 용량 정리). */
function SubScreen({ title, desc, onBack, children }: { title: string; desc: string; onBack: () => void; children: React.ReactNode }) {
  useBack(true, onBack)
  const z = useLayer()
  const wide = useWide()
  return (
    <Overlay>
      <div className="slide-left" style={{ position: 'absolute', inset: 0, zIndex: z, background: C.Cream, display: 'flex', flexDirection: 'column', paddingTop: 'var(--safe-t)' }}>
        {/* 웹 배치: 머리 · 내용을 가운데 알맞은 폭(820px)으로 */}
        <div style={{ position: 'relative', flex: 1, minHeight: 0, width: '100%', maxWidth: wide ? 820 : undefined, margin: '0 auto', display: 'flex', flexDirection: 'column', paddingTop: wide ? 16 : 0 }}>
        <div style={{ height: 62, padding: '0 14px 0 12px', display: 'flex', alignItems: 'center', gap: 10, flex: 'none' }}>
          <PmIconButton icon="Back" label={t('cleanup_screen_001')} onClick={onBack} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ ...jua(20, 1.15), color: C.Cocoa }}>{title}</div>
            <div style={{ ...body(11.5, 1.3), color: C.CocoaMuted }}>{desc}</div>
          </div>
        </div>
        {children}
        </div>
      </div>
    </Overlay>
  )
}

/** "방금" · "5분 전" · "3시간 전" · "어제" · 그보다 오래되면 날짜. */
export function timeAgo(at: number): string {
  const min = Math.floor((Date.now() - at) / 60_000)
  if (min < 1) return t('comment_feed_just_now')
  if (min < 60) return t('comment_feed_minutes', min)
  const h = Math.floor(min / 60)
  if (h < 24) return t('comment_feed_hours', h)
  if (h < 48) return t('comment_feed_yesterday')
  const d = new Date(at)
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`
}

/** 앨범 › 댓글 모아보기: 그룹 멤버들이 남긴 댓글을 최신순으로, 그 사진과 함께. */
export function CommentFeedScreen({ mediaOf, onBack, onOpen }: { mediaOf: (id: string) => Media | undefined; onBack: () => void; onOpen: (m: Media) => void }) {
  const feed = useGroups((s) => s.feed)
  const loading = useGroups((s) => s.feedLoading)
  return (
    <SubScreen title={t('comment_feed_title')} desc={t('comment_feed_desc')} onBack={onBack}>
      {feed === null || (loading && !feed.length) ? (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><BlossomLoader /></div>
      ) : !feed.length ? (
        <div style={{ padding: '80px 24px 0', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, textAlign: 'center' }}>
          <div style={{ width: 72, height: 72, borderRadius: 24, background: C.Oat, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="Chat" size={32} color="#C9AE98" />
          </div>
          <div style={{ ...jua(18, 1.3), color: C.Cocoa }}>{t('comment_feed_empty_title')}</div>
          <div style={{ ...body(13.5, 1.55), color: C.CocoaMuted }}>{t('comment_feed_empty_desc')}</div>
        </div>
      ) : (
        <div className="scroll" style={{ flex: 1, padding: '4px 16px calc(40px + var(--safe-b))', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {feed.map((item) => <FeedRow key={item.comment.id} item={item} media={mediaOf(item.fileId)} onOpen={onOpen} />)}
        </div>
      )}
    </SubScreen>
  )
}

function FeedRow({ item, media, onOpen }: { item: FeedComment; media?: Media; onOpen: (m: Media) => void }) {
  const c = item.comment
  return (
    <div
      role="button"
      className={media ? 'press' : undefined}
      onClick={() => media && onOpen(media)}
      style={{
        ['--press-scale' as string]: 0.98, borderRadius: 20, background: '#fff', border: `1px solid ${C.Biscuit}`, opacity: media ? 1 : 0.6, padding: 10,
        display: 'flex', alignItems: 'center', gap: 12, flex: 'none', cursor: media ? 'pointer' : 'default',
      }}
    >
      <div style={{ position: 'relative', width: 64, height: 64, borderRadius: 14, overflow: 'hidden', background: C.ButterChip, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
        {media ? (
          <>
            <Thumb media={media} size={200} />
            {media.isVideo && (
              <div style={{ position: 'absolute', left: 4, bottom: 4, width: 18, height: 18, borderRadius: '50%', background: 'rgba(30,22,18,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="Play" size={9} color="#fff" />
              </div>
            )}
          </>
        ) : <Icon name="Folder" size={24} color={C.FolderGoldDeep} />}
      </div>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ ...jua(13.5), color: c.mine ? C.Cocoa : C.CoralText }}>{c.mine ? t('photo_comment_me') : nameOf(c.authorEmail)}</span>
          {c.createdAt && <span style={{ ...body(11.5), color: C.CocoaHint }}>{timeAgo(c.createdAt)}</span>}
        </div>
        <div style={{ ...body(14, 1.45), color: C.Cocoa, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', wordBreak: 'break-word' }}>{c.body}</div>
        {!media && <OneLine text={t('comment_feed_missing')} style={{ ...body(11.5), color: C.CocoaHint }} />}
      </div>
      {media && (
        <div style={{ width: 30, height: 30, borderRadius: '50%', background: C.CoralSoft, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
          <Icon name="Chat" size={15} color={C.CoralDeep} />
        </div>
      )}
    </div>
  )
}

/** 용량 정리 도우미: 용량이 큰 파일과 똑같은 사진(중복)을 모아 골라서 영구 삭제합니다. */
export function CleanupScreen({ onBack }: { onBack: () => void }) {
  const [state, setState] = useState<{ loading: boolean; large: Media[]; duplicates: Media[][] }>({ loading: true, large: [], duplicates: [] })
  const [tab, setTab] = useState(0)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [prepared, setPrepared] = useState(false)
  const [confirm, setConfirm] = useState<Media[] | null>(null)
  const load = () => drive.cleanupCandidates().then(
    (r) => setState({ loading: false, ...r }),
    (e) => { setState((s) => ({ ...s, loading: false })); toast(drive.driveErrorMessage(e)) },
  )
  useEffect(() => { load() }, [])

  const list = tab === 0 ? state.large : state.duplicates.flat()
  const originals = new Set(state.duplicates.map((g) => g[0]?.id))
  const all = new Map([...state.large, ...state.duplicates.flat()].map((m) => [m.id, m]))
  const chosen = [...selected].map((id) => all.get(id)).filter((m): m is Media => !!m)
  const freed = chosen.reduce((s, m) => s + (m.sizeBytes ?? 0), 0)
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  return (
    <SubScreen title={t('cleanup_screen_002')} desc={t('cleanup_screen_003')} onBack={onBack}>
      <div style={{ display: 'flex', gap: 6, padding: '0 16px 10px' }}>
        <PillChip text={t('cleanup_screen_004', state.large.length)} onClick={() => setTab(0)} background={tab === 0 ? C.CoralPink : C.Oat} color={tab === 0 ? '#fff' : C.MilkTeaText} />
        <PillChip
          text={t('cleanup_screen_005', state.duplicates.reduce((s, g) => s + g.length - 1, 0))}
          onClick={() => {
            setTab(1)
            if (!prepared) {
              setPrepared(true)
              setSelected((s) => new Set([...s, ...state.duplicates.flatMap((g) => g.slice(1).map((m) => m.id))]))
            }
          }}
          background={tab === 1 ? C.CoralPink : C.Oat}
          color={tab === 1 ? '#fff' : C.MilkTeaText}
        />
      </div>
      <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
        {state.loading ? (
          <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
            <BlossomLoader />
            <div style={{ ...jua(15), color: C.CocoaMuted }}>{t('cleanup_screen_006')}</div>
          </div>
        ) : !list.length ? (
          <div style={{ ...body(14, 1.55), color: C.CocoaMuted, textAlign: 'center', paddingTop: 80, whiteSpace: 'pre-line' }}>{tab === 0 ? t('cleanup_screen_007') : t('cleanup_screen_008')}</div>
        ) : (
          <div className="scroll" style={{ height: '100%', padding: '0 16px 100px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {list.map((m) => {
              const on = selected.has(m.id)
              const tag = tab === 1 && originals.has(m.id) ? t('cleanup_screen_009') : tab === 1 ? t('cleanup_screen_010') : ''
              return (
                <div
                  key={`${tab}-${m.id}`}
                  role="button"
                  onClick={() => toggle(m.id)}
                  style={{ borderRadius: 18, background: on ? C.CoralMist : '#fff', border: `1px solid ${on ? C.CoralPink : C.Biscuit}`, padding: 8, display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', flex: 'none' }}
                >
                  <div style={{ position: 'relative', width: 56, height: 56, borderRadius: 12, overflow: 'hidden', background: C.MilkTeaSoft, flex: 'none' }}>
                    <Thumb media={m} size={400} />
                    {m.isVideo && <DurationChip ms={m.durationMs} small style={{ position: 'absolute', left: 3, bottom: 3 }} />}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <Clamp text={m.name} lines={2} breakAll style={{ ...jua(14, 1.25), color: C.Cocoa }} />
                    <div style={{ ...body(12, 1.35), color: C.CocoaMuted, marginTop: 3 }}>{(m.sizeBytes ? formatSize(m.sizeBytes) : t('cleanup_screen_011')) + tag}</div>
                  </div>
                  <CheckDot selected={on} />
                </div>
              )
            })}
          </div>
        )}
        {chosen.length > 0 && (
          <div style={{ position: 'absolute', left: 16, right: 16, bottom: 'calc(20px + var(--safe-b))' }}>
            <DangerButton text={t('cleanup_screen_012', chosen.length, formatSize(freed))} onClick={() => setConfirm(chosen)} style={{ width: '100%' }} />
          </div>
        )}
      </div>
      {confirm && (
        <ConfirmDialog
          title={t('gallery_screen_030', confirm.length)}
          text={t('gallery_screen_031', formatSize(confirm.reduce((s, m) => s + (m.sizeBytes ?? 0), 0))).replace(/"/g, '') + t('gallery_screen_032')}
          confirmLabel={t('gallery_screen_014')}
          icon="TrashLines"
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            const items = confirm
            setConfirm(null)
            setSelected(new Set())
            try {
              for (const m of items) await drive.deleteFile(m.id)
              toast(t('gallery_view_model_005', t('gallery_view_model_004', items.length)))
            } catch (e) {
              toast(drive.driveErrorMessage(e))
            }
            setState((s) => ({ ...s, loading: true }))
            load()
          }}
        />
      )}
    </SubScreen>
  )
}
