import {
  CreateStartUpPageContainer,
  ListContainerProperty,
  ListItemContainerProperty,
  OsEventTypeList,
  RebuildPageContainer,
  TextContainerProperty,
  waitForEvenAppBridge,
  type EvenAppBridge,
} from '@evenrealities/even_hub_sdk'
import { withTimeout } from '../../_shared/async'
import { getRawEventType, normalizeEventType } from '../../_shared/even-events'
import { createRecorder } from './recorder'

export type AppView = 'record' | 'board'
export type RecordPhase = 'idle' | 'recording' | 'transcribing' | 'done'
export type ClientMode = 'bridge' | 'mock'

export type BoardEntry = {
  id: number
  text: string
  timestamp: Date
}

export type AppState = {
  view: AppView
  recordPhase: RecordPhase
  interimText: string
  board: BoardEntry[]
  clientMode: ClientMode
  serverUrl: string
  serverOk: boolean
}

type VoiceboardDeps = {
  onStateChange?: (state: AppState) => void
  onError?: (error: string) => void
  log: (text: string) => void
  lang?: string
  serverUrl?: string
}

const MAX_BOARD_ENTRIES = 100
const MAX_GLASSES_BOARD_ITEMS = 5
const GLASSES_UPDATE_INTERVAL_MS = 1200
const BOARD_SYNC_INTERVAL_MS = 20_000

function truncate(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text
  return text.slice(0, maxLen - 1) + '…'
}

