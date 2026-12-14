<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { serverClock } from '@/sdk/clock'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig } from '@/sdk/types'
import { rhythmEventServerTime } from '@/sdk/rhythm-clock'
import {
  RHYTHM_CALIBRATION_TAPS,
  computeCalibrationOffset,
  loadSavedRhythmOffset,
  nearestBeatDeltaMs,
  resolveCalibrationMode,
  saveRhythmOffset,
  type CalibrationInputMode,
  type RhythmCalibrationState,
} from '@/sdk/rhythm-calibration'
import { ForwardThrustDetector, SwingDetector, vibrate, type MotionSample } from './motion'
import { useMotionGate } from './useMotionGate'

const props = defineProps<{
  config?: ControllerConfig
  calibration: RhythmCalibrationState
  sender: InputSender | null
  disabled?: boolean
}>()

const resolved = computed(() => {
  if (props.calibration.mode && props.calibration.actionLabel) {
    return { mode: props.calibration.mode, actionLabel: props.calibration.actionLabel }
  }
  return resolveCalibrationMode(props.config)
})
const mode = computed<CalibrationInputMode>(() => resolved.value.mode)
const actionLabel = computed(() => resolved.value.actionLabel)
const isMotionMode = computed(() => mode.value === 'swing' || mode.value === 'thrust')
const isSwipeMode = computed(() => mode.value === 'swipe')

const canvasRef = ref<HTMLCanvasElement | null>(null)
const phase = ref<'measure' | 'verify' | 'done'>('measure')
const measureDeltas = ref<number[]>([])
const verifyDeltas = ref<number[]>([])
const savedOffset = ref<number | null>(loadSavedRhythmOffset(mode.value))
const activeOffsetMs = ref<number>(savedOffset.value ?? 0)
const lastDelta = ref<number | null>(null)
const lastTapAt = ref(0)

// 揮動／前推感測器：與遊戲本體使用完全相同的偵測器，確保校正值 100% 反映真實感測器延遲
const detector = computed(() => (mode.value === 'thrust' ? new ForwardThrustDetector() : new SwingDetector()))
function onMotionSample(s: MotionSample) {
  if (!isMotionMode.value || props.disabled || phase.value === 'done') {
    detector.value.reset()
    return
  }
  const ev = detector.value.push(s)
  if (!ev) return
  handleBeatInput(ev.at)
}
const gate = useMotionGate(onMotionSample)

// 滑動模式追蹤
let swipePointerId: number | null = null
let swipeStartX = 0
let swipeStartY = 0
let swipeTriggered = false

let rafId = 0

const formattedOffset = computed(() => {
  const v = activeOffsetMs.value
  return `${v >= 0 ? '+' : ''}${v} ms`
})

const lastHint = computed(() => {
  if (lastDelta.value === null) return ''
  const d = Math.round(lastDelta.value)
  if (Math.abs(d) <= 35) return `✨ 超準！(${d >= 0 ? '+' : ''}${d}ms)`
  return d > 0 ? `偏晚 +${d}ms` : `偏早 ${d}ms`
})

const centerCta = computed(() => {
  if (phase.value === 'done') return '準備開局！'
  if (mode.value === 'thrust') return gate.active.value ? '往前短推！' : '前推或點擊'
  if (mode.value === 'swing') return gate.active.value ? '揮動手機！' : '揮動或點擊'
  if (mode.value === 'swipe') return '↓ 往下滑動'
  if (mode.value === 'action') return props.config?.actionButton || '按動作鍵'
  return '點這裡對拍'
})

function resetState() {
  phase.value = 'measure'
  measureDeltas.value = []
  verifyDeltas.value = []
  lastDelta.value = null
  savedOffset.value = loadSavedRhythmOffset(mode.value)
  activeOffsetMs.value = savedOffset.value ?? 0
  detector.value.reset()
}

watch([() => props.calibration.round, mode], resetState)

