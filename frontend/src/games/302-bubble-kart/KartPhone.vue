<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as THREE from 'three'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import { vibrate } from '@/controllers/motion'
import type { KartItemType, KartRenderSnapshot } from './logic'
import { getTrack3D } from './tracks'
import { KartWorld3D } from './scene3d'

const props = defineProps<{
  config: ControllerConfig
  state: ControllerState
  sender: InputSender | null
  disabled?: boolean
}>()

const ITEM_ICON: Record<KartItemType, string> = {
  water_fly: '🫧',
  water_bomb: '💧',
  banana: '🍌',
  nitro: '🚀',
  shield: '🛡️',
  magnet: '🧲',
}

const ITEM_NAME: Record<KartItemType, string> = {
  water_fly: '水蒼蠅',
  water_bomb: '大水球',
  banana: '香蕉皮',
  nitro: '氮氣',
  shield: '護盾',
  magnet: '磁鐵',
}

const hostEl = ref<HTMLElement | null>(null)
const leftHeld = ref(false)
const rightHeld = ref(false)
const driftHeld = ref(false)

const locked = computed(() => Boolean(props.disabled || props.state.locked))
const kartView = computed(
  () =>
    props.state.kartView as
      | { selfId: string; palette: { id: string; hex: string; roster?: import('@/sdk').RosterPlayer }[]; snap: KartRenderSnapshot }
      | undefined,
)
const myKart = computed(() => {
  const kv = kartView.value
  if (!kv?.snap) return null
  return kv.snap.karts.find((k) => k.id === kv.selfId) ?? null
})
const totalKarts = computed(() => kartView.value?.snap?.karts.length ?? 4)
const trackName = computed(() => {
  const id = kartView.value?.snap?.trackId
  return id ? getTrack3D(id).name : '泡泡卡丁車'
})

// Three.js 手機專屬 3D 追尾視角渲染器
let renderer: THREE.WebGLRenderer | null = null
let scene: THREE.Scene | null = null
let camera: THREE.PerspectiveCamera | null = null
let world: KartWorld3D | null = null
let builtTrackId = -1
let raf = 0
let lastFrame = 0

function initThreeIfNeeded() {
  if ((window as unknown as Record<string, unknown>).__WPG_SKIP_PHONE_3D) return
  const el = hostEl.value
  const kv = kartView.value
  if (!el || !kv?.snap) return

  if (!renderer) {
    try {
      renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })
      renderer.setPixelRatio(1)
      renderer.domElement.style.width = '100%'
      renderer.domElement.style.height = '100%'
      renderer.domElement.style.display = 'block'
      el.appendChild(renderer.domElement)
    } catch {
      return
    }
    scene = new THREE.Scene()
    camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.5, 900)
    const hemi = new THREE.HemisphereLight(0xffffff, 0x334155, 0.95)
    scene.add(hemi)
    const sun = new THREE.DirectionalLight(0xffffff, 1.0)
    sun.position.set(120, 180, 90)
    scene.add(sun)
  }

  if (builtTrackId !== kv.snap.trackId && scene) {
    world?.dispose()
    const track = getTrack3D(kv.snap.trackId)
    scene.background = new THREE.Color(track.skyBottom)
    scene.fog = new THREE.Fog(track.fogColor, 110, 480)
    world = new KartWorld3D(scene, track, kv.palette, false, kv.selfId)
    builtTrackId = track.id
  }
}

let lastW = 0
let lastH = 0
function resizeRenderer() {
  const el = hostEl.value
  if (!el || !renderer || !camera) return
  const w = Math.max(1, el.clientWidth)
  const h = Math.max(1, el.clientHeight)
  if (w === lastW && h === lastH) return
  lastW = w
  lastH = h
  renderer.setSize(w, h, false)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
}

function loop(ts: number) {
  raf = requestAnimationFrame(loop)
  // 手機端 3D 追尾視角以 ~30 FPS 渲染（既省電流暢又不佔滿多開 GPU 資源）
  if (lastFrame && ts - lastFrame < 30) return
  const dt = lastFrame ? Math.min(0.05, (ts - lastFrame) / 1000) : 1 / 30
  lastFrame = ts

  initThreeIfNeeded()
  const kv = kartView.value
  if (!renderer || !scene || !camera || !world || !kv?.snap) return

  resizeRenderer()
  world.syncSnapshot(kv.snap, dt, ts / 1000)
  const me = kv.snap.karts.find((k) => k.id === kv.selfId)
  if (me) {
    world.updateChaseCamera(camera, me.id, dt, me.boostLv ?? 0, ts / 1000, 11.2, 5.0)
  }
  renderer.render(scene, camera)
}

function emitSteer() {
  const x = (rightHeld.value ? 1 : 0) - (leftHeld.value ? 1 : 0)
  props.sender?.continuous('axis', { x, y: 0 })
}

