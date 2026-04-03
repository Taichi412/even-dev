import './styles.css'
import { createAutoConnector } from '../../_shared/autoconnect'
import {
  applyConnectionPillPhase,
  inferConnectionPillPhaseFromStatus,
  type ConnectionPillPhase,
} from '../../_shared/connection-pill'
import { appendEventLog } from '../../_shared/log'
import { createVoiceboardApp, type AppState } from './voiceboard-app'

const SERVER_URL_KEY = 'vb_server_url'

const appRoot = document.querySelector<HTMLDivElement>('#app')
if (!appRoot) throw new Error('Missing #app')

appRoot.innerHTML = `
  <header class="hero card">
    <div>
      <p class="eyebrow">Even G2</p>
      <h1 class="page-title">Voice Board</h1>
      <p class="page-subtitle">タップで録音 → 自動文字起こし → 掲示板へ投稿</p>
    </div>
    <div id="hero-pill" class="hero-pill is-ready" aria-live="polite">Ready</div>
  </header>

  <section class="card">
    <div class="top-actions">
      <button id="connect-btn" class="btn btn-primary connect-glasses-btn" type="button">Connect glasses</button>
    </div>
  </section>

  <section class="card">
    <p class="log-title" style="margin-bottom:6px">サーバー設定</p>
    <div class="row" style="gap:8px">
      <input
        id="server-url-input"
        class="server-url-input"
        type="url"
        placeholder="http://192.168.x.x:3001"
        style="flex:1;padding:6px 10px;border:1px solid var(--border);border-radius:6px;font-size:14px"
      />
      <button id="server-connect-btn" class="btn" type="button">接続</button>
    </div>
    <p id="server-status" class="status-line" style="margin-top:6px">サーバー未接続</p>
  </section>

  <section class="card">
    <div class="lang-row">
      <label for="lang-select">Language:</label>
      <select id="lang-select" class="lang-select">
        <option value="ja-JP" selected>Japanese (ja-JP)</option>
        <option value="en-US">English (en-US)</option>
        <option value="zh-CN">Chinese (zh-CN)</option>
        <option value="ko-KR">Korean (ko-KR)</option>
      </select>
      <span id="view-badge" class="view-badge">Record</span>
    </div>
    <div class="record-status">
      <div id="rec-indicator" class="rec-indicator"></div>
      <span id="rec-status-label" class="rec-status-label">Idle</span>
    </div>
    <div class="row">
      <button id="record-btn" class="btn btn-primary" type="button">Start Recording</button>
      <button id="switch-view-btn" class="btn" type="button">Switch to Board</button>
    </div>
    <p id="status" class="status-line">Voice Board ready</p>
  </section>

  <section class="card">
    <div class="board-header">
      <h2 class="board-title">Bulletin Board</h2>
      <button id="clear-btn" class="btn btn-sm" type="button">Clear</button>
    </div>
    <div id="board-list" class="board-list">
      <p class="board-empty">投稿なし。録音して投稿しましょう！</p>
    </div>
  </section>

  <section class="card">
    <p class="log-title">Event Log</p>
    <pre id="event-log" aria-live="polite"></pre>
  </section>
`

const heroPillEl = document.querySelector<HTMLDivElement>('#hero-pill')!
const statusEl = document.querySelector<HTMLParagraphElement>('#status')!
const connectBtn = document.querySelector<HTMLButtonElement>('#connect-btn')!
const recordBtn = document.querySelector<HTMLButtonElement>('#record-btn')!
const switchViewBtn = document.querySelector<HTMLButtonElement>('#switch-view-btn')!
const clearBtn = document.querySelector<HTMLButtonElement>('#clear-btn')!
const recIndicator = document.querySelector<HTMLDivElement>('#rec-indicator')!
const recStatusLabel = document.querySelector<HTMLSpanElement>('#rec-status-label')!
const boardListEl = document.querySelector<HTMLDivElement>('#board-list')!
const langSelect = document.querySelector<HTMLSelectElement>('#lang-select')!
const viewBadge = document.querySelector<HTMLSpanElement>('#view-badge')!
const serverUrlInput = document.querySelector<HTMLInputElement>('#server-url-input')!
const serverConnectBtn = document.querySelector<HTMLButtonElement>('#server-connect-btn')!
const serverStatusEl = document.querySelector<HTMLParagraphElement>('#server-status')!

