import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { appRoutes } from './scripts/viteAppRoutes.ts'
import { ocrAssets } from './scripts/viteOcrAssets.ts'
import { pdfAssets } from './scripts/vitePdfAssets.ts'

// https://vite.dev/config/
// Two pages: "/" is the landing page (index.html), the app is app.html at /app (see scripts/viteAppRoutes.ts and the
// rewrites in firebase.json).
export default defineConfig({
  plugins: [react(), ocrAssets(), pdfAssets(), appRoutes()],
  build: {
    rollupOptions: {
      input: { landing: 'index.html', app: 'app.html' },
    },
  },
})
