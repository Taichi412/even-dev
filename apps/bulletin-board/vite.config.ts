import { defineConfig } from 'vite'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const appRoot = dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  root: appRoot,
  server: {
    host: '0.0.0.0',
    port: 5180,
    fs: {
      allow: [resolve(appRoot, '..')],
    },
    // /api/* へのリクエストをバックエンドサーバーに転送（CORS回避）
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3333',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: resolve(appRoot, 'dist'),
    emptyOutDir: true,
  },
})
