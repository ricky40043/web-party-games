<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { serverClock } from '@/sdk/clock'
import type { PhoneRhythmVisual } from '@/sdk/phone-visual'

import { rhythmPosition, type RhythmClockSample, type RhythmFeedback } from '@/sdk/rhythm-clock'

const props = defineProps<{
  visual: PhoneRhythmVisual
  feedback?: RhythmFeedback | null
  clock?: RhythmClockSample
  strike?: { lane: number; seq: number } | null
}>()
const canvasRef = ref<HTMLCanvasElement | null>(null)
const DEFAULT_COLORS = ['#ff4d6d', '#3a86ff', '#2ec27e', '#ffd23f']

let rafId = 0
type Burst = { lane: number; color: string; at: number; isMiss: boolean }
let bursts: Burst[] = []
let clearedNotes = new Set<string>()
let lastSongMs = 0
function noteKey(lane: number, t: number) { return `${lane}:${t}` }
function flash(lane: number, color: string, isMiss = false) {
  bursts.push({ lane, color, at: performance.now(), isMiss })
  if (bursts.length > 8) bursts.shift()
}
watch(() => props.visual.originMs, () => { clearedNotes.clear() })
watch(() => props.strike, strike => {
  if (!strike) return
  flash(strike.lane, '#e0faff')
  // 按下時若該軌道判定視窗內有音符，立刻把它「敲掉」消失，體感對拍更明確
  let best: (typeof props.visual.notes)[number] | null = null
  const hitWin = props.visual.earlyWindowMs === undefined ? Math.max(240, props.visual.hitWindowMs ?? 240) : props.visual.hitWindowMs ?? 240
  for (const note of props.visual.notes) {
    if (note.lane !== strike.lane) continue
    const key = noteKey(note.lane, note.t)
    if (clearedNotes.has(key)) continue
    const dist = Math.abs(note.t - lastSongMs)
    const inWindow = props.visual.earlyWindowMs === undefined ? dist <= hitWin
      : note.t - lastSongMs < props.visual.earlyWindowMs && lastSongMs - note.t <= hitWin
    if (inWindow && (!best || dist < Math.abs(best.t - lastSongMs))) best = note
  }
  if (best) clearedNotes.add(noteKey(best.lane, best.t))
})
watch(() => props.feedback, fb => {
  // 只有實際命中判定（非 MISS）且有明確軌道時才加強漣漪；沒按漏拍的 MISS 絕對不起漣漪
  if (fb && fb.kind !== 'miss' && typeof fb.lane === 'number' && fb.lane >= 0) {
    flash(fb.lane, fb.color, false)
  }
})

