import * as THREE from 'three'
import type { RosterPlayer } from '@/sdk'

/** 煙火在 3D 世界中的垂直飛行範圍 */
export const LAUNCH_Y = 1.45
export const SKY_USABLE_Y = 12.8
export const LAUNCH_Z = -1.6
export const CHAR_Z = 0.85

const RAINBOW_COLORS = [0xff4d6d, 0xffd23f, 0x38bdf8, 0x4ade80, 0xc084fc, 0xff8c1a, 0x22d3ee, 0xf472b6]

function toonMat(color: number, roughness = 0.6, metalness = 0.06) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

export interface PlayerLauncherRig {
  playerId: string
  x: number
  colorHex: number
  tube: THREE.Group
  muzzleFlash: THREE.Mesh
  muzzleFlashAge: number
  rocket: THREE.Group
  rocketFlame: THREE.Mesh
  targetGroup: THREE.Group
  targetOuter: THREE.Mesh
  targetInner: THREE.Mesh
  targetOuterMat: THREE.MeshBasicMaterial
  targetInnerMat: THREE.MeshBasicMaterial
  reflectionMesh: THREE.Mesh
  reflectionMat: THREE.MeshBasicMaterial
  reflectionPower: number
  reflectionColor: THREE.Color
}

export interface LanternRef {
  group: THREE.Group
  baseRotZ: number
  phase: number
}

export interface StarRef {
  mesh: THREE.Mesh
  baseScale: number
  phase: number
}

export interface FireworkSceneRefs {
  root: THREE.Group
  slotX: number[]
  span: number
  launchers: Map<string, PlayerLauncherRig>
  lanterns: LanternRef[]
  stars: StarRef[]
  waterMesh: THREE.Mesh
  waterBaseY: Float32Array
  moonGlow: THREE.Mesh
  podiumLight: THREE.PointLight
  updateAmbient(dt: number, t: number): void
}

/**
 * 建立 3D 仲夏夜祭湖畔煙火大會場景（動態適配 1～8 人）。
 */
