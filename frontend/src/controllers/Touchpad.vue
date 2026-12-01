<script setup lang="ts">
import { computed, ref } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import { vibrate } from './motion'

const props = defineProps<{ config: ControllerConfig; state: ControllerState; sender: InputSender | null; disabled?: boolean }>()
const mode = computed(() => props.config.mode ?? 'free')
const rows = computed(() => (props.state.rows as number) ?? props.config.rows ?? 3)
const cols = computed(() => (props.state.cols as number) ?? props.config.cols ?? 3)
const pad = ref<HTMLElement | null>(null)
const blocked = computed(() => props.disabled || Boolean(props.state.locked))

// ── crank：繞圈累積角度（送累計值，連續輸入合併掉中間值也不會漏轉） ──
let lastAngle: number | null = null
const total = ref(0)
const handle = ref(0)

function angleOf(e: PointerEvent) {
  const r = pad.value!.getBoundingClientRect()
  return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2))
}

function crankMove(e: PointerEvent) {
  if (blocked.value || !(e.buttons || e.pointerType === 'touch')) return
  const a = angleOf(e)
  handle.value = a
  if (lastAngle !== null) {
    let d = a - lastAngle
    if (d > Math.PI) d -= 2 * Math.PI
    if (d < -Math.PI) d += 2 * Math.PI
    // 只算順時針，避免來回抖動刷分
    if (d > 0 && d < 1.2) total.value += d
  }
  lastAngle = a
  props.sender?.continuous('drag', { angle: Math.round(total.value * 1000) / 1000 })
}

function crankDown(e: PointerEvent) {
  e.preventDefault()
  ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  lastAngle = angleOf(e)
}

function crankUp() {
  lastAngle = null
  props.sender?.flush(true)
}

// ── grid ──
function tapCell(e: PointerEvent, row: number, col: number) {
  e.preventDefault()
  if (blocked.value) return
  props.sender?.discrete('tap', { cell: row * cols.value + col, row, col })
  vibrate(10)
}

// ── free ──
function rel(e: PointerEvent) {
  const r = pad.value!.getBoundingClientRect()
  return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }
}
function freeDown(e: PointerEvent) {
  e.preventDefault()
  if (blocked.value) return
  ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  const p = rel(e)
  props.sender?.discrete('tap', p)
  props.sender?.continuous('drag', { ...p, down: 1 })
}
function freeMove(e: PointerEvent) {
  if (blocked.value || !(e.buttons || e.pointerType === 'touch')) return
  props.sender?.continuous('drag', { ...rel(e), down: 1 })
}
function freeUp(e: PointerEvent) {
  props.sender?.continuous('drag', { ...rel(e), down: 0 })
  props.sender?.flush(true)
}
const label = (r: number, c: number) => `${String.fromCharCode(65 + r)}${c + 1}`
</script>

<template>
  <div class="pad-surface flex h-full w-full items-center justify-center p-4">
    <div
      v-if="mode === 'crank'"
      ref="pad"
      data-testid="crank"
      class="pad-surface relative aspect-square w-[min(86vw,58vh)] rounded-full border-[6px] border-white/50 bg-white/10"
      @pointerdown="crankDown"
      @pointermove="crankMove"
      @pointerup="crankUp"
      @pointercancel="crankUp"
    >
      <div class="pointer-events-none absolute inset-[30%] rounded-full bg-white/10" />
      <div
        class="pointer-events-none absolute left-1/2 top-1/2 h-16 w-16 rounded-full border-4 border-white bg-party-400"
        :style="{ transform: `translate(-50%,-50%) translate(${Math.cos(handle) * 38}vmin, ${Math.sin(handle) * 38}vmin)` }"
      />
      <p class="pointer-events-none absolute inset-x-0 bottom-[42%] text-center text-lg font-bold text-white/70">順時針畫圓 ↻</p>
    </div>

    <div
      v-else-if="mode === 'grid'"
      ref="pad"
      class="pad-surface grid h-full w-full gap-2"
      :style="{ gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0,1fr))` }"
    >
      <template v-for="r in rows" :key="r">
        <button
          v-for="c in cols"
          :key="`${r}-${c}`"
          :data-testid="`cell-${(r - 1) * cols + (c - 1)}`"
          class="pad-surface rounded-xl border-2 border-white/50 bg-white/15 text-xl font-black active:bg-party-400 active:text-black"
          :class="blocked ? 'opacity-40' : ''"
          @pointerdown="tapCell($event, r - 1, c - 1)"
        >
          {{ label(r - 1, c - 1) }}
        </button>
      </template>
    </div>

    <div
      v-else
      ref="pad"
      data-testid="freepad"
      class="pad-surface h-full w-full rounded-3xl border-4 border-white/40 bg-white/10"
      @pointerdown="freeDown"
      @pointermove="freeMove"
      @pointerup="freeUp"
      @pointercancel="freeUp"
    />
  </div>
</template>
