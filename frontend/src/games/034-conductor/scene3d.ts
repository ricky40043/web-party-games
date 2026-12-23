import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import type { Grade } from './logic'

export interface ConductorBatonRig {
  pivot: THREE.Group
  arcMesh: THREE.Mesh
  arcMat: THREE.MeshBasicMaterial
  tipMat: THREE.MeshStandardMaterial
  swingTimer: number
  swingSide: number
  arcAlpha: number
  arcColor: number
}

interface FloatingNote {
  group: THREE.Group
  baseY: number
  phase: number
  mat: THREE.MeshStandardMaterial
}

interface RisingNoteParticle {
  group: THREE.Group
  mat: THREE.MeshStandardMaterial
  vy: number
  vx: number
  vz: number
  spin: number
  life: number
  maxLife: number
}

export interface ConcertHallRefs {
  stage: three.ShowStageRefs
  podium: three.PodiumRig
  batons: Map<string, ConductorBatonRig>
  /** 觸發單一拍點的樂團節拍彈跳 */
  pulseBeat(accent: boolean): void
  /** 觸發玩家揮棒與星光弧線、音符粒子 */
  triggerSwing(playerId: string, grade: Grade, side: number): void
  /** 觸發失誤時的樂團微震紅光 */
  triggerMissShake(): void
  /** 每幀更新音樂廳動態效果 */
  update(dt: number, now: number, harmony: number): void
  /** 清除動態粒子資源 */
  dispose(): void
}

const NOTE_COLORS = [0xffd43b, 0xfbbf24, 0xfde047, 0xf59e0b, 0xffec99]

function toonMat(color: number, roughness = 0.55, metalness = 0.08) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

function goldMat(roughness = 0.28, metalness = 0.55) {
  return new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0x92400e,
    emissiveIntensity: 0.18,
    roughness,
    metalness,
    flatShading: true,
  })
}

/** 建立 3D 音符幾何群組（八分音符造型） */
function createNoteMesh(mat: THREE.MeshStandardMaterial, scale = 1): THREE.Group {
  const g = new THREE.Group()
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), mat)
  head.scale.set(1.25, 0.9, 0.75)
  head.rotation.z = 0.3
  g.add(head)

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.85, 6), mat)
  stem.position.set(0.22, 0.42, 0)
  g.add(stem)

  const flag = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.07), mat)
  flag.position.set(0.38, 0.76, 0)
  flag.rotation.z = -0.35
  g.add(flag)

  g.scale.setScalar(scale)
  return g
}

/** 建立紅色劇院帷幕柱 */
function createCurtainPillar(x: number, z: number, height = 11.5): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  const velvet = toonMat(0x991b1b, 0.78, 0.04)
  const darkVelvet = toonMat(0x7f1d1d, 0.82, 0.04)
  const gold = goldMat(0.3, 0.5)

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2
    const fold = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.48, height, 7),
      i % 2 === 0 ? velvet : darkVelvet,
    )
    fold.position.set(Math.cos(a) * 0.34, height / 2, Math.sin(a) * 0.34)
    fold.castShadow = true
    fold.receiveShadow = true
    g.add(fold)
  }

  // 金色束帶與底座、柱頂裝飾
  const tie = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.12, 6, 14), gold)
  tie.rotation.x = Math.PI / 2
  tie.position.y = height * 0.4
  g.add(tie)

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.04, 0.6, 10), gold)
  base.position.y = 0.3
  g.add(base)

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 0.86, 0.55, 10), gold)
  cap.position.y = height + 0.15
  g.add(cap)

  return g
}

