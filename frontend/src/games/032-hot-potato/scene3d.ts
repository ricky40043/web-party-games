import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'

function toonMat(color: number, roughness = 0.62, metalness = 0.06) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: true,
  })
}

export interface PlayerSlotVisual {
  id: string
  angle: number
  seatPos: THREE.Vector3
  outPos: THREE.Vector3
  facing: number
  padMesh: THREE.Mesh
  padMat: THREE.MeshStandardMaterial
  ringMesh: THREE.Mesh
  ringMat: THREE.MeshStandardMaterial
  beamMesh: THREE.Mesh
  beamMat: THREE.MeshBasicMaterial
  pulseRing: THREE.Mesh
  pulseMat: THREE.MeshBasicMaterial
  baseHex: number
}

interface TorchAnim {
  flameOuter: THREE.Mesh
  flameInner: THREE.Mesh
  light?: THREE.PointLight
  phase: number
}

interface SmokePuff {
  mesh: THREE.Mesh
  baseX: number
  baseY: number
  baseZ: number
  phase: number
  speed: number
  driftX: number
  driftZ: number
}

export interface BombRig {
  root: THREE.Group
  bodyMat: THREE.MeshStandardMaterial
  sparkOuter: THREE.Mesh
  sparkInner: THREE.Mesh
  tipLocal: THREE.Vector3
}

export interface ExplosionRig {
  root: THREE.Group
  coreMesh: THREE.Mesh
  coreMat: THREE.MeshBasicMaterial
  outerMesh: THREE.Mesh
  outerMat: THREE.MeshBasicMaterial
  ringMesh: THREE.Mesh
  ringMat: THREE.MeshBasicMaterial
}

export interface VolcanoArenaRefs {
  root: THREE.Group
  seatRadius: number
  arenaRadius: number
  slots: Map<string, PlayerSlotVisual>
  bomb: BombRig
  explosion: ExplosionRig
  updateAmbient(dt: number, t: number): void
  setHolderHighlight(holderId: string | null, alive: Set<string>, t: number, urgency: number): void
  updateBombVisual(t: number, urgency: number, held?: boolean): void
  updateExplosion(age: number | null, origin: THREE.Vector3): void
}

/**
 * 建立 032 燙手山芋專屬 3D 火山派對圓形競技場。
 * 依人數（1～8 人）動態調整圓形競技場半徑與玩家站位，確保畫面飽滿清晰。
 */
