<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import { serverClock } from '@/sdk/clock'
import { rhythmEventServerTime, rhythmPosition } from '@/sdk/rhythm-clock'
import { ShakeDetector, vibrate, type MotionSample } from '@/controllers/motion'
import RhythmInputFeedback from '@/controllers/RhythmInputFeedback.vue'
import { useMotionGate } from '@/controllers/useMotionGate'
import {
 CALIBRATION_TAPS,
 LaundryJudge,
 computeCalibrationOffset,
 hitOuterLane,
 measureBeatTapDelta,
 point,
 slidePoint,
 stats,
 target,
 type Entry,
 type JudgeDetail,
 type LaundryCalibration,
 type LaundryRound,
 type Note,
} from './logic'
import {
 createLaundryHitSfx,
 renderCalibrationDrum,
 renderLaundryDrum,
 type HitBurst,
 type LanePressFx,
} from './drum-renderer'

const OFFSET_STORAGE_KEY = 'wpg.laundry.offsetMs'

const props = defineProps<{
 config: ControllerConfig
 state: ControllerState
 sender: InputSender | null
 disabled?: boolean
}>()

const round = computed(() => props.state.laundry as LaundryRound | undefined)
const calibration = computed(() => (props.state.laundryCalibrate as LaundryCalibration | null | undefined) ?? null)
const isCalibrating = computed(() => !props.disabled && !!calibration.value)

const canvasRef = ref<HTMLCanvasElement>()
const feedback = ref<InstanceType<typeof RhythmInputFeedback>>()
const revision = ref(0)
const sfx = createLaundryHitSfx()

// 個人自動拍點校正毫秒數（持久化於手機 localStorage，之後每局自動套用免重調）
const userOffsetMs = ref(0)
const hasStoredOffset = ref(false)
try {
 const raw = localStorage.getItem(OFFSET_STORAGE_KEY)
 if (raw !== null) {
  const parsed = Number(raw)
  if (Number.isFinite(parsed) && Math.abs(parsed) <= 240) {
   userOffsetMs.value = Math.round(parsed)
   hasStoredOffset.value = true
  }
 }
} catch { /* ignore private storage error */ }

function saveUserOffset(ms: number) {
 const clamped = Math.max(-220, Math.min(220, Math.round(ms)))
 userOffsetMs.value = clamped
 hasStoredOffset.value = true
 try {
  localStorage.setItem(OFFSET_STORAGE_KEY, String(clamped))
 } catch { /* ignore */ }
}

// 開局前 5 次量測 ＋ 5 次對準驗收狀態
const calPhase = ref<'measure' | 'verify' | 'ready'>('measure')
const measureDeltas = ref<number[]>([])
const verifyDeltas = ref<number[]>([])
const lastTapDeltaMs = ref<number | null>(null)
let lastCalBeatIndex = -1
let lastCalTapPerf = 0

let judge: LaundryJudge | undefined
let raf = 0
let lastReplay = 0
let smoothSongMs = 0
let lastFramePerf = 0
let pending: Entry[] = []
let bursts: HitBurst[] = []
let laneFlashes: LanePressFx[] = []
const heldKeys = new Set<number>()

const blocked = computed(
 () => !!props.disabled || !!props.state.locked || !props.state.rhythmClock || props.state.rhythmClock.paused,
)
const result = computed(() => {
 void revision.value
 return stats(round.value?.notes ?? [], judge?.judged ?? new Map())
})

const detector = new ShakeDetector(6.5, 420, 1, 110)

/** 套用玩家自動校正補償後的曲目時間：calibratedSongMs = rawSongMs - userOffsetMs */
function calibratedSongNow(eventTime?: number) {
 if (!props.state.rhythmClock) return 0
 const raw = rhythmPosition(props.state.rhythmClock, rhythmEventServerTime(serverClock.now(), eventTime))
 const scale = props.state.rhythmClock.timeScale || 1
 return Math.max(0, raw - userOffsetMs.value / scale)
}