/** 建立華麗暖金水晶吊燈 */
function createChandelier(x: number, y: number, z: number, scale = 1): { group: THREE.Group; bulbs: THREE.MeshStandardMaterial[] } {
  const g = new THREE.Group()
  g.position.set(x, y, z)
  g.scale.setScalar(scale)

  const gold = goldMat(0.25, 0.65)
  const bulbs: THREE.MeshStandardMaterial[] = []

  // 吊鏈
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 6), gold)
  chain.position.y = 1.1
  g.add(chain)

  // 雙層金環
  const ringTop = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.07, 6, 16), gold)
  ringTop.rotation.x = Math.PI / 2
  ringTop.position.y = 0.2
  g.add(ringTop)

  const ringBot = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.08, 6, 20), gold)
  ringBot.rotation.x = Math.PI / 2
  ringBot.position.y = -0.35
  g.add(ringBot)

  // 中央垂墜水晶
  const dropMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfbbf24,
    emissiveIntensity: 0.9,
    roughness: 0.18,
  })
  bulbs.push(dropMat)
  const drop = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), dropMat)
  drop.position.y = -0.85
  g.add(drop)

  // 8 盞暖金燈球
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    const mat = new THREE.MeshStandardMaterial({
      color: 0xfffbeb,
      emissive: 0xfde047,
      emissiveIntensity: 0.85,
      roughness: 0.2,
    })
    bulbs.push(mat)
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 7, 6), mat)
    bulb.position.set(Math.cos(a) * 1.45, -0.18, Math.sin(a) * 1.45)
    g.add(bulb)

    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.45, 5), gold)
    spoke.position.set(Math.cos(a) * 0.72, -0.35, Math.sin(a) * 0.72)
    spoke.rotation.z = Math.PI / 2
    spoke.rotation.y = -a
    g.add(spoke)
  }

  return { group: g, bulbs }
}

/** 建立金色定音鼓組（Timpani） */
function createTimpani(x: number, z: number, facing: number): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  g.rotation.y = facing

  const copper = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    emissive: 0x78350f,
    emissiveIntensity: 0.14,
    roughness: 0.28,
    metalness: 0.62,
    flatShading: true,
  })
  const headMat = toonMat(0xfef3c7, 0.65, 0.02)
  const rimMat = goldMat(0.25, 0.6)
  const legMat = toonMat(0x1f2937, 0.5, 0.3)

  const sizes = [
    { ox: -0.78, oz: 0.15, r: 0.72, h: 1.05 },
    { ox: 0.78, oz: -0.15, r: 0.6, h: 0.96 },
  ]
  for (const s of sizes) {
    const drum = new THREE.Group()
    drum.position.set(s.ox, 0, s.oz)

    // 銅製半球鍋身
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(s.r, 12, 8, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55), copper)
    bowl.position.y = s.h
    bowl.castShadow = true
    drum.add(bowl)

    // 鼓面
    const head = new THREE.Mesh(new THREE.CylinderGeometry(s.r * 0.97, s.r * 0.97, 0.08, 14), headMat)
    head.position.y = s.h + 0.04
    drum.add(head)

    // 金色鼓框
    const rim = new THREE.Mesh(new THREE.TorusGeometry(s.r, 0.07, 6, 16), rimMat)
    rim.rotation.x = Math.PI / 2
    rim.position.y = s.h + 0.05
    drum.add(rim)

    // 3 支腳架
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, s.h, 6), legMat)
      leg.position.set(Math.cos(a) * s.r * 0.75, s.h * 0.45, Math.sin(a) * s.r * 0.75)
      drum.add(leg)
    }

    // 交叉鼓棒
    for (const side of [-1, 1]) {
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.75, 5), toonMat(0x92400e, 0.6))
      stick.position.set(side * 0.18, s.h + 0.16, 0.1)
      stick.rotation.z = side * 0.75
      stick.rotation.x = 0.25
      drum.add(stick)
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.075, 6, 5), headMat)
      tip.position.set(side * -0.08, s.h + 0.42, 0.02)
      drum.add(tip)
    }

    g.add(drum)
  }

  return g
}

/** 建立立體大提琴（Cello） */
function createCello(x: number, z: number, facing: number): { group: THREE.Group; bow: THREE.Group } {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  g.rotation.y = facing

  const wood = toonMat(0xb45309, 0.42, 0.08)
  const darkWood = toonMat(0x451a03, 0.6, 0.05)
  const gold = goldMat(0.3, 0.5)

  // 底座與尾針
  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.16, 10), darkWood)
  stand.position.y = 0.08
  g.add(stand)

  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.55, 6), gold)
  pin.position.y = 0.36
  g.add(pin)

  // 琴身（上下兩瓣 8 字形）
  const lowerBody = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.28, 12), wood)
  lowerBody.rotation.x = Math.PI / 2
  lowerBody.position.set(0, 1.15, 0)
  lowerBody.scale.set(1, 1, 1.08)
  lowerBody.castShadow = true
  g.add(lowerBody)

  const upperBody = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.5, 0.26, 12), wood)
  upperBody.rotation.x = Math.PI / 2
  upperBody.position.set(0, 1.92, 0)
  upperBody.scale.set(1, 1, 1.02)
  upperBody.castShadow = true
  g.add(upperBody)

  // 指板、琴頸與琴頭
  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.35, 0.14), darkWood)
  neck.position.set(0, 2.7, 0.12)
  g.add(neck)

  const scroll = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.05, 6, 10), wood)
  scroll.position.set(0, 3.42, 0.12)
  g.add(scroll)

  // 琴橋與琴弦
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.12), toonMat(0xfef3c7, 0.5))
  bridge.position.set(0, 1.35, 0.18)
  g.add(bridge)

  for (let i = -1.5; i <= 1.5; i += 1) {
    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 2.15, 4), gold)
    str.position.set(i * 0.045, 2.22, 0.21)
    g.add(str)
  }

  // 琴弓（可隨節拍橫向滑動）
  const bow = new THREE.Group()
  bow.position.set(0, 1.52, 0.28)
  const bowStick = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.65, 5), darkWood)
  bowStick.rotation.z = Math.PI / 2 + 0.08
  bow.add(bowStick)
  const bowHair = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.02, 0.03), toonMat(0xffffff, 0.4))
  bowHair.position.y = -0.05
  bowHair.rotation.z = 0.08
  bow.add(bowHair)
  g.add(bow)

  return { group: g, bow }
}

