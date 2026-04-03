import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import type { BoardEntry } from './types.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DATA_DIR = path.join(__dirname, '../../data')
const BOARD_FILE = path.join(DATA_DIR, 'board.json')
const MAX_ENTRIES = 100

let nextId = 1

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true })
  }
}

function readBoard(): BoardEntry[] {
  ensureDataDir()
  if (!fs.existsSync(BOARD_FILE)) return []
  try {
    return JSON.parse(fs.readFileSync(BOARD_FILE, 'utf-8')) as BoardEntry[]
  } catch {
    return []
  }
}

function writeBoard(entries: BoardEntry[]): void {
  ensureDataDir()
  fs.writeFileSync(BOARD_FILE, JSON.stringify(entries, null, 2), 'utf-8')
}

export function initBoard(): void {
  const entries = readBoard()
  if (entries.length > 0) {
    nextId = Math.max(...entries.map((e) => e.id)) + 1
  }
}

export function getBoard(): BoardEntry[] {
  return readBoard()
}

export function addEntry(text: string, lang = 'ja'): BoardEntry {
  const entries = readBoard()
  const entry: BoardEntry = {
    id: nextId++,
    text: text.trim(),
    timestamp: new Date().toISOString(),
    lang,
  }
  entries.unshift(entry)
  if (entries.length > MAX_ENTRIES) entries.splice(MAX_ENTRIES)
  writeBoard(entries)
  return entry
}

export function clearBoard(): void {
  writeBoard([])
}