function handleBeatInput(eventTime?: number) {
  if (props.disabled || phase.value === 'done') return
  const cal = props.calibration
  const tapServerMs = rhythmEventServerTime(serverClock.now(), eventTime)
  lastTapAt.value = performance.now()
  vibrate(16)

  if (phase.value === 'measure') {
    const delta = nearestBeatDeltaMs(tapServerMs, cal.originServerMs, cal.beatMs)
    lastDelta.value = delta
    measureDeltas.value = [...measureDeltas.value, delta]

    if (measureDeltas.value.length >= RHYTHM_CALIBRATION_TAPS) {
      const computedOffset = saveRhythmOffset(computeCalibrationOffset(measureDeltas.value), mode.value)
      activeOffsetMs.value = computedOffset
      savedOffset.value = computedOffset
      phase.value = 'verify'
      verifyDeltas.value = []
      props.sender?.discrete('rhythm-cal-progress', {
        taps: RHYTHM_CALIBRATION_TAPS,
        offsetMs: computedOffset,
      })
    } else {
      props.sender?.discrete('rhythm-cal-progress', {
        taps: measureDeltas.value.length,
        offsetMs: null,
      })
    }
    return
  }

  // 驗收模式：扣掉已套用的個人補償後檢查是否精準落在拍點上
  const correctedTapMs = tapServerMs - activeOffsetMs.value
  const verifyDelta = nearestBeatDeltaMs(correctedTapMs, cal.originServerMs, cal.beatMs)
  lastDelta.value = verifyDelta
  verifyDeltas.value = [...verifyDeltas.value, verifyDelta]
  props.sender?.discrete('rhythm-cal-progress', {
    taps: RHYTHM_CALIBRATION_TAPS,
    offsetMs: activeOffsetMs.value,
  })
  if (verifyDeltas.value.length >= RHYTHM_CALIBRATION_TAPS) {
    finishCalibration(activeOffsetMs.value)
  }
}

function finishCalibration(offsetMs: number) {
  const saved = saveRhythmOffset(offsetMs, mode.value)
  activeOffsetMs.value = saved
  phase.value = 'done'
  props.sender?.discrete('rhythm-cal-done', { offsetMs: saved })
}

function restartMeasure() {
  phase.value = 'measure'
  measureDeltas.value = []
  verifyDeltas.value = []
  lastDelta.value = null
  detector.value.reset()
  props.sender?.discrete('rhythm-cal-progress', { taps: 0, offsetMs: null })
}

function onPointerDown(e: PointerEvent) {
  if (e.button !== 0) return
  e.preventDefault()
  if (isSwipeMode.value) {
    swipePointerId = e.pointerId
    swipeStartX = e.clientX
    swipeStartY = e.clientY
    swipeTriggered = false
    try {
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    } catch {}
    return
  }
  handleBeatInput(e.timeStamp)
}

function onPointerMove(e: PointerEvent) {
  if (!isSwipeMode.value || swipePointerId !== e.pointerId || swipeTriggered) return
  const dx = e.clientX - swipeStartX
  const dy = e.clientY - swipeStartY
  if (Math.hypot(dx, dy) >= 28) {
    swipeTriggered = true
    handleBeatInput(e.timeStamp)
  }
}

function onPointerUp(e: PointerEvent) {
  if (swipePointerId === e.pointerId) {
    swipePointerId = null
    swipeTriggered = false
  }
}

function onKeyDown(e: KeyboardEvent) {
  if (props.disabled || phase.value === 'done') return
  if (e.code === 'Space' && !e.repeat) {
    e.preventDefault()
    handleBeatInput(e.timeStamp)
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeyDown)
  const canvas = canvasRef.value
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const tick = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const w = Math.max(1, canvas.clientWidth || 220)
    const h = Math.max(1, canvas.clientHeight || 180)
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)

    const cal = props.calibration
    const offsetForVisual = phase.value === 'verify' ? activeOffsetMs.value : 0
    const elapsedMs = serverClock.now() - cal.originServerMs - offsetForVisual
    const beatPhase = (((elapsedMs % cal.beatMs) + cal.beatMs) % cal.beatMs) / cal.beatMs
    const beatPulse = elapsedMs >= cal.beatMs ? Math.max(0, 1 - beatPhase / 0.35) : 0
    const tapFlash = Math.max(0, 1 - (performance.now() - lastTapAt.value) / 220)

    const cx = w / 2
    const cy = h / 2
    const targetR = Math.max(38, Math.min(w, h) * 0.38)
    const spawnR = targetR * 0.22
    const approachR = spawnR + (targetR - spawnR) * beatPhase

    // 外圓底盤
    ctx.beginPath()
    ctx.arc(cx, cy, targetR + 10, 0, Math.PI * 2)
    ctx.fillStyle = tapFlash > 0 ? `rgba(56, 189, 248, ${0.18 + tapFlash * 0.25})` : 'rgba(8, 25, 45, 0.85)'
    ctx.fill()

    // 目標判定圈
    ctx.beginPath()
    ctx.arc(cx, cy, targetR, 0, Math.PI * 2)
    ctx.lineWidth = 4 + beatPulse * 4
    ctx.strokeStyle = phase.value === 'verify' ? '#34d399' : beatPulse > 0.35 ? '#fde047' : '#38bdf8'
    ctx.stroke()

    // 擴張拍點環
    ctx.beginPath()
    ctx.arc(cx, cy, approachR, 0, Math.PI * 2)
    ctx.lineWidth = 3.5
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)'
    ctx.stroke()

    // 中央文字
    ctx.fillStyle = beatPulse > 0.4 ? '#fde047' : '#f0fdff'
    ctx.font = '900 18px system-ui, -apple-system, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(centerCta.value, cx, cy)

    rafId = requestAnimationFrame(tick)
  }
  rafId = requestAnimationFrame(tick)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown)
  cancelAnimationFrame(rafId)
})
</script>

