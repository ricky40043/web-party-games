<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoomStore } from '@/stores/room'
import { useSocketStore } from '@/stores/socket'
import { serverClock } from '@/sdk/clock'
import { LOBBY_PROP_META } from '@/sdk/three/lobby-venues'

const room = useRoomStore(), socket = useSocketStore()
const now = ref(serverClock.now())
const vector = ref({ x: 0, z: 0 })
const dragging = ref(false)
const pose = computed(() => room.lobby.poses[room.playerId])
const entering = computed(() => !!pose.value && pose.value.entryEnd > now.value)
const enabled = computed(() => room.status === 'lobby' && socket.isConnected &&
  !!pose.value && !entering.value && pose.value.hitUntil <= now.value)
const thumbStyle = computed(() => ({
  left: `${50 + vector.value.x * 29}%`,
  top: `${50 + vector.value.z * 29}%`,
}))

const feedback = ref('')
const hitAlert = ref(false)
let hitAlertTimer: ReturnType<typeof setTimeout> | undefined
let lastHitSeen = 0
let feedbackTimer: ReturnType<typeof setTimeout> | undefined
let replyTimer: ReturnType<typeof setTimeout> | undefined
const pending = ref(false)
watch(() => pose.value?.hitUntil, (until) => {
  if (!until || until <= serverClock.now() || until === lastHitSeen) return
  lastHitSeen = until
  hitAlert.value = true
  clearTimeout(hitAlertTimer)
  hitAlertTimer = setTimeout(() => { hitAlert.value = false }, 650)
  try { navigator.vibrate?.([80, 40, 110]) } catch { /* ignore unsupported */ }
  feedbackFor('💥 哎呀！你被攻擊了！', 1400)
})
function feedbackFor(message: string, duration = 2200) {
  clearTimeout(feedbackTimer)
  feedback.value = message
  feedbackTimer = setTimeout(() => { feedback.value = '' }, duration)
}
function settleHighfive(message: string) {
  clearTimeout(replyTimer)
  pending.value = false
  feedbackFor(message)
}
const highfiveMessages = {
  success: '擊掌成功！',
  out_of_range: '附近沒有隊友，拖動搖桿靠近再擊掌。',
  cooldown: '請稍等一下再擊掌。',
  busy: '隊友暫時無法擊掌，稍等一下。',
  unavailable: '現在還不能擊掌，等入場完成再試。',
} as const
watch(() => socket.lobbyHighfiveResult, result => {
  if (result) settleHighfive(highfiveMessages[result.outcome])
})
watch(() => pose.value?.actionUntil, time => {
  if (time && time > serverClock.now() && pose.value?.action === 'highfive') {
    settleHighfive(highfiveMessages.success)
  }
})
function highfive() {
  if (!enabled.value || pending.value) return
  if (!send('highfive')) return
  pending.value = true
  feedbackFor('擊掌確認中…', 2700)
  replyTimer = setTimeout(() => settleHighfive('還沒收到擊掌確認，請再試一次。'), 2300)
}

