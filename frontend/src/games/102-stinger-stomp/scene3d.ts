import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
import { createSurfaceTexture } from '@/sdk/three/procedural-textures'
import { FIELD, BOSS_R, JUMP_TIME, NEEDLE_R, type StingerStompLogic } from './logic'

const S = 0.02
const wx = (x: number) => (x - 960) * S
const wz = (y: number) => (y - 540) * S

function mat(color: THREE.ColorRepresentation, roughness = 0.45, metalness = 0.2, emissive = 0, emissiveIntensity = 0) {
  const m = new THREE.MeshStandardMaterial({ color, roughness, metalness })
  if (emissive) {
    m.emissive.set(emissive)
    m.emissiveIntensity = emissiveIntensity
  }
  return m
}

function addM(parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(geo, m)
  o.position.set(x, y, z)
  o.castShadow = true
  o.receiveShadow = true
  parent.add(o)
  return o
}

function camera() {
  // 微斜 3D 俯角，看清楚暗黑機甲黃蜂女皇的流線裝甲、光翼與皇家冠冕
  const c = new THREE.OrthographicCamera(-19.2, 19.2, 11.2, -11.2, 0.1, 140)
  c.position.set(0, 42, 12)
  c.lookAt(0, 0.2, 0.4)
  return c
}

export class BeeScene {
  readonly engine: three.PartyThreeEngine
  private cam = camera()
  private bee = new THREE.Group()
  private wings: THREE.Group[] = []
  private heroes = new Map<string, three.PartyCharacter>()
  private needles: THREE.Mesh[] = []
  private shadow: THREE.Mesh

