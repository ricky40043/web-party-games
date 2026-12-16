import { playableBeat, subdivisionMs } from '@/sdk/beat-evidence'
export type Kind = 'tap'|'hold'|'slide'|'touch'|'touchHold'|'break'|'ex'|'shake'
export type Grade = 'perfect'|'great'|'good'|'miss'
export type TimingBias = 'fast'|'late'|'exact'
export interface Note { id:number; t:number; kind:Kind; lane:number; end:number; turn:number }
export interface LaundryRound { round:string; notes:Note[]; title:string; bpm:number; duration:number }
export interface LaundryCalibration {
 round: string
 originServerMs: number
 beatMs: number
 bpm: number
 endsServerMs: number
}
export const CALIBRATION_TAPS = 5
export function laundryCountIn(bpm: number, scale: number, start: number) {
 const beatMs = 60000 * scale / (bpm || 120)
 const clicks: number[] = []
 for (let i=1; i*beatMs < 10000; i++) clicks.push(start + i*beatMs)
 return {beatMs, clicks}
}
export type Entry = [number,Grade]
export interface JudgeDetail { id:number; grade:Grade; bias:TimingBias; deltaMs:number; note:Note }

export const weights: Record<Grade,number> = {perfect:100,great:80,good:50,miss:0}
export const OUTER_RADIUS = 40
export const INNER_RADIUS = 21
export const SPAWN_RADIUS = 10.5
export const SLIDE_WAIT_RATIO = 0.22

// 街機派對友善判定視窗（維持 tap window < 200ms 以相容既有單元測試）
export const windowFor = (n:Note) => n.kind==='ex'||n.kind==='shake' ? 225 : 190
export const factor = (n:Note) => n.kind==='break' ? 2 : 1

export function laneAngle(lane:number) {
 return (lane + 0.5) * Math.PI / 4 - Math.PI / 2
}

export function point(lane:number, radius=OUTER_RADIUS) {
 const a = laneAngle(lane)
 return { x: 50 + Math.cos(a) * radius, y: 50 + Math.sin(a) * radius }
}

export function target(n:Note) {
 return n.kind==='touch'||n.kind==='touchHold'
  ? point(n.lane, INNER_RADIUS)
  : n.kind==='shake'
   ? { x: 50, y: 50 }
   : point(n.lane, OUTER_RADIUS)
}

export function slidePoint(n:Note, p:number) {
 const clamped = Math.max(0, Math.min(1, p))
 const a = point(n.lane), b = point((n.lane + n.turn + 8) % 8)
 // 相鄰軌道走外圈圓弧，跨軌道經滾筒中心曲線（maimai 經典滑軌）
 if (Math.abs(n.turn) === 1) {
  const angle = (n.lane + 0.5 + n.turn * clamped) * Math.PI / 4 - Math.PI / 2
  return { x: 50 + OUTER_RADIUS * Math.cos(angle), y: 50 + OUTER_RADIUS * Math.sin(angle) }
 }
 const q = 1 - clamped
 const c = Math.abs(n.turn) === 4 ? { x: 50, y: 50 } : point(n.lane + n.turn / 2, 12)
 return {
  x: q * q * a.x + 2 * q * clamped * c.x + clamped * clamped * b.x,
  y: q * q * a.y + 2 * q * clamped * c.y + clamped * clamped * b.y,
 }
}

/** maimai 兩段式滑條進度：前 22% 時間星星在起點閃耀蓄力，之後等速滑向終點 */
export function slideVisualProgress(n:Note, songMs:number) {
 const dur = Math.max(1, n.end - n.t)
 const raw = (songMs - n.t) / dur
 if (raw <= SLIDE_WAIT_RATIO) return 0
 return Math.max(0, Math.min(1, (raw - SLIDE_WAIT_RATIO) / (1 - SLIDE_WAIT_RATIO)))
}

export function gradeAt(n:Note, delta:number):Grade {
 const d = Math.abs(delta)
 const perf = n.kind==='ex' || n.kind==='shake' ? 115 : 80
 if (d <= perf) return 'perfect'
 if (d <= 135) return 'great'
 if (d <= windowFor(n)) return 'good'
 return 'miss'
}

export function biasAt(delta:number):TimingBias {
 if (Math.abs(delta) <= 32) return 'exact'
 return delta < 0 ? 'fast' : 'late'
}

/**
 * 計算單次點擊相對於節拍器網格的簽名時間偏差（毫秒）：
 * - 正值 (+ms)：玩家點擊時間晚於理論拍點（例如電視/喇叭有輸出延遲）
 * - 負值 (-ms)：玩家點擊時間早於理論拍點
 * 套用後曲目時間為 `calibratedSongMs = rawSongMs - offsetMs`，即可自動將拍點與影像對齊玩家手感！
 */