export function buildVolcanoArena(players: RosterPlayer[], random: () => number = Math.random): VolcanoArenaRefs {
  const root = new THREE.Group()
  let heldScale = 1
  const n = Math.max(1, players.length)
  const seatRadius = n <= 2 ? 4.2 : n <= 4 ? 5.2 : n <= 6 ? 6.2 : 7.0
  const arenaRadius = seatRadius + 2.5

  // ── 1. 岩漿湖底面（暖橘紅脈動發光） ──
  const lavaMat = new THREE.MeshStandardMaterial({
    color: 0xea580c,
    emissive: 0xdc2626,
    emissiveIntensity: 0.55,
    roughness: 0.35,
    metalness: 0.1,
    flatShading: true,
  })
  const lavaSea = new THREE.Mesh(new THREE.CylinderGeometry(72, 72, 0.6, 28), lavaMat)
  lavaSea.position.y = -2.1
  root.add(lavaSea)

  // 幾道岩漿亮紋環
  const lavaGlowRings: { mesh: THREE.Mesh; phase: number }[] = []
  for (let i = 0; i < 3; i++) {
    const r = arenaRadius + 4.5 + i * 5.2
    const m = new THREE.Mesh(
      new THREE.TorusGeometry(r, 0.25 + i * 0.08, 6, 36),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.28 }),
    )
    m.rotation.x = Math.PI / 2
    m.position.y = -1.75
    root.add(m)
    lavaGlowRings.push({ mesh: m, phase: i * 2.1 })
  }

  // ── 2. 雙層圓形石頭競技場平台 ──
  // 下層玄武岩台基
  const lowerBase = new THREE.Mesh(
    new THREE.CylinderGeometry(arenaRadius + 2.0, arenaRadius + 3.2, 1.5, 24),
    toonMat(0x292524, 0.85),
  )
  lowerBase.position.y = -1.15
  lowerBase.receiveShadow = true
  root.add(lowerBase)

  // 下層岩漿鑲邊
  const lowerTrim = new THREE.Mesh(
    new THREE.TorusGeometry(arenaRadius + 1.95, 0.16, 8, 40),
    new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 0.7,
      roughness: 0.35,
    }),
  )
  lowerTrim.rotation.x = Math.PI / 2
  lowerTrim.position.y = -0.38
  root.add(lowerTrim)

  // 上層石頭競技場主平台（頂面 y = 0）
  const upperBase = new THREE.Mesh(
    new THREE.CylinderGeometry(arenaRadius, arenaRadius + 0.55, 0.9, 28),
    toonMat(0x57534e, 0.78),
  )
  upperBase.position.y = -0.45
  upperBase.receiveShadow = true
  upperBase.castShadow = true
  root.add(upperBase)

  // 上層石台內圈鋪面（較亮暖石色，襯托角色與陰影）
  const innerFloor = new THREE.Mesh(
    new THREE.CylinderGeometry(arenaRadius - 0.6, arenaRadius - 0.6, 0.08, 28),
    toonMat(0x78716c, 0.72),
  )
  innerFloor.position.y = -0.02
  innerFloor.receiveShadow = true
  root.add(innerFloor)

  // 上層平台外圈石磚凸塊
  const stoneCount = 20
  const stoneMat = toonMat(0x44403c, 0.82)
  for (let i = 0; i < stoneCount; i++) {
    const a = (i / stoneCount) * Math.PI * 2
    const brick = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.24, 0.55), stoneMat)
    brick.position.set(Math.cos(a) * (arenaRadius - 0.22), 0.06, Math.sin(a) * (arenaRadius - 0.22))
    brick.rotation.y = -a + Math.PI / 2
    brick.receiveShadow = true
    brick.castShadow = true
    root.add(brick)
  }

  // 中央火山紋章圓盤
  const centerDisc = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 2.0, 0.12, 16), toonMat(0x3f3f46, 0.65))
  centerDisc.position.y = 0.02
  centerDisc.receiveShadow = true
  root.add(centerDisc)

  const centerCoreMat = new THREE.MeshStandardMaterial({
    color: 0xfb923c,
    emissive: 0xf97316,
    emissiveIntensity: 0.75,
    roughness: 0.3,
  })
  const centerCore = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.14, 12), centerCoreMat)
  centerCore.position.y = 0.03
  root.add(centerCore)

  // 順時針傳遞方向提示小箭頭（圍繞圓心）
  const arrowMat = new THREE.MeshStandardMaterial({
    color: 0xfde047,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.5,
    roughness: 0.35,
  })
  const dirRing = new THREE.Group()
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.55, 4), arrowMat)
    const r = 2.45
    cone.position.set(Math.cos(a) * r, 0.08, Math.sin(a) * r)
    // 沿順時針切線方向 (-sin(a), cos(a))
    cone.rotation.z = -Math.PI / 2
    cone.rotation.y = -a + Math.PI / 2
    dirRing.add(cone)
  }
  root.add(dirRing)

  // 暖橘環境點光源（從岩漿湖與舞台烘托氣氛）
  const lavaLight = new THREE.PointLight(0xff7b29, 2.2, 42, 1.5)
  lavaLight.position.set(0, 3.2, 0)
  root.add(lavaLight)

  // ── 3. 四周發光火把與派對氣球柱 ──
  const torches: TorchAnim[] = []
  const torchCount = 8
  for (let i = 0; i < torchCount; i++) {
    const a = (i / torchCount) * Math.PI * 2 + Math.PI / 8
    const r = arenaRadius + 1.15
    const tx = Math.cos(a) * r
    const tz = Math.sin(a) * r
    const torch = createTorch(tx, -0.4, tz, i * 0.9, i % 2 === 0)
    root.add(torch.group)
    torches.push(torch.anim)
  }

  // 氣球柱分佈在競技場左右與後方
  const balloonAngles = [-Math.PI * 0.78, -Math.PI * 0.58, -Math.PI * 0.42, -Math.PI * 0.22, Math.PI * 0.12, Math.PI * 0.88]
  balloonAngles.forEach((a, idx) => {
    const r = arenaRadius + 1.55
    const post = three.createBalloonPost(Math.cos(a) * r, Math.sin(a) * r, idx * 2)
    post.position.y = -0.45
    root.add(post)
  })

  // ── 4. 遠景冒煙 Low Poly 小火山與礁石 ──
  const smokes: SmokePuff[] = []
  const volcanoConfigs = [
    { x: -18, z: -26, r: 8.5, h: 12.5 },
    { x: 17, z: -28, r: 9.5, h: 14.5 },
    { x: 0, z: -34, r: 12.0, h: 18.0 },
    { x: -29, z: -8, r: 7.0, h: 9.5 },
    { x: 29, z: -6, r: 7.5, h: 10.2 },
  ]
  for (const vc of volcanoConfigs) {
    const v = createVolcano(vc.x, -2.0, vc.z, vc.r, vc.h, random)
    root.add(v.group)
    smokes.push(...v.smokes)
  }

  // 零星火山礁石
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + random() * 0.3
    const dist = arenaRadius + 6.5 + random() * 10
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.1 + random() * 1.4, 0),
      toonMat(0x44403c, 0.88),
    )
    rock.position.set(Math.cos(a) * dist, -1.6 + random() * 0.5, Math.sin(a) * dist)
    rock.scale.set(1.2, 0.75 + random() * 0.5, 1.1)
    rock.rotation.y = random() * Math.PI
    root.add(rock)
  }

  // ── 5. 玩家專屬發光圓盤、警戒光環與頭頂警告光柱 ──
  const slots = new Map<string, PlayerSlotVisual>()
  players.forEach((p, i) => {
    const angle = -Math.PI / 2 + (i / n) * Math.PI * 2
    const px = Math.cos(angle) * seatRadius
    const pz = Math.sin(angle) * seatRadius
    const outDist = arenaRadius + 0.55
    const ox = Math.cos(angle) * outDist
    const oz = Math.sin(angle) * outDist
    const facing = Math.atan2(-px, -pz)
    const baseHex = new THREE.Color(p.hex).getHex()

    const padMat = new THREE.MeshStandardMaterial({
      color: baseHex,
      emissive: baseHex,
      emissiveIntensity: 0.25,
      roughness: 0.45,
      flatShading: true,
    })
    const padMesh = new THREE.Mesh(new THREE.CylinderGeometry(1.08, 1.2, 0.12, 16), padMat)
    padMesh.position.set(px, 0.04, pz)
    padMesh.receiveShadow = true
    root.add(padMesh)

    const ringMat = new THREE.MeshStandardMaterial({
      color: baseHex,
      emissive: baseHex,
      emissiveIntensity: 0.65,
      roughness: 0.3,
    })
    const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.09, 8, 28), ringMat)
    ringMesh.rotation.x = Math.PI / 2
    ringMesh.position.set(px, 0.11, pz)
    root.add(ringMesh)

    // 拿炸彈時的頭頂垂直警告光柱
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xff2a2a,
      transparent: true,
      opacity: 0.0,
      side: THREE.BackSide, // 只畫人後面那半圈，光不會洗白人物
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const beamMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.35, 9.5, 14, 1, true), beamMat)
    beamMesh.renderOrder = -1 // 先於名牌畫，名牌不會泛白
    beamMesh.position.set(px, 4.8, pz)
    beamMesh.visible = false
    root.add(beamMesh)

    // 拿炸彈時的腳下脈衝擴散波環
    const pulseMat = new THREE.MeshBasicMaterial({
      color: 0xff4444,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const pulseRing = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.11, 8, 28), pulseMat)
    pulseRing.rotation.x = Math.PI / 2
    pulseRing.position.set(px, 0.14, pz)
    pulseRing.visible = false
    root.add(pulseRing)

    slots.set(p.id, {
      id: p.id,
      angle,
      seatPos: new THREE.Vector3(px, 0.1, pz),
      outPos: new THREE.Vector3(ox, -0.35, oz),
      facing,
      padMesh,
      padMat,
      ringMesh,
      ringMat,
      beamMesh,
      beamMat,
      pulseRing,
      pulseMat,
      baseHex,
    })
  })

  // ── 6. 3D 卡通黑圓大炸彈 ──
  const bomb = createBombRig()
  bomb.root.visible = false
  root.add(bomb.root)

  // ── 7. 3D 爆炸火球與衝擊波光環 ──
  const explosion = createExplosionRig()
  explosion.root.visible = false
  root.add(explosion.root)

  return {
    root,
    seatRadius,
    arenaRadius,
    slots,
    bomb,
    explosion,
    updateAmbient(dt, t) {
      // 岩漿海與中央徽章呼吸
      lavaMat.emissiveIntensity = 0.48 + Math.sin(t * 2.2) * 0.14
      centerCoreMat.emissiveIntensity = 0.65 + Math.sin(t * 3.8) * 0.2
      dirRing.rotation.y = -t * 0.55

      for (const lr of lavaGlowRings) {
        const s = 1 + Math.sin(t * 1.4 + lr.phase) * 0.03
        lr.mesh.scale.set(s, s, 1)
      }

      // 火把火焰跳動
      for (const tr of torches) {
        const flick = Math.sin(t * 14 + tr.phase) * 0.15 + Math.cos(t * 23 + tr.phase) * 0.08
        tr.flameOuter.scale.set(1 + flick * 0.5, 1.05 + flick, 1 + flick * 0.5)
        tr.flameOuter.rotation.y = t * 3 + tr.phase
        tr.flameInner.scale.set(1 - flick * 0.4, 1.0 + flick * 1.2, 1 - flick * 0.4)
        if (tr.light) {
          tr.light.intensity = 1.6 + flick * 1.1
        }
      }

      // 遠景火山冒煙循環上升
      for (const sm of smokes) {
        const cycle = (t * sm.speed + sm.phase) % 1
        sm.mesh.position.set(
          sm.baseX + sm.driftX * cycle * 4.5,
          sm.baseY + cycle * 9.5,
          sm.baseZ + sm.driftZ * cycle * 3.5,
        )
        const sc = 0.65 + cycle * 1.55
        sm.mesh.scale.setScalar(sc)
        const mat = sm.mesh.material as THREE.MeshStandardMaterial
        mat.opacity = Math.sin(cycle * Math.PI) * 0.58
      }
      void dt
    },

    setHolderHighlight(holderId, alive, t, urgency) {
      slots.forEach((slot, id) => {
        const isAlive = alive.has(id)
        const isHolder = id === holderId

        if (isHolder) {
          const flashRate = 8 + urgency * 18
          const pulse = 0.5 + 0.5 * Math.sin(t * flashRate)
          const dangerColor = pulse > 0.45 ? 0xff1e1e : 0xfacc15
          slot.padMat.color.setHex(0xef4444)
          slot.padMat.emissive.setHex(dangerColor)
          slot.padMat.emissiveIntensity = 0.85 + pulse * 0.75
          slot.ringMat.color.setHex(dangerColor)
          slot.ringMat.emissive.setHex(dangerColor)
          slot.ringMat.emissiveIntensity = 1.2 + pulse * 0.9
          const rScale = 1.12 + pulse * 0.14
          slot.ringMesh.scale.set(rScale, rScale, 1)

          // 頭頂紅色警告光柱
          slot.beamMesh.visible = true
          slot.beamMat.color.setHex(pulse > 0.5 ? 0xff2222 : 0xff7722)
          slot.beamMat.opacity = 0.22 + pulse * 0.22 + urgency * 0.14
          slot.beamMesh.rotation.y = t * 2.5

          // 腳下擴散警戒波環
          const wave = (t * (1.8 + urgency * 2.2)) % 1
          slot.pulseRing.visible = true
          const ps = 1.0 + wave * 1.05
          slot.pulseRing.scale.set(ps, ps, 1)
          slot.pulseMat.opacity = (1 - wave) * 0.85
        } else if (isAlive) {
          slot.padMat.color.setHex(slot.baseHex)
          slot.padMat.emissive.setHex(slot.baseHex)
          slot.padMat.emissiveIntensity = 0.22
          slot.ringMat.color.setHex(slot.baseHex)
          slot.ringMat.emissive.setHex(slot.baseHex)
          slot.ringMat.emissiveIntensity = 0.55
          slot.ringMesh.scale.set(1, 1, 1)
          slot.beamMesh.visible = false
          slot.pulseRing.visible = false
        } else {
          // 出局玩家圓盤變暗灰
          slot.padMat.color.setHex(0x334155)
          slot.padMat.emissive.setHex(0x000000)
          slot.padMat.emissiveIntensity = 0
          slot.ringMat.color.setHex(0x475569)
          slot.ringMat.emissive.setHex(0x000000)
          slot.ringMat.emissiveIntensity = 0
          slot.ringMesh.scale.set(0.95, 0.95, 1)
          slot.beamMesh.visible = false
          slot.pulseRing.visible = false
        }
      })
    },

    updateBombVisual(t, urgency, held = false) {
      // urgency: 0 (剛開始) -> 1 (快爆炸)
      const pulseFreq = 7 + urgency * 26
      const pulse = 0.5 + 0.5 * Math.sin(t * pulseFreq)
      // 捧在手上時縮小，才看得到拿的人
      heldScale += ((held ? 0.72 : 1) - heldScale) * 0.25
      const baseScale = heldScale * (1.0 + urgency * 0.32 + pulse * (0.04 + urgency * 0.16))
      const squash = 1 + Math.sin(t * pulseFreq * 1.2) * urgency * 0.08
      bomb.root.scale.set(baseScale * squash, baseScale / squash, baseScale * squash)

      // 隨剩餘時間越短越紅
      const red = urgency * (0.55 + pulse * 0.75)
      const green = urgency * urgency * pulse * 0.25
      bomb.bodyMat.emissive.setRGB(red, green, 0.02)

      // 引信火花高速旋轉閃爍
      const sp = 0.85 + Math.sin(t * 36) * 0.35 + urgency * 0.45
      bomb.sparkOuter.scale.setScalar(sp)
      bomb.sparkOuter.rotation.y = t * 14
      bomb.sparkOuter.rotation.z = t * 11
      bomb.sparkInner.scale.setScalar(sp * 0.65)
      bomb.sparkInner.rotation.x = -t * 16
    },

    updateExplosion(age, origin) {
      if (age === null || age < 0 || age > 1.15) {
        explosion.root.visible = false
        return
      }
      explosion.root.visible = true
      explosion.root.position.copy(origin)
      const k = age / 1.15
      const easeOut = 1 - Math.pow(1 - k, 3)

      // 內核亮黃白火球
      const coreScale = 0.6 + easeOut * 3.4
      explosion.coreMesh.scale.setScalar(coreScale)
      explosion.coreMat.opacity = Math.max(0, 1 - k * 1.45)

      // 外層紅橘火球
      const outerScale = 0.9 + easeOut * 4.9
      explosion.outerMesh.scale.setScalar(outerScale)
      explosion.outerMesh.rotation.y = age * 2.4
      explosion.outerMat.opacity = Math.max(0, (1 - k) * 0.88)

      // 水平衝擊波光環
      const ringScale = 0.8 + easeOut * 6.8
      explosion.ringMesh.scale.set(ringScale, ringScale, 1 + (1 - k) * 1.4)
      explosion.ringMat.opacity = Math.max(0, (1 - k) * 0.95)
    },
  }
}