function restartCalibrationMeasure() {
 calPhase.value = 'measure'
 measureDeltas.value = []
 verifyDeltas.value = []
 lastTapDeltaMs.value = null
 lastCalBeatIndex = -1
 props.sender?.discrete('laundry-cal-progress', { taps: 0, offsetMs: null })
}

function confirmCalibrationReady() {
 if (!isCalibrating.value || calPhase.value === 'ready') return
 calPhase.value = 'ready'
 props.sender?.discrete('laundry-cal-done', { offsetMs: userOffsetMs.value })
}

function handleCalibrationTap(eventTime?: number, pointPct = { x: 50, y: 50 }) {
 const cal = calibration.value
 if (!cal || calPhase.value === 'ready') return
 const eventServerMs = rhythmEventServerTime(serverClock.now(), eventTime)
 const rawElapsed = eventServerMs - cal.originServerMs

 if (calPhase.value === 'measure') {
  const sample = measureBeatTapDelta(rawElapsed, cal.beatMs)
  if (!sample) {
   // 第 1 拍還沒到前太早按，給觸控波紋提示但不計入樣本
   sfx.tapBlank()
   feedback.value?.input(pointPct, '等第 1 聲節拍再點')
   return
  }
  // 同一拍點防抖（避免單拍手滑連點兩次被算成兩拍）
  if (sample.beatIndex === lastCalBeatIndex) return
  lastCalBeatIndex = sample.beatIndex
  lastCalTapPerf = performance.now()
  lastTapDeltaMs.value = sample.deltaMs
  measureDeltas.value = [...measureDeltas.value, sample.deltaMs]
  sfx.hit('perfect', 'touch')
  vibrate(18)

  if (measureDeltas.value.length >= CALIBRATION_TAPS) {
   const { offsetMs } = computeCalibrationOffset(measureDeltas.value)
   saveUserOffset(offsetMs)
   calPhase.value = 'verify'
   verifyDeltas.value = []
   lastTapDeltaMs.value = null
   props.sender?.discrete('laundry-cal-progress', { taps: CALIBRATION_TAPS, offsetMs })
   feedback.value?.input(pointPct, `已自動補償 ${offsetMs > 0 ? '+' : ''}${offsetMs}ms！再點 5 下試試`)
  } else {
   props.sender?.discrete('laundry-cal-progress', { taps: measureDeltas.value.length, offsetMs: null })
  }
  return
 }

 if (calPhase.value === 'verify') {
  // 驗證階段：直接減去剛才自動算出的 userOffsetMs，讓玩家親手確認是不是已經完全對準拍點！
  const calibratedElapsed = rawElapsed - userOffsetMs.value
  const sample = measureBeatTapDelta(calibratedElapsed, cal.beatMs)
  if (!sample || sample.beatIndex === lastCalBeatIndex) return
  lastCalBeatIndex = sample.beatIndex
  lastCalTapPerf = performance.now()
  lastTapDeltaMs.value = sample.deltaMs
  verifyDeltas.value = [...verifyDeltas.value, sample.deltaMs]
  const absD = Math.abs(sample.deltaMs)
  sfx.hit(absD <= 85 ? 'perfect' : absD <= 135 ? 'great' : 'good', absD <= 85 ? 'break' : 'tap')
  vibrate(absD <= 85 ? 26 : 15)
  props.sender?.discrete('laundry-cal-progress', { taps: CALIBRATION_TAPS, offsetMs: userOffsetMs.value })

  // 點滿 5 次對準驗收後自動確認就緒開局！
  if (verifyDeltas.value.length >= CALIBRATION_TAPS) {
   // 若驗證的 5 次還有微小殘餘偏差（<= 45ms），再幫玩家微調收斂一次，準上加準！
   const fine = computeCalibrationOffset(verifyDeltas.value)
   if (Math.abs(fine.offsetMs) <= 45) {
    saveUserOffset(userOffsetMs.value + Math.round(fine.offsetMs * 0.5))
   }
   confirmCalibrationReady()
  }
 }
}