export function buildFireworkScene(players: RosterPlayer[], random: () => number): FireworkSceneRefs {
  const root = new THREE.Group()
  const n = Math.max(1, players.length)
  const spacing = n <= 3 ? 3.5 : n <= 5 ? 3.1 : n <= 6 ? 2.85 : 2.55
  const span = (n - 1) * spacing
  const slotX = players.map((_, i) => (i - (n - 1) / 2) * spacing)

  // ── 暖色祭典岸邊補光（讓夜空下的 3D 動物色彩明亮立體）──
  const shoreWarmLeft = new THREE.PointLight(0xffb74d, 2.2, 26, 1.4)
  shoreWarmLeft.position.set(-Math.max(4, span * 0.45), 4.2, 4.5)
  root.add(shoreWarmLeft)

  const shoreWarmRight = new THREE.PointLight(0xffb74d, 2.2, 26, 1.4)
  shoreWarmRight.position.set(Math.max(4, span * 0.45), 4.2, 4.5)
  root.add(shoreWarmRight)

  const shoreFrontFill = new THREE.DirectionalLight(0xffe0b2, 0.75)
  shoreFrontFill.position.set(0, 10, 18)
  root.add(shoreFrontFill)

  // 頒獎台區專屬暖色聚光（位於 z = 80）
  const podiumLight = new THREE.PointLight(0xfff3c4, 3.2, 34, 1.2)
  podiumLight.position.set(0, 9.5, 86)
  root.add(podiumLight)

  // ── 1. 繁星夜空與立體發光彎月 ──
  const stars: StarRef[] = []
  const starGeo = new THREE.OctahedronGeometry(0.14, 0)
  for (let i = 0; i < 130; i++) {
    const sx = (random() - 0.5) * 140
    const sy = 10 + random() * 44
    const sz = -45 - random() * 55
    const tint = i % 5 === 0 ? 0xfef08a : i % 7 === 0 ? 0xbae6fd : 0xffffff
    const sm = new THREE.Mesh(
      starGeo,
      new THREE.MeshBasicMaterial({ color: tint, transparent: true, opacity: 0.85 }),
    )
    const baseScale = 0.5 + random() * 1.15
    sm.position.set(sx, sy, sz)
    sm.scale.setScalar(baseScale)
    root.add(sm)
    stars.push({ mesh: sm, baseScale, phase: random() * Math.PI * 2 })
  }

  // 發光彎月（右上遠景）
  const moonGroup = new THREE.Group()
  moonGroup.position.set(22, 22, -52)
  const crescentShape = new THREE.Shape()
  crescentShape.absarc(0, 0, 3.2, 0.35, Math.PI * 2 - 0.35, false)
  crescentShape.absarc(1.25, 0.35, 2.55, Math.PI * 2 - 0.55, 0.55, true)
  const moonGeo = new THREE.ExtrudeGeometry(crescentShape, { depth: 0.35, bevelEnabled: false })
  const moonMesh = new THREE.Mesh(moonGeo, new THREE.MeshBasicMaterial({ color: 0xfef9c3 }))
  moonMesh.rotation.z = 0.25
  moonGroup.add(moonMesh)

  const moonGlow = new THREE.Mesh(
    new THREE.CircleGeometry(5.6, 24),
    new THREE.MeshBasicMaterial({
      color: 0xfde68a,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    }),
  )
  moonGlow.position.set(-0.2, 0, -0.4)
  moonGroup.add(moonGlow)
  root.add(moonGroup)

  // ── 2. 遠山剪影 ──
  const mountainConfigs = [
    { x: -46, z: -56, r: 19, h: 17, color: 0x16133a },
    { x: -24, z: -60, r: 22, h: 21, color: 0x1c1747 },
    { x: 2, z: -64, r: 25, h: 19, color: 0x141135 },
    { x: 28, z: -58, r: 21, h: 22, color: 0x1a1542 },
    { x: 50, z: -54, r: 18, h: 15, color: 0x16133a },
    // 較近一層暗紫山丘
    { x: -34, z: -42, r: 14, h: 9.5, color: 0x221b54 },
    { x: 36, z: -42, r: 15, h: 10.5, color: 0x221b54 },
  ]
  for (const m of mountainConfigs) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(m.r, m.h, 6), toonMat(m.color, 0.92, 0.02))
    cone.position.set(m.x, m.h * 0.5 - 0.6, m.z)
    cone.rotation.y = m.x * 0.17
    root.add(cone)
  }

  // ── 3. 波光倒影湖面 ──
  const waterGeo = new THREE.PlaneGeometry(140, 68, 36, 18)
  waterGeo.rotateX(-Math.PI / 2)
  const waterPos = waterGeo.attributes.position as THREE.BufferAttribute
  const waterBaseY = new Float32Array(waterPos.count)
  for (let i = 0; i < waterPos.count; i++) {
    waterBaseY[i] = waterPos.getY(i)
  }
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x0f2557,
    roughness: 0.22,
    metalness: 0.45,
    flatShading: true,
  })
  const waterMesh = new THREE.Mesh(waterGeo, waterMat)
  waterMesh.position.set(0, -0.35, -34)
  waterMesh.receiveShadow = true
  root.add(waterMesh)

  // 湖面月光波紋倒影
  for (let i = 0; i < 6; i++) {
    const ripple = new THREE.Mesh(
      new THREE.PlaneGeometry(4.2 - i * 0.45, 0.24),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.28 - i * 0.03 }),
    )
    ripple.rotation.x = -Math.PI / 2
    ripple.position.set(14 + Math.sin(i * 1.4) * 0.7, -0.28, -28 + i * 3.4)
    root.add(ripple)
  }

  // ── 4. 祭典湖畔木棧道與欄杆燈籠 ──
  const deckW = Math.max(24, span + 14)
  const deck = new THREE.Mesh(new THREE.BoxGeometry(deckW, 0.65, 6.2), toonMat(0x5c3a21, 0.85))
  deck.position.set(0, -0.325, 0.7)
  deck.receiveShadow = true
  root.add(deck)

  // 木棧道橫條紋裝飾板
  const plankCount = Math.floor(deckW / 1.4)
  for (let i = 0; i < plankCount; i++) {
    const px = -deckW / 2 + 0.7 + i * 1.4
    const plank = new THREE.Mesh(
      new THREE.BoxGeometry(1.22, 0.06, 5.9),
      toonMat(i % 2 === 0 ? 0x6f472b : 0x52331c, 0.85),
    )
    plank.position.set(px, 0.02, 0.7)
    plank.receiveShadow = true
    root.add(plank)
  }

  // 岸邊延伸草地（兩側）
  const grass = new THREE.Mesh(new THREE.BoxGeometry(140, 0.8, 22), toonMat(0x16382b, 0.92))
  grass.position.set(0, -0.55, 11)
  grass.receiveShadow = true
  root.add(grass)

  // 岸邊木欄杆與暖黃祭典燈籠串
  const lanterns: LanternRef[] = []
  const postStep = 4.2
  const halfRail = Math.max(10.5, span * 0.5 + 4.4)
  const postCount = Math.max(4, Math.round((halfRail * 2) / postStep))
  const postXs: number[] = []
  for (let i = 0; i <= postCount; i++) {
    const x = -halfRail + (i / postCount) * (halfRail * 2)
    postXs.push(x)
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.55, 6), toonMat(0x4a2c18, 0.8))
    post.position.set(x, 0.78, -2.2)
    post.castShadow = true
    root.add(post)

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.32), toonMat(0x7c2d12, 0.6))
    cap.position.set(x, 1.58, -2.2)
    root.add(cap)
  }

  // 橫木欄杆
  const railBar = new THREE.Mesh(new THREE.BoxGeometry(halfRail * 2, 0.1, 0.1), toonMat(0x6b3e21, 0.8))
  railBar.position.set(0, 1.15, -2.2)
  root.add(railBar)

  // 柱間垂墜暖黃／朱紅祭典燈籠
  for (let i = 0; i < postXs.length - 1; i++) {
    const x1 = postXs[i]
    const x2 = postXs[i + 1]
    const midX = (x1 + x2) * 0.5
    const lGroup = new THREE.Group()
    lGroup.position.set(midX, 1.15, -2.2)

    const isWarm = i % 2 === 0
    const bodyColor = isWarm ? 0xfef08a : 0xfb7185
    const emissiveColor = isWarm ? 0xf59e0b : 0xe11d48
    const lanternBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.44, 8),
      new THREE.MeshStandardMaterial({
        color: bodyColor,
        emissive: emissiveColor,
        emissiveIntensity: 0.95,
        roughness: 0.35,
      }),
    )
    lanternBody.position.y = -0.34
    lGroup.add(lanternBody)

    const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.08, 8), toonMat(0x1e293b, 0.5))
    topCap.position.y = -0.1
    const botCap = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.16, 0.08, 8), toonMat(0x1e293b, 0.5))
    botCap.position.y = -0.58
    lGroup.add(topCap, botCap)

    root.add(lGroup)
    lanterns.push({ group: lGroup, baseRotZ: 0, phase: i * 0.85 })
  }

  // ── 5. 兩側派對祭典屋台（攤位剪影）──
  const stallOffset = Math.max(12.2, span * 0.5 + 6.4)
  for (const side of [-1, 1]) {
    root.add(createFestivalStall(side * stallOffset, 0.2, side === -1 ? 0.25 : -0.25))
  }

  // ── 6. 每位玩家的 3D 彩色煙火發射筒、發光火箭彈與最高點目標環 ──
  const launchers = new Map<string, PlayerLauncherRig>()

  players.forEach((p, i) => {
    const x = slotX[i]
    const colorHex = new THREE.Color(p.hex).getHex()

    // 彩色發射筒底座 + 筒身
    const tube = new THREE.Group()
    tube.position.set(x, 0, LAUNCH_Z)

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.68, 0.28, 8), toonMat(0x334155, 0.55, 0.2))
    base.position.y = 0.14
    base.castShadow = true
    base.receiveShadow = true
    tube.add(base)

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 1.25, 10), toonMat(colorHex, 0.4, 0.18))
    barrel.position.y = 0.85
    barrel.castShadow = true
    tube.add(barrel)

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.065, 6, 12), toonMat(0xfacc15, 0.3, 0.35))
    rim.rotation.x = Math.PI / 2
    rim.position.y = 1.46
    tube.add(rim)

    const muzzleFlash = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0 }),
    )
    muzzleFlash.position.y = 1.56
    tube.add(muzzleFlash)

    root.add(tube)

    // 發光煙火彈（升空時顯示）
    const rocket = new THREE.Group()
    rocket.position.set(x, LAUNCH_Y, LAUNCH_Z)
    rocket.visible = false

    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 10, 8),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: colorHex,
        emissiveIntensity: 1.4,
        roughness: 0.2,
      }),
    )
    rocket.add(shell)

    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.46, 0),
      new THREE.MeshBasicMaterial({ color: 0xfef9c3, transparent: true, opacity: 0.65 }),
    )
    rocket.add(core)

    const rocketFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 1.35, 7),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.85 }),
    )
    rocketFlame.rotation.x = Math.PI
    rocketFlame.position.y = -0.82
    rocket.add(rocketFlame)

    root.add(rocket)

    // 🎯 夜空正上方「最佳引爆點（最高點）」雙層發光目標環
    const targetGroup = new THREE.Group()
    targetGroup.position.set(x, LAUNCH_Y + 8, LAUNCH_Z)
    targetGroup.visible = false

    const targetOuterMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
    const targetOuter = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.075, 8, 24), targetOuterMat)
    targetGroup.add(targetOuter)

    const targetInnerMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    })
    const targetInner = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.045, 6, 18), targetInnerMat)
    targetGroup.add(targetInner)

    // 十字準星小標記（四方向短刻度）
    for (let k = 0; k < 4; k++) {
      const tick = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.34, 0.04),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.78 }),
      )
      const a = (k * Math.PI) / 2
      tick.position.set(Math.cos(a) * 1.08, Math.sin(a) * 1.08, 0)
      tick.rotation.z = a + Math.PI / 2
      targetGroup.add(tick)
    }

    root.add(targetGroup)

    // 湖面對應倒影光斑（煙火綻放時閃耀）
    const reflectionMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
    const reflectionMesh = new THREE.Mesh(new THREE.CircleGeometry(2.8, 16), reflectionMat)
    reflectionMesh.rotation.x = -Math.PI / 2
    reflectionMesh.position.set(x, -0.26, -7.2)
    root.add(reflectionMesh)

    launchers.set(p.id, {
      playerId: p.id,
      x,
      colorHex,
      tube,
      muzzleFlash,
      muzzleFlashAge: 1,
      rocket,
      rocketFlame,
      targetGroup,
      targetOuter,
      targetInner,
      targetOuterMat,
      targetInnerMat,
      reflectionMesh,
      reflectionMat,
      reflectionPower: 0,
      reflectionColor: new THREE.Color(colorHex),
    })
  })

  return {
    root,
    slotX,
    span,
    launchers,
    lanterns,
    stars,
    waterMesh,
    waterBaseY,
    moonGlow,
    podiumLight,
    updateAmbient(dt: number, t: number) {
      // 星星閃爍
      for (const s of stars) {
        const pulse = 0.65 + 0.45 * Math.sin(t * 2.4 + s.phase)
        s.mesh.scale.setScalar(s.baseScale * pulse)
      }
      // 月暈微呼吸
      const mScale = 1 + Math.sin(t * 1.2) * 0.06
      moonGlow.scale.setScalar(mScale)
      // 燈籠隨夜風輕輕搖曳
      for (const l of lanterns) {
        l.group.rotation.z = l.baseRotZ + Math.sin(t * 2.2 + l.phase) * 0.09
      }
      // 湖面輕柔波浪
      const pos = waterMesh.geometry.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i)
        const vz = pos.getZ(i)
        pos.setY(i, waterBaseY[i] + Math.sin(vx * 0.25 + t * 1.8) * 0.06 + Math.cos(vz * 0.35 + t * 1.4) * 0.05)
      }
      pos.needsUpdate = true

      // 發射筒口閃光與湖面倒影衰減
      launchers.forEach((rig) => {
        if (rig.muzzleFlashAge < 0.35) {
          rig.muzzleFlashAge += dt
          const a = Math.max(0, 1 - rig.muzzleFlashAge / 0.35)
          ;(rig.muzzleFlash.material as THREE.MeshBasicMaterial).opacity = a * 0.9
          rig.muzzleFlash.scale.setScalar(0.8 + (1 - a) * 1.4)
        } else {
          ;(rig.muzzleFlash.material as THREE.MeshBasicMaterial).opacity = 0
        }

        if (rig.reflectionPower > 0) {
          rig.reflectionPower = Math.max(0, rig.reflectionPower - dt * 0.85)
          rig.reflectionMat.opacity = rig.reflectionPower * 0.55
          rig.reflectionMat.color.copy(rig.reflectionColor)
          const sc = 0.8 + (1 - rig.reflectionPower) * 0.7
          rig.reflectionMesh.scale.set(sc, sc * 1.5, 1)
        } else {
          rig.reflectionMat.opacity = 0
        }
      })
    },
  }
}

