/** 빌드 설정(.env.local). 모두 브라우저에 공개돼도 되는 값입니다(OAuth 클라이언트 ID · Supabase 공개 키 · 지도 키). */
export const config = {
  googleClientId: (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? '',
  supabaseUrl: ((import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '').replace(/\/$/, ''),
  supabaseAnonKey: (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '',
  mapsApiKey: (import.meta.env.VITE_MAPS_API_KEY as string | undefined) ?? '',
  version: '2.0.0',
}

export const supabaseConfigured = config.supabaseUrl.startsWith('http') && config.supabaseAnonKey.length > 0