/** 建立金色法國號雕塑（French Horn） */
function createFrenchHorn(x: number, z: number, facing: number): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  g.rotation.y = facing

  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.78, 1.05, 10), toonMat(0x581c2c, 0.6))
  pedestal.position.y = 0.525
  pedestal.castShadow = true
  pedestal.receiveShadow = true
  g.add(pedestal)

  const trim = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.06, 6, 14), goldMat(0.25, 0.65))
  trim.rotation.x = Math.PI / 2
  trim.position.y = 1.04
  g.add(trim)

  const brass = goldMat(0.22, 0.72)
  const horn = new THREE.Group()
  horn.position.set(0, 2.05, 0)

  const outerCoil = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.1, 8, 22), brass)
  outerCoil.castShadow = true
  horn.add(outerCoil)

  const innerCoil = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.07, 7, 18), brass)
  horn.add(innerCoil)

  // 喇叭口
  const bell = new THREE.Mesh(new THREE.ConeGeometry(0.44, 0.85, 12, 1, true), brass)
  bell.position.set(0.58, -0.45, 0.15)
  bell.rotation.z = 0.9
  bell.rotation.x = 0.35
  bell.material.side = THREE.DoubleSide
  horn.add(bell)

  // 三顆按鍵閥
  for (let i = -1; i <= 1; i++) {
    const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.28, 7), brass)
    valve.position.set(i * 0.16, 0.06, 0.1)
    valve.rotation.x = Math.PI / 2
    horn.add(valve)
  }

  g.add(horn)
  return g
}

/** 建立木質指揮譜架上蓋（加裝於前排專屬桌台上） */
function createMusicStandTop(x: number, z: number): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0.96, z)

  const wood = toonMat(0x7c2d12, 0.58, 0.06)
  const gold = goldMat(0.3, 0.5)
  const paper = toonMat(0xfffbeb, 0.8, 0.0)

  // 支撐柱
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.42, 7), gold)
  stem.position.y = 0.21
  g.add(stem)

  // 傾斜木質譜板
  const board = new THREE.Group()
  board.position.set(0, 0.48, 0)
  board.rotation.x = -0.42

  const plate = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.68, 0.06), wood)
  plate.castShadow = true
  board.add(plate)

  const ledge = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.07, 0.14), gold)
  ledge.position.set(0, -0.32, 0.05)
  board.add(ledge)

  // 兩頁白色樂譜
  for (const side of [-1, 1]) {
    const page = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.54, 0.02), paper)
    page.position.set(side * 0.27, 0.02, 0.045)
    board.add(page)
  }

  g.add(board)
  return g
}