/** 建立祭典木造屋台攤位剪影 */
function createFestivalStall(x: number, z: number, rotY: number): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  g.rotation.y = rotY

  // 攤位木柱與櫃檯
  const counter = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.15, 1.6), toonMat(0x5c341d, 0.8))
  counter.position.y = 0.58
  g.add(counter)

  for (const sx of [-1.45, 1.45]) {
    for (const sz of [-0.68, 0.68]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.8, 0.16), toonMat(0x4a2511, 0.85))
      post.position.set(sx, 1.4, sz)
      g.add(post)
    }
  }

  // 紅白祭典斜屋頂
  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.55, 1.1, 4), toonMat(0xdc2626, 0.6))
  roof.rotation.y = Math.PI / 4
  roof.position.y = 3.25
  roof.scale.set(1.15, 1, 0.72)
  g.add(roof)

  // 屋台暖黃招牌燈箱
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(2.5, 0.42, 0.16),
    new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.9,
    }),
  )
  sign.position.set(0, 2.52, 0.78)
  g.add(sign)

  return g
}

interface BurstParticle {
  mesh: THREE.Mesh
  vx: number
  vy: number
  vz: number
  life: number
  maxLife: number
  gravity: number
  baseScale: number
  twinklePhase: number
}

interface ShockRing {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  life: number
  maxLife: number
  maxScale: number
}

