import {
  waitForEvenAppBridge,
  OsEventTypeList,
  type ListContainerProperty,
  type TextContainerProperty,
} from '@evenrealities/even_hub_sdk'

// ---- 設定（サーバーから動的に取得） ----
let ROOMS = ['101', '102', '103', '104', '105']
let MESSAGES = ['到着', '最終チェックOK', '退室', '準備完了', '確認済み']
// 開発時（start-even.sh）: 空文字 → Vite プロキシ経由
// 実機ビルド時: VITE_SERVER_URL=http://<PCのIP>:3333 npm run build で注入
const SERVER_URL = (import.meta.env.VITE_SERVER_URL as string | undefined) ?? ''
const DASHBOARD_URL = (import.meta.env.VITE_SERVER_URL as string | undefined) ?? 'http://localhost:3333'

// ---- アプリの状態 ----
type AppState = 'SELECT_ROOM' | 'SELECT_MESSAGE' | 'SENDING' | 'DONE' | 'VIEW_HISTORY'

let state: AppState = 'SELECT_ROOM'
let selectedRoom = ''
let selectedMessage = ''
let glassesInitialized = false
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let bridge: any = null

// ---- Web パネル用要素 ----
let stateDisplay: HTMLElement | null = null
let roomDisplay: HTMLElement | null = null
let msgDisplay: HTMLElement | null = null
let logEl: HTMLElement | null = null
let postsEl: HTMLElement | null = null

// ========================================================
// メイン処理
// ========================================================
async function main() {
  setupWebPanel()

  bridge = await waitForEvenAppBridge()

  // グラスメニューから起動した場合は自動でUIを開始
  bridge.onLaunchSource(async (source: string) => {
    logToPanel(`起動元: ${source}`)
    if (source === 'glassesMenu') {
      await connectGlasses()
    }
  })

  // グラスからのイベント受信
  bridge.onEvenHubEvent(async (event: {
    listEvent?: { currentSelectItemName?: string; currentSelectItemIndex?: number }
    textEvent?: unknown
    sysEvent?: { eventType?: number; systemExitReasonCode?: number }
    audioEvent?: unknown
  }) => {
    if (event.listEvent) {
      // 履歴ビューでは選択イベントを無視
      if (state === 'VIEW_HISTORY') return

      // シミュレーターでは1行目の選択時に currentSelectItemName が空になる既知の挙動があるため
      // currentSelectItemIndex を使ってフォールバックする（base-template.ts と同パターン）
      const items = state === 'SELECT_ROOM' ? ROOMS : MESSAGES
      let selected = event.listEvent.currentSelectItemName?.trim() ?? ''
      if (!selected) {
        const idx = event.listEvent.currentSelectItemIndex ?? 0
        selected = items[idx] ?? items[0] ?? ''
      }
      logToPanel(`選択: ${selected} (index=${event.listEvent.currentSelectItemIndex ?? 0})`)
      await handleSelection(selected)
    }
    if (event.sysEvent) {
      logToPanel(`システムイベント: ${JSON.stringify(event.sysEvent)}`)
      if (event.sysEvent.eventType === OsEventTypeList.DOUBLE_CLICK_EVENT) {
        await toggleHistoryMode()
      }
    }
  })

  logToPanel('SDKブリッジ準備完了。「接続してUIを起動」を押してください。')
}

// ========================================================
// グラス UI レンダリング
// ========================================================

/** サーバーから部屋番号・定型文を取得して更新 */
async function loadConfig() {
  try {
    const res = await fetch(`${SERVER_URL}/api/config`)
    if (res.ok) {
      const cfg: { rooms: string[]; presets: string[] } = await res.json()
      if (cfg.rooms?.length) ROOMS = cfg.rooms
      if (cfg.presets?.length) MESSAGES = cfg.presets
      logToPanel(`設定取得: 部屋${ROOMS.length}件 / 定型文${MESSAGES.length}件`)
    }
  } catch {
    logToPanel('設定の取得に失敗（デフォルト使用）')
  }
}

/** グラスへの接続とUI初期化 */
async function connectGlasses() {
  if (!bridge) return
  logToPanel('グラスUIを起動中...')
  await loadConfig()
  await renderRoomSelection()
}