function createTorch(x: number, y: number, z: number, phase: number, withLight: boolean) {
  const group = new THREE.Group()
  group.position.set(x, y, z)

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 0.5, 6), toonMat(0x44403c, 0.85))
  base.position.y = 0.25
  base.castShadow = true
  group.add(base)

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 2.3, 6), toonMat(0x78350f, 0.8))
  pole.position.y = 1.45
  pole.castShadow = true
  group.add(pole)

  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.22, 0.36, 7), toonMat(0x27272a, 0.5, 0.4))
  bowl.position.y = 2.68
  group.add(bowl)

  const flameOuter = new THREE.Mesh(
    new THREE.ConeGeometry(0.34, 0.92, 6),
    new THREE.MeshBasicMaterial({ color: 0xf97316 }),
  )
  flameOuter.position.y = 3.22
  group.add(flameOuter)

  const flameInner = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.22, 0),
    new THREE.MeshBasicMaterial({ color: 0xfef08a }),
  )
  flameInner.position.y = 3.05
  group.add(flameInner)

  let light: THREE.PointLight | undefined
  if (withLight) {
    light = new THREE.PointLight(0xff8c1a, 1.6, 13, 1.8)
    light.position.y = 3.5
    group.add(light)
  }

  return { group, anim: { flameOuter, flameInner, light, phase } }
}

