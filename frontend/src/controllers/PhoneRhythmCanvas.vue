<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { serverClock } from '@/sdk/clock'
import type { PhoneRhythmVisual } from '@/sdk/phone-visual'

const props = defineProps<{ visual: PhoneRhythmVisual }>()
const canvasRef = ref<HTMLCanvasElement | null>(null)
const DEFAULT_COLORS = ['#ff4d6d', '#3a86ff', '#2ec27e', '#ffd23f']

let rafId = 0

onMounted(() => {
  const canvas = canvasRef.value
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const tick = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const w = Math.max(240, canvas.clientWidth || 340)
    const h = Math.max(120, canvas.clientHeight || 168)
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const v = props.visual
    const lanes = Math.max(1, v.lanes)
    const lookahead = v.lookaheadMs ?? 1700
    const songMs = serverClock.now() - v.originMs
    const judgeY = h - 28
    const laneW = w / lanes

    // 背景深色高對比音遊軌道
    ctx.fillStyle = '#0f172a'
    ctx.fillRect(0, 0, w, h)

    // 軌道分隔與底部目標圈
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

      // 判定圈
      ctx.strokeStyle = col
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(cx, judgeY, 17, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = 'rgba(255,255,255,0.5)'
      ctx.font = '900 13px system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(lbl, cx, judgeY)
    }

    // 發光判定線
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.moveTo(0, judgeY)
    ctx.lineTo(w, judgeY)
    ctx.stroke()

    // 繪製可視視窗內的音符（零延遲依 serverClock 精準落下）
    for (const note of v.notes) {
      const dt = note.t - songMs
      if (dt < -180 || dt > lookahead) continue
      const progress = 1 - dt / lookahead
      const y = 12 + progress * (judgeY - 12)
      const cx = (note.lane + 0.5) * laneW
      const col = note.color ?? v.laneLabels?.[note.lane]?.color ?? DEFAULT_COLORS[note.lane % DEFAULT_COLORS.length]
      const lbl = note.label ?? v.laneLabels?.[note.lane]?.label ?? '♪'
      const near = Math.abs(dt) < 110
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
    class="min-h-[200px] w-full max-w-[380px] flex-1 rounded-2xl border-2 border-white/20 shadow-lg"
  />
</template>
