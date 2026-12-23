#!/usr/bin/env node
/**
 * 高精度音訊拍點量測腳本（純 Node.js + 系統 ffmpeg，免 numpy/librosa）。
 *
 * 執行方式：
 *   node scripts/measure-rhythm-onsets.mjs            # 重算 10 首 custom MP3 並寫入 beat-evidence.json
 *   node scripts/measure-rhythm-onsets.mjs --verify   # 只驗證現有 beat-evidence.json 與 20 首舊 BGM，不寫檔
 *   node scripts/measure-rhythm-onsets.mjs --audit-bgm # 稽核 frontend/src/sdk/bgm-tracks.ts 全部 30 首曲目
 *
 * 設計重點：
 * 1. 使用 44100 Hz / 256-sample Hann 視窗 / 64-sample hop（1.45ms 解析度）計算中高頻瞬態
 *    spectral flux（bins 2..80，約 344Hz–13.8kHz），避免低頻 kick 的 FFT 群延遲拉歪時間。
 * 2. 低頻能量（bins 1..3）僅作為「該拍是否可聞」的輔助依據，絕對不拉扯拍點時間。
 * 3. 先以合成點擊軌（100/600/1100ms）自我校準 ATTACK_ADJ，確保量測誤差 <= 2ms。
 * 4. 嚴格區分「等速曲」與「真實微變速/浮動曲」：
 *    - 等速曲（rawMed <= 2.5ms && p90 <= 6.0ms）：直接輸出零抖動等距網格
 *    - 微變速曲：以高平滑懲罰 DP Beat Tracker 精準鎖住真實速度變化（相鄰拍距變化 <= 10ms）
 * 5. halves 嚴格把關：只收錄 dt >= 440ms、精準中點 ±10ms 內有尖銳瞬態峰且無過密連打的半拍，
 *    時間點固定落在精準中點 Math.round((ms[i] + ms[i+1]) / 2)。
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const MUSIC_DIR = path.join(ROOT, 'frontend/public/media/music')
const CUSTOM_TRACKS_TS = path.join(ROOT, 'frontend/src/sdk/custom-tracks.ts')
const BGM_TRACKS_TS = path.join(ROOT, 'frontend/src/sdk/bgm-tracks.ts')
const EVIDENCE_JSON = path.join(ROOT, 'frontend/src/sdk/beat-evidence.json')

const SR = 44100
const WIN = 256
const HOP = 64
const FRAME_MS = (HOP / SR) * 1000
const HANN = new Float64Array(WIN)
for (let i = 0; i < WIN; i++) HANN[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (WIN - 1)))

function fftMag(buf) {
  const n = buf.length
  const re = new Float64Array(n)
  const im = new Float64Array(n)
  for (let i = 0; i < n; i++) re[i] = buf[i]
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      const t = re[i]
      re[i] = re[j]
      re[j] = t
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len
    const wlenRe = Math.cos(ang)
    const wlenIm = Math.sin(ang)
    for (let i = 0; i < n; i += len) {
      let wRe = 1
      let wIm = 0
      for (let j = 0; j < len >> 1; j++) {
        const uRe = re[i + j]
        const uIm = im[i + j]
        const k = i + j + (len >> 1)
        const vRe = re[k] * wRe - im[k] * wIm
        const vIm = re[k] * wIm + im[k] * wRe
        re[i + j] = uRe + vRe
        im[i + j] = uIm + vIm
        re[k] = uRe - vRe
        im[k] = uIm - vIm
        const nRe = wRe * wlenRe - wIm * wlenIm
        wIm = wRe * wlenIm + wIm * wlenRe
        wRe = nRe
      }
    }
  }
  const mag = new Float64Array(n / 2 + 1)
  for (let i = 0; i <= n / 2; i++) mag[i] = Math.hypot(re[i], im[i])
  return mag
}

function computeOnsetCurves(samples) {
  const nF = Math.floor((samples.length - WIN) / HOP)
  const flux = new Float64Array(nF)
  const lowF = new Float64Array(nF)
  let prev = new Float64Array(WIN / 2 + 1)
  const buf = new Float64Array(WIN)

  for (let fr = 0; fr < nF; fr++) {
    const st = fr * HOP
    for (let i = 0; i < WIN; i++) buf[i] = samples[st + i] * HANN[i]
    const mag = fftMag(buf)
    let lf = 0
    let sf = 0
    for (let b = 1; b <= 3; b++) {
      const d = mag[b] - prev[b]
      if (d > 0) lf += d
    }
    for (let b = 2; b <= 80; b++) {
      const d = mag[b] - prev[b]
      if (d > 0) sf += d
    }
    lowF[fr] = lf
    flux[fr] = sf
    prev = mag
  }
  return { nF, flux, lowF }
}

function normalizeCurve(arr, clampMax = 2.5) {
  const sorted = Float64Array.from(arr).sort()
  const p98 = sorted[Math.floor(arr.length * 0.98)] || 1
  for (let i = 0; i < arr.length; i++) arr[i] = Math.min(clampMax, arr[i] / p98)
  return arr
}

function selfCalibrateAttackAdj() {
  const test = new Float32Array(SR * 2)
  const targets = [100, 600, 1100]
  for (const ms of targets) {
    const s0 = Math.round((ms * SR) / 1000)
    for (let k = 0; k < 2000; k++) {
      const t = k / SR
      test[s0 + k] =
        Math.exp(-30 * t) * Math.sin(2 * Math.PI * (80 * t + 0.8 * (1 - Math.exp(-70 * t)))) +
        0.4 * Math.exp(-80 * t) * Math.sin(2 * Math.PI * 1800 * t)
    }
  }
  const { nF, flux } = computeOnsetCurves(test)
  const errors = targets.map((ms) => {
    const c = Math.round(ms / FRAME_MS)
    let pk = c
    for (let j = Math.max(0, c - 30); j <= Math.min(nF - 1, c + 30); j++) {
      if (flux[j] > flux[pk]) pk = j
    }
    return ms - pk * FRAME_MS
  })
  const adj = errors.reduce((a, b) => a + b, 0) / errors.length
  const maxResidual = Math.max(...errors.map((e) => Math.abs(e - adj)))
  if (maxResidual > 2.0) {
    throw new Error(`Synthetic click calibration failed: maxResidual=${maxResidual.toFixed(2)}ms`)
  }
  return adj
}

function decodeMono(relPath) {
  const full = path.join(MUSIC_DIR, relPath)
  const raw = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', full, '-ar', String(SR), '-ac', '1', '-f', 'f32le', '-'],
    { maxBuffer: 64 * 1024 * 1024 },
  )
  return new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4)
}

function findGlobalPhase(flux, nF, bpm, attackAdj) {
  const period = 60000 / bpm
  const perFr = period / FRAME_MS
  const steps = Math.round(perFr)
  let bestP = 0
  let bestSc = -1
  for (let p = 0; p < steps; p++) {
    let sc = 0
    let cnt = 0
    for (let fr = p; fr < nF - 2; fr += perFr) {
      const c = Math.round(fr)
      sc += Math.max(flux[c - 1] || 0, flux[c] || 0, flux[c + 1] || 0)
      cnt++
    }
    const avg = sc / Math.max(1, cnt)
    if (avg > bestSc) {
      bestSc = avg
      bestP = p
    }
  }
  return { phaseMs: bestP * FRAME_MS + attackAdj, score: bestSc }
}

function percentile(arr, p) {
  if (!arr.length) return 0
  const s = [...arr].sort((a, b) => a - b)
  const idx = Math.min(s.length - 1, Math.max(0, Math.floor(s.length * p)))
  return s[idx]
}

function smoothIntervals(beats, maxStepDelta = 10) {
  // 確保任兩個相鄰拍距的變化 <= maxStepDelta ms，避免出現突兀跳拍
  const out = [...beats]
  for (let pass = 0; pass < 12; pass++) {
    let changed = false
    const dts = []
    for (let i = 1; i < out.length; i++) dts.push(out[i] - out[i - 1])
    let maxDiff = 0
    for (let i = 1; i < dts.length; i++) {
      const diff = dts[i] - dts[i - 1]
      if (Math.abs(diff) > maxDiff) maxDiff = Math.abs(diff)
      if (Math.abs(diff) > maxStepDelta) {
        const excess = Math.abs(diff) - maxStepDelta
        const shift = Math.sign(diff) * Math.ceil(excess / 2)
        // 把中間點往較平均的位置挪移，避免累積漂移
        out[i] = Math.round(out[i] + shift)
        changed = true
      }
    }
    if (!changed || maxDiff <= maxStepDelta) break
  }
  return out
}

function selectHalves(beats, beatAudible, flux, nF, attackAdj) {
  const candidates = []
  for (let i = 0; i < beats.length - 1; i++) {
    if (!beatAudible[i] || !beatAudible[i + 1]) continue
    const dt = beats[i + 1] - beats[i]
    // 半拍必須 >= 220ms（自動排除 150 BPM 等極限高速曲）
    if (dt < 440) continue
    const mid = Math.round((beats[i] + beats[i + 1]) / 2)
    const frMid = Math.round((mid - attackAdj) / FRAME_MS)
    let pk = 0
    let pkFr = frMid
    // 嚴格限制在精準中點 ±10ms 內（±7 frames ≈ ±10.1ms）
    for (let j = frMid - 7; j <= frMid + 7; j++) {
      if (j >= 0 && j < nF && flux[j] > pk) {
        pk = flux[j]
        pkFr = j
      }
    }
    let surroundMax = 0
    // 距離峰位 12–36ms（8..25 frames）內的最大鄰近通量，過濾平滑底噪與搖擺/三連音偏移
    for (let j = pkFr - 25; j <= pkFr + 25; j++) {
      if (Math.abs(j - pkFr) >= 8 && j >= 0 && j < nF && flux[j] > surroundMax) {
        surroundMax = flux[j]
      }
    }
    const peakOffsetMs = Math.abs(pkFr * FRAME_MS + attackAdj - mid)
    if (peakOffsetMs <= 10 && pk >= 1.25 && pk >= surroundMax * 1.25) {
      candidates.push({ i, mid, pk, ratio: surroundMax > 0 ? pk / surroundMax : 10 })
    }
  }

  // 若候選半拍超過總拍數 30%，只保留最具音樂亮點的前 30%
  const maxAllowed = Math.floor(beats.length * 0.3)
  let pool = candidates
  if (pool.length > maxAllowed) {
    pool = [...candidates]
      .sort((a, b) => b.pk * Math.min(2, b.ratio) - a.pk * Math.min(2, a.ratio))
      .slice(0, maxAllowed)
      .sort((a, b) => a.i - b.i)
  }

  // 避免連續超過 2 個相鄰拍都插入半拍，讓節奏保有呼吸感
  const halves = {}
  let streak = 0
  let prevIdx = -2
  for (const c of pool) {
    if (c.i === prevIdx + 1) {
      if (streak >= 2) continue
      streak++
    } else {
      streak = 1
    }
    prevIdx = c.i
    halves[String(c.i)] = c.mid
  }
  return halves
}

function analyzeCustomTrack(relPath, bpm, attackAdj) {
  const samples = decodeMono(relPath)
  const durMs = (samples.length / SR) * 1000
  const { nF, flux, lowF } = computeOnsetCurves(samples)
  normalizeCurve(flux, 2.5)
  normalizeCurve(lowF, 2.5)

  const period = 60000 / bpm
  const { phaseMs } = findGlobalPhase(flux, nF, bpm, attackAdj)
  const nBeats = Math.floor((durMs - phaseMs - 20) / period) + 1
  const grid = Array.from({ length: nBeats }, (_, i) => phaseMs + i * period)

  const fluxAt = (ms) => {
    const fr = Math.round((ms - attackAdj) / FRAME_MS)
    if (fr < 1 || fr >= nF - 1) return 0
    return Math.max(flux[fr - 1], flux[fr], flux[fr + 1])
  }
  const lowAt = (ms) => {
    const fr = Math.round((ms - attackAdj) / FRAME_MS)
    let m = 0
    for (let j = Math.max(0, fr - 8); j <= Math.min(nF - 1, fr + 14); j++) {
      if (lowF[j] > m) m = lowF[j]
    }
    return m
  }

  // 計算全曲強拍（flux >= 0.8）相對純等距網格的殘差
  const rawErrs = []
  for (let i = 0; i < nBeats; i++) {
    const c = Math.round((grid[i] - attackAdj) / FRAME_MS)
    const rad = Math.round(45 / FRAME_MS)
    let pk = c
    let pv = -1
    for (let j = Math.max(0, c - rad); j <= Math.min(nF - 1, c + rad); j++) {
      if (flux[j] > pv) {
        pv = flux[j]
        pk = j
      }
    }
    if (pv >= 0.8) rawErrs.push(Math.abs(pk * FRAME_MS + attackAdj - grid[i]))
  }
  const rawMed = percentile(rawErrs, 0.5)
  const p90 = percentile(rawErrs, 0.9)

  let mode = 'strict-grid'
  let times
  if (rawMed <= 2.5 && p90 <= 6.0) {
    times = grid.map((t) => Math.round(t)).filter((t) => t < durMs - 10)
  } else {
    mode = 'dp-smooth'
    const STEP = 2
    const HALF_RANGE = 110
    const K = Math.floor((HALF_RANGE * 2) / STEP) + 1
    const offsets = Array.from({ length: K }, (_, k) => -HALF_RANGE + k * STEP)
    const dp = Array.from({ length: nBeats }, () => new Float64Array(K).fill(-1e18))
    const back = Array.from({ length: nBeats }, () => new Int16Array(K).fill(-1))

    for (let k = 0; k < K; k++) {
      dp[0][k] = fluxAt(grid[0] + offsets[k]) - 0.004 * offsets[k] * offsets[k]
    }
    const LAMBDA = 0.018
    const maxStep = Math.floor(16 / STEP)
    for (let i = 1; i < nBeats; i++) {
      for (let k = 0; k < K; k++) {
        const reward = fluxAt(grid[i] + offsets[k])
        let bestVal = -1e18
        let bestPrev = 0
        const minP = Math.max(0, k - maxStep)
        const maxP = Math.min(K - 1, k + maxStep)
        for (let p = minP; p <= maxP; p++) {
          const d = offsets[k] - offsets[p]
          const v = dp[i - 1][p] + reward - LAMBDA * d * d
          if (v > bestVal) {
            bestVal = v
            bestPrev = p
          }
        }
        dp[i][k] = bestVal
        back[i][k] = bestPrev
      }
    }
    let bestEnd = 0
    for (let k = 1; k < K; k++) {
      if (dp[nBeats - 1][k] > dp[nBeats - 1][bestEnd]) bestEnd = k
    }
    const tracked = new Array(nBeats)
    let cur = bestEnd
    for (let i = nBeats - 1; i >= 0; i--) {
      tracked[i] = Math.round(grid[i] + offsets[cur])
      cur = back[i][cur]
    }
    times = smoothIntervals(tracked, 10).filter((t) => t >= 0 && t < durMs - 10)
  }

  const beatAudible = times.map((t) => fluxAt(t) >= 0.65 || lowAt(t) >= 0.7)
  const weak = []
  for (let i = 1; i < times.length - 1; i += 2) {
    if (beatAudible[i - 1] && beatAudible[i] && beatAudible[i + 1]) weak.push(i)
  }
  const halves = selectHalves(times, beatAudible, flux, nF, attackAdj)

  const intervals = []
  for (let i = 1; i < times.length; i++) intervals.push(times[i] - times[i - 1])
  let maxStepJump = 0
  for (let i = 1; i < intervals.length; i++) {
    maxStepJump = Math.max(maxStepJump, Math.abs(intervals[i] - intervals[i - 1]))
  }
  const avgFlux = times.reduce((s, t) => s + fluxAt(t), 0) / Math.max(1, times.length)

  return {
    evidence: { ms: times, weak, halves },
    report: {
      relPath,
      bpm,
      mode,
      phaseMs: +phaseMs.toFixed(1),
      offsetSec: +(times[0] / 1000).toFixed(3),
      rawMed: +rawMed.toFixed(2),
      p90: +p90.toFixed(2),
      count: times.length,
      minDt: Math.min(...intervals),
      maxDt: Math.max(...intervals),
      spread: Math.max(...intervals) - Math.min(...intervals),
      maxStepJump,
      avgFlux: +avgFlux.toFixed(2),
      weakCount: weak.length,
      halvesCount: Object.keys(halves).length,
    },
  }
}

function loadCustomSpecs() {
  const text = fs.readFileSync(CUSTOM_TRACKS_TS, 'utf8')
  const re = /id:\s*'(N\d+)',\s*title:\s*'([^']+)',\s*file:\s*'(custom\/[^']+\.mp3)',\s*bpm:\s*([0-9.]+),\s*offset:\s*([0-9.]+)/g
  const specs = []
  for (const m of text.matchAll(re)) {
    specs.push({ id: m[1], title: m[2], file: m[3], bpm: Number(m[4]), offset: Number(m[5]) })
  }
  if (specs.length !== 10) throw new Error(`Expected 10 custom tracks, found ${specs.length}`)
  return specs
}

function auditBgmTracks(attackAdj) {
  const text = fs.readFileSync(BGM_TRACKS_TS, 'utf8')
  const re = /id:\s*'([^']+)',\s*file:\s*'([^']+\.mp3)',\s*bpm:\s*([0-9.]+),\s*offset:\s*([0-9.]+)/g
  console.log('\n=== BGM_TRACKS 稽核（高解析度中高頻瞬態）===')
  const results = []
  for (const m of text.matchAll(re)) {
    const [, id, file, bpmStr, offStr] = m
    const bpm = Number(bpmStr)
    const specOffMs = Number(offStr) * 1000
    const samples = decodeMono(file)
    const { nF, flux } = computeOnsetCurves(samples)
    normalizeCurve(flux, 2.5)
    const { phaseMs } = findGlobalPhase(flux, nF, bpm, attackAdj)
    const period = 60000 / bpm
    // 把 phaseMs 對齊到與 specOffMs 同一個週期（取最近整數拍）
    const k = Math.round((specOffMs - phaseMs) / period)
    const alignedMs = phaseMs + k * period
    const diffMs = alignedMs - specOffMs

    const errs = []
    for (let t = alignedMs; t < 39000; t += period) {
      if (t < 0) continue
      const c = Math.round((t - attackAdj) / FRAME_MS)
      const rad = Math.round(45 / FRAME_MS)
      let pk = c
      let pv = -1
      for (let j = Math.max(0, c - rad); j <= Math.min(nF - 1, c + rad); j++) {
        if (flux[j] > pv) {
          pv = flux[j]
          pk = j
        }
      }
      if (pv >= 0.7) errs.push(pk * FRAME_MS + attackAdj - t)
    }
    const q1 = percentile(errs.slice(0, 15), 0.5)
    const q4 = percentile(errs.slice(-15), 0.5)
    const drift = q4 - q1
    const flag = Math.abs(diffMs) > 10 || Math.abs(drift) > 20 ? ' <<<' : ''
    console.log(
      `${id.padEnd(4)} ${file.padEnd(28)} bpm=${String(bpm).padStart(7)} spec=${specOffMs.toFixed(1).padStart(5)}ms measured=${alignedMs.toFixed(1).padStart(5)}ms (Δ=${(diffMs >= 0 ? '+' : '') + diffMs.toFixed(1)}ms) Q1=${q1.toFixed(1)} Q4=${q4.toFixed(1)} drift=${drift.toFixed(1)}ms${flag}`,
    )
    results.push({ id, file, bpm, specOffSec: Number(offStr), measuredOffSec: +(Math.max(0, alignedMs) / 1000).toFixed(4), diffMs: +diffMs.toFixed(1), drift: +drift.toFixed(1) })
  }
  return results
}

function main() {
  const args = new Set(process.argv.slice(2))
  const verifyOnly = args.has('--verify')
  const auditBgm = args.has('--audit-bgm') || verifyOnly

  const attackAdj = selfCalibrateAttackAdj()
  console.log(`Self-calibrated ATTACK_ADJ = +${attackAdj.toFixed(2)}ms (frameMs=${FRAME_MS.toFixed(3)}ms)`)

  const specs = loadCustomSpecs()
  if (verifyOnly) {
    const existing = JSON.parse(fs.readFileSync(EVIDENCE_JSON, 'utf8'))
    console.log('\n=== 現有 beat-evidence.json 驗證 ===')
    let bad = 0
    for (const s of specs) {
      const ev = existing[s.file]
      if (!ev) {
        console.error(`MISSING: ${s.file}`)
        bad++
        continue
      }
      const dts = []
      for (let i = 1; i < ev.ms.length; i++) dts.push(ev.ms[i] - ev.ms[i - 1])
      let maxJump = 0
      for (let i = 1; i < dts.length; i++) maxJump = Math.max(maxJump, Math.abs(dts[i] - dts[i - 1]))
      let badHalves = 0
      for (const [k, ms] of Object.entries(ev.halves)) {
        const idx = Number(k)
        const mid = Math.round((ev.ms[idx] + ev.ms[idx + 1]) / 2)
        if (Math.abs(ms - mid) > 1 || ms - ev.ms[idx] < 220 || ev.ms[idx + 1] - ms < 220) badHalves++
      }
      const offErr = Math.abs(ev.ms[0] - s.offset * 1000)
      console.log(
        `${s.id} ${s.file.padEnd(28)} N=${ev.ms.length} dt=[${Math.min(...dts)}..${Math.max(...dts)}] spread=${Math.max(...dts) - Math.min(...dts)}ms maxJump=${maxJump}ms offErr=${offErr.toFixed(1)}ms weak=${ev.weak.length} halves=${Object.keys(ev.halves).length} badHalves=${badHalves}`,
      )
      if (maxJump > 10 || badHalves > 0 || offErr > 5) bad++
    }
    if (auditBgm) auditBgmTracks(attackAdj)
    if (bad > 0) process.exit(1)
    return
  }

  const out = {}
  const reports = []
  console.log('\n=== 重算 10 首 custom MP3 拍點 ===')
  for (const s of specs) {
    const { evidence, report } = analyzeCustomTrack(s.file, s.bpm, attackAdj)
    out[s.file] = evidence
    reports.push(report)
    console.log(
      `${s.id} ${s.file.padEnd(28)} ${report.mode.padEnd(11)} bpm=${String(report.bpm).padStart(3)} off=${report.offsetSec.toFixed(3)}s (was ${s.offset.toFixed(3)}s) rawMed=${report.rawMed}ms p90=${report.p90}ms dt=[${report.minDt}..${report.maxDt}] spread=${report.spread}ms maxJump=${report.maxStepJump}ms avgFlux=${report.avgFlux} weak=${report.weakCount} halves=${report.halvesCount}`,
    )
  }

  const formatted = '{\n' + Object.entries(out).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n') + '\n}\n'
  fs.writeFileSync(EVIDENCE_JSON, formatted)
  console.log(`\nWrote ${EVIDENCE_JSON}`)

  if (auditBgm) auditBgmTracks(attackAdj)
}

main()
