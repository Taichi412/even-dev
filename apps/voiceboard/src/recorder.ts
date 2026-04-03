export type TranscriptionResult = {
  text: string
}

export type RecorderCallbacks = {
  onStart: () => void
  onTranscribing: () => void          // 録音停止 → 文字起こし中
  onResult: (result: TranscriptionResult) => void
  onStop: (finalText: string) => void
  onError: (error: string) => void
}

type RecorderState = {
  isRecording: boolean
  mediaRecorder: MediaRecorder | null
  chunks: Blob[]
}

export function createRecorder(lang = 'ja-JP', serverUrl = '') {
  const state: RecorderState = {
    isRecording: false,
    mediaRecorder: null,
    chunks: [],
  }

  let currentLang = lang
  let currentServerUrl = serverUrl

  /**
   * 言語コードを Whisper 用に変換 ('ja-JP' → 'ja')
   */
  function toLangCode(l: string): string {
    return l.split('-')[0]
  }

  return {
    isSupported(): boolean {
      return (
        typeof MediaRecorder !== 'undefined' &&
        !!navigator.mediaDevices?.getUserMedia
      )
    },

    isRecording(): boolean {
      return state.isRecording
    },

    start(callbacks: RecorderCallbacks): boolean {
      if (state.isRecording) return false

      if (!this.isSupported()) {
        callbacks.onError('MediaRecorder がこのブラウザで未サポートです')
        return false
      }

      if (!currentServerUrl) {
        callbacks.onError('サーバー URL が設定されていません')
        return false
      }

      navigator.mediaDevices
        .getUserMedia({ audio: true })
        .then((stream) => {
          state.chunks = []
          const mr = new MediaRecorder(stream)
          state.mediaRecorder = mr

          mr.ondataavailable = (e) => {
            if (e.data.size > 0) state.chunks.push(e.data)
          }

          mr.onstart = () => {
            state.isRecording = true
            callbacks.onStart()
          }

          mr.onstop = async () => {
            state.isRecording = false
            stream.getTracks().forEach((t) => t.stop())

            const blob = new Blob(state.chunks, { type: mr.mimeType || 'audio/webm' })
            state.chunks = []

            callbacks.onTranscribing()

            try {
              const formData = new FormData()
              formData.append('audio', blob, 'recording.webm')
              formData.append('lang', toLangCode(currentLang))

              const resp = await fetch(`${currentServerUrl}/api/transcribe`, {
                method: 'POST',
                body: formData,
              })

              if (!resp.ok) {
                const err = await resp.text()
                throw new Error(`サーバーエラー ${resp.status}: ${err}`)
              }

              const { text } = (await resp.json()) as { text: string }
              callbacks.onStop(text)
            } catch (err) {
              callbacks.onError(`文字起こし失敗: ${err}`)
            }
          }

          mr.onerror = () => {
            state.isRecording = false
            callbacks.onError('MediaRecorder エラー')
          }

          mr.start(1000) // 1 秒ごとにチャンク収集
        })
        .catch((err) => {
          callbacks.onError(`マイクアクセス拒否: ${err}`)
        })

      return true
    },

    stop(): void {
      if (state.mediaRecorder && state.isRecording) {
        state.mediaRecorder.stop()
      }
    },

    setLang(newLang: string): void {
      currentLang = newLang
    },

    setServerUrl(url: string): void {
      currentServerUrl = url
    },
  }
}
