<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { activeMotionGame, setActiveMotionGame } from '@/animations/actions'
import * as THREE from 'three'
import { PartyCharacter } from '@/sdk/three/characters'
import { ParticleSystem } from '@/sdk/three/particles'
import { consumeInterval, createAwardTimeline, type AwardTimeline } from '@/sdk/three/award-timeline'
import { hostQuality, QUALITY_PROFILES } from '@/sdk/three/quality'
import {
  computeAdaptiveFrameIntervalMs,
  detectSoftwareRenderer,
  isSoftwareRenderer,
  resolveAwardStageSettings,
  SOFTWARE_LOBBY_FRAME_INTERVAL_MS,
} from '@/sdk/three/lobby-frame-pacing'
import { colorHex, characterEmoji } from '@/players'
import type { PlayerView } from '@/stores/room'
import {
  buildEnvelopePoints,
  fitAwardCamera,
  GRAND_AWARD_SAFE_NDC,
  layoutAwardPlacements,
  type AwardCameraFraming,
} from '@/sdk/three/award-framing'

export interface AwardEntry {
  playerId: string
  rank: number
  total: number
  player: PlayerView
}

const props = defineProps<{ entries: AwardEntry[]; timeline?: AwardTimeline }>()
const mountRef = ref<HTMLElement | null>(null)
const webglFailed = ref(false)

let renderer: THREE.WebGLRenderer | null = null
let scene: THREE.Scene | null = null
let rafId = 0
let frameTimer: ReturnType<typeof setTimeout> | undefined
let initTimer: ReturnType<typeof setTimeout> | undefined
let detachVisibility: (() => void) | null = null
let disposed = false
let resizeObs: ResizeObserver | null = null
const chars: PartyCharacter[] = []