export function measureBeatTapDelta(tapElapsedMs:number, beatMs:number):{ beatIndex:number; deltaMs:number } | null {
 if (!Number.isFinite(tapElapsedMs) || !Number.isFinite(beatMs) || beatMs <= 100) return null
 const beatIndex = Math.round(tapElapsedMs / beatMs)
 if (beatIndex < 1) return null
 const deltaMs = Math.round(tapElapsedMs - beatIndex * beatMs)
 return { beatIndex, deltaMs }
}

/**
 * 由 5 次對拍點擊誤差自動算出最佳補償毫秒數（去掉最高與最低極端值後取中間 3 次截尾平均，抗手滑干擾）
 */
export function computeCalibrationOffset(deltas:readonly number[]):{ offsetMs:number; spreadMs:number } {
 const valid = deltas.filter(d => Number.isFinite(d)).map(d => Math.max(-240, Math.min(240, Math.round(d))))
 if (!valid.length) return { offsetMs: 0, spreadMs: 0 }
 const sorted = [...valid].sort((a, b) => a - b)
 if (sorted.length >= 5) {
  const core = sorted.slice(1, sorted.length - 1)
  const avg = Math.round(core.reduce((sum, v) => sum + v, 0) / core.length)
  return {
   offsetMs: Math.max(-220, Math.min(220, avg)),
   spreadMs: core[core.length - 1] - core[0],
  }
 }
 const mid = sorted[Math.floor(sorted.length / 2)]
 return {
  offsetMs: Math.max(-220, Math.min(220, mid)),
  spreadMs: sorted[sorted.length - 1] - sorted[0],
 }
}

/** 左右鏡像對稱軌道（雙手最好按的 maimai 經典對稱雙押：0↔7, 1↔6, 2↔5, 3↔4） */
function mirrorLane(lane:number) {
 return (7 - ((lane % 8) + 8) % 8)
}

/**
 * 依據實測音樂拍點編排 4/4 拍 16 拍樂句譜面：
 * - 自動對齊 4 拍小節強拍（Downbeat），讓雙押、Slide、Hold、Break 都落在正拍重音上
 * - 圓環順／逆時針弧線流暢走位 + 留白呼吸拍，不再跨對角線亂跳
 */
