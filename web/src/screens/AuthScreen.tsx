import { C, body, jua } from '../theme'
import { t } from '../strings'
import { signIn, useAuth, type AuthFailure } from '../lib/auth'
import { config } from '../lib/config'
import { browserInfo } from '../lib/browser'
import { BlossomLoader, GoogleBadge, UribomLogo } from '../components/pm'

function failureText(f: AuthFailure): string {
  switch (f) {
    case 'Denied': return t('auth_screen_006')
    case 'Network': return t('auth_screen_007')
    default: return t('auth_screen_008')
  }
}

function Blob({ size, color, style }: { size: number; color: string; style: React.CSSProperties }) {
  return <div style={{ position: 'absolute', width: size, height: size, borderRadius: '50%', background: color, ...style }} />
}

/** 01 로그인 · 웰컴 화면. */
export function AuthScreen() {
  const { status, busy, error } = useAuth()
  const checking = status === 'checking'
  // 카카오톡 같은 앱 안 브라우저는 Google 이 로그인을 막아(disallowed_useragent) 다른 브라우저로 열도록 안내합니다.
  const inApp = browserInfo().inApp
  const message = !config.googleClientId ? t('web_auth_not_configured') : inApp ? t('web_inapp_login') : error ? failureText(error) : t('auth_screen_001')
  return (
    <div style={{ position: 'absolute', inset: 0, background: C.Ivory, overflow: 'hidden' }}>
      <Blob size={260} color={C.BlobPink} style={{ top: -90, right: -110 }} />
      <Blob size={180} color={C.BlobYellow} style={{ top: 300, left: -100 }} />
      <Blob size={120} color={C.BlobMilk} style={{ bottom: 150, right: -50 }} />

      <div
        style={{
          position: 'absolute', inset: 0, padding: 'calc(28px + var(--safe-t)) 24px calc(36px + var(--safe-b))',
          display: 'flex', flexDirection: 'column', justifyContent: 'space-between', alignItems: 'center',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
          <div style={{ ...body(12), letterSpacing: 1.5, color: C.CocoaHint, borderRadius: 999, background: '#fff', border: `1px solid ${C.Sand}`, padding: '6px 12px' }}>
            DRIVE PHOTO ALBUM
          </div>
          <UribomLogo markSize={70} fontSize={54} gap={10} style={{ marginTop: 10 }} />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%' }}>
          <div style={{ position: 'relative', display: 'flex', justifyContent: 'center' }}>
            <div
              style={{
                ...jua(17, 1.45), color: error || inApp || !config.googleClientId ? C.DangerText : C.CocoaDark, textAlign: 'center', whiteSpace: 'pre-line',
                borderRadius: 24, background: '#fff', border: `1.5px solid ${C.Sand}`, padding: '16px 20px', boxShadow: '0 4px 14px rgba(230,170,150,0.18)',
              }}
            >
              {message}
            </div>
            <div style={{ position: 'absolute', bottom: -8, width: 16, height: 16, background: '#fff', transform: 'rotate(45deg)', borderRight: `1.5px solid ${C.Sand}`, borderBottom: `1.5px solid ${C.Sand}` }} />
          </div>
          <img src="/img/mascot_sprout.webp" alt="" style={{ marginTop: 6, width: '100%', maxWidth: 310, aspectRatio: '1000 / 816' }} />
        </div>

        <div style={{ width: '100%' }}>
          <button
            type="button"
            className="solid"
            disabled={busy || checking || !config.googleClientId}
            onClick={signIn}
            style={{
              width: '100%', height: 58, borderRadius: 24, background: '#fff', border: `1.5px solid ${C.SandDeep}`,
              boxShadow: '0 5px 0 #F0DCC8, 0 8px 18px rgba(220,160,140,0.18)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12,
            }}
          >
            <GoogleBadge size={30} />
            <span style={{ ...jua(18), color: C.Cocoa }}>{busy ? t('auth_screen_002') : t('auth_screen_003')}</span>
          </button>
        </div>
      </div>

      {(checking || busy) && (
        <div
          style={{
            position: 'absolute', inset: 0, background: 'rgba(250,246,240,0.94)', display: 'flex', flexDirection: 'column',
            alignItems: 'center', justifyContent: 'center', gap: 18,
          }}
        >
          <BlossomLoader />
          <div style={{ ...jua(17, 1.4), color: C.CocoaDark }}>{t('auth_screen_005')}</div>
        </div>
      )}
    </div>
  )
}
