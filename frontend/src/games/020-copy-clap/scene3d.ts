import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'

function toonMat(color: number, roughness = 0.55, metalness = 0.08) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

export interface SpeakerRig {
  group: THREE.Group
  woofer: THREE.Mesh
  tweeter: THREE.Mesh
  ringMat: THREE.MeshStandardMaterial
  baseScale: number
  pulse: number
  lane: 0 | 1
}

export interface NoteSculpture {
  group: THREE.Group
  baseY: number
  phase: number
  mat: THREE.MeshStandardMaterial
  lane: 0 | 1
}

export interface EqBar {
  mesh: THREE.Mesh
  mat: THREE.MeshStandardMaterial
  baseH: number
  phase: number
  lane: 0 | 1
}

export interface StageDrum {
  group: THREE.Group
  padMat: THREE.MeshStandardMaterial
  ringMat: THREE.MeshStandardMaterial
  pulse: number
  lane: 0 | 1
}

export interface CopyClapStage {
  show: three.ShowStageRefs
  speakers: [SpeakerRig, SpeakerRig]
  notes: NoteSculpture[]
  eqBars: EqBar[]
  drums: [StageDrum, StageDrum]
  podium: three.PodiumRig
  pulseBeat(lane: 0 | 1, intensity?: number): void
  update(dt: number, t: number, excited: boolean): void
}

const LANE_HEX_NUM: [number, number] = [0xff4d6d, 0x3a86ff]
const GOLD_HEX_NUM = 0xfacc15

/** 建立左右各一座 Low Poly 雙喇叭派對音箱 */
function createSpeaker(x: number, z: number, lane: 0 | 1): SpeakerRig {
  const group = new THREE.Group()
  group.position.set(x, 0, z)
  group.rotation.y = lane === 0 ? 0.28 : -0.28

  const accent = LANE_HEX_NUM[lane]

  // 音箱底座
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.35, 2.0), toonMat(0x1e293b, 0.5))
  plinth.position.y = 0.175
  plinth.castShadow = true
  plinth.receiveShadow = true
  group.add(plinth)

  // 主音箱外殼
  const cabinet = new THREE.Mesh(new THREE.BoxGeometry(2.2, 4.4, 1.7), toonMat(0x0f172a, 0.45, 0.15))
  cabinet.position.y = 2.55
  cabinet.castShadow = true
  cabinet.receiveShadow = true
  group.add(cabinet)

  // 彩色側邊飾條
  const trimMat = toonMat(accent, 0.35, 0.2)
  const topTrim = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.18, 1.78), trimMat)
  topTrim.position.y = 4.78
  group.add(topTrim)

  const midTrim = new THREE.Mesh(new THREE.BoxGeometry(2.28, 0.12, 1.76), trimMat)
  midTrim.position.y = 2.95
  group.add(midTrim)

  // 發光外圈（隨拍點閃金光）
  const ringMat = new THREE.MeshStandardMaterial({
    color: accent,
    emissive: new THREE.Color(accent),
    emissiveIntensity: 0.45,
    roughness: 0.25,
    flatShading: true,
  })
  const lowerRing = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.09, 8, 18), ringMat)
  lowerRing.position.set(0, 1.65, 0.86)
  group.add(lowerRing)

  const upperRing = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.08, 8, 16), ringMat)
  upperRing.position.set(0, 3.85, 0.86)
  group.add(upperRing)

  // 下方低音單體（Cone 朝前）
  const coneMat = toonMat(0x334155, 0.5, 0.2)
  const woofer = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.34, 0.28, 12), coneMat)
  woofer.rotation.x = Math.PI / 2
  woofer.position.set(0, 1.65, 0.82)
  group.add(woofer)

  const wooferCap = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), toonMat(0xfacc15, 0.3, 0.25))
  wooferCap.position.set(0, 1.65, 0.96)
  group.add(wooferCap)

  // 上方高音單體
  const tweeter = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.24, 0.24, 10), coneMat)
  tweeter.rotation.x = Math.PI / 2
  tweeter.position.set(0, 3.85, 0.82)
  group.add(tweeter)

  const tweeterCap = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), toonMat(accent, 0.3, 0.2))
  tweeterCap.position.set(0, 3.85, 0.94)
  group.add(tweeterCap)

  return { group, woofer, tweeter, ringMat, baseScale: 1, pulse: 0, lane }
}