let timer: ReturnType<typeof setInterval> | undefined
let held: { pointer: number; target: HTMLElement } | undefined
const keys = new Set<string>()
const arrowKeys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']
function send(action: 'move' | 'skip' | 'wave' | 'highfive' | 'prop' | 'dance', data: Record<string, number> = {}) {
  return room.status === 'lobby' && socket.isConnected && socket.send('LOBBY_INPUT', { action, ...data })
}
function dance() {
  if (!enabled.value) return
  if (send('dance')) feedbackFor('💃 隨機切換舞步中！再按一次換下一個舞步', 1800)
}
const heldPropMeta = computed(() => {
  const k = pose.value?.heldProp
  return k ? (LOBBY_PROP_META[k] ?? { label: '武器', verb: '使用', emoji: '🎁', color: 0xffffff }) : null
})
const nearbyProp = computed(() => {
  const q = pose.value
  if (!q || q.heldProp) return null
  const list = room.lobby.props ?? []
  let best: { kind: string; dist: number } | null = null
  for (const p of list) {
    if (p.respawnAt && p.respawnAt > now.value) continue
    const d = Math.hypot(p.x - q.x, p.z - q.z)
    if (d < 2.6 && (!best || d < best.dist)) best = { kind: p.kind, dist: d }
  }
  return best ? (LOBBY_PROP_META[best.kind] ?? { label: '武器', verb: '使用', emoji: '🎁', color: 0xffffff }) : null
})
const heldAmmo = computed(() => pose.value?.heldAmmo ?? 0)
function useProp() {
  if (!enabled.value) return
  if (heldPropMeta.value) {
    if (send('prop')) {
      const rem = Math.max(0, heldAmmo.value - 1)
      feedbackFor(`${heldPropMeta.value.verb}${heldPropMeta.value.label}！${rem > 0 ? `（剩餘 ${rem} 次）` : ''}`, 1400)
    }
  } else if (nearbyProp.value) {
    if (send('prop')) feedbackFor(`撿起了${nearbyProp.value.label}！`, 1600)
  } else {
    feedbackFor('附近沒有武器道具，移動到發光武器旁再按！', 1800)
  }
}
function setVector(x: number, z: number) {
  const n = Math.hypot(x, z)
  const previous = vector.value
  vector.value = n < .14 ? { x: 0, z: 0 } : { x: x / Math.max(1, n), z: z / Math.max(1, n) }
  // Start and stop immediately. Otherwise sample the latest drag at the server's allowed rate.
  if ((!previous.x && !previous.z) !== (!vector.value.x && !vector.value.z)) send('move', vector.value)
}
function move(event: PointerEvent) {
  if (event.pointerId !== held?.pointer) return
  const rect = held.target.getBoundingClientRect()
  const radius = Math.min(rect.width, rect.height) * .29
  if (radius > 0) setVector((event.clientX - rect.left - rect.width / 2) / radius,
    (event.clientY - rect.top - rect.height / 2) / radius)
}
function down(event: PointerEvent) {
  if (!enabled.value || held || event.button !== 0) return
  event.preventDefault()
  const target = event.currentTarget as HTMLElement
  target.setPointerCapture(event.pointerId)
  keys.clear()
  held = { pointer: event.pointerId, target }
  dragging.value = true
  move(event)
}
function stop() {
  const pointer = held
  held = undefined
  dragging.value = false
  keys.clear()
  setVector(0, 0)
  if (pointer?.target.hasPointerCapture(pointer.pointer)) pointer.target.releasePointerCapture(pointer.pointer)
}
function up(event: PointerEvent) { if (event.pointerId === held?.pointer) stop() }
function visibility() { if (document.hidden) stop() }
function key(event: KeyboardEvent, down: boolean) {
  if (!arrowKeys.includes(event.key) || held || !enabled.value) return
  event.preventDefault()
  if (down) keys.add(event.key)
  else keys.delete(event.key)
  setVector(Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft')),
    Number(keys.has('ArrowDown')) - Number(keys.has('ArrowUp')))
}
watch(enabled, value => {
  if (!value) {
    stop()
    if (pending.value) settleHighfive('現在還不能擊掌，請稍後再試。')
  }
})
onMounted(() => {
  timer = setInterval(() => {
    now.value = serverClock.now()
    if (enabled.value && (vector.value.x || vector.value.z)) send('move', vector.value)
  }, 60)
  window.addEventListener('blur', stop)
  document.addEventListener('visibilitychange', visibility)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  clearTimeout(feedbackTimer)
  clearTimeout(replyTimer)
  clearTimeout(hitAlertTimer)
  stop()
  window.removeEventListener('blur', stop)
  document.removeEventListener('visibilitychange', visibility)
})
</script>