watch(
 () => calibration.value?.round,
 calRound => {
  if (calRound) {
   calPhase.value = 'measure'
   measureDeltas.value = []
   verifyDeltas.value = []
   lastTapDeltaMs.value = null
   lastCalBeatIndex = -1
   lastCalTapPerf = 0
  }
 },
 { immediate: true },
)

function flushPending() {
 if (!pending.length || !props.sender || !round.value) return
 const batch = pending
 pending = []
 for (let i = 0; i < batch.length; i += 24) {
  props.sender.discrete('laundry-judgments', {
   round: round.value.round,
   entries: batch.slice(i, i + 24),
  })
 }
}

function sendAllReplay() {
 if (!judge || !props.sender || !round.value || !judge.judged.size) return
 const all = [...judge.judged]
 for (let i = 0; i < all.length; i += 24) {
  props.sender.discrete('laundry-judgments', {
   round: round.value.round,
   entries: all.slice(i, i + 24),
  })
 }
}

function pushBurst(n: Note, detail: Pick<JudgeDetail, 'grade' | 'bias'>) {
 const pt = n.kind === 'slide' && detail.grade !== 'miss' ? slidePoint(n, 1) : target(n)
 bursts.push({
  x: pt.x,
  y: pt.y,
  lane: n.lane,
  grade: detail.grade,
  bias: detail.bias,
  kind: n.kind,
  atMs: performance.now(),
 })
 if (bursts.length > 18) bursts = bursts.slice(-18)
 feedback.value?.judgment(detail.grade, pt)
}

function pushStartBurst(n: Note) {
 const pt = target(n)
 const active = [...(judge?.active.values() ?? [])].find(a => a.note.id === n.id)
 const grade = active?.grade ?? 'perfect'
 const bias = active?.bias ?? 'exact'
 bursts.push({
  x: pt.x,
  y: pt.y,
  lane: n.lane,
  grade,
  bias,
  kind: n.kind,
  atMs: performance.now(),
 })
 if (bursts.length > 18) bursts = bursts.slice(-18)
 sfx.hit(grade, n.kind)
 vibrate(22)
}

function flashLane(lane: number | null) {
 if (lane === null || lane < 0 || lane >= 8) return
 laneFlashes = laneFlashes.filter(f => f.lane !== lane)
 laneFlashes.push({ lane, atMs: performance.now() })
}

function shake(eventTime?: number) {
 if (isCalibrating.value) {
  handleCalibrationTap(eventTime)
  return
 }
 if (blocked.value || !judge) return
 feedback.value?.input({ x: 50, y: 50 }, '收到搖晃')
 const hit = judge.shake(calibratedSongNow(eventTime))
 if (!hit) sfx.tapBlank()
 flushPending()
}

const motion = useMotionGate((s: MotionSample) => {
 if (detector.push(s)) shake(s.t)
})

watch(
 [() => round.value?.round, () => props.sender],
 () => {
  pending = []
  bursts = []
  laneFlashes = []
  heldKeys.clear()
  feedback.value?.reset()
  smoothSongMs = calibratedSongNow()
  lastFramePerf = performance.now()
  revision.value++
  judge = round.value
   ? new LaundryJudge(round.value.notes, (entry, detail) => {
      pending.push(entry)
      revision.value++
      if (detail) {
       pushBurst(detail.note, detail)
       sfx.hit(detail.grade, detail.note.kind)
      }
      if (entry[1] !== 'miss') vibrate(entry[1] === 'perfect' ? 32 : 20)
      flushPending()
     })
   : undefined
 },
 { immediate: true },
)

function beatPulse(songMs: number) {
 const bpm = round.value?.bpm ?? 120
 const beatMs = 60000 / Math.max(60, bpm)
 const phase = ((songMs % beatMs) + beatMs) % beatMs
 return Math.max(0, 1 - phase / Math.min(220, beatMs * 0.45))
}

