/**
 * bulletin-board-server
 * Even G2掲示板アプリのバックエンドサーバー
 *
 * 機能:
 *  - POST /api/post    … グラスからのメッセージ投稿を受信
 *  - GET  /api/messages … 投稿一覧をJSON形式で返す
 *  - GET  /            … Webダッシュボードを表示
 */

import express from 'express'
import cors from 'cors'

const app = express()
const PORT = 3333

app.use(cors())
app.use(express.json())

/** メモリ上に投稿を保持（最大100件） */
const messages = []

/** 編集可能な設定（部屋番号・定型文） */
const config = {
  rooms: ['101', '102', '103', '104', '105'],
  presets: ['到着', '最終チェックOK', '退室', '準備完了', '確認済み'],
}

// ---- API ----

app.get('/api/config', (_req, res) => {
  res.json(config)
})

app.put('/api/config', (req, res) => {
  const { rooms, presets } = req.body
  if (Array.isArray(rooms)) config.rooms = rooms.map(String).filter(Boolean)
  if (Array.isArray(presets)) config.presets = presets.map(String).filter(Boolean)
  console.log(`[設定更新] 部屋: ${config.rooms.join(', ')} / 定型文: ${config.presets.join(', ')}`)
  res.json({ success: true, config })
})

app.post('/api/post', (req, res) => {
  const { room, message, timestamp } = req.body
  if (!room || !message) {
    return res.status(400).json({ error: 'room と message は必須です' })
  }
  const entry = {
    id: Date.now(),
    room: String(room),
    message: String(message),
    timestamp: timestamp || new Date().toISOString(),
  }
  messages.push(entry)
  if (messages.length > 100) messages.shift()

  console.log(`[投稿] Room ${entry.room} - ${entry.message}`)
  res.json({ success: true, entry })
})

app.get('/api/messages', (_req, res) => {
  res.json(messages)
})

// ---- ダッシュボード ----

app.get('/', (_req, res) => {
  res.send(getDashboardHtml())
})

app.listen(PORT, () => {
  console.log(`✅ ダッシュボードサーバー起動: http://localhost:${PORT}`)
})