/** 画面①：部屋番号選択リスト */
async function renderRoomSelection() {
  state = 'SELECT_ROOM'
  updateStateDisplay()

  const headerText: TextContainerProperty = {
    xPosition: 0,
    yPosition: 0,
    width: 576,
    height: 38,
    containerID: 2,
    containerName: 'header',
    content: '部屋番号を選択してください',
    isEventCapture: 0,
  }

  const listContainer: ListContainerProperty = {
    xPosition: 0,
    yPosition: 42,
    width: 576,
    height: 246,
    containerID: 1,
    containerName: 'room-list',
    itemContainer: {
      itemCount: ROOMS.length,
      itemName: ROOMS,
      isItemSelectBorderEn: 1,
    },
    isEventCapture: 1,
  }

  if (!glassesInitialized) {
    const result = await bridge.createStartUpPageContainer({
      containerTotalNum: 2,
      listObject: [listContainer],
      textObject: [headerText],
    })
    if (result === 0) {
      glassesInitialized = true
      logToPanel('グラス起動ページを作成しました')
    } else {
      logToPanel(`起動ページの作成に失敗: ${result}`)
    }
  } else {
    const success = await bridge.rebuildPageContainer({
      containerTotalNum: 2,
      listObject: [listContainer],
      textObject: [headerText],
    })
    if (!success) logToPanel('ページ再構築に失敗')
  }
}

/** 画面②：メッセージ選択リスト */
async function renderMessageSelection() {
  state = 'SELECT_MESSAGE'
  updateStateDisplay()

  const headerText: TextContainerProperty = {
    xPosition: 0,
    yPosition: 0,
    width: 576,
    height: 38,
    containerID: 2,
    containerName: 'header',
    content: `Room ${selectedRoom}  メッセージを選択`,
    isEventCapture: 0,
  }

  const listContainer: ListContainerProperty = {
    xPosition: 0,
    yPosition: 42,
    width: 576,
    height: 246,
    containerID: 1,
    containerName: 'msg-list',
    itemContainer: {
      itemCount: MESSAGES.length,
      itemName: MESSAGES,
      isItemSelectBorderEn: 1,
    },
    isEventCapture: 1,
  }

  await bridge.rebuildPageContainer({
    containerTotalNum: 2,
    listObject: [listContainer],
    textObject: [headerText],
  })
}

/** ダブルタップで投稿モード ↔ 履歴ビューを切り替え */
async function toggleHistoryMode() {
  if (state === 'VIEW_HISTORY') {
    await renderRoomSelection()
  } else {
    await renderHistoryView()
  }
}

/** 画面④：メッセージ履歴リスト表示 */
async function renderHistoryView() {
  state = 'VIEW_HISTORY'
  updateStateDisplay()

  let items: string[] = []
  try {
    const res = await fetch(`${SERVER_URL}/api/messages`)
    if (res.ok) {
      const messages: { room: string; message: string }[] = await res.json()
      items = [...messages]
        .reverse()
        .slice(0, 10)
        .map((m) => `Room ${m.room}: ${m.message}`)
    }
  } catch {
    // サーバー未接続でもクラッシュしない
  }

  if (items.length === 0) {
    items = ['まだ投稿はありません']
  }

  const headerText: TextContainerProperty = {
    xPosition: 0,
    yPosition: 0,
    width: 576,
    height: 38,
    containerID: 2,
    containerName: 'history-header',
    content: '掲示板履歴  ダブルタップで戻る',
    isEventCapture: 0,
  }

  const listContainer: ListContainerProperty = {
    xPosition: 0,
    yPosition: 42,
    width: 576,
    height: 246,
    containerID: 1,
    containerName: 'history-list',
    itemContainer: {
      itemCount: items.length,
      itemName: items,
      isItemSelectBorderEn: 0,
    },
    isEventCapture: 1,
  }

  await bridge.rebuildPageContainer({
    containerTotalNum: 2,
    listObject: [listContainer],
    textObject: [headerText],
  })
  logToPanel(`履歴ビュー表示 (${items.length}件)`)
}

/** 画面③：1行テキスト表示（送信中・完了・エラー） */
async function renderStatusText(text: string) {
  const textContainer: TextContainerProperty = {
    xPosition: 0,
    yPosition: 80,
    width: 576,
    height: 128,
    containerID: 1,
    containerName: 'status',
    content: text,
    isEventCapture: 1,
  }

  await bridge.rebuildPageContainer({
    containerTotalNum: 1,
    textObject: [textContainer],
  })
}

// ========================================================
// イベントハンドリング
// ========================================================

