import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Google OAuth 웹 클라이언트의 "승인된 JavaScript 원본"에 http://localhost:5173 을 넣어야 로그인됩니다.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true },
})