function frame(nowPerf: number) {
 const canvas = canvasRef.value
 const cal = calibration.value

 if (isCalibrating.value && cal) {
  if (canvas) {
   const dpr = Math.min(window.devicePixelRatio || 1, 2)
   const cw = Math.max(1, canvas.clientWidth || 320)
   const ch = Math.max(1, canvas.clientHeight || 320)
   const pw = Math.round(cw * dpr)
   const ph = Math.round(ch * dpr)
   if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw
    canvas.height = ph
   }
   const ctx = canvas.getContext('2d')
   if (ctx) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, cw, ch)
    // 量測階段顯示原始節拍環；驗收階段顯示套用 userOffsetMs 後的已校正節拍環！
    const activeOffset = calPhase.value === 'measure' ? 0 : userOffsetMs.value
    const elapsed = serverClock.now() - cal.originServerMs - activeOffset
    const beatPhase = (((elapsed % cal.beatMs) + cal.beatMs) % cal.beatMs) / cal.beatMs
    renderCalibrationDrum(ctx, cw, ch, {
     beatPhase,
     bpm: cal.bpm,
     mode: calPhase.value,
     measureCount: measureDeltas.value.length,
     verifyCount: verifyDeltas.value.length,
     targetTaps: CALIBRATION_TAPS,
     offsetMs: userOffsetMs.value,
     lastTapDeltaMs: lastTapDeltaMs.value,
     lastTapAtPerf: lastCalTapPerf,
     nowPerfMs: nowPerf,
    })
   }
   canvas.dataset.songMs = '0'
   canvas.dataset.offsetMs = String(userOffsetMs.value)
  }
  raf = requestAnimationFrame(frame)
  return
 }

 const targetSong = calibratedSongNow()
 const dtPerf = lastFramePerf > 0 ? Math.max(0, Math.min(80, nowPerf - lastFramePerf)) : 16
 lastFramePerf = nowPerf

 if (!props.state.rhythmClock || props.state.rhythmClock.paused) {
  smoothSongMs = targetSong
 } else {
  const predicted = smoothSongMs + dtPerf / (props.state.rhythmClock.timeScale || 1)
  const err = targetSong - predicted
  smoothSongMs = Math.abs(err) > 160 ? targetSong : predicted + err * 0.24
 }

 if (!blocked.value && judge) {
  judge.tick(targetSong)
  if (pending.length) flushPending()
  if (nowPerf - lastReplay >= 2200 && props.sender) {
   sendAllReplay()
   lastReplay = nowPerf
  }
 }

 bursts = bursts.filter(b => nowPerf - b.atMs < 500)
 laneFlashes = laneFlashes.filter(f => nowPerf - f.atMs < 250)

 if (canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const cw = Math.max(1, canvas.clientWidth || 320)
  const ch = Math.max(1, canvas.clientHeight || 320)
  const pw = Math.round(cw * dpr)
  const ph = Math.round(ch * dpr)
  if (canvas.width !== pw || canvas.height !== ph) {
   canvas.width = pw
   canvas.height = ph
  }
  const ctx = canvas.getContext('2d')
  if (ctx) {
   ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
   ctx.clearRect(0, 0, cw, ch)
   const activeIds = new Set<number>()
   const slideSteps = new Map<number, number>()
   if (judge) {
    for (const a of judge.active.values()) {
     activeIds.add(a.note.id)
     if (a.note.kind === 'slide') slideSteps.set(a.note.id, a.spatial)
    }
   }
   renderLaundryDrum(ctx, cw, ch, {
    notes: round.value?.notes ?? [],
    judged: judge?.judged ?? new Map(),
    activeNoteIds: activeIds,
    activeSlideSteps: slideSteps,
    songMs: smoothSongMs,
    nowPerfMs: nowPerf,
    combo: result.value.combo,
    clean: result.value.clean,
    pulse: beatPulse(smoothSongMs),
    bursts,
    laneFlashes,
   })
  }
  canvas.dataset.songMs = String(Math.round(targetSong))
  canvas.dataset.offsetMs = String(userOffsetMs.value)
 }

 raf = requestAnimationFrame(frame)
}