async function handleSelection(selected: string) {
  if (state === 'SELECT_ROOM') {
    selectedRoom = selected
    await renderMessageSelection()
    return
  }

  if (state === 'SELECT_MESSAGE') {
    selectedMessage = selected
    state = 'SENDING'
    updateStateDisplay()

    await renderStatusText('送信中...')

    const success = await postMessage()

    if (success) {
      state = 'DONE'
      updateStateDisplay()
      await renderStatusText(`[完了] Room ${selectedRoom}\n${selectedMessage}`)
      void loadRecentPosts()
    } else {
      await renderStatusText('[エラー] 送信失敗\nサーバーを確認してください')
    }

    // 3秒後に部屋選択に戻る
    setTimeout(() => {
      void renderRoomSelection()
    }, 3000)
  }
}

// ========================================================
// サーバー通信（Vite プロキシ経由）
// ========================================================

async function postMessage(): Promise<boolean> {
  try {
    const res = await fetch(`${SERVER_URL}/api/post`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        room: selectedRoom,
        message: selectedMessage,
        timestamp: new Date().toISOString(),
      }),
    })
    return res.ok
  } catch (e) {
    logToPanel(`投稿エラー: ${e}`)
    return false
  }
}

async function loadRecentPosts() {
  if (!postsEl) return
  try {
    const res = await fetch(`${SERVER_URL}/api/messages`)
    if (!res.ok) {
      postsEl.textContent = 'サーバーに接続できません'
      return
    }
    const messages: { room: string; message: string; timestamp: string }[] = await res.json()
    if (messages.length === 0) {
      postsEl.textContent = 'まだ投稿はありません'
      return
    }
    postsEl.innerHTML = [...messages]
      .reverse()
      .slice(0, 10)
      .map(
        (m) => `
        <div style="padding:6px 0;border-bottom:1px solid #eee;display:flex;gap:10px;align-items:center;">
          <span style="background:#1a1a2e;color:white;border-radius:4px;padding:2px 8px;font-size:.85rem;white-space:nowrap;">
            Room ${m.room}
          </span>
          <span style="font-weight:500;">${m.message}</span>
          <span style="margin-left:auto;color:#999;font-size:.78rem;white-space:nowrap;">
            ${new Date(m.timestamp).toLocaleString('ja-JP')}
          </span>
        </div>
      `
      )
      .join('')
  } catch {
    postsEl.textContent = 'サーバーに接続できません'
  }
}

// ========================================================
// Web パネル（ブラウザ表示）
// ========================================================