/** 建立發光立體音符柱（漂浮在燈柱上方） */
function createNotePost(x: number, z: number, lane: 0 | 1, phase: number): { root: THREE.Group; note: NoteSculpture } {
  const root = new THREE.Group()
  root.position.set(x, 0, z)

  const accent = LANE_HEX_NUM[lane]

  // 發光底座柱
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 2.2, 8), toonMat(0x1e1b4b, 0.5))
  pillar.position.y = 1.1
  pillar.castShadow = true
  root.add(pillar)

  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.38, 0.07, 6, 12),
    new THREE.MeshStandardMaterial({
      color: accent,
      emissive: new THREE.Color(accent),
      emissiveIntensity: 0.65,
      roughness: 0.3,
    }),
  )
  collar.rotation.x = Math.PI / 2
  collar.position.y = 2.2
  root.add(collar)

  // 立體雙八分音符雕塑
  const noteGroup = new THREE.Group()
  const baseY = 3.25
  noteGroup.position.set(0, baseY, 0)

  const mat = new THREE.MeshStandardMaterial({
    color: GOLD_HEX_NUM,
    emissive: new THREE.Color(accent),
    emissiveIntensity: 0.45,
    roughness: 0.25,
    metalness: 0.15,
    flatShading: true,
  })

  const headL = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), mat)
  headL.position.set(-0.36, 0, 0)
  headL.scale.set(1.15, 0.85, 0.85)
  noteGroup.add(headL)

  const headR = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), mat)
  headR.position.set(0.36, 0.16, 0)
  headR.scale.set(1.15, 0.85, 0.85)
  noteGroup.add(headR)

  const stemL = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.35, 6), mat)
  stemL.position.set(-0.14, 0.68, 0)
  noteGroup.add(stemL)

  const stemR = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.35, 6), mat)
  stemR.position.set(0.58, 0.84, 0)
  noteGroup.add(stemR)

  const beam = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.2, 0.16), mat)
  beam.position.set(0.22, 1.38, 0)
  beam.rotation.z = 0.22
  noteGroup.add(beam)

  root.add(noteGroup)
  return { root, note: { group: noteGroup, baseY, phase, mat, lane } }
}

/** 建立舞台前緣雙節奏發光鼓（對應左高音／右低音） */
function createStageDrum(x: number, z: number, lane: 0 | 1): StageDrum {
  const group = new THREE.Group()
  group.position.set(x, 0, z)
  const accent = LANE_HEX_NUM[lane]

  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.55, 0.55, 8), toonMat(0x1e293b, 0.5))
  stand.position.y = 0.275
  stand.castShadow = true
  group.add(stand)

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.82, 0.72, 14), toonMat(accent, 0.4))
  body.position.y = 0.88
  body.castShadow = true
  body.receiveShadow = true
  group.add(body)

  const padMat = new THREE.MeshStandardMaterial({
    color: 0xfff8dc,
    emissive: new THREE.Color(accent),
    emissiveIntensity: 0.2,
    roughness: 0.35,
    flatShading: true,
  })
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, 0.1, 14), padMat)
  pad.position.y = 1.26
  group.add(pad)

  const ringMat = new THREE.MeshStandardMaterial({
    color: GOLD_HEX_NUM,
    emissive: new THREE.Color(GOLD_HEX_NUM),
    emissiveIntensity: 0.35,
    roughness: 0.25,
  })
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.08, 8, 20), ringMat)
  ring.rotation.x = Math.PI / 2
  ring.position.y = 1.26
  group.add(ring)

  return { group, padMat, ringMat, pulse: 0, lane }
}

/**
 * 建立 020 跟我拍拍專屬 3D 歡樂派對拍手音樂舞台。
 * - 整合共用 `buildShowStage`（16:9 LED 大螢幕 + 1～8 隻動物選手與發光舞台座）
 * - 兩側加入雙喇叭音箱、發光立體音符柱、EQ 燈柱與彩色氣球柱
 * - 另配獨立 `PodiumRig` 頒獎台供賽後 3.0 秒慶祝
 */