export function createVoiceboardApp(deps: VoiceboardDeps) {
  const { onStateChange, log } = deps
  let lang = deps.lang ?? 'ja-JP'

  const state: AppState = {
    view: 'record',
    recordPhase: 'idle',
    interimText: '',
    board: [],
    clientMode: 'mock',
    serverUrl: deps.serverUrl ?? '',
    serverOk: false,
  }

  let bridge: EvenAppBridge | null = null
  let startupRendered = false
  let eventLoopRegistered = false
  let nextId = 1
  let lastGlassesUpdate = 0
  let syncTimer: ReturnType<typeof setInterval> | null = null

  const recorder = createRecorder(lang, state.serverUrl)

  function publishState(): void {
    onStateChange?.({ ...state, board: [...state.board] })
  }

  function getRecordStatusText(): string {
    switch (state.recordPhase) {
      case 'recording':
        return '● REC: 録音中...'
      case 'transcribing':
        return '⏳ 文字起こし中...'
      default:
        return 'Tap to record'
    }
  }

  function getLastBoardText(): string {
    if (state.board.length === 0) return '(投稿なし)'
    return truncate(state.board[0].text, 48)
  }

  async function renderGlasses(force = false): Promise<void> {
    if (!bridge) return
    const now = Date.now()
    if (
      !force &&
      state.recordPhase === 'recording' &&
      now - lastGlassesUpdate < GLASSES_UPDATE_INTERVAL_MS
    ) return
    lastGlassesUpdate = now

    let config: ConstructorParameters<typeof CreateStartUpPageContainer>[0]

    if (state.view === 'record') {
      config = {
        containerTotalNum: 3,
        textObject: [
          new TextContainerProperty({
            containerID: 1,
            containerName: 'vb-status',
            content: getRecordStatusText(),
            xPosition: 8,
            yPosition: 0,
            width: 560,
            height: 52,
            isEventCapture: 0,
          }),
          new TextContainerProperty({
            containerID: 2,
            containerName: 'vb-lastentry',
            content: `Board: ${getLastBoardText()}`,
            xPosition: 8,
            yPosition: 56,
            width: 560,
            height: 72,
            isEventCapture: 0,
          }),
        ],
        listObject: [
          new ListContainerProperty({
            containerID: 3,
            containerName: 'vb-capture',
            itemContainer: new ListItemContainerProperty({
              itemCount: 1,
              itemWidth: 560,
              isItemSelectBorderEn: 0,
              itemName: [' '],
            }),
            isEventCapture: 1,
            xPosition: 0,
            yPosition: 0,
            width: 576,
            height: 136,
          }),
        ],
      }
    } else {
      const recent = state.board.slice(0, MAX_GLASSES_BOARD_ITEMS)
      const items =
        recent.length > 0 ? recent.map((e) => truncate(e.text, 38)) : ['(empty)']

      config = {
        containerTotalNum: 2,
        textObject: [
          new TextContainerProperty({
            containerID: 1,
            containerName: 'vb-boardtitle',
            content: 'Bulletin Board  [Dbl: back]',
            xPosition: 8,
            yPosition: 0,
            width: 560,
            height: 32,
            isEventCapture: 0,
          }),
        ],
        listObject: [
          new ListContainerProperty({
            containerID: 2,
            containerName: 'vb-boardlist',
            itemContainer: new ListItemContainerProperty({
              itemCount: items.length,
              itemWidth: 556,
              isItemSelectBorderEn: 0,
              itemName: items,
            }),
            isEventCapture: 1,
            xPosition: 8,
            yPosition: 36,
            width: 560,
            height: 236,
          }),
        ],
      }
    }

    if (!startupRendered) {
      await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(config))
      startupRendered = true
    } else {
      await bridge.rebuildPageContainer(new RebuildPageContainer(config))
    }
  }

  // ── サーバー連携 ─────────────────────────────────────

  async function syncBoardFromServer(): Promise<void> {
    if (!state.serverUrl) return
    try {
      const resp = await fetch(`${state.serverUrl}/api/board`)
      if (!resp.ok) throw new Error(`${resp.status}`)
      const entries = (await resp.json()) as Array<{
        id: number
        text: string
        timestamp: string
      }>
      state.board = entries.map((e) => ({
        id: e.id,
        text: e.text,
        timestamp: new Date(e.timestamp),
      }))
      nextId = state.board.length > 0 ? Math.max(...state.board.map((e) => e.id)) + 1 : 1
      state.serverOk = true
      publishState()
      void renderGlasses()
    } catch (err) {
      state.serverOk = false
      log(`サーバー同期エラー: ${err}`)
      publishState()
    }
  }

  async function postToServer(text: string): Promise<void> {
    if (!state.serverUrl) return
    try {
      await fetch(`${state.serverUrl}/api/board`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, lang: lang.split('-')[0] }),
      })
      await syncBoardFromServer()
    } catch (err) {
      log(`投稿エラー: ${err}`)
    }
  }

  function startSyncLoop(): void {
    if (syncTimer) clearInterval(syncTimer)
    syncTimer = setInterval(() => {
      void syncBoardFromServer()
    }, BOARD_SYNC_INTERVAL_MS)
  }

  // ── 録音 ─────────────────────────────────────────────

  async function startRecording(): Promise<void> {
    if (state.recordPhase !== 'idle') return

    if (!recorder.isSupported()) {
      const msg = 'MediaRecorder がサポートされていません'
      log(msg)
      deps.onError?.(msg)
      return
    }

    recorder.start({
      onStart() {
        state.recordPhase = 'recording'
        state.interimText = ''
        log('録音開始')
        publishState()
        void renderGlasses(true)
      },
      onTranscribing() {
        state.recordPhase = 'transcribing'
        state.interimText = ''
        log('文字起こし中...')
        publishState()
        void renderGlasses(true)
      },
      onResult({ text }) {
        state.interimText = text
        publishState()
      },
      onStop(finalText) {
        state.interimText = ''
        if (finalText.trim()) {
          log(`文字起こし完了: "${truncate(finalText, 40)}"`)
          void postToServer(finalText)
        } else {
          log('音声が検出されませんでした')
        }
        state.recordPhase = 'idle'
        publishState()
        void renderGlasses(true)
      },
      onError(err) {
        state.recordPhase = 'idle'
        state.interimText = ''
        log(`エラー: ${err}`)
        deps.onError?.(err)
        publishState()
        void renderGlasses(true)
      },
    })
  }

  async function stopRecording(): Promise<void> {
    if (state.recordPhase !== 'recording') return
    recorder.stop()
  }

  async function toggleRecording(): Promise<void> {
    if (state.recordPhase === 'recording') {
      await stopRecording()
    } else if (state.recordPhase === 'idle') {
      await startRecording()
    }
  }

  async function switchView(): Promise<void> {
    state.view = state.view === 'record' ? 'board' : 'record'
    log(`ビュー切り替え: ${state.view}`)
    if (state.view === 'board') void syncBoardFromServer()
    publishState()
    await renderGlasses(true)
  }

  function registerEventLoop(b: EvenAppBridge): void {
    if (eventLoopRegistered) return

    b.onEvenHubEvent(async (event) => {
      const rawEventType = getRawEventType(event)
      log(`Event: raw=${JSON.stringify(rawEventType)}`)

      const eventType =
        rawEventType !== undefined
          ? normalizeEventType(rawEventType, OsEventTypeList)
          : event?.listEvent !== undefined
            ? OsEventTypeList.CLICK_EVENT
            : undefined

      if (eventType === OsEventTypeList.DOUBLE_CLICK_EVENT) {
        await switchView()
        return
      }

      if (eventType === OsEventTypeList.CLICK_EVENT && state.view === 'record') {
        // 文字起こし中はタップ無視
        if (state.recordPhase !== 'transcribing') {
          await toggleRecording()
        }
      }
    })

    eventLoopRegistered = true
  }

  return {
    getState(): AppState {
      return { ...state, board: [...state.board] }
    },

    async connect(timeoutMs = 6000): Promise<ClientMode> {
      try {
        if (!bridge) {
          bridge = await withTimeout(waitForEvenAppBridge(), timeoutMs)
        }
        registerEventLoop(bridge)
        await renderGlasses(true)
        state.clientMode = 'bridge'
        publishState()
        return 'bridge'
      } catch {
        state.clientMode = 'mock'
        publishState()
        return 'mock'
      }
    },

    setServerUrl(url: string): void {
      state.serverUrl = url.replace(/\/$/, '')
      recorder.setServerUrl(state.serverUrl)
      log(`サーバー URL 設定: ${state.serverUrl}`)
      if (state.serverUrl) {
        void syncBoardFromServer()
        startSyncLoop()
      }
      publishState()
    },

    async toggleRecording() {
      await toggleRecording()
    },

    async switchView() {
      await switchView()
    },

    async syncGlasses() {
      await renderGlasses(true)
    },

    clearBoard() {
      if (state.serverUrl) {
        fetch(`${state.serverUrl}/api/board`, { method: 'DELETE' })
          .then(() => syncBoardFromServer())
          .catch((e) => log(`削除エラー: ${e}`))
      } else {
        state.board = []
        log('Board: クリア')
        publishState()
        void renderGlasses(true)
      }
    },

    setLang(newLang: string): void {
      lang = newLang
      recorder.setLang(newLang)
      log(`言語設定: ${newLang}`)
    },

    destroy(): void {
      if (syncTimer) clearInterval(syncTimer)
    },
  }
}