function setLeft(on: boolean, e?: PointerEvent) {
  e?.preventDefault()
  if (on && locked.value) return
  if (leftHeld.value === on) return
  leftHeld.value = on
  if (on) vibrate(8)
  emitSteer()
}

function setRight(on: boolean, e?: PointerEvent) {
  e?.preventDefault()
  if (on && locked.value) return
  if (rightHeld.value === on) return
  rightHeld.value = on
  if (on) vibrate(8)
  emitSteer()
}

function setDrift(on: boolean, e?: PointerEvent) {
  e?.preventDefault()
  if (on && locked.value) return
  if (driftHeld.value === on) return
  driftHeld.value = on
  props.sender?.discrete('drift', { held: on })
  if (on) vibrate(12)
}

function useItem(e: PointerEvent) {
  e.preventDefault()
  if (locked.value) return
  props.sender?.discrete('press', { id: 'item' }, e.timeStamp)
  vibrate(14)
}

function useNitro(e: PointerEvent) {
  e.preventDefault()
  if (locked.value) return
  props.sender?.discrete('press', { id: 'nitro' }, e.timeStamp)
  vibrate(18)
}

watch(locked, (isLocked) => {
  if (isLocked) {
    leftHeld.value = false
    rightHeld.value = false
    driftHeld.value = false
    emitSteer()
  }
})

onMounted(() => {
  raf = requestAnimationFrame(loop)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  props.sender?.continuous('axis', { x: 0, y: 0 })
  world?.dispose()
  renderer?.dispose()
  renderer?.domElement.remove()
  renderer = null
  world = null
})
</script>