function createVolcano(x: number, y: number, z: number, radius: number, height: number, random: () => number) {
  const group = new THREE.Group()
  group.position.set(x, y, z)

  const cone = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.26, radius, height, 8),
    toonMat(0x44403c, 0.88),
  )
  cone.position.y = height / 2
  group.add(cone)

  // 火山口發光岩漿
  const crater = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.24, radius * 0.2, 0.4, 8),
    new THREE.MeshBasicMaterial({ color: 0xff6b1a }),
  )
  crater.position.y = height - 0.12
  group.add(crater)

  // 幾團上升煙雲
  const smokes: SmokePuff[] = []
  const puffCount = 4
  for (let i = 0; i < puffCount; i++) {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      roughness: 0.95,
      transparent: true,
      opacity: 0.5,
      flatShading: true,
    })
    const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(radius * 0.2, 0), mat)
    const baseY = height + 0.5
    mesh.position.set(0, baseY, 0)
    group.add(mesh)
    smokes.push({
      mesh,
      baseX: (random() - 0.5) * radius * 0.14,
      baseY,
      baseZ: (random() - 0.5) * radius * 0.14,
      phase: i / puffCount + random() * 0.15,
      speed: 0.14 + random() * 0.06,
      driftX: (random() - 0.5) * 0.7,
      driftZ: -0.25 + (random() - 0.5) * 0.4,
    })
  }

  return { group, smokes }
}