function setupWebPanel() {
  const app = document.querySelector<HTMLDivElement>('#app')
  if (!app) return

  app.innerHTML = `
    <div style="font-family:sans-serif;max-width:640px;margin:0 auto;padding:24px;color:#333;">
      <h1 style="font-size:1.4rem;margin-bottom:4px;">📋 掲示板アプリ（Even G2）</h1>
      <p style="color:#888;font-size:.9rem;margin-bottom:20px;">グラスから部屋番号とメッセージを選んで掲示板に投稿します。</p>

      <div style="background:#f4f4f8;border-radius:10px;padding:14px 18px;margin-bottom:16px;">
        <div><strong>状態：</strong><span id="state-display" style="color:#1a6e8e;">初期化中...</span></div>
        <div style="margin-top:6px;">
          <strong>部屋：</strong><span id="room-display">-</span>
          &emsp;
          <strong>メッセージ：</strong><span id="msg-display">-</span>
        </div>
      </div>

      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:20px;">
        <button id="connect-btn"
          style="padding:9px 18px;background:#1a1a2e;color:white;border:none;border-radius:6px;cursor:pointer;font-size:.95rem;">
          グラスに接続してUIを起動
        </button>
        <a href="${DASHBOARD_URL}" target="_blank"
          style="padding:9px 18px;background:#0070f3;color:white;text-decoration:none;border-radius:6px;font-size:.95rem;display:inline-flex;align-items:center;">
          🌐 ダッシュボードを開く
        </a>
      </div>

      <div style="background:white;border:1px solid #ddd;border-radius:10px;padding:14px 18px;margin-bottom:16px;">
        <strong style="font-size:.95rem;">最近の投稿</strong>
        <div id="posts-display" style="margin-top:10px;font-size:.9rem;color:#555;">読み込み中...</div>
      </div>

      <details style="background:white;border:1px solid #ddd;border-radius:10px;margin-bottom:16px;">
        <summary style="padding:14px 18px;cursor:pointer;font-weight:600;font-size:.95rem;list-style:none;display:flex;align-items:center;gap:8px;">
          ⚙️ 設定（部屋番号・定型文の編集）
        </summary>
        <div style="padding:0 18px 18px;border-top:1px solid #f0f0f0;margin-top:2px;">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:14px;">
            <div>
              <label style="font-size:.85rem;color:#555;display:block;margin-bottom:6px;">部屋番号（1行1件）</label>
              <textarea id="rooms-input" rows="6"
                style="width:100%;border:1px solid #ddd;border-radius:6px;padding:8px;font-size:.85rem;resize:vertical;box-sizing:border-box;"></textarea>
            </div>
            <div>
              <label style="font-size:.85rem;color:#555;display:block;margin-bottom:6px;">定型文（1行1件）</label>
              <textarea id="presets-input" rows="6"
                style="width:100%;border:1px solid #ddd;border-radius:6px;padding:8px;font-size:.85rem;resize:vertical;box-sizing:border-box;"></textarea>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:12px;margin-top:12px;">
            <button id="save-config-btn"
              style="padding:8px 20px;background:#1a1a2e;color:white;border:none;border-radius:6px;cursor:pointer;font-size:.9rem;">
              保存
            </button>
            <span id="config-save-status" style="font-size:.85rem;color:#888;"></span>
          </div>
        </div>
      </details>

      <div style="background:#0f1117;color:#7fff7f;border-radius:10px;padding:14px 18px;font-family:monospace;font-size:.8rem;height:160px;overflow-y:auto;">
        <div id="event-log"></div>
      </div>
    </div>
  `

  stateDisplay = document.getElementById('state-display')
  roomDisplay = document.getElementById('room-display')
  msgDisplay = document.getElementById('msg-display')
  logEl = document.getElementById('event-log')
  postsEl = document.getElementById('posts-display')

  document.getElementById('connect-btn')?.addEventListener('click', () => {
    void connectGlasses()
  })

  // 設定フォームの初期値を読み込んで表示
  async function refreshConfigForm() {
    try {
      const res = await fetch(`${SERVER_URL}/api/config`)
      if (!res.ok) return
      const cfg: { rooms: string[]; presets: string[] } = await res.json()
      const roomsEl = document.getElementById('rooms-input') as HTMLTextAreaElement | null
      const presetsEl = document.getElementById('presets-input') as HTMLTextAreaElement | null
      if (roomsEl) roomsEl.value = cfg.rooms.join('\n')
      if (presetsEl) presetsEl.value = cfg.presets.join('\n')
    } catch { /* ignore */ }
  }
  void refreshConfigForm()

  document.getElementById('save-config-btn')?.addEventListener('click', async () => {
    const roomsEl = document.getElementById('rooms-input') as HTMLTextAreaElement | null
    const presetsEl = document.getElementById('presets-input') as HTMLTextAreaElement | null
    const statusEl = document.getElementById('config-save-status')
    if (!roomsEl || !presetsEl) return

    const rooms = roomsEl.value.split('\n').map(s => s.trim()).filter(Boolean)
    const presets = presetsEl.value.split('\n').map(s => s.trim()).filter(Boolean)

    if (rooms.length === 0 || presets.length === 0) {
      if (statusEl) statusEl.textContent = '⚠️ 部屋番号・定型文は1件以上必要です'
      return
    }

    try {
      const res = await fetch(`${SERVER_URL}/api/config`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rooms, presets }),
      })
      if (res.ok) {
        ROOMS = rooms
        MESSAGES = presets
        if (statusEl) {
          statusEl.textContent = '✅ 保存しました'
          setTimeout(() => { statusEl.textContent = '' }, 3000)
        }
        logToPanel(`設定を更新: 部屋${rooms.length}件 / 定型文${presets.length}件`)
      } else {
        if (statusEl) statusEl.textContent = '❌ 保存に失敗しました'
      }
    } catch {
      if (statusEl) statusEl.textContent = '❌ サーバーに接続できません'
    }
  })

  void loadRecentPosts()
  setInterval(() => void loadRecentPosts(), 5000)
}

function updateStateDisplay() {
  const labels: Record<AppState, string> = {
    SELECT_ROOM: '部屋番号選択中',
    SELECT_MESSAGE: 'メッセージ選択中',
    SENDING: '送信中...',
    DONE: '送信完了',
    VIEW_HISTORY: '履歴ビュー',
  }
  if (stateDisplay) stateDisplay.textContent = labels[state]
  if (roomDisplay) roomDisplay.textContent = selectedRoom || '-'
  if (msgDisplay) msgDisplay.textContent = selectedMessage || '-'
}

function logToPanel(msg: string) {
  if (!logEl) return
  const time = new Date().toLocaleTimeString('ja-JP')
  const entry = document.createElement('div')
  entry.textContent = `[${time}] ${msg}`
  logEl.prepend(entry)
}

// ---- 起動 ----
main().catch(console.error)
