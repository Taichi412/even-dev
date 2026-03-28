/**
 * bulletin-board Vite plugin
 *
 * 役割:
 *  1. ルート Vite サーバー (start-even.sh 経由) に /api/* → localhost:3333 プロキシを追加
 *  2. server/index.js を自動起動（app-server.ts は tsx を使うため bulletin-board 非対応）
 */
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { spawn } from 'node:child_process'
import type { Plugin } from 'vite'

const SERVER_PORT = 3333

export default function bulletinBoardPlugin(): Plugin[] {
  return [
    // ---- 1. /api/* プロキシ ----
    {
      name: 'bulletin-board-proxy',
      config() {
        return {
          server: {
            proxy: {
              '/api': {
                target: `http://127.0.0.1:${SERVER_PORT}`,
                changeOrigin: true,
              },
            },
          },
        }
      },
    },

    // ---- 2. バックエンドサーバー自動起動 ----
    {
      name: 'bulletin-board-server',
      configureServer() {
        const serverDir = resolve(__dirname, 'server')
        const entryFile = resolve(serverDir, 'index.js')
        if (!existsSync(entryFile)) {
          console.warn('[bulletin-board] server/index.js が見つかりません。手動で起動してください。')
          return
        }

        console.log(`[bulletin-board] バックエンドサーバーを起動中... (port ${SERVER_PORT})`)
        const child = spawn('node', ['index.js'], {
          cwd: serverDir,
          stdio: 'inherit',
        })
        child.on('error', (err) => {
          console.error(`[bulletin-board] サーバー起動失敗: ${err.message}`)
        })
        process.on('exit', () => child.kill())
      },
    },
  ]
}
