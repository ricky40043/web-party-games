#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dir = resolve(process.env.MEDIA_OUTPUT_DIR || join(root, 'frontend/public/media'))
const { games } = JSON.parse(readFileSync(join(root, 'backend/internal/catalog/games.json'), 'utf8'))
const entries = games.filter(g => g.implementationStatus === 'done')
const manifest = JSON.parse(readFileSync(join(root, 'frontend/src/gameMedia.json'), 'utf8'))

function load(id, suffix = '') {
  try {
    return JSON.parse(readFileSync(join(dir, 'recordings', id + suffix + '.json'), 'utf8'))
  } catch {
    return null
  }
}

function size(relative) {
  try { return statSync(join(dir, relative)).size } catch { return 0 }
}

function matches(path, record) {
  if (!record?.bytes || size(path) !== record.bytes) return false
  return createHash('sha256').update(readFileSync(join(dir, path))).digest('hex') === record.sha256
}

const number = (value, digits = 1) => Number.isFinite(value) ? value.toFixed(digits) : '—'
const notes = value => String(value ?? '—').split('\n')[0].replace(/\|/g, '／').trim()
const hardware = new Set()
const revisions = new Set()
const lowFps = []
const oversized = []
let passed = 0
let failed = 0
let covers = 0
let missing = 0
let materialBytes = 0
let qualifiedFps = 0

const lines = entries.map(({ gameId: id }) => {
  const cover = load(id, '.cover')
  const proof = load(id)
  const attempt = load(id, '.attempt')
  const evidence = proof?.version === 2 && proof.complete ? proof : attempt
  const coverSize = size(`covers/${id}.jpg`)
  const mp4Size = size(`previews/${id}.mp4`)
  const webmSize = size(`previews/${id}.webm`)
  materialBytes += coverSize + mp4Size + webmSize
  const coverVerified = cover?.version === 2 && coversFileMatches(cover, id, coverSize)
  const stagesVerified = proof?.requiredStages?.length &&
    proof.requiredStages.every((stage) => proof.capturedStages?.includes(stage))
  const dynamicsVerified = proof?.clips?.length && proof.clips.every(clip =>
    clip.effectiveFps >= 27 && clip.duplicateRatio <= 0.10 && clip.longestSourceGapMs <= 150 && clip.dynamicFreezeMs <= 150)
  const verified = Boolean(coverVerified && proof?.complete && proof.version === 2 &&
    proof.gameId === id && stagesVerified && dynamicsVerified && proof.activePlayers >= 2 &&
    matches(`previews/${id}.mp4`, proof.mp4) && matches(`previews/${id}.webm`, proof.webm))
  const clips = evidence?.clips ?? []
  const seconds = clips.reduce((sum, clip) => sum + clip.dynamicSeconds, 0)
  const fps = seconds > 0 ? clips.reduce((sum, clip) => sum + clip.effectiveFps * clip.dynamicSeconds, 0) / seconds : null
  if (evidence?.renderer) hardware.add(evidence.renderer)
  if (evidence?.sourceRevision) revisions.add(evidence.sourceRevision)
  if (coverVerified) covers++
  if (verified) { passed++; qualifiedFps += fps }
  else if (attempt) failed++
  if (!mp4Size && !webmSize) missing++
  if (mp4Size > 2_000_000) oversized.push(id)
  if (clips.some(clip => clip.dynamicSeconds > 0 && clip.effectiveFps < 27)) lowFps.push(id)
  const video = verified ? 'MP4／WebM' : mp4Size || webmSize ? '既有素材' : '缺少'
  const result = verified ? '通過自動驗收' : attempt ? '重錄未通過' : '待新版驗收'
  const issue = attempt?.failureReason ?? (mp4Size > 2_000_000 ? 'MP4 超過 2 MB 目標' : null)
  return `| ${id} | ${coverVerified ? '新版 JPG' : coverSize ? '既有 JPG' : '缺少'} | ${video} | ${number(fps)} | ${number(proof?.mp4?.outputFps, 0)} | ${number(proof?.mp4?.seconds, 2)} | ${mp4Size || webmSize ? number((mp4Size || webmSize) / 1e6, 2) : '—'} | ${result} | ${notes(issue)} |`
})

function coversFileMatches(cover, id, bytes) {
  return cover.gameId === id && cover.width === 960 && cover.height === 540 &&
    Boolean(bytes) && cover.bytes === bytes
}

const count = entries.length
const mismatches = lines.length !== count || (!process.env.MEDIA_OUTPUT_DIR && entries.some(({ gameId: id }) => {
  const formats = ['mp4', 'webm'].filter(format => size(`previews/${id}.${format}`) > 0)
  return !manifest[id]?.is3D || manifest[id].cover !== Boolean(size(`covers/${id}.jpg`)) ||
    manifest[id].preview !== Boolean(formats.length) ||
    JSON.stringify(manifest[id].formats) !== JSON.stringify(formats)
}))
console.log(`# 遊戲素材驗收清單

- 遊戲 ${count} 款。新版封面 ${covers} 張，自動驗收通過 ${passed} 支，嘗試後未通過 ${failed} 支，待錄製或驗收 ${count - passed - failed} 支。
- 待完成新版驗收 ${count - passed} 支。兩種影片格式皆缺少 ${missing} 款。
- 低於 27 有效 FPS 的遊戲 ${lowFps.join('、') || '無已測得案例'}。
- 硬體 GPU ${[...hardware].join('、') || '尚無錄製資料'}。
- 通過自動驗收的影片，平均有效 FPS ${number(passed ? qualifiedFps / passed : null)}。
- MP4 超過 2 MB 目標共 ${oversized.length} 支，見表格問題欄。
- 封面與影片檔案合計 ${number(materialBytes / 1e6, 2)} MB。
- 錄製來源 Git SHA ${[...revisions].map(sha => '\x60' + sha + '\x60').join('、') || '尚無錄製資料'}。
- 素材與清單 ${mismatches ? '有差異' : '一致'}。

大小欄優先列 MP4。新版來源 FPS 依各片段實際動態秒數加權。自動驗收涵蓋格式、畫格、黑畫面、Bot 輸入及階段紀錄。

| 遊戲 ID | 封面 | 影片 | 原始有效 FPS | 輸出 FPS | 長度（秒） | 大小（MB） | 驗收結果 | 問題 |
|---|---|---|---:|---:|---:|---:|---|---|
${lines.join('\n')}`)

if (process.argv.includes('--require-complete') && (passed !== count || mismatches)) process.exitCode = 1