<template>
  <Teleport to="body">
    <div v-if="hitAlert" class="hit-vignette pointer-events-none fixed inset-0 z-50" aria-hidden="true" data-testid="lobby-hit-border" />
  </Teleport>
  <section class="card flex flex-col gap-3 p-3" :class="{ 'hit-shake': hitAlert }" data-testid="lobby-controls">
    <div v-if="entering" class="flex items-center justify-between gap-2 rounded-lg bg-black/35 px-3 py-1 text-sm" data-testid="lobby-entering">
      <span role="status">傳送門入場中…</span>
      <button type="button" class="btn-ghost min-h-11 px-3 py-1 text-sm" data-testid="lobby-skip" @click="send('skip')">跳過</button>
    </div>
    <div class="flex items-center justify-evenly gap-3">
      <div class="joystick" role="group" aria-label="拖動搖桿移動，也可用鍵盤方向鍵"
        data-testid="lobby-direction-pad" :aria-disabled="!enabled" :tabindex="enabled ? 0 : -1"
        :class="{ 'joystick-active': dragging }"
        @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up" @lostpointercapture="up"
        @keydown="key($event, true)" @keyup="key($event, false)" @blur="stop" @contextmenu.prevent>
        <span class="joystick-ring" aria-hidden="true" />
        <span class="joystick-thumb" data-testid="lobby-joystick-thumb" aria-hidden="true" :style="thumbStyle"/>
      </div>
      <div class="flex min-w-0 flex-col gap-2">
        <button type="button" class="btn-primary min-h-11 whitespace-nowrap px-4 py-2" data-testid="lobby-prop" :disabled="!enabled" @click="useProp">
          {{ heldPropMeta ? `${heldPropMeta.emoji} ${heldPropMeta.verb}${heldPropMeta.label}${heldAmmo > 1 ? ` (${heldAmmo})` : ''}` : nearbyProp ? `${nearbyProp.emoji} 撿${nearbyProp.label}` : '🎁 撿武器' }}
        </button>
        <div class="grid grid-cols-2 gap-1.5">
          <button type="button" class="btn-ghost min-h-11 whitespace-nowrap px-2.5 py-2 text-sm" data-testid="lobby-dance" :disabled="!enabled" @click="dance">💃 跳舞</button>
          <button type="button" class="btn-ghost min-h-11 whitespace-nowrap px-2.5 py-2 text-sm" data-testid="lobby-highfive" :disabled="!enabled || pending" @click="highfive">🙌 擊掌</button>
        </div>
        <button type="button" class="btn-ghost min-h-10 whitespace-nowrap px-4 py-1.5 text-sm" data-testid="lobby-wave" :disabled="!enabled" @click="send('wave')">👋 揮手</button>
      </div>
    </div>
    <p class="min-h-5 text-center text-xs" :class="feedback ? 'font-bold text-amber-200' : 'text-white/75'"
      role="status" aria-live="polite" data-testid="lobby-controller-feedback">{{ feedback || '拖動搖桿移動，放開就停。靠近隊友再擊掌。' }}</p>
  </section>
</template>

<style scoped>
.joystick {
  position: relative;
  width: clamp(136px, 42vw, 168px);
  aspect-ratio: 1;
  flex: none;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(103, 98, 156, .32), rgba(12, 9, 31, .75) 72%);
  border: 1px solid rgba(255, 255, 255, .35);
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}
.joystick-ring { position: absolute; inset: 16%; border: 1px dashed rgb(255 255 255 / .27); border-radius: 50%; pointer-events: none; }
.joystick-thumb {
  position: absolute;
  width: 39%;
  aspect-ratio: 1;
  border-radius: 50%;
  transform: translate(-50%, -50%);
  pointer-events: none;
  background: radial-gradient(circle at 36% 30%, #e9ddff, #a59bd6 62%, #71639c);
  border: 2px solid rgb(255 255 255 / .55);
  box-shadow: 0 5px 14px rgb(0 0 0 / .4);
  transition: left 110ms ease-out, top 110ms ease-out;
}
.joystick-active .joystick-thumb { transition: none; background: radial-gradient(circle at 36% 30%, #fff0a9, #ffc453 65%, #b26b16); }
.joystick[aria-disabled='true'] { opacity: .55; }
.joystick:focus-visible { outline: 2px solid #fbd25c; outline-offset: 3px; }
.hit-vignette {
  border: 6px solid rgba(239, 68, 68, 0.95);
  box-shadow: inset 0 0 44px 14px rgba(220, 38, 38, 0.85);
  animation: hit-flash 0.65s ease-out forwards;
}
.hit-shake {
  animation: hit-shake 0.36s cubic-bezier(.36, .07, .19, .97) both;
}
@keyframes hit-flash {
  0% { opacity: 1; }
  30% { opacity: 0.9; }
  100% { opacity: 0; }
}
@keyframes hit-shake {
  0%, 100% { transform: translate3d(0, 0, 0); }
  20% { transform: translate3d(-7px, 2px, 0); }
  40% { transform: translate3d(7px, -2px, 0); }
  60% { transform: translate3d(-5px, 2px, 0); }
  80% { transform: translate3d(4px, -1px, 0); }
}
@media (prefers-reduced-motion: reduce) { .joystick-thumb { transition: none; } .hit-shake { animation: none; } }
</style>
