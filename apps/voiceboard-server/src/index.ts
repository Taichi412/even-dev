import express from 'express'
import cors from 'cors'
import multer from 'multer'
import fs from 'fs'
import os from 'os'
import { transcribeAudio } from './transcribe.js'
import { getBoard, addEntry, clearBoard, initBoard } from './board.js'

const PORT = process.env.PORT ?? 3001

const app = express()
app.use(cors())
app.use(express.json())

const upload = multer({
  dest: os.tmpdir(),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
})

// ── 掲示板 API ───────────────────────────────────────

/** GET /api/board — 投稿一覧取得 */
app.get('/api/board', (_req, res) => {
  res.json(getBoard())
})

/** POST /api/board — 投稿追加 */
app.post('/api/board', (req, res) => {
  const { text, lang } = req.body as { text?: string; lang?: string }
  if (!text?.trim()) {
    res.status(400).json({ error: 'text is required' })
    return
  }
  const entry = addEntry(text, lang ?? 'ja')
  res.json(entry)
})

/** DELETE /api/board — 全件削除 */
app.delete('/api/board', (_req, res) => {
  clearBoard()
  res.json({ ok: true })
})

// ── 文字起こし API ────────────────────────────────────

/** POST /api/transcribe — 音声 → テキスト */
app.post('/api/transcribe', upload.single('audio'), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'audio file is required' })
    return
  }

  const lang = (req.body as Record<string, string>).lang ?? 'ja'

  try {
    console.log(`文字起こし開始: ${req.file.originalname ?? 'audio'} (lang=${lang})`)
    const text = await transcribeAudio(req.file.path, lang)
    console.log(`文字起こし完了: "${text}"`)
    res.json({ text })
  } catch (err) {
    console.error('文字起こしエラー:', err)
    res.status(500).json({ error: String(err) })
  } finally {
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path)
    }
  }
})

// ── ヘルスチェック ────────────────────────────────────

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() })
})

// ── 起動 ─────────────────────────────────────────────

initBoard()
app.listen(PORT, () => {
  console.log(`VoiceBoard サーバー起動: http://localhost:${PORT}`)
  console.log('他デバイスからは http://<PCのIPアドレス>:' + PORT + ' でアクセス')
})