let previousMotionGame: string | null = null
onMounted(() => {
  disposed = false
  rafId = 0
  frameTimer = undefined
  initTimer = undefined
  const activeTimeline = props.timeline ?? createAwardTimeline()
  detachVisibility = props.timeline ? null : activeTimeline.attachVisibility()
  previousMotionGame = activeMotionGame(); setActiveMotionGame('awards')
  const container = mountRef.value
  if (!container) return

  let soft = detectSoftwareRenderer()
  const qualityMode = hostQuality.getSnapshot().mode
  const dpr = window.devicePixelRatio || 1
  let settings = resolveAwardStageSettings(soft, qualityMode, dpr, QUALITY_PROFILES.low)

  const initStage = () => {
    if (disposed) return
    let gl: THREE.WebGLRenderer
  try {
    gl = new THREE.WebGLRenderer({ antialias: settings.antialias, alpha: true, powerPreference: 'high-performance' })
    try {
      const ctx = gl.getContext()
      const dbg = ctx.getExtension('WEBGL_debug_renderer_info')
      const gpuName = dbg ? String(ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '') : String(ctx.getParameter(ctx.RENDERER) ?? '')
      if (gpuName) {
        hostQuality.reportRenderer(gpuName)
        if (isSoftwareRenderer(gpuName)) {
          soft = true
          settings = resolveAwardStageSettings(true, qualityMode, dpr, QUALITY_PROFILES.low)
        }
      }
    } catch {
      /* ignore */
    }
    gl.setPixelRatio(settings.pixelRatio)
    gl.shadowMap.enabled = settings.shadows
    gl.shadowMap.type = THREE.PCFShadowMap
    gl.toneMapping = THREE.ACESFilmicToneMapping
    gl.toneMappingExposure = 1.15
    gl.outputColorSpace = THREE.SRGBColorSpace
  } catch {
    webglFailed.value = true
    return
  }

  const useShadows = settings.shadows
  const scaleCount = (n: number) => (settings.particleScale === 1 ? n : Math.max(6, Math.round(n * settings.particleScale)))

  renderer = gl
  gl.domElement.style.cssText = 'width:100%;height:100%;display:block;'
  container.appendChild(gl.domElement)

  const s = new THREE.Scene()
  scene = s
  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.2, 200)
  camera.position.set(0, 4.8, 12.2)

  // 豪華三點舞台照明
  const hemi = new THREE.HemisphereLight(0xfffbeb, 0x312e81, 1.1)
  const key = new THREE.DirectionalLight(0xfff4d6, 1.9)
  key.position.set(8, 16, 12)
  key.castShadow = useShadows
  if (useShadows) {
    key.shadow.mapSize.set(settings.shadowMapSize, settings.shadowMapSize)
  }
  const rimL = new THREE.DirectionalLight(0x38bdf8, 0.9)
  rimL.position.set(-12, 8, -8)
  const rimR = new THREE.DirectionalLight(0xf472b6, 0.85)
  rimR.position.set(12, 8, -8)
  const goldPoint = new THREE.PointLight(0xfacc15, 3.2, 22)
  goldPoint.position.set(0, 6.2, 2.2)
  s.add(hemi, key, rimL, rimR, goldPoint)

  // 宏偉圓形頒獎大舞台 + 紅毯階梯
  const stageFloor = new THREE.Mesh(
    new THREE.CylinderGeometry(9.6, 10.4, 0.6, 48),
    new THREE.MeshStandardMaterial({ color: 0x1e1b4b, roughness: 0.28, metalness: 0.35 }),
  )
  stageFloor.position.y = -0.3
  stageFloor.receiveShadow = useShadows
  s.add(stageFloor)

  const carpet = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 0.06, 6.5),
    new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.72, metalness: 0.08 }),
  )
  carpet.position.set(0, 0.03, 4.2)
  carpet.receiveShadow = useShadows
  s.add(carpet)

  const carpetTrimGeo = new THREE.BoxGeometry(0.14, 0.07, 6.5)
  const goldTrimMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.5, roughness: 0.22, metalness: 0.75 })
  for (const x of [-1.62, 1.62]) {
    const trim = new THREE.Mesh(carpetTrimGeo, goldTrimMat)
    trim.position.set(x, 0.035, 4.2)
    s.add(trim)
  }

  // 內外雙發光星環
  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(9.4, 0.18, 12, 64), goldTrimMat)
  outerRing.rotation.x = Math.PI / 2
  outerRing.position.y = 0.06
  s.add(outerRing)

  const cyanRingMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.7, roughness: 0.2, metalness: 0.6 })
  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(5.6, 0.1, 10, 48), cyanRingMat)
  innerRing.rotation.x = Math.PI / 2
  innerRing.position.y = 0.05
  s.add(innerRing)

  // 舞台後方雙層巨型榮耀拱門 + 星光燈串
  const bigArch = new THREE.Mesh(new THREE.TorusGeometry(7.2, 0.32, 14, 48, Math.PI), goldTrimMat)
  bigArch.position.set(0, 0, -3.2)
  s.add(bigArch)
  const subArch = new THREE.Mesh(new THREE.TorusGeometry(5.8, 0.16, 10, 40, Math.PI), cyanRingMat)
  subArch.position.set(0, 0, -2.9)
  s.add(subArch)

  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * Math.PI
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 10, 8),
      new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xfffbeb : 0x7dd3fc }),
    )
    bulb.position.set(Math.cos(a) * 7.2, Math.sin(a) * 7.2, -2.9)
    s.add(bulb)
  }

  // 舞台後方旋轉巨型金色獎盃
  const trophyGroup = new THREE.Group()
  trophyGroup.name = 'grand-award-trophy'
  trophyGroup.position.set(0, 4.9, -2.4)
  const cupMat = new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 0.45, roughness: 0.16, metalness: 0.85 })
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.42, 1.35, 20), cupMat)
  cup.position.y = 0.85
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 0.75, 14), cupMat)
  stem.position.y = 0.0
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.78, 0.36, 18), cupMat)
  base.position.y = -0.45
  for (const side of [-1, 1]) {
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.08, 8, 20), cupMat)
    handle.position.set(side * 0.92, 0.92, 0)
    trophyGroup.add(handle)
  }
  trophyGroup.add(cup, stem, base)
  s.add(trophyGroup)

  // 6 道動態掃射聚光燈光束
  const beams: THREE.Mesh[] = []
  const beamSpecs = [
    { x: -6.8, z: -2.0, color: 0xfde047, tilt: -0.4 },
    { x: 6.8, z: -2.0, color: 0xfde047, tilt: 0.4 },
    { x: -4.2, z: -3.8, color: 0x38bdf8, tilt: -0.22 },
    { x: 4.2, z: -3.8, color: 0xf472b6, tilt: 0.22 },
    { x: -1.8, z: -4.2, color: 0x4ade80, tilt: -0.1 },
    { x: 1.8, z: -4.2, color: 0xc084fc, tilt: 0.1 },
  ]
  for (const spec of beamSpecs) {
    const geo = new THREE.ConeGeometry(2.0, 14, 18, 1, true)
    geo.translate(0, -7, 0)
    const mat = new THREE.MeshBasicMaterial({
      color: spec.color,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const beam = new THREE.Mesh(geo, mat)
    beam.position.set(spec.x, 11.2, spec.z)
    beam.rotation.z = spec.tilt
    beam.userData.baseTilt = spec.tilt
    s.add(beam)
    beams.push(beam)
  }

  // 三層豪華金銀銅頒獎台（冠軍居中最高、亞軍居左、季軍居右）
  const podiumSpecs = [
    { rank: 1, x: 0, z: 0.2, h: 2.35, color: 0xfacc15, emissive: 0xb45309 },
    { rank: 2, x: -2.9, z: 0.55, h: 1.6, color: 0xe2e8f0, emissive: 0x475569 },
    { rank: 3, x: 2.9, z: 0.55, h: 1.1, color: 0xd97706, emissive: 0x7c2d12 },
  ]
  for (const p of podiumSpecs) {
    const mat = new THREE.MeshStandardMaterial({ color: p.color, emissive: p.emissive, emissiveIntensity: 0.22, roughness: 0.25, metalness: 0.55 })
    const box = new THREE.Mesh(new THREE.BoxGeometry(2.45, p.h, 2.3), mat)
    box.position.set(p.x, p.h / 2, p.z)
    box.castShadow = useShadows
    box.receiveShadow = useShadows
    s.add(box)

    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.14, 2.45),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: p.color, emissiveIntensity: 0.55, roughness: 0.2, metalness: 0.6 }),
    )
    cap.position.set(p.x, p.h - 0.04, p.z)
    s.add(cap)
  }

  // 放入所有參賽者 3D 角色模型（前三名登台慶祝，其餘採兩翼半月弧形站位揮手同歡）
  const podiumSpots = podiumSpecs.map((p) => ({ x: p.x, y: p.h, z: p.z }))
  const entrySpecs = props.entries.map((entry) => ({
    rank: entry.rank,
    character: entry.player.character,
    labelVisible: true,
  }))
  const placements = layoutAwardPlacements(entrySpecs, podiumSpots)
  const envelopePoints = buildEnvelopePoints(placements, entrySpecs)

  const deferredChars: PartyCharacter[] = []
  props.entries.forEach((entry, idx) => {
    const ch = new PartyCharacter(
      {
        id: entry.player.id,
        name: entry.player.name,
        avatar: characterEmoji(entry.player.character),
        color: entry.player.color,
        hex: colorHex(entry.player.color),
        character: entry.player.character,
        emoji: characterEmoji(entry.player.character),
      },
      idx,
    )
    const placement = placements[idx]
    ch.setLabelNumber(entry.rank)
    ch.root.position.copy(placement.position)
    ch.setFacing(placement.facingYaw)
    if (placement.onPodium) {
      // Overall champion strikes the superhero pose (owner's pick #46); 2nd and 3rd celebrate.
      ch.setAnimation(idx === 0 ? 'superhero' : 'victory', idx === 0 ? 1 : 1.05)
    } else {
      // 第 4 名以後錯開至後續畫格逐位啟動 GLB 載入，避免 8 人同幀解壓與上傳造成停頓
      ;(ch as PartyCharacter & { deferModelLoad?: () => void }).deferModelLoad?.()
      deferredChars.push(ch)
      if (entry.rank === 1) {
        ch.setAnimation('superhero', 1)
      } else if (entry.rank <= 3) {
        ch.setAnimation('victory', 1.05)
      } else {
        ch.setAnimation('wave', 1.1)
      }
    }
    ch.setLabelVisible(true)
    s.add(ch.root)
    chars.push(ch)
  })

  // 3D 煙火與彩紙粒子
  const particles = new ParticleSystem()
  s.add(particles.group)
  particles.spawnConfetti(0, 5.8, 0.5, scaleCount(130))
  particles.spawnSparks(-4.5, 5.8, -1.5, 0xfacc15, scaleCount(32))
  particles.spawnSparks(4.5, 5.8, -1.5, 0x38bdf8, scaleCount(32))

  let framing: AwardCameraFraming = {
    baseDist: 11.4,
    distBreath: 0.7,
    orbitMax: 0.32,
    elevationY: 4.35,
    lookAt: new THREE.Vector3(0, 2.55, 0),
  }
  const updateFraming = () => {
    framing = fitAwardCamera({
      points: envelopePoints,
      count: props.entries.length,
      aspect: camera.aspect,
      fovDeg: camera.fov,
      safeNdc: GRAND_AWARD_SAFE_NDC,
      defaultDist: 11.4,
      defaultDistBreath: 0.7,
      defaultOrbitMax: 0.32,
      defaultLookAt: new THREE.Vector3(0, 2.55, 0),
      defaultCamY: 4.35,
      camBreathY: 0.3,
    })
  }

  const resize = () => {
    const w = container.clientWidth || 1200
    const h = container.clientHeight || 420
    camera.aspect = w / Math.max(1, h)
    camera.updateProjectionMatrix()
    updateFraming()
    gl.setSize(w, h, false)
  }
  resize()
  if (typeof ResizeObserver !== 'undefined') {
    resizeObs = new ResizeObserver(resize)
    resizeObs.observe(container)
  }

  const stepper = activeTimeline.createStepper()
  let confettiAcc = 0
  let sparkAcc = 0
  let minFrameIntervalMs = settings.adaptivePacing ? SOFTWARE_LOBBY_FRAME_INTERVAL_MS : 0
  const sparkColors = [0xfacc15, 0xff4d6d, 0x38bdf8, 0x4ade80, 0xc084fc]

  const scheduleNextFrame = (delayMs?: number) => {
    if (disposed || !renderer || !scene || !camera) return
    if (settings.adaptivePacing) {
      frameTimer = setTimeout(() => {
        frameTimer = undefined
        if (!disposed && renderer && scene && camera) rafId = requestAnimationFrame(tick)
      }, delayMs ?? minFrameIntervalMs)
      return
    }
    rafId = requestAnimationFrame(tick)
  }

  const tick = () => {
    rafId = 0
    if (disposed) return
    const frameStart = performance.now()
    const step = stepper.step()
    const elapsed = step.elapsedSec
    if (deferredChars.length > 0) {
      const nextChar = deferredChars.shift() as (PartyCharacter & { beginModelLoad?: () => void }) | undefined
      nextChar?.beginModelLoad?.()
    }

    // 電影感緩慢環繞運鏡（依人數與長寬比自動包絡全員於安全區內）
    const orbit = Math.sin(elapsed * 0.45) * framing.orbitMax
    const dist = framing.baseDist + Math.cos(elapsed * 0.32) * framing.distBreath
    camera.position.set(
      Math.sin(orbit) * dist,
      framing.elevationY + Math.sin(elapsed * 0.6) * 0.3,
      Math.cos(orbit) * dist,
    )
    camera.lookAt(framing.lookAt)

    trophyGroup.rotation.y = elapsed * 1.2
    trophyGroup.position.y = 4.9 + Math.sin(elapsed * 2.4) * 0.22

    beams.forEach((b, i) => {
      const base = (b.userData.baseTilt as number) ?? 0
      b.rotation.z = base + Math.sin(elapsed * (1.4 + i * 0.22) + i * 1.3) * 0.26
    })

    const confettiEmit = consumeInterval(confettiAcc, step.deltaSec, 0.38, 2)
    confettiAcc = confettiEmit.nextAcc
    for (let i = 0; i < confettiEmit.count; i++) {
      particles.spawnConfetti((Math.random() - 0.5) * 6, 6.2, (Math.random() - 0.5) * 2, scaleCount(24))
    }
    const sparkEmit = consumeInterval(sparkAcc, step.deltaSec, 0.7, 2)
    sparkAcc = sparkEmit.nextAcc
    for (let i = 0; i < sparkEmit.count; i++) {
      const side = Math.random() > 0.5 ? 1 : -1
      const c = sparkColors[Math.floor(Math.random() * sparkColors.length)]
      particles.spawnSparks(side * (3.5 + Math.random() * 3.5), 4.8 + Math.random() * 2.8, -1.8, c, scaleCount(28))
    }

    for (const subDt of step.subSteps) {
      chars.forEach((ch) => ch.update(subDt))
      particles.update(subDt)
    }
    gl.render(s, camera)
    if (settings.adaptivePacing) {
      minFrameIntervalMs = computeAdaptiveFrameIntervalMs(performance.now() - frameStart, true)
    }
    scheduleNextFrame()
  }

  if (settings.adaptivePacing) scheduleNextFrame(80)
  else rafId = requestAnimationFrame(tick)
  }

  if (settings.deferInitMs > 0) {
    initTimer = setTimeout(() => {
      initTimer = undefined
      if (!disposed) initStage()
    }, settings.deferInitMs)
  } else {
    initStage()
  }
})

onBeforeUnmount(() => {
  disposed = true
  detachVisibility?.()
  detachVisibility = null
  setActiveMotionGame(previousMotionGame)
  if (initTimer !== undefined) {
    clearTimeout(initTimer)
    initTimer = undefined
  }
  if (frameTimer !== undefined) {
    clearTimeout(frameTimer)
    frameTimer = undefined
  }
  cancelAnimationFrame(rafId)
  rafId = 0
  resizeObs?.disconnect()
  resizeObs = null
  chars.forEach((ch) => ch.disposeModel())
  chars.length = 0
  if (scene) {
    scene.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose()
      const mat = (obj as THREE.Mesh).material
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose())
      else if (mat) mat.dispose()
    })
    scene = null
  }
  if (renderer) {
    renderer.dispose()
    renderer.forceContextLoss()
    renderer.domElement.remove()
    renderer = null
  }
})
</script>

<template>
  <div v-if="!webglFailed" ref="mountRef" class="relative h-full w-full overflow-hidden rounded-3xl" data-testid="grand-award-3d" />
</template>