onMounted(() => {
  const canvas = canvasRef.value
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const tick = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const w = Math.max(1, canvas.clientWidth || 340)
    const h = Math.max(1, canvas.clientHeight || 168)
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const v = props.visual
    const lanes = Math.max(1, v.lanes)
    const lookahead = v.lookaheadMs ?? 1700
    const now = serverClock.now()
    // 永遠以主機下發的 offsetMs 為準（並依 timeScale 縮放，與 runtime.ts 一致），確保手機音符視覺與主機判定 100% 鎖相
    const userOffsetMs = (props.clock?.offsetMs ?? 0) / (props.clock?.timeScale || 1)
    const rawSongMs = props.clock ? rhythmPosition(props.clock, now) : now - v.originMs
    const songMs = Math.max(0, rawSongMs - userOffsetMs)
    lastSongMs = songMs
    const nearest = v.notes.reduce<(typeof v.notes)[number] | undefined>((best, note) =>
      !best || Math.abs(note.t - songMs) < Math.abs(best.t - songMs) ? note : best, undefined)
    canvas.dataset.beatAt = nearest ? String(nearest.t) : ''
    canvas.dataset.beatLane = nearest ? String(nearest.lane) : ''
    canvas.dataset.songMs = String(Math.round(songMs))
    const judgeY = h - 28
    const laneW = w / lanes

    // 背景深色高對比音遊軌道
    const backdrop = ctx.createLinearGradient(0, 0, 0, h)
    backdrop.addColorStop(0, '#101c34')
    backdrop.addColorStop(1, '#030b18')
    ctx.fillStyle = backdrop
    ctx.fillRect(0, 0, w, h)
    const step = Math.max(20, h / 8)
    ctx.fillStyle = '#7dd3fc14'
    for (let y = (songMs / lookahead * h) % step; y < h; y += step) ctx.fillRect(0, y, w, 1)

    // 底部發光判定帶（清楚標示可按下區間）
    const bandGrad = ctx.createLinearGradient(0, judgeY - 26, 0, judgeY + 26)
    bandGrad.addColorStop(0, 'rgba(250, 204, 21, 0)')
    bandGrad.addColorStop(0.5, 'rgba(250, 204, 21, 0.22)')
    bandGrad.addColorStop(1, 'rgba(250, 204, 21, 0)')
    ctx.fillStyle = bandGrad
    ctx.fillRect(0, judgeY - 26, w, 52)

    for (let i = 0; i < lanes; i++) {
      const lx = i * laneW
      const cx = lx + laneW / 2
      const col = v.laneLabels?.[i]?.color ?? DEFAULT_COLORS[i % DEFAULT_COLORS.length]
      const lbl = v.laneLabels?.[i]?.label ?? '♪'

      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.06)'
      ctx.fillRect(lx, 0, laneW, h)

      if (i > 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.12)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(lx, 0)
        ctx.lineTo(lx, h)
        ctx.stroke()
      }

      // 判定圈保持穩定，只有玩家真的按下才起漣漪，避免沒按時誤以為有按到
      ctx.save()
      ctx.strokeStyle = col
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(cx, judgeY, 17, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = 'rgba(255,255,255,0.65)'
      ctx.font = '900 14px system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(lbl, cx, judgeY)
      ctx.restore()
    }

    // 繪製最近一次判定的擴散光環特效
    // 發光判定線
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.moveTo(0, judgeY)
    ctx.lineTo(w, judgeY)
    ctx.stroke()

    // 繪製可視視窗內的音符（零延遲依 serverClock 精準落下；已敲掉的音符不再繼續滑過）
    const early = v.earlyWindowMs
    const late = early === undefined ? 180 : v.hitWindowMs ?? 240
    for (const note of v.notes) {
      if (clearedNotes.has(noteKey(note.lane, note.t))) continue
      const dt = note.t - songMs
      if (dt < -late || dt > lookahead) continue
      const progress = 1 - (early === undefined ? dt : Math.max(0, dt)) / lookahead
      const y = 12 + progress * (judgeY - 12)
      const cx = (note.lane + 0.5) * laneW
      const col = note.color ?? v.laneLabels?.[note.lane]?.color ?? DEFAULT_COLORS[note.lane % DEFAULT_COLORS.length]
      const lbl = note.label ?? v.laneLabels?.[note.lane]?.label ?? '♪'
      const near = early === undefined ? dt <= 0 && dt > -85 : dt < early
      const radius = near ? 19 : 15

      ctx.save()
      if (near) {
        ctx.shadowColor = '#fde047'
        ctx.shadowBlur = 14
      }
      ctx.fillStyle = col
      ctx.beginPath()
      ctx.arc(cx, y, radius, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = near ? '#fef08a' : '#ffffff'
      ctx.lineWidth = near ? 3 : 2
      ctx.stroke()

      ctx.fillStyle = '#ffffff'
      ctx.font = '900 14px system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(lbl, cx, y + 0.5)
      ctx.restore()
    }

    const frame = performance.now()
    bursts = bursts.filter(burst => frame - burst.at < 340)
    for (const burst of bursts) {
      const age = (frame - burst.at) / 340
      const targets = burst.lane >= 0 && burst.lane < lanes ? [burst.lane] : Array.from({ length: lanes }, (_, i) => i)
      for (const lane of targets) {
        const x = (lane + 0.5) * laneW
        ctx.save()
        ctx.globalAlpha = (1 - age) * 0.30
        ctx.fillStyle = burst.color
        ctx.fillRect(lane * laneW, judgeY - 38, laneW, 74)
        ctx.globalAlpha = 1 - age
        ctx.strokeStyle = burst.color
        ctx.shadowColor = burst.color
        ctx.shadowBlur = 14
        ctx.lineWidth = burst.isMiss ? 3 : 5
        ctx.beginPath()
        ctx.arc(x, judgeY, 20 + age * 31, 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()
      }
    }

    canvas.dataset.crossingBeat = v.notes.filter(n => !clearedNotes.has(noteKey(n.lane, n.t)) && n.t - songMs <= 0 && n.t - songMs > -85).map(n => n.lane).join(',')
    rafId = requestAnimationFrame(tick)
  }

  rafId = requestAnimationFrame(tick)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(rafId)
})
</script>

<template>
  <canvas
    ref="canvasRef"
    data-testid="phone-rhythm-canvas"
    class="min-h-[100px] w-full max-w-[380px] flex-1 rounded-2xl border-2 border-white/20 shadow-lg"
  />
</template>
