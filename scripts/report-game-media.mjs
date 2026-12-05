#!/usr/bin/env node
import { defaultOutput, gamesInCatalog, inspectMedia, makeManifest, manifestPath, mediaOutput, readRecord, selectGames, videoMatchesRevision } from './media-inventory.mjs'

const output = mediaOutput()
const all = gamesInCatalog().map(game => inspectMedia(game, output))
const ids = new Set(selectGames(all.map(item => item.game), {
  requested: process.env.GAMES, range: process.env.MEDIA_RANGE,
}).map(game => game.gameId))
const entries = all.filter(item => ids.has(item.game.gameId))
const coversOnly = process.env.COVER_ONLY === '1'
const videosOnly = process.env.VIDEO_ONLY === '1'
const videoRevision = process.env.WPG_MEDIA_VIDEO_REVISION
const manifest = readRecord(manifestPath)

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
let qualifiedVideos = 0
let qualifiedFps = 0

const lines = entries.map(item => {
  const { game: { gameId: id, name }, hasCover: coverVerified, hasVideo, cover, proof, attempt, coverSize, mp4Size, webmSize } = item
  const currentVideo = videoMatchesRevision(item, videoRevision)
  const verified = coversOnly ? coverVerified : currentVideo && (videosOnly || coverVerified)
  const failedAttempt = !verified && attempt?.complete === false &&
    (!videoRevision || attempt.sourceRevision === videoRevision) &&
    (!coversOnly || attempt.operation === 'cover' || attempt.coverComplete === false)
  const relatedEvidence = videosOnly ? proof : proof ?? cover
  const evidence = coversOnly ? cover ?? attempt : currentVideo ? proof : failedAttempt ? attempt : relatedEvidence
  materialBytes += coverSize + mp4Size + webmSize
  const clips = Array.isArray(evidence?.clips)
    ? evidence.clips.filter(clip => Number.isFinite(clip?.dynamicSeconds) && Number.isFinite(clip.effectiveFps))
    : []
  const seconds = clips.reduce((sum, clip) => sum + clip.dynamicSeconds, 0)
  const fps = seconds > 0 ? clips.reduce((sum, clip) => sum + clip.effectiveFps * clip.dynamicSeconds, 0) / seconds : null
  if (evidence?.renderer) hardware.add(evidence.renderer)
  if (evidence?.sourceRevision) revisions.add(evidence.sourceRevision)
  if (coverVerified) covers++
  if (verified) passed++
  else if (failedAttempt) failed++
  if (!coversOnly && currentVideo && fps !== null) { qualifiedVideos++; qualifiedFps += fps }
  if (!mp4Size && !webmSize) missing++
  if (mp4Size > 2_000_000) oversized.push(id)
  if (clips.some(clip => clip.dynamicSeconds > 0 && clip.effectiveFps < 27)) lowFps.push(id)
  const video = currentVideo ? 'MP4／WebM' : hasVideo ? '舊版 MP4／WebM' : mp4Size || webmSize ? '既有素材' : '缺少'
  const result = verified ? '通過自動驗收' : failedAttempt ? '錄製未通過' : '待新版驗收'
  const issue = failedAttempt ? attempt.failureReason : mp4Size > 2_000_000 ? 'MP4 超過 2 MB 目標' : null
  return `| ${id} ${notes(name)} | ${coverVerified ? '新版 JPG' : coverSize ? '既有 JPG' : '缺少'} | ${video} | ${number(fps)} | ${number(proof?.mp4?.outputFps, 0)} | ${number(proof?.mp4?.seconds, 2)} | ${mp4Size || webmSize ? number((mp4Size || webmSize) / 1e6, 2) : '—'} | ${result} | ${notes(issue)} |`
})

const count = entries.length
const comparesManifest = output === defaultOutput
const expected = comparesManifest ? makeManifest(all) : null
const mismatches = comparesManifest && JSON.stringify(manifest) !== JSON.stringify(expected)
const videoSummary = coversOnly ? '' : `- 待完成新版驗收 ${count - qualifiedVideos} 支。兩種影片格式皆缺少 ${missing} 款。
- 低於 27 有效 FPS 的遊戲 ${lowFps.join('、') || '無已測得案例'}。
- 通過自動驗收的影片，平均有效 FPS ${number(qualifiedVideos ? qualifiedFps / qualifiedVideos : null)}。
- MP4 超過 2 MB 目標共 ${oversized.length} 支，見表格問題欄。
`
const explanation = coversOnly
  ? '封面驗收檢查 JPG 格式、解析度和黑畫面。'
  : '大小欄優先列 MP4。新版來源 FPS 依各片段實際動態秒數加權。自動驗收涵蓋格式、畫格、黑畫面、Bot 輸入及階段紀錄。'
console.log(`# 遊戲素材驗收清單

- 遊戲 ${count} 款。新版封面 ${covers} 張，${coversOnly ? '封面' : videosOnly ? '影片' : '完整素材'}通過 ${passed} 款，嘗試後未通過 ${failed} 款，待錄製或驗收 ${count - passed - failed} 款。
${videoSummary}- 硬體 GPU ${[...hardware].join('、') || '尚無錄製資料'}。
- 封面與影片檔案合計 ${number(materialBytes / 1e6, 2)} MB。
- 錄製來源 Git SHA ${[...revisions].map(sha => '\x60' + sha + '\x60').join('、') || '尚無錄製資料'}。
- ${comparesManifest ? `素材與清單${mismatches ? '有差異' : '一致'}。` : '此報告使用獨立的候選素材目錄。'}

${explanation}

| 遊戲 ID | 封面 | 影片 | 原始有效 FPS | 輸出 FPS | 長度（秒） | 大小（MB） | 驗收結果 | 問題 |
|---|---|---|---:|---:|---:|---:|---|---|
${lines.join('\n')}`)

if (process.argv.includes('--require-complete') && (passed !== count || mismatches)) process.exitCode = 1

if (process.argv.includes('--check-manifest') && mismatches) process.exitCode = 1