export function makeChart(beats:readonly number[], difficulty=2):Note[] {
 const indexed = beats
  .map((sec, idx) => ({ t: Math.round(sec * 1000), idx }))
  .filter(item => item.t >= 1800 && item.t <= 37500)
 if (!indexed.length) return []

 // 盡量從小節第 1 拍（idx % 4 === 0）起算，讓 16 拍樂句與音樂小節完全同相
 const alignedStart = indexed.findIndex(item => item.idx % 4 === 0 && item.idx <= indexed[0].idx + 3)
 const aligned = (alignedStart >= 0 && indexed.length - alignedStart >= 20 ? indexed.slice(alignedStart) : indexed)
 const b = aligned.map(x => x.t)
 const audible = (i:number) => !!aligned[i] && playableBeat(beats,aligned[i].idx)

 // Cover strong beats between the approach lead-in and the first complete bar.
 const out:Note[] = indexed.filter(x=>x.idx<aligned[0].idx).filter(x=>x.idx%2===0)
  .map(({t,idx},id)=>({id,t,kind:'tap',lane:idx%8,end:t,turn:0}))
 const shakeBeats = Math.min(6, Math.max(2, Math.floor(b.length / 10)))
 const mainEnd = Math.max(0, b.length - shakeBeats)

 const add = (i:number, kind:Kind, lane:number, span=0, turn=0) => {
  if (b[i] === undefined || b[i + span] === undefined) return
  if (!audible(i)) return
  if (span && !audible(i+span)) { kind = kind==='touchHold'?'touch':'tap'; span=0 }
  out.push({ id: out.length, t: b[i], kind, lane: ((lane % 8) + 8) % 8, end: b[i + span], turn })
 }

 for (let i = 0; i < mainEnd;) {
  const phrase = Math.floor(i / 16)
  const dir = phrase % 2 === 0 ? 1 : -1
  const base = (phrase * 2 + (dir > 0 ? 0 : 7)) % 8
  const p = i % 16

  // 第 1 小節（0..3）：順暢圓弧連打 + 對稱雙押
  if (p === 0) {
   add(i, 'tap', base)
   if (difficulty === 3) add(i, 'tap', mirrorLane(base))
   i += 1
   continue
  }
  if (p === 1) {
   if (difficulty >= 2) add(i, 'tap', base + dir)
   if (difficulty === 3 && b[i + 1] !== undefined && b[i + 1] - b[i] >= 400) {
    const mid = subdivisionMs(beats,aligned[i].idx)
    if (mid !== undefined && audible(i) && mid-b[i]>=200 && b[i+1]-mid>=200) out.push({ id: out.length, t: mid, kind: 'tap', lane: ((base + dir * 2) % 8 + 8) % 8, end: mid, turn: 0 })
   }
   i += 1
   continue
  }
  if (p === 2) {
   const left = base + dir * 2
   add(i, 'tap', left)
   if (difficulty >= 2) add(i, 'tap', mirrorLane(left))
   i += 1
   continue
  }
  if (p === 3) {
   if (difficulty >= 2) add(i, 'ex', base + dir * 3)
   i += 1
   continue
  }

  // 第 2 小節（4..7）：maimai 招牌 ★ Slide（給足 2 拍滑行 + 1 拍呼吸緩衝！）
  if (p === 4 && i + 2 < mainEnd) {
   const startLane = base + dir * 3
   const turns = dir > 0 ? [3, 4, 1, -3] : [-3, 4, -1, 3]
   add(i, 'slide', startLane, 2, turns[phrase % turns.length])
   // Beat 7 留白一拍作為滑完後的舒適呼吸拍（難度 3 補一顆輕巧內圈 Touch）
   if (difficulty === 3 && i + 3 < mainEnd) add(i + 3, 'touch', startLane + turns[phrase % turns.length])
   i += 4
   continue
  }

  // 第 3 小節（8..11）：內圈快門 Touch + 外圈長按 Hold
  if (p === 8) {
   add(i, 'touch', base + dir)
   i += 1
   continue
  }
  if (p === 9) {
   if (difficulty >= 2) add(i, 'touch', base + dir * 2)
   i += 1
   continue
  }
  if (p === 10 && i + 1 < mainEnd) {
   add(i, 'hold', base + dir * 3, 1)
   i += 2
   continue
  }

  // 第 4 小節（12..15）：內圈長按 TouchHold + 絕讚重音 Break 收尾
  if (p === 12 && i + 1 < mainEnd) {
   add(i, 'touchHold', base + dir * 4, 1)
   i += 2
   continue
  }
  if (p === 14) {
   const brkLane = base + dir * 5
   add(i, 'break', brkLane)
   if (difficulty === 3) add(i, 'ex', mirrorLane(brkLane))
   // Beat 15 留白一拍迎接下一樂句強拍！
   i += 2
   continue
  }

  // 若接近脫水段尾聲不足完整跨度，補上單拍音符
  add(i, p % 2 === 0 ? 'tap' : 'ex', base + dir * (p % 8))
  i += 1
 }

 // 脫水衝刺段：踩在最後數拍的中央滾筒節拍
 for (let i = mainEnd; i < b.length; i++) {
  if (difficulty === 1 && aligned[i].idx % 2 === 1) continue
  add(i, 'shake', i % 8)
 }

 return out.sort((a, c) => a.t - c.t || a.id - c.id).map((n, idx) => ({ ...n, id: idx }))
}

export function stats(notes:readonly Note[], judged:ReadonlyMap<number,Grade>) {
 let points=0, combo=0, maxCombo=0, max=0, done=0
 for (const n of notes) {
  max += 100 * factor(n)
  const g = judged.get(n.id)
  if (!g) continue
  done++
  points += weights[g] * factor(n)
  combo = g==='miss' ? 0 : combo + 1
  maxCombo = Math.max(maxCombo, combo)
 }
 return {
  score: max ? Math.round(points / max * 100000) : 0,
  clean: max ? Math.round(points / max * 100) : 0,
  combo,
  maxCombo,
  done,
 }
}

const dist = (a:{x:number;y:number}, b:{x:number;y:number}) => Math.hypot(a.x - b.x, a.y - b.y)
const near = (a:{x:number;y:number}, b:{x:number;y:number}, r:number) => dist(a, b) <= r

