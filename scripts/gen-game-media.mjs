#!/usr/bin/env node
/**
 * 產生 frontend/src/gameMedia.json：每款的縮圖 emoji、是否已改成 3D、是否有封面／動畫預覽檔。
 * 選遊戲畫面靠這份清單決定顯示真實封面還是產生的封面，不必載入 112 個遊戲模組。
 *   node scripts/gen-game-media.mjs
 * 封面與預覽由 `cd frontend && npm run media` 從實際遊戲畫面擷取（只擷取已改成 3D 的遊戲）。
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const gamesDir = join(root, 'frontend/src/games')
const mediaDir = join(root, 'frontend/public/media')

/** 遊戲資料夾裡有沒有用到 Three.js */
export function is3D(dir) {
  return readdirSync(dir).some((f) => {
    if (!/\.(ts|js)$/.test(f) || f.endsWith('.test.ts')) return false
    const src = readFileSync(join(dir, f), 'utf8')
    return /from ['"]three['"]|sdk\/three/.test(src)
  })
}

const out = {}
for (const id of readdirSync(gamesDir).filter((d) => /^\d{3}-/.test(d)).sort()) {
  const dir = join(gamesDir, id)
  const index = join(dir, 'index.ts')
  if (!existsSync(index)) continue
  const thumb = readFileSync(index, 'utf8').match(/thumbnail:\s*['"]([^'"]+)['"]/)?.[1] ?? '🎮'
  const recordingPath = join(mediaDir, 'recordings', `${id}.json`)
  let recording = null
  if (existsSync(recordingPath)) {
    try { recording = JSON.parse(readFileSync(recordingPath, 'utf8')) } catch { /* invalid proof is not verified */ }
  }
  const size = (dir, ext) => {
    const path = join(mediaDir, dir, `${id}.${ext}`)
    return existsSync(path) ? statSync(path).size : 0
  }
  const mp4 = size('previews', 'mp4')
  const webm = size('previews', 'webm')
  const formats = [...(mp4 ? ['mp4'] : []), ...(webm ? ['webm'] : [])]
  const preview = formats.length > 0
  const preview3D = recording?.version === 2 && recording?.gameId === id && recording.complete === true &&
    Boolean(mp4 && webm) && recording.mp4?.bytes === mp4 && recording.webm?.bytes === webm
  out[id] = {
    thumbnail: thumb,
    is3D: is3D(dir),
    cover: size('covers', 'jpg') > 0,
    preview,
    formats,
    preview3D,
    ...(preview3D ? {
      quality: {
        version: recording.version,
        seconds: recording.mp4.seconds,
        outputFps: recording.mp4.outputFps,
        sourceRevision: recording.sourceRevision,
      },
    } : {}),
  }
}
writeFileSync(join(root, 'frontend/src/gameMedia.json'), JSON.stringify(out, null, 1) + '\n')
const v = Object.values(out)
console.log(`gameMedia.json：${v.length} 款，3D ${v.filter((g) => g.is3D).length}、封面 ${v.filter((g) => g.cover).length}、預覽 ${v.filter((g) => g.preview).length}`)