// ========================================================
// ダッシュボードHTML（インライン）
// ========================================================
function getDashboardHtml() {
  return `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>掲示板ダッシュボード</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
           background: #f5f6fa; color: #333; }
    header {
      background: #1a1a2e; color: white;
      padding: 18px 28px;
      display: flex; align-items: center; gap: 14px;
    }
    header h1 { font-size: 1.35rem; font-weight: 600; }
    #last-update { font-size: .8rem; color: #aab; margin-top: 2px; }
    .container { max-width: 960px; margin: 28px auto; padding: 0 20px; }
    .stats {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
      gap: 14px; margin-bottom: 28px;
    }
    .stat-card {
      background: white; border-radius: 10px;
      padding: 18px 16px; text-align: center;
      box-shadow: 0 1px 5px rgba(0,0,0,.08);
    }
    .stat-card .num { font-size: 2rem; font-weight: 700; color: #1a1a2e; }
    .stat-card .label { font-size: .8rem; color: #888; margin-top: 4px; }
    .posts-card {
      background: white; border-radius: 10px;
      box-shadow: 0 1px 5px rgba(0,0,0,.08);
      overflow: hidden;
    }
    .posts-header {
      padding: 16px 22px;
      border-bottom: 1px solid #f0f0f0;
      display: flex; justify-content: space-between; align-items: center;
    }
    .posts-header h2 { font-size: 1rem; font-weight: 600; }
    .refresh-btn {
      padding: 6px 14px; border: 1px solid #ddd;
      border-radius: 6px; background: white;
      cursor: pointer; font-size: .85rem; color: #555;
    }
    .refresh-btn:hover { background: #f5f5f5; }
    .post-list { list-style: none; }
    .post-item {
      padding: 14px 22px;
      border-bottom: 1px solid #f5f5f5;
      display: flex; align-items: center; gap: 12px;
    }
    .post-item:last-child { border-bottom: none; }
    .room-badge {
      background: #1a1a2e; color: white;
      border-radius: 6px; padding: 4px 12px;
      font-size: .85rem; font-weight: 600;
      white-space: nowrap; min-width: 64px; text-align: center;
    }
    .msg-badge {
      background: #e8f4f8; color: #1a6e8e;
      border-radius: 6px; padding: 4px 12px;
      font-size: .85rem; font-weight: 500;
    }
    .post-time {
      margin-left: auto; font-size: .78rem; color: #bbb;
      white-space: nowrap;
    }
    .empty { padding: 48px; text-align: center; color: #bbb; font-size: .95rem; }
    .live-badge {
      display: inline-flex; align-items: center; gap: 5px;
      background: #e6fff2; color: #1a8a50;
      border-radius: 20px; padding: 2px 10px;
      font-size: .75rem; font-weight: 600;
    }
    .live-dot {
      width: 7px; height: 7px; border-radius: 50%;
      background: #1a8a50;
      animation: pulse 1.5s ease-in-out infinite;
    }
    @keyframes pulse {
      0%, 100% { opacity: 1; }
      50% { opacity: .3; }
    }
  </style>
</head>
<body>
  <header>
    <span style="font-size:2rem;">📋</span>
    <div>
      <h1>掲示板ダッシュボード</h1>
      <div id="last-update">更新中...</div>
    </div>
    <span class="live-badge" style="margin-left:auto;">
      <span class="live-dot"></span>ライブ
    </span>
  </header>

  <div class="container">
    <div class="stats" id="stats-container">
      <div class="stat-card"><div class="num">-</div><div class="label">総投稿数</div></div>
    </div>

    <div class="posts-card">
      <div class="posts-header">
        <h2>投稿一覧（新しい順）</h2>
        <button class="refresh-btn" onclick="loadMessages()">↻ 更新</button>
      </div>
      <ul class="post-list" id="post-list">
        <li class="empty">読み込み中...</li>
      </ul>
    </div>
  </div>

  <script>
    async function loadMessages() {
      try {
        const res = await fetch('/api/messages')
        if (!res.ok) throw new Error('fetch failed')
        const messages = await res.json()

        const rooms = {}
        for (const m of messages) {
          rooms[m.room] = (rooms[m.room] || 0) + 1
        }
        const statsEl = document.getElementById('stats-container')
        statsEl.innerHTML =
          '<div class="stat-card"><div class="num">' + messages.length + '</div><div class="label">総投稿数</div></div>' +
          Object.entries(rooms)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([room, count]) =>
              '<div class="stat-card"><div class="num">' + count + '</div><div class="label">Room ' + room + '</div></div>'
            ).join('')

        const listEl = document.getElementById('post-list')
        if (messages.length === 0) {
          listEl.innerHTML = '<li class="empty">まだ投稿はありません<br><small>グラスからメッセージを送ると表示されます</small></li>'
        } else {
          listEl.innerHTML = [...messages]
            .reverse()
            .map(m => {
              const t = new Date(m.timestamp).toLocaleString('ja-JP', {
                month: '2-digit', day: '2-digit',
                hour: '2-digit', minute: '2-digit', second: '2-digit'
              })
              return '<li class="post-item">' +
                '<span class="room-badge">Room ' + m.room + '</span>' +
                '<span class="msg-badge">' + m.message + '</span>' +
                '<span class="post-time">' + t + '</span>' +
                '</li>'
            })
            .join('')
        }

        document.getElementById('last-update').textContent =
          '最終更新: ' + new Date().toLocaleTimeString('ja-JP')
      } catch {
        document.getElementById('last-update').textContent = 'サーバーに接続できません'
      }
    }

    loadMessages()
    setInterval(loadMessages, 3000)
  </script>
</body>
</html>`
}