/** 判斷點擊座標落在哪一個外圈八方向扇區（支援 maimai 內圈外緣到外框按鍵區的直覺觸控） */
export function hitOuterLane(x:number, y:number):number | null {
 const dx = x - 50, dy = y - 50
 const r = Math.hypot(dx, dy)
 if (r < 26 || r > 52) return null
 let best = -1, bestDiff = Infinity
 const ang = Math.atan2(dy, dx)
 for (let lane = 0; lane < 8; lane++) {
  const a = laneAngle(lane)
  const diff = Math.abs(Math.atan2(Math.sin(ang - a), Math.cos(ang - a)))
  if (diff < bestDiff) { bestDiff = diff; best = lane }
 }
 // 每個軌道佔 45°（±22.5°），允許 ±22° 扇區感應
 return best >= 0 && bestDiff <= (22 * Math.PI / 180) ? best : null
}

function matchesTarget(n:Note, pt:{x:number;y:number}):number {
 const tgt = target(n)
 const d = dist(pt, tgt)
 if (n.kind === 'touch' || n.kind === 'touchHold') {
  return d <= 14.5 ? d : Infinity
 }
 if (n.kind === 'shake') {
  return d <= 19 ? d : Infinity
 }
 // 外圈音符：直接點在圓環附近（r <= 14.5）或點在該鍵對應的外圈扇區內皆可觸發
 if (d <= 14.5) return d
 const sector = hitOuterLane(pt.x, pt.y)
 return sector === n.lane ? d : Infinity
}

interface ActiveHold {
 note: Note
 grade: Grade
 bias: TimingBias
 deltaMs: number
 /** 時間檢查點進度 0..6 */
 steps: number
 /** 手指實際連續滑過的空間路徑檢查點 0..6 */
 spatial: number
}

export class LaundryJudge {
 readonly judged = new Map<number,Grade>()
 readonly active = new Map<number,ActiveHold>()
 readonly pointers = new Map<number,{x:number;y:number}>()

 constructor(
  readonly notes:Note[],
  private result:(e:Entry, detail?:JudgeDetail)=>void = ()=>{},
 ){}

 private finish(n:Note, g:Grade, bias:TimingBias='exact', deltaMs=0) {
  if (this.judged.has(n.id)) return
  this.judged.set(n.id, g)
  this.result([n.id, g], { id: n.id, grade: g, bias, deltaMs, note: n })
 }

 private advanceSlideSpatial(a:ActiveHold, p:{x:number;y:number}) {
  if (a.note.kind !== 'slide') return
  // 允許手指順著滑軌連續推進相鄰檢查點（但不允許跳過中間路徑直接瞬移到終點）
  let progressed = true
  while (a.spatial < 6 && progressed) {
   progressed = false
   const nextPt = slidePoint(a.note, (a.spatial + 1) / 6)
   if (near(p, nextPt, 16.5)) {
    a.spatial++
    progressed = true
   }
  }
 }

 press(id:number, x:number, y:number, t:number):Note | undefined {
  this.pointers.set(id, { x, y })
  const candidates = this.notes
   .filter(n =>
    !this.judged.has(n.id) &&
    ![...this.active.values()].some(a => a.note.id === n.id) &&
    Math.abs(n.t - t) <= windowFor(n)
   )
   .map(n => ({ n, space: matchesTarget(n, { x, y }), dt: Math.abs(n.t - t) }))
   .filter(c => Number.isFinite(c.space))
   .sort((a, b) => (a.dt + a.space * 3.5) - (b.dt + b.space * 3.5))

  const picked = candidates[0]?.n
  if (!picked) return undefined

  const delta = t - picked.t
  const g = gradeAt(picked, delta)
  const bias = biasAt(delta)
  if (picked.end > picked.t) {
   const state:ActiveHold = { note: picked, grade: g, bias, deltaMs: delta, steps: 0, spatial: 0 }
   this.active.set(id, state)
  } else {
   this.finish(picked, g, bias, delta)
  }
  return picked
 }

