<script setup lang="ts">
// 開發者用動畫預覽：真實角色模型 + 已整合動畫、新舊並排、骨架、腳掌接觸點、1/4/8 人壓測。
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { loadCharacterModel, type AnimatedCharacterModel } from '@/sdk/three/character-model'
import { PLAYABLE_CHARACTER_MODELS } from '@/sdk/three/playable-character-models'
import { CLIPS, clipMeta } from '@/animations/catalog'
import { HumanoidAnimator } from '@/animations/core/animator'
import { REQUIRED_CLIPS } from '@/sdk/three/character-model'

const host = ref<HTMLDivElement>()
const characters = Object.keys(PLAYABLE_CHARACTER_MODELS).sort()
const s = reactive({
  character: characters.includes('vroid-cis-aisa') ? 'vroid-cis-aisa' : characters[0],
  clip: CLIPS[0]?.id ?? '', legacy: 'run', count: 1, compare: true, skeleton: false, grid: true, feet: true,
  rate: 1, moveSpeed: 0, mode: 'loop' as 'loop' | 'once', paused: false,
  /** compare against: legacy clips, or the same mocap without the skirt fix */
  compareMode: 'legacy' as 'legacy' | 'skirt',
})
const status = reactive({ fps: 0, state: '', reason: '', loading: false })
const meta = computed(() => clipMeta(s.clip))
const categories = computed(() => [...new Set(CLIPS.map(c => c.category))])

let renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, controls: OrbitControls, raf = 0
interface Actor { model: AnimatedCharacterModel; anim: HumanoidAnimator | null; legacy: boolean; helper?: THREE.SkeletonHelper; feet: THREE.Mesh[] }
const actors = shallowRef<Actor[]>([])
const grid = new THREE.GridHelper(40, 40, 0x64748b, 0x334155)
let generation = 0

async function rebuild() {
  const gen = ++generation
  status.loading = true; status.reason = ''
  for (const a of actors.value) { a.helper?.removeFromParent(); a.feet.forEach(m => m.removeFromParent()); a.anim?.dispose(); a.model.dispose() }
  actors.value = []
  const list: Actor[] = []
  const n = s.count
  for (let i = 0; i < n * (s.compare ? 2 : 1); i++) {
    const legacy = s.compare && i % 2 === 0
    const model = await loadCharacterModel(s.character).catch(() => null)
    if (gen !== generation) { model?.dispose(); return }
    if (!model) { status.reason = '此角色沒有可用 GLB'; break }
    const slot = s.compare ? Math.floor(i / 2) : i
    const col = slot % 4, row = Math.floor(slot / 4)
    model.root.position.set((col - (Math.min(n, 4) - 1) / 2) * 2.6 + (s.compare ? (legacy ? -0.9 : 0.9) * (n === 1 ? 1.4 : 0.55) : 0), 0, -row * 2.8)
    scene.add(model.root)
    const sceneRoot = model.mixer.getRoot() as THREE.Object3D
    const anim = legacy && s.compareMode === 'legacy' ? null : new HumanoidAnimator(model.mixer, s.character, sceneRoot)
    if (anim && !anim.usable) status.reason = anim.reason
    const feet: THREE.Mesh[] = []
    for (let k = 0; k < 2; k++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.05), new THREE.MeshBasicMaterial({ color: 0xf43f5e, depthTest: false })); m.renderOrder = 9; scene.add(m); feet.push(m) }
    const actor: Actor = { model, anim, legacy, feet }
    if (s.skeleton) { actor.helper = new THREE.SkeletonHelper(sceneRoot); scene.add(actor.helper) }
    list.push(actor)
  }
  actors.value = list
  status.loading = false
  applyClip()
}
function applyClip() {
  for (const a of actors.value) {
    if (a.anim) { a.anim.preload([s.clip]); a.anim.release(0) }
  }
}
const footNodes = (a: Actor) => {
  const r = a.anim?.entry.rig
  return r ? [r.map.leftFoot, r.map.rightFoot].map(n => n && a.anim!.sceneRoot.getObjectByName(n.name)) : []
}
let last = performance.now(), frames = 0, fpsT = 0
function loop() {
  raf = requestAnimationFrame(loop)
  const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now
  frames++; fpsT += dt; if (fpsT > 0.5) { status.fps = Math.round(frames / fpsT); frames = 0; fpsT = 0 }
  const step = s.paused ? 0 : dt
  for (const a of actors.value) {
    if (a.legacy && !a.anim) { a.model.update(s.legacy as any, s.rate, step) }
    else if (a.anim) {
      if (a.anim.currentId !== s.clip) a.anim.play(s.clip, { fade: 0.2, mode: s.mode === 'once' ? 'hold' : 'loop', timeScale: s.rate })
      const ts = s.moveSpeed > 0 ? a.anim.syncSpeed(s.moveSpeed, s.rate) : (a.anim.currentAction?.setEffectiveTimeScale(s.rate), s.rate)
      status.state = `${a.anim.currentId ?? '載入中'} ×${ts.toFixed(2)}`
      a.model.mixer.update(step)
      if (!a.legacy) a.anim.skirt?.apply()
    }
    const fn = footNodes(a); a.feet.forEach((m, i) => { const n = fn[i]; m.visible = s.feet && !!n; if (n) n.getWorldPosition(m.position) })
  }
  // grid scroll simulates ground speed so foot sliding is visible
  if (s.moveSpeed > 0) { grid.position.z = (grid.position.z - s.moveSpeed * step) % 1 }
  renderer.render(scene, camera)
}
function view(dir: 'front' | 'side' | 'back') {
  const d = 5.5 + (s.count > 1 ? 4 : 0)
  camera.position.set(dir === 'side' ? d : 0, 1.6, dir === 'front' ? d : dir === 'back' ? -d : 0.01)
  controls.target.set(0, 1.0, 0); controls.update()
}
onMounted(() => {
  renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.outputColorSpace = THREE.SRGBColorSpace
  host.value!.appendChild(renderer.domElement)
  scene = new THREE.Scene(); scene.background = new THREE.Color(0x0f172a)
  scene.add(new THREE.HemisphereLight(0xffffff, 0x334155, 2.2)); const sun = new THREE.DirectionalLight(0xffffff, 2); sun.position.set(3, 6, 4); scene.add(sun)
  scene.add(grid)
  camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200)
  controls = new OrbitControls(camera, renderer.domElement)
  const resize = () => { const w = host.value!.clientWidth, h = host.value!.clientHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix() }
  resize(); addEventListener('resize', resize)
  view('front'); void rebuild(); loop()
  ;(window as any).__animPreview = { state: s, status, actors, view, rebuild, ready: () => !status.loading && actors.value.every(a => (a.legacy && !a.anim) || a.anim?.currentId === s.clip) }
})
onBeforeUnmount(() => { cancelAnimationFrame(raf); generation++; for (const a of actors.value) { a.anim?.dispose(); a.model.dispose() } renderer?.dispose() })
watch(() => [s.character, s.count, s.compare, s.skeleton, s.compareMode], () => void rebuild())
watch(() => s.clip, applyClip)
watch(() => s.grid, v => { grid.visible = v })
</script>

