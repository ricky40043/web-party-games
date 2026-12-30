<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import { capture, vibrate } from './motion'
import { directionFromDelta, SwipeRunner, type SwipeDir } from './swipeDirection'

const props = defineProps<{ config: ControllerConfig; state: ControllerState; sender: InputSender | null; disabled?: boolean }>()
const runner = new SwipeRunner(Math.max(330, props.config.swipeRepeatMs ?? 330))
const current = ref<SwipeDir | null>(null)
const enabled = computed(() => !props.disabled && !props.state.locked && !!props.sender)
const directions: { id: SwipeDir; arrow: string; label: string; position: string }[] = [
  { id: 'up', arrow: '↑', label: '上', position: 'col-start-2 row-start-1' },
  { id: 'left', arrow: '←', label: '左', position: 'col-start-1 row-start-2' },
  { id: 'right', arrow: '→', label: '右', position: 'col-start-3 row-start-2' },
  { id: 'down', arrow: '↓', label: '下', position: 'col-start-2 row-start-3' },
]
let pointer: number | null = null
let anchorX = 0
let anchorY = 0
let swiped = false
let timer: ReturnType<typeof setInterval> | undefined

function stop() {
  runner.stop()
  current.value = null
  pointer = null
  swiped = false
}
/** 玩家自己停下：告訴主畫面停下的時間，還在路上的舊移動就不會多走一步 */
function halt() {
  if (runner.direction && enabled.value) props.sender?.discrete('stop')
  stop()
}
function allowed(id: SwipeDir) {
  return enabled.value && !document.hidden && (!props.state.enabled || props.state.enabled.includes(id))
}
function send(dir: SwipeDir | null) {
  if (dir && allowed(dir)) props.sender?.discrete('press', { id: dir })
}
function tick() {
  if (runner.direction && !allowed(runner.direction)) { stop(); return }
  send(runner.tick(performance.now()))
}
function down(e: PointerEvent) {
  e.preventDefault()
  if (!enabled.value || pointer !== null || (e.pointerType === 'mouse' && e.button !== 0)) return
  pointer = e.pointerId
  anchorX = e.clientX
  anchorY = e.clientY
  swiped = false
  capture(e)
}
function move(e: PointerEvent) {
  if (e.pointerId !== pointer || !enabled.value) return
  e.preventDefault()
  const dir = directionFromDelta(e.clientX - anchorX, e.clientY - anchorY)
  if (!dir) return
  swiped = true
  anchorX = e.clientX
  anchorY = e.clientY
  if (!allowed(dir)) { stop(); return }
  if (current.value !== dir) {
    current.value = dir
    send(runner.choose(dir, performance.now()))
    vibrate(10)
  }
}
function up(e: PointerEvent) {
  if (e.pointerId !== pointer) return
  move(e)
  // 滑動放手保留方向，輕點（沒有越過滑動閾值）則停止。
  if (!swiped) halt()
  pointer = null
}
function cancel(e: PointerEvent) {
  if (e.pointerId === pointer) halt()
}
function visibility() { if (document.hidden) halt() }
// 開局第一則狀態會把 locked 從未設定變成 false，不是真的鎖定，不能取消玩家剛滑的方向
watch([() => Boolean(props.disabled), () => Boolean(props.state.locked), () => props.sender], stop, { flush: 'sync' })
onMounted(() => {
  timer = setInterval(tick, 25)
  document.addEventListener('visibilitychange', visibility)
  window.addEventListener('blur', halt)
  window.addEventListener('pagehide', halt)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  stop()
  document.removeEventListener('visibilitychange', visibility)
  window.removeEventListener('blur', halt)
  window.removeEventListener('pagehide', halt)
})
</script>

<template>
  <div class="flex h-full min-h-0 w-full flex-col gap-3 p-4">
    <p class="shrink-0 text-center text-sm font-bold text-white/80">滑一下持續跑動，再滑轉向</p>
    <div
      data-testid="maze-swipe-pad"
      :data-direction="current ?? 'stop'"
      :aria-disabled="!enabled"
      aria-label="四方向滑動控制區，輕點停止"
      class="pad-surface relative flex min-h-0 flex-1 touch-none select-none items-center justify-center overflow-hidden rounded-3xl border-2 border-white/30 bg-white/10"
      :class="{ 'opacity-40': !enabled }"
      @pointerdown="down"
      @pointermove="move"
      @pointerup="up"
      @pointercancel="cancel"
      @lostpointercapture="cancel"
      @contextmenu.prevent
    >
      <div class="pointer-events-none grid aspect-square w-[min(68vw,36vh)] grid-cols-3 grid-rows-3 gap-2" aria-hidden="true">
        <div
          v-for="dir in directions"
          :key="dir.id"
          :class="[dir.position, current === dir.id ? 'bg-emerald-400 text-emerald-950 shadow-lg' : 'bg-white/10 text-white/70']"
          class="flex flex-col items-center justify-center rounded-2xl"
        >
          <span class="text-4xl font-black leading-none">{{ dir.arrow }}</span>
          <span class="text-xs font-bold">{{ dir.label }}</span>
        </div>
        <div class="col-start-2 row-start-2 grid place-items-center rounded-full border-2 border-dashed border-white/40 text-center text-sm font-black">
          {{ current ? '移動中' : '滑動' }}
        </div>
      </div>
    </div>
    <button
      type="button"
      data-testid="maze-swipe-stop"
      :disabled="!enabled"
      class="pad-surface shrink-0 rounded-2xl border-2 border-white/30 bg-slate-700 py-4 text-xl font-black text-white disabled:opacity-40"
      @pointerdown.prevent="halt"
      @click="halt"
    >停止</button>
    <p class="shrink-0 text-center text-xs text-white/60">也可輕點滑動區停止，不需要一直按方向鍵</p>
  </div>
</template>
