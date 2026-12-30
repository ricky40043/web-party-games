<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import { capture, vibrate } from './motion'
import VisualCell from './VisualCell.vue'
import FreePadVisual from './FreePadVisual.vue'
import { usePhoneArtwork } from './phoneArtwork'
import type { Point } from '@/sdk/phone-visual'

const props = defineProps<{ config: ControllerConfig; state: ControllerState; sender: InputSender | null; disabled?: boolean }>()
const mode = computed(() => props.config.mode ?? 'free')
const rows = computed(() => (props.state.rows as number) ?? props.config.rows ?? 3)
const cols = computed(() => (props.state.cols as number) ?? props.config.cols ?? 3)
const pad = ref<HTMLElement | null>(null)
const blocked = computed(() => props.disabled || Boolean(props.state.locked))
const visual = computed(() => props.state.phoneVisual)
const gridVisual = computed(() => visual.value?.kind === 'grid' && visual.value.rows === rows.value && visual.value.cols === cols.value ? visual.value : null)
const artImage = usePhoneArtwork(computed(() => gridVisual.value?.art))
const stroke = ref<Point[]>([])
let drawing = false
watch(() => visual.value?.kind === 'draw' ? visual.value.round : -1, () => { stroke.value = []; drawing = false })
watch(blocked, b => { if (b) drawing = false })

// ── crank：繞圈累積角度（送累計值，連續輸入合併掉中間值也不會漏轉） ──
let lastAngle: number | null = null
const total = ref(0)
const handle = ref(0)

// 手指還按著時回合結束，面板已經移除但 move／up／cancel 仍可能進來：量不到面板就整個忽略
function angleOf(e: PointerEvent) {
  if (!pad.value) return null
  const r = pad.value.getBoundingClientRect()
  return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2))
}

function crankMove(e: PointerEvent) {
  if (blocked.value || !(e.buttons || e.pointerType === 'touch')) return
  const a = angleOf(e)
  if (a === null) return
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
  capture(e)
  lastAngle = angleOf(e)
}