interface FlashLight {
  light: THREE.PointLight
  life: number
  maxLife: number
  maxIntensity: number
}

interface FloatingBadge {
  sprite: THREE.Sprite
  life: number
  maxLife: number
  vy: number
}

/**
 * 專屬 3D 立體球形煙火爆發系統（含雙層彩虹煙火、衝擊光環、夜空點光源與浮空得分文字）。
 */
export class FireworkBurstSystem {
  readonly group = new THREE.Group()
  private particles: BurstParticle[] = []
  private rings: ShockRing[] = []
  private lights: FlashLight[] = []
  private badges: FloatingBadge[] = []

  private orbGeo = new THREE.OctahedronGeometry(0.18, 0)
  private ringGeo = new THREE.TorusGeometry(1, 0.08, 8, 28)

  constructor(private random: () => number = Math.random) {}

  /**
   * 在指定 3D 座標綻放立體球形煙火。
   * - points >= 85：雙層巨型彩虹煙火 + 雙重光環 + 耀眼點光源
   * - points >= 45：華麗單層球形煙火 + 光環 + 點光源
   * - points > 0：小型火花
   * - points === 0：啞彈小火花掉落
   */
  spawnBurst(
    x: number,
    y: number,
    z: number,
    playerColorHex: number,
    points: number,
    showBadge = true,
  ) {
    const perfect = points >= 85
    const great = points >= 45 && points < 85
    const weak = points > 0 && points < 45

    if (perfect) {
      // 外層巨型彩虹立體球（Fibonacci 球面分佈）
      this.spawnSphereShell(x, y, z, 40, 6.2, 1.45, playerColorHex, true, 1.25)
      // 內層耀眼金白核心球
      this.spawnSphereShell(x, y, z, 18, 3.2, 1.15, 0xfef08a, false, 1.05)
      this.spawnRing(x, y, z, 0xfef08a, 4.6, 0.65)
      this.spawnRing(x, y, z, playerColorHex, 6.2, 0.85)
      this.spawnFlashLight(x, y, z, playerColorHex, 11, 1.0)
    } else if (great) {
      this.spawnSphereShell(x, y, z, 28, 4.6, 1.25, playerColorHex, false, 1.05)
      this.spawnSphereShell(x, y, z, 10, 2.2, 0.9, 0xffffff, false, 0.85)
      this.spawnRing(x, y, z, playerColorHex, 3.8, 0.65)
      this.spawnFlashLight(x, y, z, playerColorHex, 7.5, 0.8)
    } else if (weak) {
      this.spawnSphereShell(x, y, z, 14, 2.7, 0.9, playerColorHex, false, 0.8)
      this.spawnRing(x, y, z, playerColorHex, 2.0, 0.45)
      this.spawnFlashLight(x, y, z, playerColorHex, 3.5, 0.45)
    } else {
      // 啞彈：零星暗火花往下墜
      for (let i = 0; i < 8; i++) {
        const mat = new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0x94a3b8 : 0xf97316,
          transparent: true,
          opacity: 0.85,
        })
        const mesh = new THREE.Mesh(this.orbGeo, mat)
        mesh.position.set(x, y, z)
        this.group.add(mesh)
        const a = this.random() * Math.PI * 2
        const sp = 0.6 + this.random() * 1.4
        this.particles.push({
          mesh,
          vx: Math.cos(a) * sp,
          vy: 0.4 + this.random() * 0.9,
          vz: Math.sin(a) * sp,
          life: 0,
          maxLife: 0.75 + this.random() * 0.3,
          gravity: -7.5,
          baseScale: 0.55,
          twinklePhase: this.random() * Math.PI * 2,
        })
      }
    }

    if (showBadge) {
      const label = perfect ? `🎆 +${points}` : great ? `✨ +${points}` : points > 0 ? `+${points}` : '💨 +0'
      const color = perfect ? '#fde047' : great ? '#7dd3fc' : points > 0 ? '#ffffff' : '#cbd5e1'
      this.spawnScoreBadge(x, y + (perfect ? 2.4 : 1.5), z + 0.6, label, color, perfect)
    }
  }

  private spawnSphereShell(
    x: number,
    y: number,
    z: number,
    count: number,
    speed: number,
    maxLife: number,
    baseColorHex: number,
    rainbow: boolean,
    scale: number,
  ) {
    const goldenAngle = Math.PI * (3 - Math.sqrt(5))
    for (let i = 0; i < count; i++) {
      const fy = 1 - (i / Math.max(1, count - 1)) * 2
      const radiusAtY = Math.sqrt(Math.max(0, 1 - fy * fy))
      const theta = goldenAngle * i + this.random() * 0.25
      const dx = Math.cos(theta) * radiusAtY
      const dz = Math.sin(theta) * radiusAtY
      const sp = speed * (0.82 + this.random() * 0.36)

      const color = rainbow
        ? RAINBOW_COLORS[i % RAINBOW_COLORS.length]
        : i % 4 === 0
          ? 0xfef9c3
          : baseColorHex

      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 1,
      })
      const mesh = new THREE.Mesh(this.orbGeo, mat)
      mesh.position.set(x, y, z)
      this.group.add(mesh)

      this.particles.push({
        mesh,
        vx: dx * sp,
        vy: fy * sp,
        vz: dz * sp,
        life: 0,
        maxLife: maxLife * (0.85 + this.random() * 0.3),
        gravity: -2.4,
        baseScale: scale * (0.75 + this.random() * 0.45),
        twinklePhase: this.random() * Math.PI * 2,
      })
    }
  }

  private spawnRing(x: number, y: number, z: number, colorHex: number, maxScale: number, maxLife: number) {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    })
    const mesh = new THREE.Mesh(this.ringGeo, mat)
    mesh.position.set(x, y, z)
    mesh.scale.setScalar(0.2)
    this.group.add(mesh)
    this.rings.push({ mesh, mat, life: 0, maxLife, maxScale })
  }

  private spawnFlashLight(x: number, y: number, z: number, colorHex: number, maxIntensity: number, maxLife: number) {
    // 限制同時最多 6 盞動態點光源，避免 WebGL shader 負擔
    if (this.lights.length >= 6) {
      const oldest = this.lights.shift()!
      this.group.remove(oldest.light)
    }
    const light = new THREE.PointLight(colorHex, maxIntensity, 30, 1.3)
    light.position.set(x, y, z + 1.5)
    this.group.add(light)
    this.lights.push({ light, life: 0, maxLife, maxIntensity })
  }

  private spawnScoreBadge(x: number, y: number, z: number, text: string, color: string, large: boolean) {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 96
    const g = canvas.getContext('2d')
    if (g) {
      g.clearRect(0, 0, 256, 96)
      g.fillStyle = 'rgba(15, 23, 42, 0.78)'
      g.strokeStyle = color
      g.lineWidth = 6
      g.beginPath()
      g.roundRect(14, 14, 228, 68, 34)
      g.fill()
      g.stroke()

      g.fillStyle = color
      g.font = `900 ${large ? 38 : 34}px "PingFang TC", "Noto Sans TC", system-ui, sans-serif`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(text, 128, 50)
    }
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })
    const sprite = new THREE.Sprite(mat)
    sprite.position.set(x, y, z)
    sprite.scale.set(large ? 3.2 : 2.6, large ? 1.2 : 0.98, 1)
    this.group.add(sprite)
    this.badges.push({ sprite, life: 0, maxLife: 1.45, vy: 1.1 })
  }

  update(dt: number) {
    // 1. 球形煙火粒子（帶空氣阻力與垂墜感）
    const drag = Math.pow(0.28, dt)
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]
      p.life += dt
      if (p.life >= p.maxLife) {
        this.group.remove(p.mesh)
        ;(p.mesh.material as THREE.Material).dispose()
        this.particles.splice(i, 1)
        continue
      }
      p.vx *= drag
      p.vy = p.vy * drag + p.gravity * dt
      p.vz *= drag
      p.mesh.position.x += p.vx * dt
      p.mesh.position.y += p.vy * dt
      p.mesh.position.z += p.vz * dt
      p.mesh.rotation.x += dt * 4
      p.mesh.rotation.y += dt * 5

      const t = p.life / p.maxLife
      const twinkle = 0.72 + 0.28 * Math.sin(p.life * 24 + p.twinklePhase)
      const fade = Math.max(0, 1 - t * t)
      ;(p.mesh.material as THREE.MeshBasicMaterial).opacity = fade * twinkle
      p.mesh.scale.setScalar(Math.max(0.02, p.baseScale * (1 - t * 0.55) * twinkle))
    }

    // 2. 衝擊光環
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]
      r.life += dt
      if (r.life >= r.maxLife) {
        this.group.remove(r.mesh)
        r.mat.dispose()
        this.rings.splice(i, 1)
        continue
      }
      const t = r.life / r.maxLife
      const ease = 1 - Math.pow(1 - t, 3)
      r.mesh.scale.setScalar(0.2 + ease * r.maxScale)
      r.mat.opacity = Math.max(0, (1 - t) * 0.85)
    }

    // 3. 夜空閃耀點光源
    for (let i = this.lights.length - 1; i >= 0; i--) {
      const fl = this.lights[i]
      fl.life += dt
      if (fl.life >= fl.maxLife) {
        this.group.remove(fl.light)
        this.lights.splice(i, 1)
        continue
      }
      const t = fl.life / fl.maxLife
      fl.light.intensity = fl.maxIntensity * Math.pow(1 - t, 2)
    }

    // 4. 浮空得分氣泡
    for (let i = this.badges.length - 1; i >= 0; i--) {
      const b = this.badges[i]
      b.life += dt
      if (b.life >= b.maxLife) {
        this.group.remove(b.sprite)
        const mat = b.sprite.material as THREE.SpriteMaterial
        mat.map?.dispose()
        mat.dispose()
        this.badges.splice(i, 1)
        continue
      }
      const t = b.life / b.maxLife
      b.sprite.position.y += b.vy * dt * (1 - t * 0.5)
      ;(b.sprite.material as THREE.SpriteMaterial).opacity = t > 0.65 ? Math.max(0, (1 - t) / 0.35) : 1
    }
  }

  dispose() {
    for (const p of this.particles) {
      this.group.remove(p.mesh)
      ;(p.mesh.material as THREE.Material).dispose()
    }
    this.particles = []
    for (const r of this.rings) {
      this.group.remove(r.mesh)
      r.mat.dispose()
    }
    this.rings = []
    for (const fl of this.lights) {
      this.group.remove(fl.light)
    }
    this.lights = []
    for (const b of this.badges) {
      this.group.remove(b.sprite)
      const mat = b.sprite.material as THREE.SpriteMaterial
      mat.map?.dispose()
      mat.dispose()
    }
    this.badges = []
    this.orbGeo.dispose()
    this.ringGeo.dispose()
  }
}
