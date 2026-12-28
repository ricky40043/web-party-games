import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
import { PART_COUNT, type WrenchLogic } from './logic'

const px = (x: number) => (x - 960) / 100
const py = (y: number) => (540 - y) / 100

function mat(color: THREE.ColorRepresentation, roughness = 0.36, metalness = 0.28, emissive = 0, emissiveIntensity = 0) {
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
  const c = new THREE.OrthographicCamera(-9.6, 9.6, 5.4, -5.4, 0.1, 100)
  c.position.set(0, 0.2, 30)
  c.lookAt(0, 0, 0)
  return c
}

const POS = [[960, 190], [700, 400], [1220, 400], [960, 520], [850, 840], [1070, 840]]

export class RobotScene {
  readonly engine: three.PartyThreeEngine
  private cam = camera()
  private robot = new THREE.Group()
  private bolts: THREE.Mesh[] = []
  private eyes: THREE.Mesh[] = []
  private coreRing: THREE.Mesh
  private shield: THREE.Mesh
  private chars = new Map<string, three.PartyCharacter>()

  constructor(ctx: GameContext) {
    this.engine = new three.PartyThreeEngine(ctx.stage, { skyTop: 0x1e293b, skyBottom: 0x475569 })
    this.engine.canvas.dataset.testid = 'wrench-wreck-3d'
    const s = this.engine.scene

    // 科技格納庫背景與金屬骨架
    addM(s, new THREE.BoxGeometry(22, 1.8, 2.5), mat(0x334155, 0.65, 0.2), 0, -4.85, -1.6)
    const strutMat = mat(0x475569, 0.55, 0.3)
    const warnMat = mat(0xf59e0b, 0.4, 0.2, 0xd97706, 0.25)
    for (let x = -9; x <= 9; x += 2.25) addM(s, new THREE.BoxGeometry(0.18, 10, 0.18), strutMat, x, 0, -2.5)
    for (let y = -3; y <= 3; y += 3) addM(s, new THREE.BoxGeometry(20, 0.16, 0.16), strutMat, 0, y, -2.5)
    addM(s, new THREE.BoxGeometry(20, 0.2, 0.2), warnMat, 0, -3.9, -1.2)

    // ── 重製：超帥「超級鋼彈機甲巨神」（倒三角英雄裝甲＋能量翼＋發光反應爐） ──
    const whiteArmor = mat(0xe2e8f0, 0.3, 0.24)
    const cobaltArmor = mat(0x2563eb, 0.28, 0.32, 0x1d4ed8, 0.18)
    const crimsonArmor = mat(0xdc2626, 0.3, 0.28, 0x991b1b, 0.2)
    const darkFrame = mat(0x1e293b, 0.42, 0.35)
    const goldFin = mat(0xfacc15, 0.22, 0.55, 0xd97706, 0.3)
    const cyanGlow = mat(0x38bdf8, 0.15, 0.1, 0x0ea5e9, 1.35)

    // 背後展開 4 片金色能量翼推進器
    for (const d of [-1, 1]) {
      const upperWing = addM(this.robot, new THREE.BoxGeometry(3.4, 0.72, 0.16), cobaltArmor, d * 3.85, py(300), -1.05)
      upperWing.rotation.z = d * 0.38
      const upperBlade = addM(this.robot, new THREE.BoxGeometry(3.6, 0.18, 0.2), cyanGlow, d * 3.95, py(268), -1.0)
      upperBlade.rotation.z = d * 0.38
      const lowerWing = addM(this.robot, new THREE.BoxGeometry(2.6, 0.52, 0.14), whiteArmor, d * 3.45, py(430), -1.1)
      lowerWing.rotation.z = d * 0.12
    }

    // 英雄比例雙腿 + 紅色膝甲 + 重裝機甲靴
    for (const d of [-1, 1]) {
      addM(this.robot, new THREE.BoxGeometry(1.08, 1.3, 1.1), darkFrame, d * 1.12, py(760))
      addM(this.robot, new THREE.BoxGeometry(1.26, 1.35, 1.28), whiteArmor, d * 1.12, py(855))
      addM(this.robot, new THREE.BoxGeometry(0.92, 0.48, 1.42), crimsonArmor, d * 1.12, py(795), 0.1)
      addM(this.robot, new THREE.BoxGeometry(1.56, 0.55, 1.6), cobaltArmor, d * 1.12, py(955))

      // 斜切大型機甲肩甲 + 分節裝甲手臂 + 重裝鐵拳
      const pauldron = addM(this.robot, new THREE.BoxGeometry(2.1, 1.15, 1.55), cobaltArmor, d * 2.85, py(395), 0.15)
      pauldron.rotation.z = -d * 0.22
      const shoulderTrim = addM(this.robot, new THREE.BoxGeometry(2.2, 0.2, 1.62), goldFin, d * 2.88, py(348), 0.18)
      shoulderTrim.rotation.z = -d * 0.22
      addM(this.robot, new THREE.CylinderGeometry(0.54, 0.48, 1.15, 12), darkFrame, d * 3.55, py(485))
      addM(this.robot, new THREE.BoxGeometry(1.25, 1.65, 1.25), whiteArmor, d * 3.62, py(595))
      addM(this.robot, new THREE.BoxGeometry(1.36, 0.26, 1.32), crimsonArmor, d * 3.62, py(655))
      addM(this.robot, new THREE.BoxGeometry(1.1, 0.72, 1.1), darkFrame, d * 3.62, py(705))
    }

    // 倒三角 V 型英雄胸甲 + 紅色腰甲 + 雙層發光青色核心反應爐
    const chest = addM(this.robot, new THREE.CylinderGeometry(3.0, 1.95, 2.8, 8), cobaltArmor, 0, py(485), 0)
    chest.scale.set(1.05, 1, 0.62)
    chest.userData.skipDetailedPbr = true // painted armour, not the theme's rusty plate
    addM(this.robot, new THREE.BoxGeometry(4.4, 0.52, 1.85), whiteArmor, 0, py(372), 0.12)
    addM(this.robot, new THREE.BoxGeometry(3.1, 0.85, 1.45), crimsonArmor, 0, py(665), 0.05)
    addM(this.robot, new THREE.BoxGeometry(0.82, 0.62, 1.6), goldFin, 0, py(675), 0.18)
    for (const d of [-1, 1]) {
      addM(this.robot, new THREE.BoxGeometry(0.95, 0.35, 0.24), goldFin, d * 1.45, py(455), 0.92)
    }
    this.coreRing = addM(this.robot, new THREE.TorusGeometry(0.98, 0.17, 12, 28), cyanGlow, 0, py(520), 0.96)

    // 立體鋼彈風格頭盔 + 雙金 V 字天線 + 酷炫發光雙眼護目鏡
    addM(this.robot, new THREE.BoxGeometry(2.75, 1.75, 1.55), whiteArmor, 0, py(245), 0.05)
    addM(this.robot, new THREE.BoxGeometry(0.75, 0.45, 1.7), crimsonArmor, 0, py(162), 0.12)
    addM(this.robot, new THREE.BoxGeometry(2.25, 0.56, 0.4), darkFrame, 0, py(250), 0.76)
    addM(this.robot, new THREE.BoxGeometry(1.15, 0.38, 0.35), crimsonArmor, 0, py(312), 0.72)
    for (const d of [-1, 1]) {
      const vFin = addM(this.robot, new THREE.BoxGeometry(1.55, 0.24, 0.16), goldFin, d * 0.85, py(132), 0.72)
      vFin.rotation.z = d * 0.46
      const ear = addM(this.robot, new THREE.BoxGeometry(0.32, 0.95, 0.85), cobaltArmor, d * 1.48, py(245), 0.05)
      void ear
      const e = addM(this.robot, new THREE.BoxGeometry(0.68, 0.28, 0.24), mat(0x38bdf8, 0.15, 0.1, 0x38bdf8, 1.3), d * 0.58, py(250), 0.92)
      e.rotation.z = -d * 0.12
      this.eyes.push(e)
    }

    // 6 顆可拆卸六角螺栓
    for (let i = 0; i < PART_COUNT; i++) {
      const [x, y] = POS[i]
      const hole = addM(this.robot, new THREE.CylinderGeometry(0.34, 0.34, 0.08, 12), darkFrame, px(x), py(y), 1.12)
      hole.rotation.x = Math.PI / 2
      const b = addM(this.robot, new THREE.CylinderGeometry(0.54, 0.54, 0.28, 6), mat(0xe2e8f0, 0.28, 0.45), px(x), py(y), 1.26)
      b.rotation.x = Math.PI / 2
      this.bolts.push(b)
    }
    s.add(this.robot)

    const shieldMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    })
    this.shield = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), shieldMat)
    this.shield.scale.set(5.4, 4.8, 2.6)
    s.add(this.shield)

    ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      ch.setLabelVisible(false)
      ch.root.scale.setScalar(0.36)
      s.add(ch.root)
      // 雙手握的大扳手：握把底在手上，開口鉗頭朝上
      const wrench = new THREE.Group()
      const steel = mat(0xcbd5e1, 0.35, 0.3)
      addM(wrench, new THREE.BoxGeometry(0.11, 1.0, 0.09), mat(0xdc2626, 0.5, 0.1), 0, 0.4, 0)
      addM(wrench, new THREE.BoxGeometry(0.34, 0.2, 0.12), steel, 0, 0.98, 0)
      for (const x of [-0.13, 0.13]) addM(wrench, new THREE.BoxGeometry(0.1, 0.24, 0.12), steel, x, 1.18, 0)
      ch.root.add(wrench)
      ch.hold(wrench, { turn: three.HOLD_UPRIGHT, both: true })
      this.chars.set(p.id, ch)
    })
  }

  update(dt: number, now: number, L: WrenchLogic, over: boolean, shake: number[]) {
    const shield = !over && L.shieldAt(now)
    this.shield.visible = shield
    this.robot.position.y = Math.sin(now * 1.6) * 0.08
    this.coreRing.rotation.z = now * 1.8
    this.eyes.forEach((e) => {
      const m = e.material as THREE.MeshStandardMaterial
      m.color.set(shield ? 0x38bdf8 : 0xffd23f)
      m.emissive.set(shield ? 0x0ea5e9 : 0xf59e0b)
    })
    this.bolts.forEach((v, i) => {
      const b = L.bolts[i]
      const [x, y] = POS[i]
      const f = b.fellAt === null ? 0 : Math.max(0, Math.min(1, (now - b.fellAt) / 0.8))
      v.visible = f < 1
      v.position.set(px(x) + (now - shake[i] < 0.12 ? Math.sin(now * 140) * 0.08 : 0), py(y) - f * 3, 1.26 + f)
      v.rotation.z = f * 5
      v.scale.setScalar(1 - f * 0.5)
      const m = v.material as THREE.MeshStandardMaterial
      m.emissive.set([...L.mechs.values()].some((p) => p.part === i) ? 0xffd23f : 0)
      m.emissiveIntensity = 0.45
    })
    const count = new Map<number, number>()
    this.chars.forEach((ch, id) => {
      const m = L.mechs.get(id)!
      ch.root.visible = m.part >= 0
      if (m.part < 0) return
      const [x, y] = POS[m.part]
      const i = count.get(m.part) ?? 0
      count.set(m.part, i + 1)
      ch.root.position.set(px(x - 100 + i * 47), py(y - 25), 2.0)
      ch.setAnimation(L.isStunned(id, now) ? 'hit' : now - m.lastAt < 0.45 ? 'swing' : 'idle')
      ch.update(dt)
    })
    this.engine.renderer?.render(this.engine.scene, this.cam)
  }

  dispose() {
    this.engine.dispose()
  }
}