<template>
  <div class="flex h-[100dvh] bg-slate-950 text-slate-100">
    <aside class="w-80 shrink-0 space-y-3 overflow-y-auto p-4 text-sm">
      <h1 class="text-lg font-black">動畫預覽（開發者）</h1>
      <label class="block">角色
        <select v-model="s.character" class="mt-1 w-full rounded bg-slate-800 p-1"><option v-for="c in characters" :key="c" :value="c">{{ c }}</option></select>
      </label>
      <label class="block">新版動畫
        <select v-model="s.clip" class="mt-1 w-full rounded bg-slate-800 p-1">
          <optgroup v-for="cat in categories" :key="cat" :label="cat">
            <option v-for="c in CLIPS.filter(x => x.category === cat)" :key="c.id" :value="c.id">{{ c.id }}｜{{ c.name }}</option>
          </optgroup>
        </select>
      </label>
      <label class="block">舊版對照
        <select v-model="s.legacy" class="mt-1 w-full rounded bg-slate-800 p-1"><option v-for="c in REQUIRED_CLIPS" :key="c" :value="c">{{ c }}</option></select>
      </label>
      <div class="flex flex-wrap gap-2">
        <label><input v-model="s.compare" type="checkbox"> 並排比較</label>
        <select v-model="s.compareMode" class="rounded bg-slate-800 px-1"><option value="legacy">左：舊版動作</option><option value="skirt">左：未修正裙子</option></select>
        <label><input v-model="s.skeleton" type="checkbox"> 骨架</label>
        <label><input v-model="s.grid" type="checkbox"> 網格</label>
        <label><input v-model="s.feet" type="checkbox"> 腳掌點</label>
        <label><input v-model="s.paused" type="checkbox"> 暫停</label>
      </div>
      <div class="flex gap-2"><button v-for="n in [1,4,8]" :key="n" class="rounded px-2 py-1" :class="s.count===n?'bg-sky-600':'bg-slate-800'" @click="s.count=n">{{ n }} 人</button></div>
      <div class="flex gap-2"><button class="rounded bg-slate-800 px-2 py-1" @click="view('front')">正面</button><button class="rounded bg-slate-800 px-2 py-1" @click="view('side')">側面</button><button class="rounded bg-slate-800 px-2 py-1" @click="view('back')">背面</button></div>
      <label class="block">播放速度 {{ s.rate.toFixed(2) }}<input v-model.number="s.rate" type="range" min="0.1" max="2.5" step="0.05" class="w-full"></label>
      <label class="block">移動速度（公尺/秒，0＝原地）{{ s.moveSpeed.toFixed(1) }}<input v-model.number="s.moveSpeed" type="range" min="0" max="9" step="0.1" class="w-full"></label>
      <div class="flex gap-2"><label><input v-model="s.mode" type="radio" value="loop"> 循環</label><label><input v-model="s.mode" type="radio" value="once"> 單次</label></div>
      <div class="rounded bg-slate-900 p-2 text-xs leading-5">
        <div>FPS：{{ status.fps }}</div>
        <div>狀態：{{ status.state }}</div>
        <div v-if="status.reason" class="text-amber-400">Fallback：{{ status.reason }}</div>
        <template v-if="meta">
          <div>時長 {{ meta.duration }} 秒・{{ meta.fps }} FPS・{{ meta.loop ? '循環' : '單次' }}・{{ meta.source.mocap ? '真人動捕' : '手工動畫' }}</div>
          <div>來源：{{ meta.source.author }}（{{ meta.source.take || meta.source.file }}）</div>
          <div>授權：<a :href="meta.source.licenseUrl" class="underline" target="_blank" rel="noopener">{{ meta.source.license }}</a></div>
        </template>
      </div>
    </aside>
    <div ref="host" class="relative flex-1" />
  </div>
</template>
