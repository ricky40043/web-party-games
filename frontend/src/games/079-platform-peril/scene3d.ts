import * as THREE from 'three'
import { three } from '@/sdk'
import { ARENA_BOTTOM, ARENA_CX, ARENA_CY, ARENA_LEFT, ARENA_RIGHT, ARENA_TOP, WARNING_DURATION, type Platform } from './logic'

/** 2D 邏輯座標（px）→ 3D 世界座標：x→x、y→z，比例 1/60 */
export const S = 1 / 60
export const LAVA_Y = -7
export const COOLDOWN_STEPS = 12

export function toWorldX(x: number) {
  return (x - ARENA_CX) * S
}
export function toWorldZ(y: number) {
  return (y - ARENA_CY) * S
}

const VANISH_FALL = 1.3
const REAPPEAR_ANIM = 0.35
const WARN_RED = new THREE.Color(0xff5c5c)
const WARN_YELLOW = new THREE.Color(0xffd166)

function toonMat(color: number | THREE.Color, roughness = 0.6, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

interface PlatformRig {
  group: THREE.Group
  topMat: THREE.MeshStandardMaterial
  sideMat: THREE.MeshStandardMaterial
  baseTop: THREE.Color
  baseSide: THREE.Color
  bar: THREE.Mesh
  ghost: THREE.LineSegments
  ghostMat: THREE.LineDashedMaterial
  jets: THREE.Mesh[]
  bobPhase: number
  spin: number
  /** 目前畫面上的平台頂面高度（升降），角色站上去時跟著 */
  topY: number
}

export interface PlayerRig {
  ring: THREE.Mesh
  ringMat: THREE.MeshBasicMaterial
  cool: THREE.Mesh
  shadow: THREE.Mesh
}

export interface PlatformPerilSceneRefs {
  root: THREE.Group
  podium: three.PodiumRig
  camPos: THREE.Vector3
  camLook: THREE.Vector3
  introCamPos: THREE.Vector3
  introCamLook: THREE.Vector3
  center: THREE.Vector3
  playerRigs: Map<string, PlayerRig>
  coolGeos: THREE.RingGeometry[]
  platformTopY(id: number): number
  syncPlatforms(platforms: readonly Platform[], now: number): void
  update(dt: number, t: number): void
}

export function buildPlatformPerilScene(
  platforms: readonly Platform[],
  playerIds: string[],
  playerHex: string[],
  random: () => number,
): PlatformPerilSceneRefs {
  const root = new THREE.Group()

  // ── 1. 岩漿海（低多邊形起伏，持續翻騰）──
  const lavaGeo = new THREE.PlaneGeometry(220, 160, 44, 32)
  lavaGeo.rotateX(-Math.PI / 2)
  const lavaPos = lavaGeo.attributes.position as THREE.BufferAttribute
  const lavaBase = new Float32Array(lavaPos.count * 2)
  for (let i = 0; i < lavaPos.count; i++) {
    lavaBase[i * 2] = lavaPos.getX(i)
    lavaBase[i * 2 + 1] = lavaPos.getZ(i)
  }
  const lavaMat = new THREE.MeshStandardMaterial({
    color: 0xff5a1f,
    emissive: 0xff3300,
    emissiveIntensity: 0.85,
    roughness: 0.55,
    flatShading: true,
  })
  const lava = new THREE.Mesh(lavaGeo, lavaMat)
  lava.position.set(0, LAVA_Y, -20)
  root.add(lava)

  // 岩漿上的黑色冷卻岩殼
  const crustMat = toonMat(0x3a2420, 0.9)
  const crustGeo = new THREE.DodecahedronGeometry(1, 0)
  const crusts = new THREE.InstancedMesh(crustGeo, crustMat, 40)
  const m4 = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const e = new THREE.Euler()
  for (let i = 0; i < 40; i++) {
    const s = 0.6 + random() * 1.6
    e.set(0, random() * 3, 0)
    q.setFromEuler(e)
    m4.compose(new THREE.Vector3((random() - 0.5) * 70, LAVA_Y + 0.1, -45 + random() * 60), q, new THREE.Vector3(s * 1.6, s * 0.25, s))
    crusts.setMatrixAt(i, m4)
  }
  root.add(crusts)

  // 遠方火山岩壁
  const cliffMat = toonMat(0x4a3330, 0.9)
  const cliffMat2 = toonMat(0x5e4038, 0.9)
  for (let i = 0; i < 16; i++) {
    const r = 5 + random() * 6
    const m = new THREE.Mesh(crustGeo, i % 2 ? cliffMat : cliffMat2)
    m.scale.set(r, 6 + random() * 9, r * 0.8)
    m.position.set(-60 + i * 8 + random() * 3, LAVA_Y + 2, -40 - random() * 8)
    m.rotation.y = random() * 3
    root.add(m)
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(crustGeo, i % 2 ? cliffMat : cliffMat2)
      const r = 4 + random() * 3
      m.scale.set(r, 5 + random() * 6, r)
      m.position.set(side * (25 + random() * 5), LAVA_Y + 1.5, -20 + i * 9)
      root.add(m)
    }
  }

  // 場地四角的玄武岩柱（提示可活動邊界）
  const pillarMat = toonMat(0x2f2a3a, 0.8)
  const pillarCap = new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xffa000, emissiveIntensity: 0.7, flatShading: true })
  const corners: [number, number][] = [
    [ARENA_LEFT, ARENA_TOP],
    [ARENA_RIGHT, ARENA_TOP],
    [ARENA_LEFT, ARENA_BOTTOM],
    [ARENA_RIGHT, ARENA_BOTTOM],
  ]
  for (const [x, y] of corners) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.6, 7, 6), pillarMat)
    p.position.set(toWorldX(x), LAVA_Y + 3.5 - 0.8, toWorldZ(y))
    root.add(p)
    const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 0), pillarCap)
    cap.position.set(toWorldX(x), -0.1, toWorldZ(y))
    root.add(cap)
  }

  // ── 2. 懸浮平台 ──
  const jetGeo = new THREE.ConeGeometry(0.28, 0.9, 6)
  const jetMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.9,
    transparent: true,
    opacity: 0.85,
    flatShading: true,
  })
  const barGeo = new THREE.PlaneGeometry(1, 1)
  const barMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false })
  const starShape = new THREE.Shape()
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2
    const r = i % 2 === 0 ? 0.9 : 0.38
    if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r)
    else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  const starMat = new THREE.MeshBasicMaterial({ color: 0xd4a72c, transparent: true, opacity: 0.55, depthWrite: false })

  const rigs: PlatformRig[] = platforms.map((pl, idx) => {
    const w = pl.w * S
    const d = pl.h * S
    const group = new THREE.Group()
    const baseTop = new THREE.Color(pl.colorTop)
    const baseSide = new THREE.Color(pl.colorSide)
    const topMat = toonMat(baseTop.clone(), 0.5)
    const sideMat = toonMat(baseSide.clone(), 0.6)
    topMat.emissive = new THREE.Color(0, 0, 0)
    const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.28, d), topMat)
    top.position.y = -0.14
    top.receiveShadow = true
    top.castShadow = true
    top.userData.skipDetailedPbr = true // every platform keeps its own colour; planks hid the start star
    group.add(top)
    const body = new THREE.Mesh(new THREE.BoxGeometry(w - 0.2, 0.7, d - 0.2), sideMat)
    body.position.y = -0.63
    group.add(body)
    const under = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(w, d) * 0.3, Math.min(w, d) * 0.12, 0.8, 6), sideMat)
    under.position.y = -1.38
    group.add(under)
    const jets: THREE.Mesh[] = []
    for (const [jx, jz] of [
      [-w * 0.32, -d * 0.3],
      [w * 0.32, -d * 0.3],
      [-w * 0.32, d * 0.3],
      [w * 0.32, d * 0.3],
    ]) {
      const j = new THREE.Mesh(jetGeo, jetMat)
      j.rotation.x = Math.PI
      j.position.set(jx, -1.3, jz)
      group.add(j)
      jets.push(j)
    }
    if (pl.isCenter) {
      const star = new THREE.Mesh(new THREE.ShapeGeometry(starShape), starMat)
      star.rotation.x = -Math.PI / 2
      star.position.y = 0.012
      star.scale.setScalar(Math.min(w, d) * 0.32)
      group.add(star)
    }
    const bar = new THREE.Mesh(barGeo, barMat)
    bar.rotation.x = -Math.PI / 2
    bar.position.set(0, 0.02, d * 0.36)
    bar.visible = false
    group.add(bar)
    root.add(group)

    // 消失後的虛線位置預告框（跟著平台軌跡移動）
    const ghostMat = new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.35, gapSize: 0.25, transparent: true, opacity: 0.75 })
    const ghost = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(w - 0.15, d - 0.15)), ghostMat)
    ghost.rotation.x = -Math.PI / 2
    ghost.computeLineDistances()
    ghost.visible = false
    root.add(ghost)

    return {
      group,
      topMat,
      sideMat,
      baseTop,
      baseSide,
      bar,
      ghost,
      ghostMat,
      jets,
      bobPhase: idx * 1.7,
      spin: (idx % 2 ? 1 : -1) * (1.2 + (idx % 3) * 0.6),
      topY: 0,
    }
  })

  // ── 3. 玩家腳下識別環、跳躍冷卻弧、空中落點影子 ──
  const ringGeo = new THREE.RingGeometry(0.5, 0.62, 28)
  const coolGeos: THREE.RingGeometry[] = []
  for (let k = 0; k <= COOLDOWN_STEPS; k++) {
    const len = Math.max(0.001, (k / COOLDOWN_STEPS) * Math.PI * 2)
    coolGeos.push(new THREE.RingGeometry(0.66, 0.78, 28, 1, Math.PI / 2, len))
  }
  const coolMat = new THREE.MeshBasicMaterial({ color: 0xffe875, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide })
  const shadowGeo = new THREE.CircleGeometry(0.5, 20)
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x0e2244, transparent: true, opacity: 0.35, depthWrite: false })
  const playerRigs = new Map<string, PlayerRig>()
  playerIds.forEach((id, i) => {
    const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(playerHex[i] ?? '#ffffff'), transparent: true, opacity: 0.85, depthWrite: false })
    const ring = new THREE.Mesh(ringGeo, ringMat)
    ring.rotation.x = -Math.PI / 2
    ring.renderOrder = 5
    root.add(ring)
    const cool = new THREE.Mesh(coolGeos[0], coolMat)
    cool.rotation.x = -Math.PI / 2
    cool.renderOrder = 6
    cool.visible = false
    root.add(cool)
    const shadow = new THREE.Mesh(shadowGeo, shadowMat)
    shadow.rotation.x = -Math.PI / 2
    shadow.renderOrder = 4
    shadow.visible = false
    root.add(shadow)
    playerRigs.set(id, { ring, ringMat, cool, shadow })
  })

  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 90))
  root.add(podium.group)
  const podiumBase = new THREE.Mesh(new THREE.CylinderGeometry(12, 6, 7, 8), cliffMat)
  podiumBase.position.set(0, -3.7, 90)
  root.add(podiumBase)

  const center = new THREE.Vector3(0, 0, 0)
  const camLook = new THREE.Vector3(0, -0.6, 0.6)
  const camPos = new THREE.Vector3(0, 23, 17.5)
  const introCamPos = new THREE.Vector3(18, 6, 26)
  const introCamLook = new THREE.Vector3(0, -2, 0)

  let lavaAcc = 0

  return {
    root,
    podium,
    camPos,
    camLook,
    introCamPos,
    introCamLook,
    center,
    playerRigs,
    coolGeos,

    platformTopY(id) {
      return rigs[id]?.topY ?? 0
    },

    syncPlatforms(list, now) {
      for (let i = 0; i < list.length; i++) {
        const pl = list[i]
        const rig = rigs[i]
        if (!rig) continue
        const wx = toWorldX(pl.x)
        const wz = toWorldZ(pl.y)
        // 非中央平台緩慢升降（純視覺，不影響判定）
        const bob = pl.isCenter ? 0 : Math.sin(now * 1.3 + rig.bobPhase) * 0.28
        rig.ghost.position.set(wx, 0.02, wz)

        if (pl.state === 'gone') {
          rig.ghost.visible = true
          rig.ghostMat.opacity = 0.45 + 0.3 * Math.sin(now * 6)
          const age = pl.goneAt === null ? VANISH_FALL : now - pl.goneAt
          if (age >= 0 && age < VANISH_FALL) {
            // 剛消失：翻轉著掉進岩漿
            rig.group.visible = true
            rig.group.position.set(wx, -0.5 * 9 * age * age, wz)
            rig.group.rotation.set(age * rig.spin * 0.6, 0, age * rig.spin)
            rig.topMat.color.copy(WARN_RED)
            rig.bar.visible = false
          } else {
            rig.group.visible = false
          }
          rig.topY = 0
          continue
        }

        rig.ghost.visible = false
        rig.group.visible = true
        let pop = 1
        let rise = 0
        if (pl.reappearedAt !== null) {
          const age = now - pl.reappearedAt
          if (age >= 0 && age < REAPPEAR_ANIM) {
            const t = age / REAPPEAR_ANIM
            pop = 0.65 + 0.35 * (1 - Math.pow(1 - t, 3))
            rise = -(1 - t) * 1.5
          }
        }
        rig.group.scale.set(pop, 1, pop)

        if (pl.state === 'warning') {
          const p = THREE.MathUtils.clamp(1 - pl.stateTimer / WARNING_DURATION, 0, 1)
          const amp = 0.04 + p * 0.11
          const ph = now * (34 + p * 26) + pl.id * 2.3
          const flashOn = Math.floor(now * (6 + p * 8)) % 2 === 0
          rig.group.position.set(wx + Math.sin(ph) * amp, bob + rise, wz + Math.cos(ph * 1.3) * amp)
          rig.group.rotation.set(Math.sin(ph * 0.6) * 0.03 * p, 0, Math.cos(ph * 0.8) * 0.03 * p)
          rig.topMat.color.copy(flashOn ? WARN_RED : WARN_YELLOW)
          rig.topMat.emissive.setRGB(flashOn ? 0.35 : 0.15, flashOn ? 0.05 : 0.1, 0)
          rig.sideMat.color.setHex(flashOn ? 0xb82424 : 0xc98816)
          rig.bar.visible = true
          rig.bar.scale.set(Math.max(0.05, pl.w * S * 0.78 * (1 - p)), 0.16, 1)
        } else {
          rig.group.position.set(wx, bob + rise, wz)
          rig.group.rotation.set(0, 0, 0)
          rig.topMat.color.copy(rig.baseTop)
          rig.topMat.emissive.setRGB(0, 0, 0)
          rig.sideMat.color.copy(rig.baseSide)
          rig.bar.visible = false
        }
        rig.topY = rig.group.position.y
        for (let j = 0; j < rig.jets.length; j++) {
          rig.jets[j].scale.y = 0.8 + 0.35 * Math.sin(now * 18 + j * 1.7 + i)
        }
      }
    },

    update(dt, t) {
      // 岩漿翻騰（每 2 幀更新一次頂點）
      lavaAcc += dt
      if (lavaAcc >= 1 / 30) {
        lavaAcc = 0
        for (let i = 0; i < lavaPos.count; i++) {
          const x = lavaBase[i * 2]
          const z = lavaBase[i * 2 + 1]
          lavaPos.setY(i, Math.sin(x * 0.35 + t * 1.6) * 0.35 + Math.cos(z * 0.4 + t * 1.2) * 0.3)
        }
        lavaPos.needsUpdate = true
        lavaGeo.computeVertexNormals()
        lavaMat.emissiveIntensity = 0.8 + 0.12 * Math.sin(t * 2.2)
      }
    },
  }
}