function crankUp() {
  lastAngle = null
  if (!pad.value) return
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
/** 星空要照原比例畫（置中、不拉伸），觸控座標也換算到畫出來的那一塊 */
function fieldRect() {
  if (!pad.value) return null
  const r = pad.value.getBoundingClientRect()
  const v = visual.value
  if (v?.kind !== 'stars' || !v.aspect) return r
  const a = v.aspect
  const w = Math.min(r.width, r.height * a), h = w / a
  return { left: r.left + (r.width - w) / 2, top: r.top + (r.height - h) / 2, width: w, height: h }
}
function rel(e: PointerEvent) {
  const r = fieldRect()
  return r && { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }
}
function freeDown(e: PointerEvent) {
  e.preventDefault()
  if (blocked.value) return
  const p = rel(e)
  if (!p) return
  capture(e)
  drawing = true
  if (visual.value?.kind === 'draw') stroke.value = [p]
  props.sender?.discrete('tap', p)
  props.sender?.continuous('drag', { ...p, down: 1 })
}
function freeMove(e: PointerEvent) {
  if (blocked.value || !(e.buttons || e.pointerType === 'touch')) return
  const p = rel(e)
  if (!p) return
  if (drawing && visual.value?.kind === 'draw' && stroke.value.length < 512) stroke.value.push(p)
  props.sender?.continuous('drag', { ...p, down: 1 })
}
function freeUp(e: PointerEvent) {
  drawing = false
  const p = rel(e)
  if (!p) return
  props.sender?.continuous('drag', { ...p, down: 0 })
  props.sender?.flush(true)
}
const label = (r: number, c: number) => `${String.fromCharCode(65 + r)}${c + 1}`
</script>

<template>
  <div class="pad-surface flex h-full min-h-0 w-full items-center justify-center p-4" :class="visual ? 'flex-col gap-2' : ''">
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
      class="flex h-full min-h-0 w-full flex-col items-center justify-center gap-2"
    >
      <p v-if="gridVisual?.title" class="shrink-0 text-center text-xs font-bold">{{gridVisual.title}}</p>
      <img v-if="artImage" :src="artImage" class="h-[min(12vh,85px)] w-auto shrink-0 rounded-md" alt="完整圖案參考" />
      <div v-if="gridVisual?.comparison" class="grid w-full max-w-[380px] shrink-0 gap-1" :style="{gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))`}">
        <div v-for="(cell,i) in gridVisual.comparison" :key="i" class="aspect-square rounded-md bg-white/10"><VisualCell :cell="cell" :rows="rows" :cols="cols"/></div>
      </div>
      <div
      ref="pad"
      data-testid="phone-visual-grid"
      class="pad-surface grid min-h-0 flex-1 w-full"
      :data-visual="gridVisual ? 'true' : 'false'"
      :class="artImage ? 'gap-1 max-w-[min(88vw,44vh)] max-h-[min(88vw,44vh)]' : gridVisual?.comparison ? 'gap-1 max-w-[380px]' : 'gap-2'"
      :style="{ gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0,1fr))` }"
    >
      <template v-for="r in rows" :key="r">
        <button
          v-for="c in cols"
          :key="`${r}-${c}`"
          :data-testid="`cell-${(r - 1) * cols + (c - 1)}`"
          class="pad-surface relative min-h-0 min-w-0 overflow-hidden rounded-xl border-2 border-white/50 bg-white/15 text-xl font-black active:bg-party-400 active:text-black"
          :aria-disabled="blocked"
          :class="blocked && !gridVisual ? 'opacity-40' : ''"
          @pointerdown="tapCell($event, r - 1, c - 1)"
        >
          <VisualCell v-if="gridVisual && gridVisual.cells[(r-1)*cols+c-1]" :cell="gridVisual.cells[(r-1)*cols+c-1]" :rows="rows" :cols="cols" :image="artImage" />
          <template v-else>{{ label(r - 1, c - 1) }}</template>
        </button>
      </template>
      </div>
    </div>

    <template v-else>
      <div v-if="visual?.kind==='draw'||visual?.kind==='stars'" class="flex shrink-0 items-center gap-2 text-sm font-bold">
        <span>{{visual.title}} 範例</span>
        <svg viewBox="-5 -5 110 110" class="h-[min(14vh,96px)] w-auto rounded-lg bg-slate-800 p-1">
          <polyline v-if="visual.kind==='draw'" :points="(visual.closed?[...visual.points,visual.points[0]]:visual.points).map(p=>p.x*100+','+p.y*100).join(' ')" fill="none" stroke="#fde047" stroke-width="3"/>
          <template v-else><polyline :points="visual.target.map(p=>p.x*100+','+p.y*100).join(' ')" fill="none" stroke="#fde047" stroke-width="2.5"/><g v-for="(p,i) in visual.target" :key="i"><circle :cx="p.x*100" :cy="p.y*100" r="4" :fill="i===0?'#4ade80':'#fde047'"/><text :x="p.x*100+4" :y="p.y*100-4" fill="white" font-size="10">{{i+1}}</text></g></template>
        </svg>
      </div>
      <div
      ref="pad"
      data-testid="freepad"
      class="pad-surface relative min-h-0 w-full overflow-hidden rounded-3xl border-4 border-white/40 bg-white/10"
      :class="visual?.kind==='stars' ? 'flex-1 bg-slate-950' : visual?.kind==='cookie' || visual?.kind==='scratch' || visual?.kind==='draw' ? 'aspect-square max-h-full max-w-[min(88vw,48vh)]' : 'h-full'"
      @pointerdown="freeDown"
      @pointermove="freeMove"
      @pointerup="freeUp"
      @pointercancel="freeUp"
    >
      <FreePadVisual v-if="visual" :visual="visual" :stroke="stroke" />
      </div>
    </template>
  </div>
</template>
