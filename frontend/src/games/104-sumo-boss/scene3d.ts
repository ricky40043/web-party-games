import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
import { createSurfaceTexture } from '@/sdk/three/procedural-textures'
import { CY, RING_R, BOSS_R, type SumoBossLogic } from './logic'

const S = 0.02
const wx = (x: number) => (x - 960) * S
const wz = (y: number) => (y - 540) * S

function mat(color: THREE.ColorRepresentation, roughness = 0.5, metalness = 0.12, emissive = 0, emissiveIntensity = 0) {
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
  // 微斜 3D 英雄俯角：清楚展現雷神橫綱正面霸氣與立體肌肉、雷神鼓環，同時維持完整土俵戰場對齊
  const c = new THREE.OrthographicCamera(-19.2, 19.2, 11.4, -11.4, 0.1, 140)
  c.position.set(0, 42, 14)
  c.lookAt(0, 0.4, 0.6)
  return c
}

export class SumoScene {
  readonly engine: three.PartyThreeEngine
  private cam = camera()
  private boss = new THREE.Group()
  private thunderRing = new THREE.Group()
  private leftArm = new THREE.Group()
  private rightArm = new THREE.Group()
  private chars = new Map<string, three.PartyCharacter>()
  private edge: THREE.Mesh

  constructor(ctx: GameContext) {
    this.engine = new three.PartyThreeEngine(ctx.stage, { skyTop: 0x3b1d5a, skyBottom: 0xd97706 })
    this.engine.canvas.dataset.testid = 'sumo-boss-3d'
    const s = this.engine.scene
    const R = RING_R * S
    const z = wz(CY)

    // 祭典木質道場地板 + 沙土紋理土俵 + 四角朱紅金漆柱與發光燈籠
    const woodTex = createSurfaceTexture('wood', 8)
    const sandTex = createSurfaceTexture('sand', 4)
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x8c5a32, map: woodTex ?? undefined, roughness: 0.72, metalness: 0.06 })
    const dohyoMat = new THREE.MeshStandardMaterial({ color: 0xecd09e, map: sandTex ?? undefined, roughness: 0.85 })
    const platformMat = mat(0x6b4423, 0.75, 0.08)

    addM(s, new THREE.BoxGeometry(42, 0.4, 28), woodMat, 0, -0.35, z)
    addM(s, new THREE.BoxGeometry((RING_R + 75) * S * 2, 0.56, (RING_R + 55) * S * 2), platformMat, 0, -0.18, z)
    addM(s, new THREE.CylinderGeometry(R, R + 0.15, 0.28, 72), dohyoMat, 0, 0.14, z)

    this.edge = addM(s, new THREE.TorusGeometry(R, 0.12, 10, 64), mat(0xfef3c7, 0.45, 0.15), 0, 0.34, z)
    this.edge.rotation.x = Math.PI / 2

    const strawMat = mat(0xb07d44, 0.8, 0.05)
    for (let i = 0; i < 48; i++) {
      const a = (i * Math.PI * 2) / 48
      const m = addM(s, new THREE.BoxGeometry(0.36, 0.1, 0.16), strawMat, Math.cos(a) * R, 0.36, z + Math.sin(a) * R)
      m.rotation.y = -a
    }
    // 仕切線
    const whiteMat = mat(0xffffff, 0.5, 0)
    for (const x of [-0.9, 0.9]) addM(s, new THREE.BoxGeometry(0.24, 0.03, 2.6), whiteMat, x, 0.3, z)

    // 四角朱紅道場柱與發光燈籠
    const pillarMat = mat(0x991b1b, 0.38, 0.22)
    const goldMat = mat(0xfacc15, 0.22, 0.65, 0xd97706, 0.25)
    const lanternMat = mat(0xfffbeb, 0.2, 0, 0xff9f1c, 1.1)
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const px = sx * (R + 1.45)
        const pz = z + sz * (R + 1.05)
        addM(s, new THREE.CylinderGeometry(0.32, 0.38, 4.2, 12), pillarMat, px, 2.1, pz)
        addM(s, new THREE.CylinderGeometry(0.45, 0.45, 0.28, 12), goldMat, px, 0.25, pz)
        addM(s, new THREE.SphereGeometry(0.46, 12, 10), lanternMat, px, 4.35, pz)
      }
    }

    // ── 重製：超帥「雷神橫綱鬼面相撲大魔王」 ──
    const r = BOSS_R * S
    const skinMat = mat(0xf0ad7e, 0.46, 0.06)
    const muscleMat = mat(0xe69b6a, 0.44, 0.06)
    const crimsonMat = mat(0xdc2626, 0.35, 0.25, 0x7f1d1d, 0.25)
    const darkArmorMat = mat(0x1e1b4b, 0.3, 0.45)
    const ropeMat = mat(0xf8fafc, 0.35, 0.15, 0xe2e8f0, 0.2)
    const hairMat = mat(0x111827, 0.3, 0.25)
    const eyeGlowMat = mat(0xfef08a, 0.15, 0.1, 0xfacc15, 1.5)
    const lightningMat = mat(0x38bdf8, 0.2, 0.2, 0x0ea5e9, 1.2)

    // 魁梧倒三角軀幹 + 厚實胸肌 + 腹肌輪廓
    const torso = addM(this.boss, new THREE.CylinderGeometry(r * 0.92, r * 0.78, 1.85, 18), skinMat, 0, 1.55, 0)
    torso.scale.set(1.06, 1, 0.85)
    // 胸肌與赤紅戰紋
    for (const d of [-1, 1]) {
      const pec = addM(this.boss, new THREE.SphereGeometry(0.66, 14, 10), muscleMat, d * 0.62, 1.98, 0.72)
      pec.scale.set(1.15, 0.78, 0.62)
      // 肩部鬼面護甲
      const pauldron = addM(this.boss, new THREE.SphereGeometry(0.74, 14, 10), darkArmorMat, d * 1.48, 2.25, 0)
      pauldron.scale.set(1.05, 0.68, 0.92)
      const spike = addM(this.boss, new THREE.ConeGeometry(0.18, 0.65, 6), goldMat, d * 1.92, 2.55, 0)
      spike.rotation.z = -d * 0.75
    }
    // 豪華深紫金刺繡化粧迴帶 + 粗壯發光白金橫綱注連繩
    addM(this.boss, new THREE.CylinderGeometry(r * 0.86, r * 0.82, 0.68, 20), darkArmorMat, 0, 0.75, 0)
    const apron = addM(this.boss, new THREE.BoxGeometry(1.45, 0.85, 0.18), crimsonMat, 0, 0.56, r * 0.8)
    apron.rotation.x = -0.15
    addM(this.boss, new THREE.BoxGeometry(1.52, 0.12, 0.22), goldMat, 0, 0.22, r * 0.86)

    const tsuna = addM(this.boss, new THREE.TorusGeometry(r * 0.88, 0.2, 12, 32), ropeMat, 0, 1.12, 0)
    tsuna.rotation.x = Math.PI / 2
    for (let k = -2; k <= 2; k++) {
      addM(this.boss, new THREE.ConeGeometry(0.14, 0.52, 5), goldMat, k * 0.36, 0.72, r * 0.88).rotation.x = Math.PI
    }

    // 粗壯雙腿（馬步四股踏姿態）
    for (const d of [-1, 1]) {
      const leg = addM(this.boss, new THREE.CylinderGeometry(0.46, 0.38, 0.9, 12), skinMat, d * 0.88, 0.38, 0.1)
      leg.rotation.z = d * 0.2
      addM(this.boss, new THREE.CylinderGeometry(0.42, 0.42, 0.18, 12), crimsonMat, d * 0.95, 0.16, 0.15)
    }

    // 霸氣雙臂（獨立 pivot 以便蓄力震動與推掌動畫）
    const buildArm = (group: THREE.Group, d: number) => {
      group.position.set(d * 1.52, 2.02, 0)
      const upper = addM(group, new THREE.CylinderGeometry(0.38, 0.34, 1.05, 12), skinMat, d * 0.32, -0.35, 0.35)
      upper.rotation.z = d * 0.55
      upper.rotation.x = 0.55
      const bracer = addM(group, new THREE.CylinderGeometry(0.38, 0.35, 0.42, 12), darkArmorMat, d * 0.62, -0.58, 0.88)
      bracer.rotation.x = Math.PI / 2.2
      addM(group, new THREE.TorusGeometry(0.38, 0.06, 8, 16), goldMat, d * 0.62, -0.58, 0.72)
      const palm = addM(group, new THREE.SphereGeometry(0.46, 12, 10), skinMat, d * 0.65, -0.62, 1.32)
      palm.scale.set(0.95, 0.95, 0.55)
      this.boss.add(group)
    }
    buildArm(this.leftArm, -1)
    buildArm(this.rightArm, 1)

    // 威嚴武士頭像：怒目金瞳 + 歌舞伎赤紅戰紋 + 雙金鬼角兜飾 + 大銀杏髮髻
    addM(this.boss, new THREE.SphereGeometry(0.86, 18, 14), skinMat, 0, 2.95, 0.12)
    addM(this.boss, new THREE.SphereGeometry(0.78, 16, 12), hairMat, 0, 3.16, -0.02)
    const bun = addM(this.boss, new THREE.CylinderGeometry(0.26, 0.4, 0.72, 12), hairMat, 0, 3.82, -0.05)
    bun.rotation.x = 0.32
    addM(this.boss, new THREE.TorusGeometry(0.32, 0.07, 8, 16), goldMat, 0, 3.6, -0.02).rotation.x = Math.PI / 2
    // 額頭金角兜飾
    const headband = addM(this.boss, new THREE.TorusGeometry(0.82, 0.09, 8, 24), crimsonMat, 0, 3.24, 0.12)
    headband.rotation.x = Math.PI / 2
    for (const d of [-1, 1]) {
      const horn = addM(this.boss, new THREE.ConeGeometry(0.16, 0.95, 8), goldMat, d * 0.42, 3.72, 0.62)
      horn.rotation.z = -d * 0.48
      horn.rotation.x = 0.25
      // 怒目金瞳 + 濃眉 + 臉頰赤紅歌舞伎戰紋
      addM(this.boss, new THREE.SphereGeometry(0.14, 10, 8), eyeGlowMat, d * 0.3, 3.0, 0.9)
      const brow = addM(this.boss, new THREE.BoxGeometry(0.38, 0.12, 0.12), hairMat, d * 0.3, 3.18, 0.92)
      brow.rotation.z = -d * 0.32
      const mark = addM(this.boss, new THREE.BoxGeometry(0.32, 0.1, 0.08), crimsonMat, d * 0.46, 2.78, 0.84)
      mark.rotation.z = d * 0.25
    }

    // 身後旋轉「雷神連鼓光環」（6 面紅金太鼓 + 電光能量環）
    this.thunderRing.position.set(0, 2.85, -1.15)
    addM(this.thunderRing, new THREE.TorusGeometry(2.35, 0.09, 10, 40), lightningMat)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6
      const gx = Math.cos(a) * 2.35
      const gy = Math.sin(a) * 2.35
      const drum = addM(this.thunderRing, new THREE.CylinderGeometry(0.38, 0.38, 0.28, 14), crimsonMat, gx, gy, 0)
      drum.rotation.x = Math.PI / 2
      const face = addM(this.thunderRing, new THREE.CylinderGeometry(0.31, 0.31, 0.31, 14), goldMat, gx, gy, 0)
      face.rotation.x = Math.PI / 2
    }
    this.boss.add(this.thunderRing)
    s.add(this.boss)

    ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      ch.setLabelVisible(false)
      ch.root.scale.setScalar(0.74)
      s.add(ch.root)
      this.chars.set(p.id, ch)
    })
  }

  update(dt: number, now: number, L: SumoBossLogic) {
    const b = L.boss
    this.boss.position.set(wx(b.x), 0.28, wz(b.y))
    // 讓魔王正臉朝向玩家衝刺方向（+Z 為正面）
    this.boss.rotation.y = Math.atan2(b.dirX, b.dirY)
    this.boss.rotation.z = b.state === 'out' ? Math.min(1.1, b.t * 2) : b.state === 'windup' ? Math.sin(now * 35) * 0.1 : 0
    this.boss.scale.set(1, b.state === 'recover' ? 0.86 : 1 + Math.sin(now * 3.5) * 0.025, 1)

    // 雷神鼓環緩慢旋轉、蓄力時加速！
    this.thunderRing.rotation.z = now * (b.state === 'windup' ? 3.5 : 0.9)
    const armThrust = b.state === 'charge' ? 0.45 : b.state === 'windup' ? -0.3 : Math.sin(now * 3.2) * 0.12
    this.leftArm.position.z = armThrust
    this.rightArm.position.z = armThrust

    ;(this.edge.material as THREE.MeshStandardMaterial).color.set(L.danger() > 0.75 ? 0xff4d6d : 0xfef3c7)
    this.chars.forEach((ch, id) => {
      const w = L.wrestlers.get(id)!
      ch.root.visible = !w.out && (w.invuln <= 0 || Math.floor(now * 12) % 2 !== 0)
      ch.root.position.set(wx(w.x), 0.28, wz(w.y))
      if (Math.hypot(w.vx, w.vy) > 5) ch.setFacing(Math.atan2(w.vx, w.vy))
      const nearBoss = Math.hypot(w.x - b.x, w.y - b.y) < BOSS_R + 55
      ch.setAnimation(w.daze > 0 ? 'hit' : nearBoss && Math.hypot(w.vx, w.vy) > 10 ? 'attack' : Math.hypot(w.vx, w.vy) > 30 ? 'run' : 'idle', nearBoss ? 1.35 : 1)
      ch.update(dt)
    })
    this.engine.renderer?.render(this.engine.scene, this.cam)
  }

  dispose() {
    this.engine.dispose()
  }
}
