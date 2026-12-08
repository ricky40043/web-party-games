<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { serverClock } from '@/sdk/clock'
import type { InputSender } from '@/sdk/input'
import type { PhoneMoleEvent, PhoneMoleVisual } from '@/sdk/phone-visual'
import { vibrate } from './motion'

const props = defineProps<{
  visual: PhoneMoleVisual
  sender?: InputSender | null
  disabled?: boolean
  locked?: boolean
}>()

interface CellState {
  event: PhoneMoleEvent | null
  ratio: number
}

const cells = ref<CellState[]>([])
const localWhacked = ref(new Set<number>())
const flashIdx = ref(-1)
let rafId = 0

function whack(e: PointerEvent, idx: number) {
  e.preventDefault()
  if (props.disabled || props.locked || !props.sender) return
  props.sender.discrete('press', { id: String(idx) })
  flashIdx.value = idx
  const ev = cells.value[idx]?.event
  if (ev) {
    // 手機本機即時隱藏被打中的地鼠，達到零延遲打擊手感
    localWhacked.value.add(ev.id)
    vibrate(ev.danger ? 25 : 10)
  } else {
    vibrate(6)
  }
  setTimeout(() => {
    if (flashIdx.value === idx) flashIdx.value = -1
  }, 110)
}

onMounted(() => {
  const tick = () => {
    const v = props.visual
    const total = v.rows * v.cols
    const elapsed = serverClock.now() - v.originMs
    const hitSet = new Set(v.hitIds ?? [])
    const next: CellState[] = Array.from({ length: total }, () => ({ event: null, ratio: 0 }))

    for (const ev of v.events) {
      if (hitSet.has(ev.id) || localWhacked.value.has(ev.id)) continue
      if (elapsed >= ev.appearMs && elapsed < ev.hideMs && ev.hole >= 0 && ev.hole < total) {
        const dur = Math.max(1, ev.hideMs - ev.appearMs)
        next[ev.hole] = { event: ev, ratio: Math.max(0, 1 - (elapsed - ev.appearMs) / dur) }
      }
    }
    cells.value = next
    rafId = requestAnimationFrame(tick)
  }

  rafId = requestAnimationFrame(tick)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(rafId)
})
</script>

<template>
  <div class="pad-surface flex h-full w-full items-center justify-center p-4">
    <div
      data-testid="phone-mole-grid"
      class="grid aspect-square w-full max-w-[380px] gap-3 rounded-3xl border-[3px] border-emerald-400/45 bg-gradient-to-b from-emerald-900/75 to-emerald-950/90 p-3 shadow-2xl"
      :style="{ gridTemplateColumns: `repeat(${visual.cols}, minmax(0, 1fr))` }"
    >
      <button
        v-for="(cell, idx) in cells"
        :key="idx"
        :data-testid="`btn-${idx}`"
        class="pad-surface relative flex aspect-square flex-col items-center justify-center overflow-hidden rounded-2xl border-[3px] transition-transform duration-75 active:scale-95"
        :class="
          cell.event
            ? cell.event.danger
              ? 'border-red-400 bg-gradient-to-b from-red-500/45 to-red-950/80 shadow-[0_6px_0_rgba(127,29,29,0.75),0_0_18px_rgba(248,113,113,0.65)]'
              : 'border-amber-300 bg-gradient-to-b from-amber-400/40 to-amber-900/75 shadow-[0_6px_0_rgba(120,53,15,0.75),0_0_18px_rgba(251,191,36,0.55)]'
            : 'border-amber-900/60 bg-gradient-to-b from-[#4a321e] to-[#26180d] shadow-[inset_0_8px_14px_rgba(0,0,0,0.65)]'
        "
        :style="{ transform: flashIdx === idx ? 'scale(0.92)' : '' }"
        @pointerdown="whack($event, idx)"
        @contextmenu.prevent
      >
        <span class="pointer-events-none absolute left-2 top-1 text-xs font-black text-white/35">{{ idx + 1 }}</span>
        <!-- 洞口陰影 -->
        <div
          v-if="!cell.event"
          class="h-1/2 w-3/4 rounded-full bg-black/55 shadow-inner"
        />
        <!-- 冒出的地鼠 / 金地鼠 / 炸彈 -->
        <span
          v-else
          class="animate-pop-in text-5xl leading-none drop-shadow-[0_4px_6px_rgba(0,0,0,0.5)]"
        >
          {{ cell.event.icon }}
        </span>
        <!-- 剩餘停留時間條 -->
        <div
          v-if="cell.event"
          class="absolute inset-x-2 bottom-2 h-1.5 overflow-hidden rounded-full bg-black/45"
        >
          <div
            class="h-full rounded-full"
            :style="{ width: `${Math.round(cell.ratio * 100)}%`, background: cell.event.color }"
          />
        </div>
      </button>
    </div>
  </div>
</template>