/** 建立掛載於角色右手側的 3D 發光金色指揮棒 + 金色星光弧線 */
function attachBatonToCharacter(ch: three.PartyCharacter): ConductorBatonRig {
  const pivot = new THREE.Group()
  // 角色面對 +Z 時，右手位於 -X（或 +X），掛於右側前方讓鏡頭清晰看見
  pivot.position.set(0.62, 1.32, 0.36)

  // 軟木握柄
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.28, 7), toonMat(0x92400e, 0.7))
  handle.position.y = 0.12
  pivot.add(handle)

  // 纖細金色棒身
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.042, 1.05, 7),
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 0.7,
      roughness: 0.2,
      metalness: 0.5,
    }),
  )
  shaft.position.y = 0.72
  pivot.add(shaft)

  // 發光星光棒尖
  const tipMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffd43b,
    emissiveIntensity: 1.2,
    roughness: 0.15,
  })
  const tip = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), tipMat)
  tip.position.y = 1.28
  pivot.add(tip)

  // 揮棒星光弧線（局部圓環，揮拍時閃現）
  const arcMat = new THREE.MeshBasicMaterial({
    color: 0xffd43b,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  const arcMesh = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.075, 6, 22, Math.PI * 0.85), arcMat)
  arcMesh.position.set(0, 0.18, 0.06)
  arcMesh.rotation.z = Math.PI * 0.12
  pivot.add(arcMesh)

  ch.root.add(pivot)
  ch.hold(pivot, { turn: three.HOLD_UPRIGHT, grip: new THREE.Vector3(0, 0.1, 0) })

  return {
    pivot,
    arcMesh,
    arcMat,
    tipMat,
    swingTimer: 0,
    swingSide: 1,
    arcAlpha: 0,
    arcColor: 0xffd43b,
  }
}

/**
 * 建立 034 小小指揮家專屬 3D 金色交響音樂廳舞台。
 */