 /** 支援電腦鍵盤 1~8 直接敲擊對應軌道（自動優先鎖定該軌道外圈或內圈待判音符） */
 pressLane(pointerId:number, lane:number, t:number):Note | undefined {
  const normalized = ((lane % 8) + 8) % 8
  const candidates = this.notes
   .filter(n =>
    n.lane === normalized &&
    n.kind !== 'shake' &&
    !this.judged.has(n.id) &&
    ![...this.active.values()].some(a => a.note.id === n.id) &&
    Math.abs(n.t - t) <= windowFor(n)
   )
   .sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t))
  const n = candidates[0]
  const pt = n ? target(n) : point(normalized)
  return this.press(pointerId, pt.x, pt.y, t)
 }

 move(id:number, x:number, y:number) {
  if (!this.pointers.has(id)) return
  const pt = { x, y }
  this.pointers.set(id, pt)
  const a = this.active.get(id)
  if (a && a.note.kind === 'slide') {
   this.advanceSlideSpatial(a, pt)
   // 真人若順著軌道流暢滑完全程 6 個檢查點，抵達終點即可爽快完成，不必乾等尾拍或怕滑太快！
   if (a.spatial >= 6) {
    this.finish(a.note, a.grade, a.bias, a.deltaMs)
    this.active.delete(id)
   }
  }
 }

 release(id:number, t:number) {
  this.tick(t)
  const a = this.active.get(id)
  if (a) {
   const n = a.note
   const dur = Math.max(1, n.end - n.t)
   const heldRatio = (t - n.t) / dur
   if (n.kind === 'slide' && a.spatial >= 5) {
    // 已經滑到最後一段才鬆手：寬容判定完成
    this.finish(n, a.grade, a.bias, a.deltaMs)
   } else if (n.kind !== 'slide' && t >= n.end - 115 && heldRatio >= 0.65) {
    // Hold / TouchHold 在尾拍前 115ms 內鬆手仍算成功完成（避免尾拍冤死 MISS）
    this.finish(n, a.grade, a.bias, a.deltaMs)
   } else {
    this.finish(n, 'miss', 'early' as never, t - n.end)
   }
   this.active.delete(id)
  }
  this.pointers.delete(id)
 }

 shake(t:number):Note | undefined {
  const n = this.notes
   .filter(n => n.kind==='shake' && !this.judged.has(n.id) && Math.abs(n.t - t) <= windowFor(n))
   .sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t))[0]
  if (n) {
   const delta = t - n.t
   this.finish(n, gradeAt(n, delta), biasAt(delta), delta)
  }
  return n
 }

 tick(t:number) {
  for (const [id, a] of this.active) {
   const n = a.note, p = this.pointers.get(id)
   if (!p) {
    this.finish(n, 'miss')
    this.active.delete(id)
    continue
   }
   if (n.kind === 'slide') {
    this.advanceSlideSpatial(a, p)
    if (a.spatial >= 6) {
     this.finish(n, a.grade, a.bias, a.deltaMs)
     this.active.delete(id)
     continue
    }
    while (a.steps < 6 && t >= n.t + (n.end - n.t) * (a.steps + 1) / 6) {
     const stepIdx = a.steps + 1
     if (a.spatial >= stepIdx) {
      // 已經滑過該區段（包含滑得比引導球快的情況）：直接通過！
      a.steps++
      continue
     }
     // 若尚未滑到該檢查點：只要手指仍在當前待滑區段附近且落後不超過 2 個檢查點（起步寬限），先等待玩家滑過來；若直接跳離軌道（例如瞬移到遠處）或落後太多則判 miss
     const curAnchor = slidePoint(n, a.spatial / 6)
     const nextAnchor = slidePoint(n, Math.min(6, a.spatial + 1) / 6)
     const stillOnCorridor = (near(p, curAnchor, 16.5) || near(p, nextAnchor, 16.5)) && (stepIdx - a.spatial <= 2) && t < n.end
     if (stillOnCorridor) break
     this.finish(n, 'miss')
     this.active.delete(id)
     break
    }
    if (this.active.has(id) && t > n.end + 180) {
     this.finish(n, a.spatial >= 5 ? a.grade : 'miss', a.bias, a.deltaMs)
     this.active.delete(id)
    }
   } else if (!near(p, target(n), 17)) {
    this.finish(n, 'miss')
    this.active.delete(id)
   } else if (t >= n.end) {
    this.finish(n, a.grade, a.bias, a.deltaMs)
    this.active.delete(id)
   }
  }
  for (const n of this.notes) {
   if (!this.judged.has(n.id) && ![...this.active.values()].some(a => a.note.id === n.id) && t > n.t + windowFor(n)) {
    this.finish(n, 'miss', 'late', windowFor(n))
   }
  }
 }
}

export function acceptEntries(notes:readonly Note[], judged:Map<number,Grade>, entries:unknown, now:number):Entry[] {
 if (!Array.isArray(entries) || entries.length > 24) return []
 const accepted:Entry[] = []
 for (const e of entries) {
  if (!Array.isArray(e) || e.length !== 2 || !Number.isInteger(e[0]) || !['perfect','great','good','miss'].includes(e[1])) continue
  const n = notes[e[0]]
  if (!n || n.id !== e[0] || judged.has(n.id)) continue
  const minNow = e[1] === 'miss' || n.kind === 'slide' ? n.t - 300 : n.end - 300
  if (now < minNow) continue
  judged.set(n.id, e[1])
  accepted.push([n.id, e[1]])
 }
 return accepted
}