function setConnectionPhase(phase: ConnectionPillPhase): void {
  applyConnectionPillPhase(heroPillEl, phase)
}

function setStatus(text: string): void {
  statusEl.textContent = text
  const inferred = inferConnectionPillPhaseFromStatus(text)
  if (inferred) setConnectionPhase(inferred)
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString('ja-JP', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function renderBoard(state: AppState): void {
  if (state.board.length === 0) {
    boardListEl.innerHTML = '<p class="board-empty">投稿なし。録音して投稿しましょう！</p>'
    return
  }
  boardListEl.innerHTML = state.board
    .map(
      (entry) => `
    <div class="board-entry">
      <p class="board-entry-text">${escapeHtml(entry.text)}</p>
      <p class="board-entry-meta">#${entry.id} &middot; ${formatTime(entry.timestamp)}</p>
    </div>
  `,
    )
    .join('')
}

function onStateChange(state: AppState): void {
  const isRecording = state.recordPhase === 'recording'
  const isTranscribing = state.recordPhase === 'transcribing'

  // 録音インジケーター
  recIndicator.classList.toggle('is-recording', isRecording)
  recStatusLabel.classList.toggle('is-recording', isRecording)
  if (isTranscribing) {
    recStatusLabel.textContent = '文字起こし中...'
  } else {
    recStatusLabel.textContent = isRecording ? 'Recording...' : 'Idle'
  }

  // 録音ボタン
  recordBtn.textContent = isRecording ? 'Stop Recording' : 'Start Recording'
  recordBtn.classList.toggle('btn-primary', !isRecording)
  recordBtn.disabled = isTranscribing

  // ビュー切り替え
  const isBoard = state.view === 'board'
  viewBadge.textContent = isBoard ? 'Board' : 'Record'
  viewBadge.classList.toggle('is-board', isBoard)
  switchViewBtn.textContent = isBoard ? 'Switch to Record' : 'Switch to Board'

  // サーバー接続状態
  if (state.serverUrl) {
    serverStatusEl.textContent = state.serverOk
      ? `接続中: ${state.serverUrl}`
      : `接続失敗: ${state.serverUrl}`
    serverStatusEl.style.color = state.serverOk ? 'var(--green, #22c55e)' : 'var(--red, #ef4444)'
  }

  // 掲示板
  renderBoard(state)
}

const savedUrl = localStorage.getItem(SERVER_URL_KEY) ?? ''
if (savedUrl) serverUrlInput.value = savedUrl

const app = createVoiceboardApp({
  onStateChange,
  onError(err) {
    setStatus(`Error: ${err}`)
    appendEventLog(`Error: ${err}`)
  },
  log(text) {
    appendEventLog(text)
  },
  lang: langSelect.value,
  serverUrl: savedUrl,
})

// 保存済み URL があれば自動接続
if (savedUrl) {
  app.setServerUrl(savedUrl)
}

setConnectionPhase('idle')

const connector = createAutoConnector({
  connect: async () => {
    setStatus('Voice Board: Even bridge に接続中...')
    const mode = await app.connect()
    if (mode === 'bridge') {
      setStatus('接続済み。タップで録音、ダブルタップでボードビュー切り替え')
      setConnectionPhase('connected')
    } else {
      setStatus('Bridge なし。ブラウザのみモードで動作中')
      setConnectionPhase('mock')
    }
  },
  onConnecting: () => setConnectionPhase('connecting'),
})
connector.bind(connectBtn)

serverConnectBtn.addEventListener('click', () => {
  const url = serverUrlInput.value.trim()
  if (!url) return
  localStorage.setItem(SERVER_URL_KEY, url)
  app.setServerUrl(url)
  serverStatusEl.textContent = '接続中...'
  serverStatusEl.style.color = ''
})

recordBtn.addEventListener('click', () => {
  void app.toggleRecording()
})

switchViewBtn.addEventListener('click', () => {
  void app.switchView()
})

clearBtn.addEventListener('click', () => {
  app.clearBoard()
})

langSelect.addEventListener('change', () => {
  app.setLang(langSelect.value)
})
