import * as THREE from 'three'
import { LaundryStageArt } from './stage-art'
import { HERO_HEIGHT, HERO_Z, laundrySlot, laundryCamera } from './stage-layout'
import { defineGame, draw, three, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { serverClock } from '@/sdk/clock'
import {
 CALIBRATION_TAPS,
 laundryCountIn,
 acceptEntries,
 gradeAt,
 makeChart,
 slidePoint,
 stats,
 target,
 windowFor,
 type Grade,
 type Kind,
 type LaundryCalibration,
 type LaundryRound,
} from './logic'
import { renderLaundryDrum, type HitBurst, type LanePressFx } from './drum-renderer'

class LaundryRhythm implements MiniGame {
 private engine!: three.PartyThreeEngine
 private hud!: Canvas2D
 private assets = new three.AssetManager('detailed')
 private surfaces = new THREE.Group()
 private stageArt = new LaundryStageArt()
 private rhythmRings: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>[] = []
 private playerRings = new Map<string, THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>>()
 private sprites: THREE.Sprite[] = []
 private spriteMaterials: THREE.SpriteMaterial[] = []
 private spriteTextures: THREE.Texture[] = []
 private closed = false
 private chars = new Map<string, three.PartyCharacter>()
 private effects = new Map<string, { at: number; until: number; grade: Grade; kind: Kind }>()
 private scores = new Map<string, Map<number, Grade>>()
 private hostBursts: HitBurst[] = []
 private hostFlashes: LanePressFx[] = []
 private chart!: LaundryRound
 private particles!: three.ParticleSystem
 private drumLight?: THREE.PointLight
 private floorEnvironment?: THREE.Texture
 private contactTexture?: THREE.CanvasTexture
 private contactShadows = new Map<string, THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>>()
 private projVec = new THREE.Vector3()
 private now = 0
 private startMs = 0
 private started = false
 private done = false
 private calOpen = false
 private calEndsPerf = 0
 private calState?: LaundryCalibration
 private calReady = new Set<string>()
 private calProgress = new Map<string, { taps: number; offsetMs: number | null }>()

 constructor(private ctx: GameContext) {}

 initialize() {
  const { ctx } = this
  const difficulty = ctx.options?.difficulty ?? 2
  const beats = ctx.music?.beats ?? Array.from({ length: 80 }, (_, i) => i * 0.5)
  const notes = makeChart(beats, difficulty)
  this.chart = {
   round: ctx.roundId,
   notes,
   title: ctx.music?.track.id ?? '原創泡泡舞曲',
   bpm: Math.round(ctx.music?.bpm ?? 120),
   duration: 40,
  }
  // 在解碼／合成音軌的樣本時鐘上混入起點與長條尾拍清脆引導音，確保拍點 100% 聽得見且零相位誤差！
  ctx.music?.addGuide(notes.flatMap(n => (n.end > n.t ? [n, { t: n.end, lane: n.lane }] : [n])))

  this.engine = new three.PartyThreeEngine(ctx.stage, {
   skyTop: 0x10202a,
   skyBottom: 0x10202a,
   fov: laundryCamera(ctx.players.length).fov,
  })
  const scene = this.engine.scene
  this.engine.canvas.dataset.detailedScene = 'asset-only'
  this.engine.canvas.dataset.testid = 'laundry-host-3d'
  this.engine.canvas.dataset.assetStatus = 'loading'
  this.engine.hideSkyDome()
  scene.add(this.assets.root, this.surfaces, this.stageArt.root)
  scene.background = new THREE.Color(0x10202a)
  this.engine.canvas.dataset.stageArt = 'laundry-photo-glb-v6'

  scene.traverse(o => {
   if (o instanceof THREE.HemisphereLight) {
    o.color.set(0xffefde)
    o.groundColor.set(0x20353d)
    o.intensity = 0.42
   } else if (o instanceof THREE.DirectionalLight && o !== this.engine.sun) {
    o.intensity = 0.15
   }
  })
  const sun = this.engine.sun
  sun.color.set(0xffe0b7)
  sun.intensity = 1.95
  sun.position.set(-6, 8, 5)
  sun.shadow.camera.left = -11
  sun.shadow.camera.right = 11
  sun.shadow.camera.top = 8
  sun.shadow.camera.bottom = -8
  sun.shadow.camera.near = 0.5
  sun.shadow.camera.far = 32
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.025

  const fill = new THREE.DirectionalLight(0x9ccfff, 0.82)
  fill.position.set(6, 5, 8)
  scene.add(fill)
  const rim = new THREE.DirectionalLight(0x74c9ff, 1.25)
  rim.position.set(0, 5, -5)
  scene.add(rim)
  const practical = new THREE.PointLight(0xffc27a, 29, 10, 2)
  practical.position.set(-5.8, 4.6, -4.6)
  scene.add(practical)
  const practical2 = new THREE.PointLight(0xffc27a, 29, 10, 2)
  practical2.position.set(5.8, 4.6, -4.6)
  scene.add(practical2)
  const drumLight = new THREE.PointLight(0x72e3ff, 8, 6, 2)
  drumLight.position.set(0, 2.75, 3.15)
  scene.add(drumLight)
  this.drumLight = drumLight

  const shadowCanvas = document.createElement('canvas')
  shadowCanvas.width = shadowCanvas.height = 64
  const sg = shadowCanvas.getContext('2d')
  if (sg) {
   const fade = sg.createRadialGradient(32, 32, 2, 32, 32, 32)
   fade.addColorStop(0, 'rgba(0,0,0,.65)')
   fade.addColorStop(0.48, 'rgba(0,0,0,.32)')
   fade.addColorStop(1, 'rgba(0,0,0,0)')
   sg.fillStyle = fade
   sg.fillRect(0, 0, 64, 64)
   this.contactTexture = new THREE.CanvasTexture(shadowCanvas)
  }

  ctx.players.forEach((p, i) => {
   const c = new three.PartyCharacter(p, i)
   const pos = laundrySlot(i, ctx.players.length)
   const x = pos.x
   c.root.position.set(x, 0.02, pos.z)
   c.setFacing(pos.yaw)
   c.setLabelVisible(false)
   scene.add(c.root)
   this.chars.set(p.id, c)
   this.scores.set(p.id, new Map())
   if (this.contactTexture) {
    const shadow = new THREE.Mesh(
     new THREE.PlaneGeometry(1.9, 1.45),
     new THREE.MeshBasicMaterial({
      map: this.contactTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.85,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
     }),
    )
    shadow.rotation.x = -Math.PI / 2
    shadow.position.set(x, 0.012, c.root.position.z)
    scene.add(shadow)
    this.contactShadows.set(p.id, shadow)
   }
   const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.8, 0.86, 48),
    new THREE.MeshBasicMaterial({
     color: p.hex,
     transparent: true,
     opacity: 0.44,
     depthWrite: false,
     toneMapped: false,
    }),
   )
   ring.rotation.x = -Math.PI / 2
   ring.position.set(x, 0.023, pos.z)
   scene.add(ring)
   this.playerRings.set(p.id, ring)
  })

  this.particles = new three.ParticleSystem(ctx.random)
  scene.add(this.particles.group)

  for (const [i, radius] of [2.05, 2.45, 2.85].entries()) {
   const ring = new THREE.Mesh(
    new THREE.RingGeometry(radius, radius + 0.05, 80),
    new THREE.MeshBasicMaterial({
     color: i === 1 ? 0xffc77c : 0x53dfff,
     transparent: true,
     opacity: 0.65,
     depthWrite: false,
     blending: THREE.AdditiveBlending,
     toneMapped: false,
    }),
   )
   ring.rotation.x = -Math.PI / 2
   ring.position.set(0, 0.023 + i * 0.001, HERO_Z)
   scene.add(ring)
   this.rhythmRings.push(ring)
  }

  const camera = laundryCamera(ctx.players.length)
  this.engine.camera.position.set(0, camera.y, camera.z)
  this.engine.camera.lookAt(0, camera.targetY, -0.2)
  this.hud = ctx.createCanvas()
  this.hud.canvas.style.pointerEvents = 'none'
 }

 async loadAssets() {
  const jobs = await Promise.allSettled([
   this.stageArt
    .load()
    .then(() => this.assets.applyHdri(this.engine.scene, 'hdri.studio.01'))
    .then(tex => {
     if (!tex && !this.closed) throw Error('laundry HDRI unavailable')
     if (tex && !this.closed) {
      this.stageArt.setReflection(tex)
      this.floorEnvironment = tex
      for (const o of this.surfaces.children) {
       if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial && o.name === 'laundry-floor') {
        o.material.envMap = tex
        o.material.envMapIntensity = 0.65
        o.material.needsUpdate = true
       }
      }
      this.engine.canvas.dataset.reflection = 'imported-hdri'
     }
    }),
   this.assets.loadPbrMaterial('material.marble.01', { repeat: [6, 4], color: 0xb4bbb9, metalness: 0.24, roughness: 0.4 }).then(material => {
    if (this.closed) return
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 24), material)
    floor.name = 'laundry-floor'
    floor.rotation.x = -Math.PI / 2
    floor.position.set(0, -0.008, 2)
    material.roughnessMap = null
    material.roughness = 0.4
    if (this.floorEnvironment) {
     material.envMap = this.floorEnvironment
     material.envMapIntensity = 0.65
     material.needsUpdate = true
    }
    floor.receiveShadow = true
    this.surfaces.add(floor)
   }),
   this.assets.loadPbrMaterial('material.planks.01', { repeat: [8, 2], color: 0xb59a7f, roughness: 0.68 }).then(material => {
    if (this.closed) return
    const upper = new THREE.Mesh(new THREE.PlaneGeometry(21.9, 2.4), material)
    upper.position.set(0, 4.85, -7.86)
    upper.receiveShadow = true
    this.surfaces.add(upper)
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(23, 13.4), material)
    ceiling.rotation.x = Math.PI / 2
    ceiling.position.set(0, 6.13, -1.4)
    this.surfaces.add(ceiling)
   }),
   this.assets.loadPbrMaterial('material.tiles.01', { repeat: [5, 3], color: 0x567d81, roughness: 0.74 }).then(material => {
    if (this.closed) return
    for (const side of [-1, 1]) {
     const panel = new THREE.Mesh(new THREE.PlaneGeometry(12.9, 5.95), material)
     panel.rotation.y = (-side * Math.PI) / 2
     panel.position.set(side * 11.36, 2.98, -1.1)
     panel.receiveShadow = true
     this.surfaces.add(panel)
    }
   }),
   ...['bubble'].map(async (id, i) => {
    const tex = await new THREE.TextureLoader().loadAsync('/game-assets/rhythm-kenney/' + id + '.png')
    if (this.closed) {
     tex.dispose()
     return
    }
    tex.colorSpace = THREE.SRGBColorSpace
    this.spriteTextures.push(tex)
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: i === 0 ? 0.75 : 1 })
    this.spriteMaterials.push(mat)
    for (let j = 0; j < (i === 0 ? 30 : 3); j++) {
     const sprite = new THREE.Sprite(mat)
     sprite.userData.kind = i
     sprite.userData.index = j
     this.sprites.push(sprite)
     this.engine.scene.add(sprite)
    }
   }),
  ])
  if (this.closed) return
  this.engine.canvas.dataset.assetIds = [
   ...this.stageArt.loadedIds,
   'material.marble.01',
   'material.planks.01',
   'material.tiles.01',
   'hdri.studio.01',
   'rhythm.bubble',
  ].join(',')
  this.engine.canvas.dataset.artMeshes = String(this.stageArt.meshCount)
  this.engine.canvas.dataset.heroHeight = this.stageArt.heroHeight.toFixed(2)
  this.engine.canvas.dataset.sideMachines = String(this.stageArt.sideMachines)
  this.engine.canvas.dataset.rhythmRings = String(this.rhythmRings.length)
  this.engine.canvas.dataset.assetStatus = jobs.every(x => x.status === 'fulfilled') ? 'loaded' : 'failed'
 }

 /** 開局前 5 次點擊拍點自動校正階段：主畫面發出真實節拍鼓點，手機點 5 次自動算出個人音畫補償毫秒數 */
 beforeStart() {
  if (typeof document !== 'undefined' && document.documentElement.dataset.mediaCapture !== undefined) {
   return Promise.resolve()
  }
  const { ctx } = this
  this.calReady.clear()
  this.calProgress.clear()
  for (const p of ctx.players) {
   // 單機試玩的虛擬替身玩家 (local-2..local-8) 無獨立手機，預設直接就緒
   if (/^local-(?!1$)/.test(p.id)) {
    this.calReady.add(p.id)
    this.calProgress.set(p.id, { taps: CALIBRATION_TAPS, offsetMs: 0 })
   } else {
    this.calProgress.set(p.id, { taps: 0, offsetMs: null })
   }
  }

  const originServerMs = serverClock.now()
  const nowPerf = performance.now()
  const {beatMs, clicks} = laundryCountIn(this.chart.bpm, ctx.timeScale || 1, nowPerf)
  const scheduled = ctx.music?.metronome(clicks)
  const bpm = Math.round(60000 / beatMs)
  this.calOpen = true
  // 量測和驗收共用十秒，重試不延長。
  this.calEndsPerf = nowPerf + 10000
  this.calState = {
   round: this.chart.round,
   originServerMs,
   beatMs,
   bpm,
   endsServerMs: originServerMs + 10000,
  }
  ctx.sendToPlayers({
   laundry: this.chart,
   laundryCalibrate: this.calState,
   locked: false,
   prompt: '',
  })

  let lastSpokenBeat = 0
  let lastFramePerf = nowPerf
  let allReadySince = 0

  return new Promise<void>(resolve => {
   const finish = () => {
    ctx.music?.stopMetronome()
    this.calOpen = false
    this.calState = undefined
    resolve()
   }
   const tick = (perf: number) => {
    if (this.closed || perf >= this.calEndsPerf) {
     finish()
     return
    }
    const dt = Math.min(0.05, Math.max(0.001, (perf - lastFramePerf) / 1000))
    lastFramePerf = perf

    const elapsedMs = serverClock.now() - originServerMs
    const beatFloat = elapsedMs / beatMs
    const currentBeat = Math.floor(beatFloat)
    if (!scheduled && currentBeat >= 1 && currentBeat > lastSpokenBeat) {
     lastSpokenBeat = currentBeat
     const downbeat = currentBeat % 4 === 1
     ctx.audio.beep(downbeat ? 987.77 : 659.25, 0.075, 'triangle', downbeat ? 0.17 : 0.13)
     ctx.audio.beep(downbeat ? 196 : 146.83, 0.085, 'sine', downbeat ? 0.12 : 0.08)
    }

    const allReady = ctx.players.every(p => this.calReady.has(p.id))
    if (allReady) {
     if (!allReadySince) allReadySince = perf
     if (perf - allReadySince >= 550) {
      finish()
      return
     }
    }

    this.drawCalibrationStage(dt, elapsedMs, beatMs, Math.max(0, (this.calEndsPerf - perf) / 1000))
    ctx.requestFrame(tick)
   }
   ctx.requestFrame(tick)
  })
 }

 private drawCalibrationStage(dt: number, elapsedMs: number, beatMs: number, leftSec: number) {
  const phase = ((elapsedMs % beatMs) + beatMs) % beatMs / beatMs
  const pulse = elapsedMs >= beatMs ? Math.max(0, 1 - phase / 0.35) : 0

  if (this.drumLight) {
   this.drumLight.color.setHex(0x72e3ff)
   this.drumLight.intensity = 10 + 8 * pulse
  }
  this.rhythmRings.forEach((ring, i) => {
   ring.material.opacity = 0.28 + 0.42 * pulse
   ring.scale.setScalar(1 + 0.04 * pulse * (i + 1))
  })
  this.chars.forEach(c => {
   c.setAnimation('dance', 0.95 + pulse * 0.2)
   c.update(dt)
   c.root.visible = c.modelQuality === 'glb'
   const shadow = this.contactShadows.get(c.player.id)
   if (shadow) shadow.visible = c.root.visible
  })
  this.engine.render()
  this.engine.canvas.dataset.visibleActors = String([...this.chars.values()].filter(c => c.root.visible).length)

  const { g, width: w, height: h } = this.hud
  g.clearRect(0, 0, w, h)
  g.fillStyle = 'rgba(6, 18, 30, 0.56)'
  g.fillRect(0, 0, w, h)

  draw.roundRect(g, w / 2 - 390, 56, 780, 126, 24, '#071c2ceef', '#67e8f9', 2.5)
  draw.text(g, '🎯 開局拍點自動校正', w / 2, 98, 40, '#f0fdff')
  draw.text(
   g,
   `跟著節拍在手機點 ${CALIBRATION_TAPS} 下，系統自動對齊音畫延遲（剩餘 ${Math.ceil(leftSec)} 秒）`,
   w / 2,
   148,
   23,
   '#a5f3fc',
  )

  // 中央大型視覺節拍對準圓環：內環每拍等速擴張至外圈判定環，重合瞬間即為拍點！
  const cx = w / 2
  const cy = h * 0.49
  const targetR = 132
  const spawnR = 32
  const approachR = spawnR + (targetR - spawnR) * phase

  g.save()
  g.beginPath()
  g.arc(cx, cy, targetR + 24, 0, Math.PI * 2)
  g.fillStyle = 'rgba(8, 28, 44, 0.86)'
  g.fill()
  g.lineWidth = 3
  g.strokeStyle = 'rgba(103, 232, 249, 0.45)'
  g.stroke()

  // 外圈固定目標判定環
  g.beginPath()
  g.arc(cx, cy, targetR, 0, Math.PI * 2)
  g.lineWidth = 6 + pulse * 5
  g.strokeStyle = pulse > 0.45 ? '#fde047' : '#bae6fd'
  g.stroke()

  // 等速向外擴張的拍點環
  g.beginPath()
  g.arc(cx, cy, approachR, 0, Math.PI * 2)
  g.lineWidth = 6
  g.strokeStyle = '#ff5ca8'
  g.stroke()

  draw.text(g, pulse > 0.45 ? '拍！' : `${this.calState?.bpm ?? 120} BPM`, cx, cy, pulse > 0.45 ? 44 : 30, pulse > 0.45 ? '#fde047' : '#e0f2fe')
  g.restore()

  // 底部各玩家即時校正進度與補償毫秒數
  const boxW = (w - 64) / Math.max(1, this.ctx.players.length)
  this.ctx.players.forEach((p, i) => {
   const x = 32 + i * boxW
   const prog = this.calProgress.get(p.id) ?? { taps: 0, offsetMs: null }
   const ready = this.calReady.has(p.id)
   draw.roundRect(g, x + 4, h - 148, boxW - 8, 128, 16, '#0b1928f0', ready ? '#4ade80' : p.hex, ready ? 3 : 2)
   draw.text(g, p.name, x + boxW / 2, h - 120, 22, '#ffffff', 'center', 800, boxW - 20)
   const dots = Array.from({ length: CALIBRATION_TAPS }, (_, k) => (k < prog.taps ? '●' : '○')).join(' ')
   draw.text(g, dots, x + boxW / 2, h - 84, 22, ready ? '#86efac' : '#fde047')
   const statusText = ready
    ? prog.offsetMs !== null
     ? `✓ 自動補償 ${prog.offsetMs > 0 ? '+' : ''}${prog.offsetMs} ms`
     : '✓ 準備完成'
    : prog.taps >= CALIBRATION_TAPS && prog.offsetMs !== null
     ? `試點驗收中 (${prog.offsetMs > 0 ? '+' : ''}${prog.offsetMs}ms)`
     : `請點 ${CALIBRATION_TAPS - prog.taps} 下對拍`
   draw.text(g, statusText, x + boxW / 2, h - 46, 18, ready ? '#86efac' : '#bae6fd')
  })
 }

 start() {
  this.calOpen = false
  this.calState = undefined
  this.startMs = this.ctx.now() - this.ctx.gameTime() * 1000
  this.started = true
  if (!this.ctx.music) {
   // 備援合成鼓組與輕快旋律（4/4 拍重低音大鼓 + 清脆音符提示音）
   const scale = [523.25, 587.33, 659.25, 783.99, 880, 783.99, 659.25, 587.33]
   const backing = Array.from({ length: 80 }, (_, i) => ({
    t: i * 500,
    freq: i % 4 === 0 ? 110 : i % 2 === 0 ? 165 : 220,
    dur: i % 4 === 0 ? 0.13 : 0.07,
    type: 'sine' as OscillatorType,
    vol: i % 4 === 0 ? 0.15 : 0.08,
   }))
   const melody = this.chart.notes.map(n => ({
    t: n.t,
    freq: n.kind === 'break' ? 1046.5 : scale[n.lane % scale.length],
    dur: 0.09,
    type: 'triangle' as OscillatorType,
    vol: 0.12,
   }))
   this.ctx.audio.setRhythmTrack?.([...backing, ...melody])
  }
  this.ctx.sendToPlayers({ laundry: this.chart, laundryCalibrate: null, locked: false, prompt: '' })
  this.chars.forEach(c => c.setAnimation('dance', 1))
 }

 private applyPlayerEntries(playerId: string, accepted: [number, Grade][]) {
  if (!accepted.length) return
  const [id, grade] = accepted[accepted.length - 1]
  const note = this.chart.notes[id]
  const kind = note.kind
  this.effects.set(playerId, { at: this.now, until: this.now + 0.55, grade, kind })

  // 同步在大螢幕中央巨型滾筒譜面爆出命中火花與按鍵聚光！
  const nowPerf = performance.now()
  const pt = kind === 'slide' && grade !== 'miss' ? slidePoint(note, 1) : target(note)
  if (kind !== 'touch' && kind !== 'touchHold' && kind !== 'shake') {
   this.hostFlashes = this.hostFlashes.filter(f => f.lane !== note.lane)
   this.hostFlashes.push({ lane: note.lane, atMs: nowPerf })
  }
  this.hostBursts.push({
   x: pt.x,
   y: pt.y,
   lane: note.lane,
   grade,
   bias: 'exact',
   kind,
   atMs: nowPerf,
  })
  if (this.hostBursts.length > 20) this.hostBursts = this.hostBursts.slice(-20)

  const ch = this.chars.get(playerId)
  if (ch) {
   if (grade === 'miss') {
    ch.setAnimation('hit', 1.25)
   } else if (grade === 'perfect' || kind === 'break') {
    ch.setAnimation('jump', 1.45)
   } else {
    ch.setAnimation(kind === 'slide' ? 'conduct' : kind === 'hold' ? 'clap' : 'wave', 1.5)
   }
   if (grade !== 'miss') {
    const color = kind === 'break' ? 0xff9f43 : grade === 'perfect' ? 0xffe066 : 0x7ef9ff
    const count = kind === 'break' ? 16 : grade === 'perfect' ? 12 : 6
    this.particles.spawnSparks(ch.root.position.x, 2.05, ch.root.position.z, color, count)
   }
  }
 }

 onPlayerInput(input: PlayerInput) {
  if (this.calOpen) {
   if (!this.ctx.players.some(p => p.id === input.playerId)) return
   if (input.inputType === 'laundry-cal-progress') {
    const taps = Math.max(0, Math.min(CALIBRATION_TAPS, Number(input.inputData?.taps) || 0))
    const rawOff = Number(input.inputData?.offsetMs)
    const offsetMs = Number.isFinite(rawOff) ? Math.max(-240, Math.min(240, Math.round(rawOff))) : null
    this.calProgress.set(input.playerId, { taps, offsetMs })
    return
   }
   if (input.inputType === 'laundry-cal-done') {
    const rawOff = Number(input.inputData?.offsetMs)
    const offsetMs = Number.isFinite(rawOff) ? Math.max(-240, Math.min(240, Math.round(rawOff))) : 0
    const prev = this.calProgress.get(input.playerId)
    this.calProgress.set(input.playerId, { taps: prev?.taps || CALIBRATION_TAPS, offsetMs })
    this.calReady.add(input.playerId)
    return
   }
   return
  }

  if (this.done) return
  const judged = this.scores.get(input.playerId)
  if (!judged) return

  // 相容單機試玩或外部通用節奏按鍵輸入 ('beat')
  if (input.inputType === 'beat') {
   const lane = Number(input.inputData?.lane)
   if (!Number.isInteger(lane) || lane < 0 || lane >= 8) return
   const fallbackSongMs = this.ctx.gameTime() * 1000
   const rawAt = this.ctx.inputTime(input) - this.startMs
   const playerOffsetMs = this.calProgress.get(input.playerId)?.offsetMs ?? 0
   const songMs = Number.isFinite(rawAt) && Math.abs(rawAt - fallbackSongMs) <= 1500
    ? Math.max(0, rawAt - playerOffsetMs / (this.ctx.timeScale || 1))
    : fallbackSongMs
   const n = this.chart.notes
    .filter(note => !judged.has(note.id) && (note.lane === lane || note.kind === 'shake') && Math.abs(note.t - songMs) <= windowFor(note))
    .sort((a, b) => Math.abs(a.t - songMs) - Math.abs(b.t - songMs))[0]
   if (!n) return
   const g = gradeAt(n, songMs - n.t)
   judged.set(n.id, g)
   this.applyPlayerEntries(input.playerId, [[n.id, g]])
   return
  }

  if (input.inputType !== 'laundry-judgments' || input.inputData?.round !== this.chart.round) return
  const accepted = acceptEntries(this.chart.notes, judged, input.inputData?.entries, this.ctx.gameTime() * 1000)
  this.applyPlayerEntries(input.playerId, accepted)
 }

 update(dt: number, now: number) {
  this.now = now
  const songMs = this.started ? now * 1000 : 0
  const beatSec = 60 / Math.max(60, this.chart.bpm)
  const fallbackPulse = this.started ? Math.max(0, 1 - ((now % beatSec) / Math.min(0.22, beatSec * 0.45))) : 0
  const pulse = this.ctx.music?.pulse(now, 0.2) ?? fallbackPulse
  const phase = now >= 34 ? 2 : now >= 22 ? 1 : 0

  if (this.drumLight) {
   this.drumLight.color.setHex(phase === 2 ? 0xffb673 : 0x72e3ff)
   this.drumLight.intensity = 10 + 9 * pulse + phase * 2
  }
  this.rhythmRings.forEach((ring, i) => {
   ring.material.color.setHex(phase === 2 ? 0xffc16e : i === 1 ? 0x85e8d9 : 0x53dfff)
   ring.material.opacity = 0.32 + 0.42 * pulse
   ring.scale.setScalar(1 + 0.045 * pulse * (i + 1))
  })
  this.playerRings.forEach((ring, id) => {
   const effect = this.effects.get(id)
   const hit = effect && now < effect.until && effect.grade !== 'miss'
   const age = effect ? Math.max(0, 1 - (now - effect.at) / 0.55) : 0
   ring.material.opacity = hit ? 0.55 + 0.45 * age : 0.3 + 0.25 * pulse
   ring.scale.setScalar(hit ? 1 + 0.22 * age : 1)
  })
  for (const s of this.sprites) {
   const i = Number(s.userData.index)
   const kind = Number(s.userData.kind)
   if (kind === 0) {
    s.position.set(
     Math.sin(now * 0.65 + i * 2.3) * (2 + (i % 7)),
     0.6 + ((now * (0.6 + phase * 0.45) + i * 0.67) % 5.3),
     -2.2 + Math.cos(i) * 3.8,
    )
    s.scale.setScalar((0.19 + (i % 4) * 0.1) * (1 + pulse * 0.28))
   } else {
    s.position.set((kind === 1 ? -1 : 1) * (2.6 + i * 0.44), 0.85 + Math.sin(now * 2 + i) * 0.12, -0.6)
    s.scale.setScalar(0.48)
   }
  }

  this.chars.forEach((c, id) => {
   if (!this.done && now > (this.effects.get(id)?.until ?? 0)) {
    c.setAnimation('dance', 0.95 + pulse * 0.25)
   }
   c.update(dt)
   c.root.visible = c.modelQuality === 'glb'
   const shadow = this.contactShadows.get(id)
   if (shadow) {
    shadow.visible = c.root.visible
    shadow.position.x = c.root.position.x
    shadow.position.z = c.root.position.z
   }
  })
  this.particles.update(dt)
  this.engine.render()
  this.engine.canvas.dataset.visibleActors = String([...this.chars.values()].filter(c => c.root.visible).length)
  this.playerRings.forEach((ring, id) => {
   ring.visible = this.chars.get(id)?.root.visible ?? false
  })

  const { g, width: w, height: h } = this.hud
  g.clearRect(0, 0, w, h)
  draw.timerBar(g, Math.max(0, 40 - now), 40)
  draw.roundRect(g, w / 2 - 270, 58, 540, 112, 23, '#081e2be8', '#6ecad8', 2)
  draw.text(g, '泡泡洗衣舞會', w / 2, 96, 42, '#f5fcff')
  if (this.engine.canvas.dataset.assetStatus === 'failed') {
   draw.text(g, '部分美術載入失敗', w / 2, 235, 24, '#f5ce91')
  }
  draw.text(
   g,
   this.done
    ? '洗衣完成！'
    : `${now >= 34 ? '🌊 脫水衝刺！' : now >= 22 ? '🫧 沖水時間' : '🎵 節拍搓洗'}・${this.chart.bpm} BPM`,
   w / 2,
   142,
   25,
   '#99f5ee',
  )

  // 大螢幕中央巨型洗衣機圓門同步投影 maimai 滾筒節拍譜面（看大螢幕也能直接跟拍！）
  if (this.started && !this.done) {
   const nowPerf = performance.now()
   this.hostBursts = this.hostBursts.filter(b => nowPerf - b.atMs < 480)
   this.hostFlashes = this.hostFlashes.filter(f => nowPerf - f.atMs < 240)

   // 將 3D 巨型洗衣機正門圓窗中心投影至 HUD 畫面，跟隨不同人數鏡頭距離精準對位
   this.projVec.set(0, HERO_HEIGHT * 0.45, HERO_Z + 1.05).project(this.engine.camera)
   const drumCx = ((this.projVec.x + 1) * 0.5) * w
   const drumCy = ((1 - this.projVec.y) * 0.5) * h
   const drumSize = Math.min(390, Math.max(300, h - 190 - 175))
   const clampedCy = Math.max(182 + drumSize / 2, Math.min(h - 170 - drumSize / 2, drumCy))

   // 取全場領先玩家或尚未全判定的共同譜面狀態（未到拍點的音符皆完整呈現）
   const sharedJudged = new Map<number, Grade>()
   for (const n of this.chart.notes) {
    if (songMs > Math.max(n.t, n.end) + 210) sharedJudged.set(n.id, 'miss')
   }

   g.save()
   g.translate(drumCx - drumSize / 2, clampedCy - drumSize / 2)
   renderLaundryDrum(g, drumSize, drumSize, {
    notes: this.chart.notes,
    judged: sharedJudged,
    activeNoteIds: new Set(),
    songMs,
    nowPerfMs: nowPerf,
    combo: 0,
    clean: 0,
    pulse,
    bursts: this.hostBursts,
    laneFlashes: this.hostFlashes,
    hostOverlay: true,
   })
   g.restore()
  }

  // 玩家角色頭頂即時飄浮 PERFECT / GREAT / COMBO 彈跳回饋
  this.ctx.players.forEach(p => {
   const fx = this.effects.get(p.id)
   const ch = this.chars.get(p.id)
   if (!fx || !ch || now >= fx.until) return
   const age = (now - fx.at) / Math.max(0.01, fx.until - fx.at)
   this.projVec.set(ch.root.position.x, 2.55 + age * 0.35, ch.root.position.z).project(this.engine.camera)
   if (this.projVec.z > 1) return
   const sx = ((this.projVec.x + 1) * 0.5) * w
   const sy = ((1 - this.projVec.y) * 0.5) * h
   const col = fx.grade === 'perfect' ? '#fde047' : fx.grade === 'great' ? '#f472b6' : fx.grade === 'good' ? '#4ade80' : '#fca5a5'
   g.save()
   g.globalAlpha = age > 0.7 ? (1 - age) / 0.3 : 1
   draw.roundRect(g, sx - 68, sy - 20, 136, 38, 19, '#071526dd', col, 2.5)
   draw.text(g, fx.grade.toUpperCase(), sx, sy - 1, 20, col)
   g.restore()
  })

  const boxW = (w - 64) / Math.max(1, this.ctx.players.length)
  this.ctx.players.forEach((p, i) => {
   const x = 32 + i * boxW
   const s = stats(this.chart.notes, this.scores.get(p.id)!)
   const fx = this.effects.get(p.id)
   draw.roundRect(g, x + 4, h - 158, boxW - 8, 142, 16, '#0b1928ee', p.hex, 2)
   const barX = x + 15
   const barW = Math.max(1, boxW - 30)
   draw.roundRect(g, barX, h - 27, barW, 7, 3, '#263845')
   if (s.clean > 0) draw.roundRect(g, barX, h - 27, barW * Math.min(1, s.clean / 100), 7, 3, p.hex)
   draw.text(g, p.name, x + boxW / 2, h - 135, 22, '#fff', 'center', 800, boxW - 20)
   draw.text(g, this.done ? '潔淨 ' + s.clean + '%' : s.score.toLocaleString(), x + boxW / 2, h - 100, 30, '#fff3ac')
   draw.text(g, 'COMBO ' + (this.done ? s.maxCombo : s.combo), x + boxW / 2, h - 66, 20, '#a4f4ff')
   draw.text(
    g,
    this.done
     ? s.clean >= 95
      ? '閃亮如新'
      : s.clean >= 80
       ? '乾淨清香'
       : s.clean >= 60
        ? '還有污漬'
        : '重新洗一次'
     : fx && now < fx.until
      ? fx.grade.toUpperCase()
      : '潔淨 ' + s.clean + '%',
    x + boxW / 2,
    h - 45,
    18,
    fx?.grade === 'miss' ? '#ff9292' : '#a9ffcc',
   )
  })

  if (now >= 40 && !this.done) {
   this.done = true
   for (const judged of this.scores.values()) {
    for (const n of this.chart.notes) if (!judged.has(n.id)) judged.set(n.id, 'miss')
   }
   this.ctx.sendToPlayers({ locked: true })
   this.chars.forEach((c, id) =>
    c.setAnimation(stats(this.chart.notes, this.scores.get(id)!).clean >= 80 ? 'victory' : 'lose'),
   )
   this.ctx.audio.finish()
  }
 }

 pause() {}
 resume() {}
 onPlayerDisconnected() {}

 getResult() {
  if (!this.done || this.now < 42) return null
  const scores: Record<string, number> = {}
  const details: Record<string, string> = {}
  for (const [id, judged] of this.scores) {
   const s = stats(this.chart.notes, judged)
   scores[id] = s.score
   details[id] = '潔淨 ' + s.clean + '%・最高連擊 ' + s.maxCombo + '・' + s.score + ' 分'
  }
  return { scores, details }
 }

 destroy() {
  this.closed = true
  for (const s of this.sprites) s.removeFromParent()
  this.spriteMaterials.forEach(m => m.dispose())
  this.spriteTextures.forEach(t => t.dispose())
  for (const shadow of this.contactShadows.values()) {
   shadow.removeFromParent()
   shadow.geometry.dispose()
   shadow.material.dispose()
  }
  this.contactShadows.clear()
  this.contactTexture?.dispose()
  for (const ring of [...this.rhythmRings, ...this.playerRings.values()]) {
   ring.removeFromParent()
   ring.geometry.dispose()
   ring.material.dispose()
  }
  this.rhythmRings = []
  this.playerRings.clear()
  this.stageArt.dispose()
  this.ctx.audio.setRhythmTrack?.([])
  this.chars.forEach(c => c.disposeModel())
  this.particles?.dispose()
  this.surfaces.traverse(o => {
   if (o instanceof THREE.Mesh) o.geometry.dispose()
  })
  this.surfaces.removeFromParent()
  this.assets.dispose()
  this.engine?.dispose()
 }
}

export default defineGame({
 gameId: '296-laundry-rhythm',
 thumbnail: '🫧',
 controller: { type: 'rhythm', lanes: 8, laundryRing: true },
 scoring: { unit: '分' },
 instructions: [
  '圓環音符由中心等速飛向外圈八鍵，兩環重合時拍下；黃色連線為雙押。',
  'H 長條按住至尾環收合；★ 先拍起點再順著魚骨箭頭滑到終點；內圈四瓣快門合攏時觸碰。',
  '脫水衝刺段看中央收縮波紋輕搖手機（或直接拍中央／下方按鈕），潔淨度越高分數越高！',
 ],
 create: ctx => new LaundryRhythm(ctx),
})