export function buildConcertHall(
  scene: THREE.Scene,
  players: RosterPlayer[],
  random: () => number = Math.random,
): ConcertHallRefs {
  // 1. 以共用綜藝大螢幕舞台為基礎，改為深紅木舞台地板與酒紅劇院背景
  const stage = three.buildShowStage(players, {
    floorColor: 0x451a03,
    wallColor: 0x3b0a14,
    screenW: 13.8,
    screenH: 7.6,
  })
  scene.add(stage.root)

  // 2. 3D 頒獎台（置於偏遠區 z = 80）
  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
  scene.add(podium.group)

  // 3. 暖金劇院燈光與失誤紅光氛圍燈
  const warmLeft = new THREE.PointLight(0xffd27d, 1.35, 32)
  warmLeft.position.set(-8, 10.5, 2)
  stage.root.add(warmLeft)

  const warmRight = new THREE.PointLight(0xffd27d, 1.35, 32)
  warmRight.position.set(8, 10.5, 2)
  stage.root.add(warmRight)

  const missLight = new THREE.PointLight(0xff3b3b, 0, 28)
  missLight.position.set(0, 6.5, 4.5)
  stage.root.add(missLight)

  // 4. 紅色劇院帷幕柱與金色頂拱
  stage.root.add(createCurtainPillar(-9.8, -4.4, 12.2))
  stage.root.add(createCurtainPillar(9.8, -4.4, 12.2))
  stage.root.add(createCurtainPillar(-12.2, 0.2, 11.4))
  stage.root.add(createCurtainPillar(12.2, 0.2, 11.4))

  const archBeam = new THREE.Mesh(new THREE.BoxGeometry(22.5, 0.9, 1.4), toonMat(0x7f1d1d, 0.72))
  archBeam.position.set(0, 11.8, -4.4)
  stage.root.add(archBeam)

  const archGold = new THREE.Mesh(new THREE.BoxGeometry(22.8, 0.26, 1.52), goldMat(0.28, 0.55))
  archGold.position.set(0, 11.28, -4.35)
  stage.root.add(archGold)

  // 5. 頂部三盞暖金水晶吊燈
  const chandeliers = [
    createChandelier(-6.6, 11.2, 0.8, 0.92),
    createChandelier(0, 11.9, 1.8, 1.12),
    createChandelier(6.6, 11.2, 0.8, 0.92),
  ]
  const chandelierBulbs: THREE.MeshStandardMaterial[] = []
  for (const ch of chandeliers) {
    stage.root.add(ch.group)
    chandelierBulbs.push(...ch.bulbs)
  }

  // 6. 兩側 3D 交響樂團（定音鼓、大提琴、法國號雕塑）
  const orchestraGroup = new THREE.Group()
  stage.root.add(orchestraGroup)

  const timpaniLeft = createTimpani(-9.4, 1.6, 0.45)
  const timpaniRight = createTimpani(9.4, 1.6, -0.45)
  orchestraGroup.add(timpaniLeft, timpaniRight)

  const celloLeft = createCello(-8.9, -1.3, 0.55)
  const celloRight = createCello(8.9, -1.3, -0.55)
  orchestraGroup.add(celloLeft.group, celloRight.group)

  const hornLeft = createFrenchHorn(-10.8, -2.6, 0.35)
  const hornRight = createFrenchHorn(10.8, -2.6, -0.35)
  orchestraGroup.add(hornLeft, hornRight)

  const orchestraProps = [timpaniLeft, timpaniRight, celloLeft.group, celloRight.group, hornLeft, hornRight]

  // 7. 舞台周圍漂浮發光 3D 音符（隨拍點節奏彈跳發光）
  const floatingNotes: FloatingNote[] = []
  const notePositions: [number, number, number][] = [
    [-8.4, 4.2, -3.5],
    [-9.6, 6.4, -2.8],
    [-7.8, 8.2, -3.8],
    [-10.4, 4.8, 0.5],
    [8.4, 4.2, -3.5],
    [9.6, 6.4, -2.8],
    [7.8, 8.2, -3.8],
    [10.4, 4.8, 0.5],
  ]
  notePositions.forEach(([x, y, z], idx) => {
    const col = NOTE_COLORS[idx % NOTE_COLORS.length]
    const mat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 0.55,
      roughness: 0.25,
      metalness: 0.25,
      flatShading: true,
    })
    const group = createNoteMesh(mat, 0.88 + (idx % 3) * 0.14)
    group.position.set(x, y, z)
    stage.root.add(group)
    floatingNotes.push({ group, baseY: y, phase: idx * 0.85, mat })
  })

  // 8. 前排玩家加上木質指揮譜架與 3D 發光金色指揮棒
  const batons = new Map<string, ConductorBatonRig>()
  const n = Math.max(1, players.length)
  const span = Math.min(13.5, Math.max(3.6, (n - 1) * 2.15))

  players.forEach((p, i) => {
    const t = n === 1 ? 0.5 : i / (n - 1)
    const x = (t - 0.5) * span
    const arcZ = 1.6 + Math.abs(t - 0.5) * 1.4
    stage.root.add(createMusicStandTop(x, arcZ + 0.95))

    const ch = stage.chars.get(p.id)
    if (ch) {
      batons.set(p.id, attachBatonToCharacter(ch))
    }
  })

  // 9. 動態飄升音符粒子池
  const risingGroup = new THREE.Group()
  stage.root.add(risingGroup)
  const risingNotes: RisingNoteParticle[] = []

  let beatPulse = 0
  let beatAccent = false
  let missShake = 0

  function spawnRisingNotes(x: number, y: number, z: number, count: number, colorHex: number) {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 0.9,
        roughness: 0.2,
        transparent: true,
        opacity: 1,
        flatShading: true,
      })
      const group = createNoteMesh(mat, 0.45 + random() * 0.25)
      group.position.set(x + (random() - 0.5) * 0.7, y + random() * 0.4, z + (random() - 0.5) * 0.4)
      risingGroup.add(group)
      risingNotes.push({
        group,
        mat,
        vx: (random() - 0.5) * 1.2,
        vy: 1.8 + random() * 1.6,
        vz: (random() - 0.5) * 0.8,
        spin: (random() - 0.5) * 3.2,
        life: 0,
        maxLife: 0.95 + random() * 0.45,
      })
    }
  }

  return {
    stage,
    podium,
    batons,
    pulseBeat(accent: boolean) {
      beatPulse = 1
      beatAccent = accent
    },
    triggerSwing(playerId: string, grade: Grade, side: number) {
      const rig = batons.get(playerId)
      const ch = stage.chars.get(playerId)
      if (!rig || !ch) return

      rig.swingTimer = 0.34
      rig.swingSide = side
      if (grade === 'miss') {
        rig.arcAlpha = 0.55
        rig.arcColor = 0xff6b6b
      } else {
        rig.arcAlpha = grade === 'perfect' ? 1.0 : grade === 'good' ? 0.82 : 0.65
        rig.arcColor = grade === 'perfect' ? 0xffd43b : grade === 'good' ? 0x69db7c : 0x74c0fc
        const pos = ch.root.position
        const noteCount = grade === 'perfect' ? 4 : grade === 'good' ? 2 : 1
        spawnRisingNotes(pos.x + 0.4, pos.y + 2.1, pos.z + 0.3, noteCount, rig.arcColor)
      }
      rig.arcMat.color.setHex(rig.arcColor)
    },
    triggerMissShake() {
      missShake = 1
    },
    update(dt: number, now: number, harmony: number) {
      stage.updateAmbient(dt, now)

      // 節拍脈動衰減
      beatPulse = Math.max(0, beatPulse - dt * 3.8)
      missShake = Math.max(0, missShake - dt * 3.4)

      // 吊燈暖光隨和諧度與拍點閃耀
      const bulbGlow = 0.65 + harmony * 0.45 + beatPulse * (beatAccent ? 0.55 : 0.25)
      for (const b of chandelierBulbs) {
        b.emissiveIntensity = bulbGlow
      }
      warmLeft.intensity = 1.2 + harmony * 0.4 + beatPulse * 0.35
      warmRight.intensity = 1.2 + harmony * 0.4 + beatPulse * 0.35

      // 失誤時紅光閃爍與樂團微震
      missLight.intensity = missShake * 3.2
      if (missShake > 0.01) {
        orchestraGroup.position.x = Math.sin(now * 62) * 0.18 * missShake
      } else {
        orchestraGroup.position.x = 0
      }

      // 兩側交響樂器隨節拍輕微彈跳，大提琴弓橫向拉奏
      const bounceScale = 1 + beatPulse * (beatAccent ? 0.09 : 0.045)
      for (const prop of orchestraProps) {
        prop.scale.set(1, bounceScale, 1)
      }
      const bowSlide = Math.sin(now * 4.5) * 0.32
      celloLeft.bow.position.x = bowSlide
      celloRight.bow.position.x = -bowSlide

      // 兩側漂浮發光音符隨拍點彈跳旋轉
      for (const n of floatingNotes) {
        n.group.position.y = n.baseY + Math.sin(now * 2.4 + n.phase) * 0.32 + beatPulse * (beatAccent ? 0.45 : 0.22)
        n.group.rotation.y = Math.sin(now * 1.4 + n.phase) * 0.45
        n.mat.emissiveIntensity = 0.45 + harmony * 0.35 + beatPulse * (beatAccent ? 0.85 : 0.4)
      }

      // 指揮棒與星光弧線動畫
      batons.forEach((rig) => {
        if (rig.swingTimer > 0) {
          rig.swingTimer = Math.max(0, rig.swingTimer - dt)
          const p = 1 - rig.swingTimer / 0.34
          const sweep = Math.sin(p * Math.PI) * 1.15 * rig.swingSide
          rig.pivot.rotation.z = -0.35 * rig.swingSide + sweep
          rig.pivot.rotation.x = -0.25 + Math.sin(p * Math.PI) * 0.55
        } else {
          const idleZ = Math.sin(now * 3.2) * 0.14 - 0.18
          rig.pivot.rotation.z = THREE.MathUtils.lerp(rig.pivot.rotation.z, idleZ, Math.min(1, dt * 10))
          rig.pivot.rotation.x = THREE.MathUtils.lerp(rig.pivot.rotation.x, -0.15, Math.min(1, dt * 10))
        }

        if (rig.arcAlpha > 0) {
          rig.arcAlpha = Math.max(0, rig.arcAlpha - dt * 2.8)
          rig.arcMat.opacity = rig.arcAlpha
          const s = 0.85 + (1 - rig.arcAlpha) * 0.38
          rig.arcMesh.scale.setScalar(s)
          rig.arcMesh.rotation.z = rig.swingSide > 0 ? 0.15 : Math.PI * 0.25
        } else {
          rig.arcMat.opacity = 0
        }

        rig.tipMat.emissiveIntensity = 0.9 + beatPulse * 0.8 + rig.arcAlpha * 1.2
      })

      // 飄升音符粒子更新
      for (let i = risingNotes.length - 1; i >= 0; i--) {
        const rn = risingNotes[i]
        rn.life += dt
        if (rn.life >= rn.maxLife) {
          risingGroup.remove(rn.group)
          rn.group.traverse((obj) => {
            if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose()
          })
          rn.mat.dispose()
          risingNotes.splice(i, 1)
          continue
        }
        const ratio = rn.life / rn.maxLife
        rn.group.position.x += rn.vx * dt
        rn.group.position.y += rn.vy * dt
        rn.group.position.z += rn.vz * dt
        rn.group.rotation.y += rn.spin * dt
        rn.mat.opacity = Math.max(0, 1 - ratio * ratio)
      }
    },
    dispose() {
      for (const rn of risingNotes) {
        risingGroup.remove(rn.group)
        rn.group.traverse((obj) => {
          if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose()
        })
        rn.mat.dispose()
      }
      risingNotes.length = 0
    },
  }
}