function createBombRig(): BombRig {
  const root = new THREE.Group()

  // 黑圓球本體
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    emissive: 0x000000,
    roughness: 0.28,
    metalness: 0.35,
    flatShading: true,
  })
  const body = new THREE.Mesh(new THREE.DodecahedronGeometry(0.68, 2), bodyMat)
  body.castShadow = true
  root.add(body)

  // 卡通高光點
  const shine = new THREE.Mesh(
    new THREE.SphereGeometry(0.15, 7, 5),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.42 }),
  )
  shine.position.set(-0.26, 0.28, 0.46)
  shine.scale.set(1.2, 0.85, 0.5)
  root.add(shine)

  // 危險警示骷髏/紅腰帶環
  const band = new THREE.Mesh(
    new THREE.TorusGeometry(0.67, 0.055, 6, 20),
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.5, roughness: 0.35 }),
  )
  band.rotation.x = Math.PI / 2
  root.add(band)

  // 頂部金屬引信蓋帽
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.22, 8), toonMat(0x71717a, 0.35, 0.55))
  cap.position.y = 0.68
  cap.castShadow = true
  root.add(cap)

  // 彎曲棕色引信繩
  const fuseMat = toonMat(0xb45309, 0.85)
  const f1 = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.36, 6), fuseMat)
  f1.position.set(0.04, 0.94, 0)
  f1.rotation.z = -0.22
  root.add(f1)

  const f2 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.34, 6), fuseMat)
  f2.position.set(0.18, 1.16, 0.04)
  f2.rotation.z = -0.78
  root.add(f2)

  // 引信燃燒火花
  const tipLocal = new THREE.Vector3(0.32, 1.28, 0.06)
  const sparkOuter = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.24, 0),
    new THREE.MeshBasicMaterial({ color: 0xff4500 }),
  )
  sparkOuter.position.copy(tipLocal)
  root.add(sparkOuter)

  const sparkInner = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.16, 0),
    new THREE.MeshBasicMaterial({ color: 0xfef08a }),
  )
  sparkInner.position.copy(tipLocal)
  root.add(sparkInner)

  return { root, bodyMat, sparkOuter, sparkInner, tipLocal }
}

function createExplosionRig(): ExplosionRig {
  const root = new THREE.Group()

  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xfef9c3,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  })
  const coreMesh = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 1), coreMat)
  root.add(coreMesh)

  const outerMat = new THREE.MeshBasicMaterial({
    color: 0xff5722,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const outerMesh = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 1), outerMat)
  root.add(outerMesh)

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xfb923c,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(1, 0.14, 8, 28), ringMat)
  ringMesh.rotation.x = Math.PI / 2
  ringMesh.position.y = 0.25
  root.add(ringMesh)

  return { root, coreMesh, coreMat, outerMesh, outerMat, ringMesh, ringMat }
}