export function buildCopyClapStage(players: RosterPlayer[]): CopyClapStage {
  const show = three.buildShowStage(players, {
    floorColor: 0x2e236c,
    wallColor: 0x1e1650,
    screenW: 13.6,
    screenH: 7.4,
  })

  // 1. 兩側巨型派對雙喇叭音箱
  const leftSpeaker = createSpeaker(-8.7, -3.7, 0)
  const rightSpeaker = createSpeaker(8.7, -3.7, 1)
  show.root.add(leftSpeaker.group, rightSpeaker.group)
  const speakers: [SpeakerRig, SpeakerRig] = [leftSpeaker, rightSpeaker]

  // 2. 兩側發光立體音符柱
  const notes: NoteSculpture[] = []
  const noteConfigs: { x: number; z: number; lane: 0 | 1; phase: number }[] = [
    { x: -10.8, z: -2.0, lane: 0, phase: 0 },
    { x: 10.8, z: -2.0, lane: 1, phase: 1.5 },
    { x: -9.8, z: 1.4, lane: 0, phase: 3.1 },
    { x: 9.8, z: 1.4, lane: 1, phase: 4.6 },
  ]
  for (const cfg of noteConfigs) {
    const built = createNotePost(cfg.x, cfg.z, cfg.lane, cfg.phase)
    show.root.add(built.root)
    notes.push(built.note)
  }

  // 3. 兩側外側再點綴彩色氣球柱（與 buildShowStage 內建氣球柱呼應）
  show.root.add(three.createBalloonPost(-11.4, 0.2, 1))
  show.root.add(three.createBalloonPost(11.4, 0.2, 4))

  // 4. 螢幕兩側低矮立體 EQ 節奏燈柱
  const eqBars: EqBar[] = []
  const eqColors = [0xff4d6d, 0xffd23f, 0x38bdf8, 0x4ade80]
  for (const side of [-1, 1] as const) {
    const lane: 0 | 1 = side === -1 ? 0 : 1
    for (let i = 0; i < 4; i++) {
      const baseH = 0.9 + (i % 3) * 0.35
      const col = eqColors[(i + (side === 1 ? 2 : 0)) % eqColors.length]
      const mat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: new THREE.Color(col),
        emissiveIntensity: 0.55,
        roughness: 0.3,
        flatShading: true,
      })
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1, 0.42), mat)
      mesh.position.set(side * (7.45 + i * 0.55), baseH / 2, -1.6 + i * 0.35)
      mesh.scale.y = baseH
      mesh.castShadow = true
      show.root.add(mesh)
      eqBars.push({ mesh, mat, baseH, phase: i * 0.8 + (side === 1 ? 2.1 : 0), lane })
    }
  }

  // 5. 舞台中後場雙節奏鼓（螢幕下方、動物後方，清晰標示左高音 / 右低音）
  const leftDrum = createStageDrum(-2.2, -2.5, 0)
  const rightDrum = createStageDrum(2.2, -2.5, 1)
  show.root.add(leftDrum.group, rightDrum.group)
  const drums: [StageDrum, StageDrum] = [leftDrum, rightDrum]

  // 6. 共用 3D 頒獎台（置於偏遠處，賽後切換鏡頭）
  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))

  const accentColors = [new THREE.Color(LANE_HEX_NUM[0]), new THREE.Color(LANE_HEX_NUM[1])]
  const goldColor = new THREE.Color(GOLD_HEX_NUM)

  return {
    show,
    speakers,
    notes,
    eqBars,
    drums,
    podium,
    pulseBeat(lane: 0 | 1, intensity = 1) {
      speakers[lane].pulse = Math.max(speakers[lane].pulse, intensity)
      // 另一側也給微幅共振
      speakers[1 - lane].pulse = Math.max(speakers[1 - lane].pulse, intensity * 0.32)
      drums[lane].pulse = Math.max(drums[lane].pulse, intensity)
    },
    update(dt: number, t: number, excited: boolean) {
      show.updateAmbient(dt, t)

      // 音箱脈動 + 閃金光
      for (const sp of speakers) {
        sp.pulse = Math.max(0, sp.pulse - dt * 3.8)
        const p = sp.pulse
        const s = 1 + p * 0.14
        sp.group.scale.set(s, 1 + p * 0.18, s)
        sp.woofer.position.z = 0.82 + p * 0.18
        sp.tweeter.position.z = 0.82 + p * 0.14
        sp.ringMat.emissive.copy(accentColors[sp.lane]).lerp(goldColor, Math.min(1, p * 1.1))
        sp.ringMat.emissiveIntensity = 0.4 + p * 1.5
      }

      // 雙鼓彈跳發光
      for (const dr of drums) {
        dr.pulse = Math.max(0, dr.pulse - dt * 4.2)
        const p = dr.pulse
        dr.group.scale.set(1 + p * 0.16, 1 - p * 0.12 + p * 0.18, 1 + p * 0.16)
        dr.padMat.emissiveIntensity = 0.2 + p * 1.35
        dr.ringMat.emissiveIntensity = 0.35 + p * 1.4
      }

      // 立體音符浮動旋轉 + 隨對應音箱彈跳
      for (const n of notes) {
        const p = speakers[n.lane].pulse
        n.group.position.y = n.baseY + Math.sin(t * 2.6 + n.phase) * 0.24 + p * 0.55
        n.group.rotation.y = Math.sin(t * 1.4 + n.phase) * 0.55
        const sc = 1 + p * 0.25
        n.group.scale.setScalar(sc)
        n.mat.emissiveIntensity = 0.4 + p * 1.2
      }

      // EQ 柱隨節奏起伏
      const amp = excited ? 0.9 : 0.42
      for (const eq of eqBars) {
        const p = speakers[eq.lane].pulse
        const wave = (0.5 + 0.5 * Math.sin(t * (excited ? 7.5 : 3.8) + eq.phase)) * amp
        const h = eq.baseH + wave + p * 1.55
        eq.mesh.scale.y = h
        eq.mesh.position.y = h / 2
        eq.mat.emissiveIntensity = 0.45 + p * 1.1
      }
    },
  }
}