function coords(e: PointerEvent) {
 const canvas = canvasRef.value
 if (!canvas) return { x: -100, y: -100 }
 const rect = canvas.getBoundingClientRect()
 const size = Math.min(rect.width, rect.height)
 if (size <= 0) return { x: -100, y: -100 }
 const ox = rect.left + (rect.width - size) / 2
 const oy = rect.top + (rect.height - size) / 2
 return {
  x: ((e.clientX - ox) / size) * 100,
  y: ((e.clientY - oy) / size) * 100,
 }
}

function down(e: PointerEvent) {
 if (isCalibrating.value) {
  e.preventDefault()
  const p = coords(e)
  handleCalibrationTap(e.timeStamp, p)
  return
 }
 if (blocked.value || !judge) return
 e.preventDefault()
 try { canvasRef.value?.setPointerCapture(e.pointerId) } catch { /* ignore */ }
 const p = coords(e)
 const sector = hitOuterLane(p.x, p.y)
 flashLane(sector)
 const hit = judge.press(e.pointerId, p.x, p.y, calibratedSongNow(e.timeStamp))
 const held = judge.active.get(e.pointerId)
 feedback.value?.input(p, held ? (held.note.kind === 'slide' ? '沿箭頭滑動' : '已按住，保持到尾拍') : '已觸碰')
 if (hit && hit.end > hit.t) {
  revision.value++
  pushStartBurst(hit)
 } else if (!hit) {
  sfx.tapBlank()
 }
 flushPending()
}

function move(e: PointerEvent) {
 if (isCalibrating.value || !canvasRef.value || !judge) return
 const p = coords(e)
 judge.move(e.pointerId, p.x, p.y)
 if (pending.length) flushPending()
}

function up(e: PointerEvent) {
 if (isCalibrating.value || !judge) return
 if (!blocked.value) {
  judge.release(e.pointerId, calibratedSongNow(e.timeStamp))
  flushPending()
 } else {
  judge.pointers.delete(e.pointerId)
 }
}

function onKeyDown(e: KeyboardEvent) {
 if (e.ctrlKey || e.metaKey || e.altKey) return
 const tag = (e.target as HTMLElement)?.tagName ?? ''
 if (/^(INPUT|SELECT|TEXTAREA)$/.test(tag)) return

 if (isCalibrating.value) {
  if ((e.key === ' ' || /^[1-8]$/.test(e.key)) && !e.repeat) {
   e.preventDefault()
   handleCalibrationTap(e.timeStamp)
  } else if (e.key === 'Enter' && calPhase.value === 'verify') {
   e.preventDefault()
   confirmCalibrationReady()
  }
  return
 }

 if (blocked.value || !judge) return
 if (e.key === ' ') {
  if (!e.repeat) {
   e.preventDefault()
   shake(e.timeStamp)
  }
  return
 }
 if (/^[1-8]$/.test(e.key) && !e.repeat) {
  const lane = Number(e.key) - 1
  if (heldKeys.has(lane)) return
  e.preventDefault()
  heldKeys.add(lane)
  flashLane(lane)
  const hit = judge.pressLane(1000 + lane, lane, calibratedSongNow(e.timeStamp))
  feedback.value?.input(point(lane), '已按鍵')
  if (hit && hit.end > hit.t) {
   revision.value++
   pushStartBurst(hit)
  } else if (!hit) {
   sfx.tapBlank()
  }
  flushPending()
 }
}

function onKeyUp(e: KeyboardEvent) {
 if (!/^[1-8]$/.test(e.key)) return
 const lane = Number(e.key) - 1
 if (!heldKeys.delete(lane) || !judge) return
 if (!blocked.value) {
  judge.release(1000 + lane, calibratedSongNow(e.timeStamp))
  flushPending()
 } else {
  judge.pointers.delete(1000 + lane)
 }
}

onMounted(() => {
 window.addEventListener('keydown', onKeyDown, { capture: true })
 window.addEventListener('keyup', onKeyUp, { capture: true })
 raf = requestAnimationFrame(frame)
})

onBeforeUnmount(() => {
 cancelAnimationFrame(raf)
 window.removeEventListener('keydown', onKeyDown, { capture: true })
 window.removeEventListener('keyup', onKeyUp, { capture: true })
 sfx.close()
})
</script>