  constructor(ctx: GameContext, flowers: { x: number; y: number; c: string; s: number }[]) {
    this.engine = new three.PartyThreeEngine(ctx.stage, { skyTop: 0x38bdf8, skyBottom: 0xbbf7d0 })
    this.engine.canvas.dataset.testid = 'stinger-stomp-3d'
    const s = this.engine.scene

    const grassTex = createSurfaceTexture('grass', 8)
    const outerGrass = new THREE.MeshStandardMaterial({ color: 0x4b873d, map: grassTex ?? undefined, roughness: 0.85 })
    const innerGrass = new THREE.MeshStandardMaterial({ color: 0x7bc257, map: grassTex ?? undefined, roughness: 0.8 })
    addM(s, new THREE.BoxGeometry(44, 0.4, 28), outerGrass, 0, -0.45, 0)
    addM(
      s,
      new THREE.BoxGeometry((FIELD.right - FIELD.left) * S, 0.18, (FIELD.bottom - FIELD.top) * S),
      innerGrass,
      wx((FIELD.left + FIELD.right) / 2),
      -0.06,
      wz((FIELD.top + FIELD.bottom) / 2),
    )

    const centerMat = mat(0xffc53d, 0.5, 0.05)
    flowers.forEach((f) => {
      const r = f.s * S
      const pMat = mat(f.c, 0.6, 0)
      for (let k = 0; k < 5; k++) {
        const a = (k * Math.PI * 2) / 5
        addM(s, new THREE.SphereGeometry(r * 0.7, 8, 6), pMat, wx(f.x) + Math.cos(a) * r, 0.12, wz(f.y) + Math.sin(a) * r)
      }
      addM(s, new THREE.SphereGeometry(r * 0.58, 8, 6), centerMat, wx(f.x), 0.18, wz(f.y))
    })

    // ── 重製：流線銳利「暗黑機甲黃蜂女皇（Cyber Hornet Queen）」 ──
    const R = BOSS_R * S
    const obsidian = mat(0x181826, 0.28, 0.55)
    const goldPlate = mat(0xfacc15, 0.24, 0.62, 0xb45309, 0.22)
    const visorGlow = mat(0x34d399, 0.12, 0.1, 0x10b981, 1.45)
    const plasmaRed = mat(0xff4d6d, 0.18, 0.2, 0xef4444, 1.4)
    const wingMat = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.55,
      roughness: 0.1,
      metalness: 0.25,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    })

    // 流線尖尾蜂腹（多段銳利裝甲錐節，取代原本胖橢圓球）
    const segSpecs = [
      { z: -0.25, r1: R * 0.58, r2: R * 0.72, len: 0.95, m: goldPlate },
      { z: 0.45, r1: R * 0.72, r2: R * 0.62, len: 0.85, m: obsidian },
      { z: 1.15, r1: R * 0.62, r2: R * 0.42, len: 0.85, m: goldPlate },
      { z: 1.78, r1: R * 0.42, r2: R * 0.16, len: 0.75, m: obsidian },
    ]
    for (const seg of segSpecs) {
      const m = addM(this.bee, new THREE.CylinderGeometry(seg.r1, seg.r2, seg.len, 10), seg.m, 0, 0.15, seg.z)
      m.rotation.x = Math.PI / 2
    }
    // 尾部赤紅電漿巨針
    const sting = addM(this.bee, new THREE.ConeGeometry(0.28, 1.35, 8), plasmaRed, 0, 0.1, 2.7)
    sting.rotation.x = Math.PI / 2

    // 裝甲胸腔 + 雙肩噴射裝甲引擎
    const thorax = addM(this.bee, new THREE.OctahedronGeometry(R * 0.58, 1), obsidian, 0, 0.35, -0.95)
    thorax.scale.set(1.05, 0.85, 1.15)
    for (const d of [-1, 1]) {
      const pod = addM(this.bee, new THREE.CylinderGeometry(0.24, 0.34, 1.05, 8), goldPlate, d * 1.12, 0.52, -0.82)
      pod.rotation.x = Math.PI / 2
      addM(this.bee, new THREE.SphereGeometry(0.2, 8, 6), visorGlow, d * 1.12, 0.52, -0.28)
    }

    // 銳利戰機頭盔 + V 字發光翡翠複眼面罩 + 女皇金冠
    const head = addM(this.bee, new THREE.ConeGeometry(R * 0.48, 1.25, 6), obsidian, 0, 0.32, -1.85)
    head.rotation.x = -Math.PI / 2
    const crownRing = addM(this.bee, new THREE.TorusGeometry(0.45, 0.08, 8, 18), goldPlate, 0, 0.92, -1.62)
    crownRing.rotation.x = Math.PI / 2
    for (let k = -1; k <= 1; k++) {
      addM(this.bee, new THREE.ConeGeometry(0.11, 0.46, 5), goldPlate, k * 0.32, 1.2, -1.62)
    }
    for (const d of [-1, 1]) {
      const visor = addM(this.bee, new THREE.BoxGeometry(0.55, 0.24, 0.52), visorGlow, d * 0.44, 0.42, -1.96)
      visor.rotation.y = -d * 0.42
      visor.rotation.z = -d * 0.18
      const ant = addM(this.bee, new THREE.ConeGeometry(0.06, 0.95, 6), goldPlate, d * 0.42, 0.65, -2.55)
      ant.rotation.x = -Math.PI / 2.4
      ant.rotation.z = -d * 0.35

      // 雙層刀鋒能量光翼（銳利稜角翅膀）
      for (const [layer, scale, zOff] of [[0, 1.0, -0.45], [1, 0.72, 0.25]] as const) {
        const wg = new THREE.Group()
        wg.position.set(d * 0.72, 0.78 - layer * 0.12, zOff)
        const blade = addM(wg, new THREE.BoxGeometry(2.65 * scale, 0.06, 0.92 * scale), wingMat, d * 1.32 * scale, 0, 0.18)
        blade.rotation.y = -d * 0.22
        const rib = addM(wg, new THREE.BoxGeometry(2.7 * scale, 0.09, 0.12), goldPlate, d * 1.32 * scale, 0.02, -0.22)
        rib.rotation.y = -d * 0.22
        wg.userData.side = d
        this.wings.push(wg)
        this.bee.add(wg)
      }
    }

    s.add(this.bee)

    this.shadow = addM(s, new THREE.TorusGeometry(R, 0.09, 8, 48), mat(0x1e3a1e, 0.8, 0), 0, 0.1, 0)
    this.shadow.rotation.x = Math.PI / 2

    ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      ch.root.scale.setScalar(0.68)
      ch.setLabelVisible(false)
      s.add(ch.root)
      this.heroes.set(p.id, ch)
    })
  }

  update(dt: number, now: number, L: StingerStompLogic) {
    const b = L.boss
    const alt = L.altitude()
    const tired = b.state === 'rest' || b.state === 'defeated'
    this.bee.position.set(wx(b.x), 1.35 + alt * 2.8, wz(b.y) - alt * 2.4)
    this.bee.rotation.y = -b.facing + Math.PI / 2
    this.bee.rotation.z = tired ? 0.18 : Math.sin(now * 6) * 0.05
    this.wings.forEach((w) => {
      const d = (w.userData.side as number) ?? 1
      w.rotation.z = d * (0.18 + Math.sin(now * (tired ? 5 : 44)) * (tired ? 0.12 : 0.55))
    })
    this.shadow.position.set(wx(b.x), 0.1, wz(b.y))
    this.shadow.scale.setScalar(1 - alt * 0.15)
    this.heroes.forEach((ch, id) => {
      const h = L.heroes.get(id)!
      const lift = h.air > 0 ? Math.sin((1 - h.air / JUMP_TIME) * Math.PI) * 70 : 0
      ch.root.position.set(wx(h.x), 0.12 + lift * S, wz(h.y - lift))
      if (Math.hypot(h.vx, h.vy) > 5) ch.setFacing(Math.atan2(h.vx, h.vy))
      ch.root.visible = h.stun > 0 || h.invuln <= 0 || Math.floor(now * 12) % 2 !== 0
      ch.setAnimation(h.stun > 0 ? 'hit' : h.air > 0 ? 'jump' : Math.hypot(h.vx, h.vy) > 20 ? 'run' : 'idle')
      ch.update(dt)
    })
    while (this.needles.length < L.needles.length) {
      const m = addM(this.engine.scene, new THREE.ConeGeometry(NEEDLE_R * S * 0.75, NEEDLE_R * S * 4.2, 8), mat(0xff4d6d, 0.25, 0.2, 0xef4444, 0.9))
      this.needles.push(m)
    }
    this.needles.forEach((m, i) => {
      const n = L.needles[i]
      m.visible = !!n
      if (n) {
        m.position.set(wx(n.x), 0.35, wz(n.y))
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(n.vx, 0, n.vy).normalize())
      }
    })
    this.engine.renderer?.render(this.engine.scene, this.cam)
  }

  dispose() {
    this.engine.dispose()
  }
}