<template>
  <div class="kart-phone">
    <!-- 3D 追尾視角全螢幕背景（每個人的手機都看到自己的 3D 車子！） -->
    <div ref="hostEl" data-testid="kart-phone-3d" class="viewport-3d" />

    <!-- 頂部賽車 HUD -->
    <div class="hud-top">
      <div class="rank-pill">
        <span class="rank-num">#{{ myKart?.rank ?? 1 }}<small>/{{ totalKarts }}</small></span>
        <span class="lap-txt">{{ trackName }} · 第 {{ myKart?.lap ?? 1 }}/{{ kartView?.snap?.lapCount ?? 2 }} 圈</span>
      </div>
      <div class="speed-pill">
        <b>{{ myKart?.spd ?? 0 }}</b>
        <small>km/h</small>
      </div>
    </div>

    <!-- 中央受困 / 狀態提示 -->
    <div v-if="myKart?.bubble" class="status-alert">🫧 被水泡困住了！</div>
    <div v-else-if="myKart?.fin" class="status-alert finish">🏁 第 {{ myKart.rank }} 名完賽！</div>

    <!-- 氮氣集氣條 -->
    <div class="nitro-bar-wrap">
      <div class="nitro-stocks">
        <span v-for="n in 2" :key="n" class="stock-dot" :class="{ filled: (myKart?.stock ?? 0) >= n }">🚀</span>
      </div>
      <div class="nitro-track">
        <div class="nitro-fill" :style="{ width: (myKart?.gauge ?? 0) + '%' }" />
      </div>
    </div>

    <!-- 底部雙手觸控區：左手轉向、右手甩尾／氮氣／道具 -->
    <div class="controls">
      <div class="steer-group">
        <button
          data-testid="btn-left"
          class="ctrl-btn steer"
          :class="{ active: leftHeld }"
          @pointerdown="setLeft(true, $event)"
          @pointerup="setLeft(false, $event)"
          @pointercancel="setLeft(false, $event)"
          @pointerleave="setLeft(false, $event)"
          @contextmenu.prevent
        >
          ⬅️
        </button>
        <button
          data-testid="btn-right"
          class="ctrl-btn steer"
          :class="{ active: rightHeld }"
          @pointerdown="setRight(true, $event)"
          @pointerup="setRight(false, $event)"
          @pointercancel="setRight(false, $event)"
          @pointerleave="setRight(false, $event)"
          @contextmenu.prevent
        >
          ➡️
        </button>
      </div>

      <div class="action-group">
        <button
          data-testid="btn-item"
          class="ctrl-btn item"
          :class="{ ready: Boolean(myKart?.item) }"
          @pointerdown="useItem"
          @contextmenu.prevent
        >
          <span class="big">{{ myKart?.item ? ITEM_ICON[myKart.item] : '🎁' }}</span>
          <span class="lbl">{{ myKart?.item ? ITEM_NAME[myKart.item] : '道具' }}</span>
        </button>
        <button
          data-testid="btn-nitro"
          class="ctrl-btn nitro"
          :class="{ ready: (myKart?.stock ?? 0) > 0 }"
          @pointerdown="useNitro"
          @contextmenu.prevent
        >
          <span class="big">🚀</span>
          <span class="lbl">氮氣{{ (myKart?.stock ?? 0) > 0 ? `×${myKart?.stock}` : '' }}</span>
        </button>
        <button
          data-testid="btn-drift"
          class="ctrl-btn drift"
          :class="{ active: driftHeld }"
          @pointerdown="setDrift(true, $event)"
          @pointerup="setDrift(false, $event)"
          @pointercancel="setDrift(false, $event)"
          @pointerleave="setDrift(false, $event)"
          @contextmenu.prevent
        >
          <span class="big">💨</span>
          <span class="lbl">甩尾</span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.kart-phone {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #0f172a;
  user-select: none;
  touch-action: none;
}
.viewport-3d {
  position: absolute;
  inset: 0;
}
.hud-top {
  position: absolute;
  top: 10px;
  left: 10px;
  right: 10px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  pointer-events: none;
  z-index: 5;
}
.rank-pill,
.speed-pill {
  background: rgba(15, 23, 42, 0.78);
  border: 2px solid rgba(56, 189, 248, 0.65);
  border-radius: 14px;
  padding: 5px 12px;
  color: #fff;
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.rank-num {
  font-size: 22px;
  font-weight: 900;
  color: #fde047;
}
.rank-num small {
  font-size: 13px;
  color: #cbd5e1;
}
.lap-txt {
  font-size: 13px;
  font-weight: 700;
  color: #e2e8f0;
}
.speed-pill b {
  font-size: 22px;
  font-weight: 900;
  color: #38bdf8;
}
.speed-pill small {
  font-size: 11px;
  color: #94a3b8;
}
.status-alert {
  position: absolute;
  top: 54px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(2, 132, 199, 0.9);
  border: 2px solid #bae6fd;
  border-radius: 999px;
  padding: 4px 16px;
  font-size: 15px;
  font-weight: 900;
  color: #fff;
  pointer-events: none;
  z-index: 6;
}
.status-alert.finish {
  background: rgba(22, 163, 74, 0.92);
  border-color: #fde047;
}
.nitro-bar-wrap {
  position: absolute;
  bottom: 118px;
  left: 50%;
  transform: translateX(-50%);
  width: min(62%, 280px);
  display: flex;
  align-items: center;
  gap: 6px;
  pointer-events: none;
  z-index: 5;
}
.nitro-stocks {
  display: flex;
  gap: 3px;
}
.stock-dot {
  font-size: 15px;
  opacity: 0.25;
}
.stock-dot.filled {
  opacity: 1;
  filter: drop-shadow(0 0 6px #38bdf8);
}
.nitro-track {
  flex: 1;
  height: 11px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.8);
  border: 1.5px solid rgba(255, 255, 255, 0.4);
  overflow: hidden;
}
.nitro-fill {
  height: 100%;
  background: linear-gradient(90deg, #f59e0b, #38bdf8);
  transition: width 60ms linear;
}
.controls {
  position: absolute;
  bottom: 12px;
  left: 12px;
  right: 12px;
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  z-index: 10;
}
.steer-group,
.action-group {
  display: flex;
  gap: 6px;
  align-items: flex-end;
}
.ctrl-btn {
  border-radius: 22px;
  border: 3px solid rgba(255, 255, 255, 0.72);
  color: #fff;
  font-weight: 900;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.42);
  backdrop-filter: blur(4px);
}
.ctrl-btn.steer {
  width: min(17.5vw, 78px);
  height: min(17.5vw, 78px);
  font-size: 32px;
  background: rgba(30, 41, 59, 0.72);
}
.ctrl-btn.steer.active {
  background: rgba(56, 189, 248, 0.88);
  transform: scale(0.93);
}
.ctrl-btn.drift {
  width: min(17.5vw, 78px);
  height: min(17.5vw, 78px);
  background: rgba(249, 115, 22, 0.78);
}
.ctrl-btn.drift.active {
  background: rgba(251, 146, 60, 0.98);
  transform: scale(0.93);
}
.ctrl-btn.nitro {
  width: min(15vw, 68px);
  height: min(15vw, 68px);
  background: rgba(30, 58, 138, 0.65);
  opacity: 0.55;
}
.ctrl-btn.nitro.ready {
  background: rgba(14, 165, 233, 0.92);
  border-color: #fde047;
  opacity: 1;
}
.ctrl-btn.item {
  width: min(15vw, 68px);
  height: min(15vw, 68px);
  background: rgba(88, 28, 135, 0.65);
  opacity: 0.6;
}
.ctrl-btn.item.ready {
  background: rgba(168, 85, 247, 0.92);
  border-color: #fde047;
  opacity: 1;
}
.ctrl-btn .big {
  font-size: 24px;
  line-height: 1;
}
.ctrl-btn .lbl {
  font-size: 11px;
  margin-top: 2px;
}
</style>