<template>
 <div class="laundry-phone" data-testid="laundry-phone">
  <div class="laundry-layout">
   <div class="readouts">
    <div class="stats">
     <span>潔淨度 <b>{{ result.clean }}%</b></span>
     <span>分數 <b>{{ result.score.toLocaleString() }}</b></span>
     <span>COMBO <b>{{ result.combo }}</b></span>
    </div>
    <div class="track">
     {{ round?.title ?? '準備洗衣' }}・{{ round?.bpm ?? '—' }} BPM
     <span v-if="userOffsetMs !== 0 || hasStoredOffset" class="offset-pill" data-testid="laundry-offset-pill">
      已自動校正 {{ userOffsetMs > 0 ? '+' : '' }}{{ userOffsetMs }}ms
     </span>
    </div>
   </div>

   <div class="drum">
    <div class="drum-playfield">
     <canvas
      ref="canvasRef"
      class="drum-svg"
      data-testid="laundry-ring"
      @pointerdown="down"
      @pointermove="move"
      @pointerup="up"
      @pointercancel="up"
      @lostpointercapture="up"
      @contextmenu.prevent
     />
     <RhythmInputFeedback ref="feedback" />
    </div>
   </div>

   <div v-if="isCalibrating" class="controls" data-testid="laundry-calibration-controls">
    <template v-if="calPhase === 'measure'">
     <div class="legend">
      🎯 聽到節拍或看到圓環碰到外圈時點上方滾筒（已點 <b>{{ measureDeltas.length }} / {{ CALIBRATION_TAPS }}</b> 次）
     </div>
     <div class="cal-actions">
      <button
       v-if="hasStoredOffset"
       type="button"
       class="cal-btn cal-ready"
       data-testid="laundry-cal-reuse"
       @click="confirmCalibrationReady"
      >
       ⚡ 沿用上次 ({{ userOffsetMs > 0 ? '+' : '' }}{{ userOffsetMs }}ms) 直接開始
      </button>
      <button
       v-else
       type="button"
       class="cal-btn"
       data-testid="laundry-cal-skip"
       @click="confirmCalibrationReady"
      >
       略過校正直接開始
      </button>
     </div>
    </template>

    <template v-else-if="calPhase === 'verify'">
     <div class="legend">
      ✨ 已自動補償 <b>{{ userOffsetMs > 0 ? '+' : '' }}{{ userOffsetMs }} ms</b>！可再點
      <b>{{ verifyDeltas.length }} / {{ CALIBRATION_TAPS }}</b> 下確認拍點，或直接開始
     </div>
     <div class="cal-actions">
      <button
       type="button"
       class="cal-btn"
       data-testid="laundry-cal-retry"
       @click="restartCalibrationMeasure"
      >
       🔄 重點 5 次
      </button>
      <button
       type="button"
       class="cal-btn cal-ready"
       data-testid="laundry-cal-confirm"
       @click="confirmCalibrationReady"
      >
       ✅ 很準！開始遊戲
      </button>
     </div>
    </template>

    <template v-else>
     <div class="legend">
      ✅ 已鎖定你的拍點補償（<b>{{ userOffsetMs > 0 ? '+' : '' }}{{ userOffsetMs }} ms</b>），等待開局…
     </div>
    </template>
    <!-- 保留 disabled 的脫水按鈕使既有版面與 E2E 開局偵測 100% 穩定 -->
    <button class="shake" data-testid="laundry-shake" disabled>
     🌊 校正完成後自動解鎖開局
    </button>
   </div>

   <div v-else class="controls">
    <div class="legend">◯ 外圈重合拍擊　🟨 黃線雙押　H 長按至收合　★ 拍後順箭頭滑　❖ 快門縮合觸碰</div>
    <button
     class="shake"
     data-testid="laundry-shake"
     :disabled="blocked"
     @pointerdown.prevent="shake($event.timeStamp)"
    >
     🌊 脫水節拍・點擊或輕搖手機
    </button>
    <button v-if="motion.canUseMotion.value && !motion.active.value" class="motion" @click="motion.enable()">
     啟用手機體感搖晃
    </button>
    <span v-else-if="motion.active.value" class="legend">體感已啟用，脫水段輕搖即可</span>
    <div v-if="motion.message.value" class="legend">{{ motion.message.value }}</div>
   </div>
  </div>
 </div>