<template>
  <div
    data-testid="rhythm-calibration-overlay"
    :data-cal-mode="mode"
    class="flex h-full w-full flex-col items-center justify-between gap-2 bg-[#081529] px-3 py-2 text-white select-none"
  >
    <div class="text-center">
      <div class="text-base font-black text-cyan-200">
        {{ phase === 'measure' ? `🎯 拍點自動校正（${actionLabel}）` : phase === 'verify' ? '✅ 補償已套用！再試 5 下驗收' : '🚀 校正完成！等待開局…' }}
      </div>
      <p class="mt-0.5 text-xs text-cyan-100/80">
        <template v-if="phase === 'measure'">
          聽到節拍或白圈碰外環時「<b>{{ actionLabel }}</b>」（<b>{{ measureDeltas.length }} / {{ RHYTHM_CALIBRATION_TAPS }}</b>）
        </template>
        <template v-else-if="phase === 'verify'">
          已補償 <b class="text-emerald-300">{{ formattedOffset }}</b> · 驗收 <b>{{ verifyDeltas.length }} / {{ RHYTHM_CALIBRATION_TAPS }}</b>（空白鍵也可）
        </template>
        <template v-else>
          已套用個人補償 <b class="text-emerald-300">{{ formattedOffset }}</b>
        </template>
      </p>
      <div v-if="isMotionMode && !gate.active.value && gate.canUseMotion.value" class="mt-1">
        <button
          type="button"
          class="rounded-full bg-amber-400 px-3 py-1 text-xs font-black text-slate-950"
          @click="gate.enable()"
        >
          📱 開啟體感以「{{ actionLabel }}」校正
        </button>
      </div>
    </div>

    <div
      data-testid="rhythm-calibration-tap-zone"
      class="relative flex min-h-[120px] w-full max-w-[320px] flex-1 cursor-pointer items-center justify-center rounded-2xl border-2 border-cyan-400/40 bg-slate-900/70 touch-none active:scale-[0.98]"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
    >
      <canvas ref="canvasRef" class="h-full w-full" />
      <div
        v-if="lastHint"
        data-testid="rhythm-calibration-hint"
        class="pointer-events-none absolute bottom-2 rounded-full bg-slate-950/90 px-3 py-0.5 text-xs font-black text-amber-300"
      >
        {{ lastHint }}
      </div>
    </div>

    <div class="flex w-full max-w-[360px] flex-wrap items-center justify-center gap-2 pb-1">
      <button
        v-if="phase === 'measure' && savedOffset !== null"
        type="button"
        data-testid="rhythm-calibration-use-saved"
        class="rounded-xl bg-emerald-500 px-3 py-2 text-xs font-black text-slate-950"
        @click="finishCalibration(savedOffset)"
      >
        ⚡ 沿用上次 ({{ savedOffset >= 0 ? '+' : '' }}{{ savedOffset }}ms) 直接開始
      </button>
      <button
        v-if="phase === 'measure'"
        type="button"
        data-testid="rhythm-calibration-skip"
        class="rounded-xl bg-white/15 px-3 py-2 text-xs font-bold text-white/90"
        @click="finishCalibration(0)"
      >
        略過（0ms）直接開始
      </button>
      <template v-else-if="phase === 'verify'">
        <button
          type="button"
          data-testid="rhythm-calibration-retry"
          class="rounded-xl bg-white/15 px-3 py-2 text-xs font-bold text-white"
          @click="restartMeasure"
        >
          🔄 重測 5 下
        </button>
        <button
          type="button"
          data-testid="rhythm-calibration-start"
          class="rounded-xl bg-emerald-400 px-4 py-2 text-xs font-black text-slate-950"
          @click="finishCalibration(activeOffsetMs)"
        >
          🚀 直接開始遊戲
        </button>
      </template>
    </div>
  </div>
</template>
