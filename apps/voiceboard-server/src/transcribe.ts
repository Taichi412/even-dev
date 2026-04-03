import { pipeline, env } from '@huggingface/transformers'
import ffmpeg from 'fluent-ffmpeg'
import ffmpegStatic from 'ffmpeg-static'
import fs from 'fs'
import path from 'path'
import os from 'os'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// モデルをプロジェクト内にキャッシュ
env.cacheDir = path.join(__dirname, '../../.cache')

// ffmpeg-static のバイナリを使用
ffmpeg.setFfmpegPath(ffmpegStatic as string)

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let transcriber: any = null

async function getTranscriber() {
  if (!transcriber) {
    console.log('Whisper モデルをロード中... (初回は数分かかります)')
    transcriber = await pipeline(
      'automatic-speech-recognition',
      'Xenova/whisper-small',
      { dtype: 'fp32' },
    )
    console.log('Whisper モデルの準備ができました！')
  }
  return transcriber
}

/**
 * ffmpeg で音声ファイルを 16kHz / mono / 16bit PCM WAV に変換
 */
function convertToWav(inputPath: string, outputPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    ffmpeg(inputPath)
      .audioChannels(1)
      .audioFrequency(16000)
      .audioCodec('pcm_s16le')
      .format('wav')
      .output(outputPath)
      .on('end', resolve)
      .on('error', reject)
      .run()
  })
}

/**
 * 16bit PCM WAV を Float32Array に変換（Whisper 入力用）
 */
function wavToFloat32(wavPath: string): Float32Array {
  const buffer = fs.readFileSync(wavPath)
  // WAV の data チャンクを探す
  let offset = 12
  while (offset < buffer.length - 8) {
    const chunkId = buffer.toString('ascii', offset, offset + 4)
    const chunkSize = buffer.readUInt32LE(offset + 4)
    if (chunkId === 'data') {
      const pcm = buffer.slice(offset + 8, offset + 8 + chunkSize)
      const int16 = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.byteLength / 2)
      const float32 = new Float32Array(int16.length)
      for (let i = 0; i < int16.length; i++) {
        float32[i] = int16[i] / 32768.0
      }
      return float32
    }
    offset += 8 + chunkSize
    if (chunkSize % 2 !== 0) offset++
  }
  throw new Error('WAV の data チャンクが見つかりません')
}

/**
 * 音声ファイルを文字起こし
 * @param audioPath アップロードされた音声ファイルのパス
 * @param lang 言語コード ('ja', 'en', 'zh', 'ko' など)
 */
export async function transcribeAudio(audioPath: string, lang = 'ja'): Promise<string> {
  const tmpWav = path.join(os.tmpdir(), `vb-${Date.now()}.wav`)
  try {
    await convertToWav(audioPath, tmpWav)
    const audioData = wavToFloat32(tmpWav)
    const pipe = await getTranscriber()
    const result = await pipe(
      { array: audioData, sampling_rate: 16000 },
      { language: lang, task: 'transcribe', chunk_length_s: 30 },
    )
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return ((result as any).text as string ?? '').trim()
  } finally {
    if (fs.existsSync(tmpWav)) fs.unlinkSync(tmpWav)
  }
}