</template>

<style scoped>
.laundry-phone {
 height: 100%;
 min-height: 0;
 container-type: size;
 background: radial-gradient(ellipse at 50% 35%, #1e4256, #111b2e 64%, #0a0f1d);
 color: #e9f8ff;
 overflow: auto;
}
.laundry-layout {
 box-sizing: border-box;
 min-height: 0;
 height: 100%;
 display: flex;
 flex-direction: column;
 align-items: center;
 justify-content: center;
 gap: 8px;
 padding: 8px 10px;
}
.readouts,
.controls {
 display: flex;
 flex-direction: column;
 align-items: center;
 gap: 6px;
 width: 100%;
 max-width: 480px;
 flex-shrink: 0;
}
.stats {
 display: flex;
 justify-content: space-between;
 width: 100%;
 gap: 8px;
 font-size: 12px;
 text-align: center;
}
.stats span {
 flex: 1;
 padding: 5px 3px;
 border: 1px solid #355269;
 border-radius: 10px;
 background: #0d1a29;
}
.stats b {
 display: block;
 color: #b8fae6;
 font-size: 22px;
 font-variant-numeric: tabular-nums;
}
.track,
.legend {
 flex-shrink: 0;
 font-size: 11px;
 text-align: center;
 color: #d1eaff;
}
.offset-pill {
 display: inline-block;
 margin-left: 6px;
 padding: 1px 7px;
 border-radius: 999px;
 background: rgba(16, 185, 129, 0.22);
 border: 1px solid rgba(110, 231, 183, 0.55);
 color: #a7f3d0;
 font-size: 10px;
 font-weight: 800;
}
.cal-actions {
 display: flex;
 width: 100%;
 gap: 8px;
}
.cal-btn {
 flex: 1;
 min-height: 38px;
 padding: 4px 10px;
 border-radius: 10px;
 background: #1a314a;
 border: 1px solid #67e8f9;
 color: #e0f2fe;
 font-weight: 800;
 font-size: 13px;
}
.cal-ready {
 background: linear-gradient(180deg, #10b981, #059669);
 border-color: #a7f3d0;
 color: #031c14;
}
.drum {
 flex: 1 1 0;
 min-height: 0;
 width: 100%;
 display: grid;
 place-items: center;
 container-type: size;
 overflow: hidden;
}
.drum-playfield {
 position: relative;
 width: min(100cqw, 100cqh, 460px);
 aspect-ratio: 1;
}
.drum-svg {
 width: 100%;
 height: 100%;
 display: block;
 touch-action: none;
 user-select: none;
 overflow: hidden;
}
.shake,
.motion {
 flex-shrink: 0;
 width: 100%;
 max-width: 480px;
 min-height: 44px;
 border-radius: 12px;
 background: linear-gradient(180deg, #1b647a, #134859);
 border: 1px solid #7de9e2;
 color: white;
 font-weight: 800;
 font-size: 14px;
 box-shadow: 0 2px 10px rgba(56, 189, 248, 0.2);
}
.shake:active {
 background: #2c8a91;
 transform: scale(0.99);
}
.shake:disabled {
 opacity: 0.5;
}
.motion {
 background: #1e334d;
 font-size: 12px;
 min-height: 35px;
}
@container (min-width: 600px) and (max-height: 400px) {
 .laundry-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr) minmax(0, 1fr);
  gap: 8px 18px;
  padding: 8px 20px;
 }
 .drum {
  grid-column: 1;
  grid-row: 1 / 3;
  height: 100%;
  align-self: stretch;
 }
 .readouts {
  grid-column: 2;
  grid-row: 1;
  align-self: end;
 }
 .controls {
  grid-column: 2;
  grid-row: 2;
  align-self: start;
 }
}
</style>
