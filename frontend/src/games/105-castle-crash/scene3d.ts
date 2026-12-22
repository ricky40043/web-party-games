import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
import { STAGE1_BOUNDS, STAGE2_BOUNDS, STAGE3_BOUNDS, RAM_ZONE, GATE_X, BOSS_Y, BOSS_R, type CastleCrashLogic } from './logic'

function mesh(g: THREE.BufferGeometry, c: THREE.ColorRepresentation, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: c, roughness: 0.62, flatShading: true }))
  m.position.set(x, y, z)
  m.castShadow = true
  m.receiveShadow = true
  return m
}
function box(w: number, h: number, d: number, c: THREE.ColorRepresentation, x = 0, y = 0, z = 0) {
  return mesh(new THREE.BoxGeometry(w, h, d), c, x, y, z)
}
function ball(r: number, c: THREE.ColorRepresentation, x = 0, y = 0, z = 0) {
  return mesh(new THREE.SphereGeometry(r, 16, 10), c, x, y, z)
}

const S = 0.02
const wx = (x: number) => (x - 960) * S
const wz = (y: number) => (y - 540) * S
function ring(r: number, c: THREE.ColorRepresentation) {
  const m = mesh(new THREE.TorusGeometry(r, 0.075, 6, 48), c)
  m.rotation.x = Math.PI / 2
  return m
}
function floor(x: number, y: number, w: number, h: number, c: THREE.ColorRepresentation) {
  return box(w * S, 0.24, h * S, c, wx(x + w / 2), -0.1, wz(y + h / 2))
}

type Item = { x: number; y: number }

interface HazardView {
  root: THREE.Group
  outer: THREE.Mesh
  inner: THREE.Mesh
}

/** 斜 3D 透視 + 動態多人縮放古堡三關卡場景。 */
export class CastleScene {
  readonly engine: three.PartyThreeEngine
  private artStyle: three.ArtStyle
  private assets: three.AssetManager
  private groupCamera: three.GroupCameraController
  private stages: THREE.Group[] = []
  private ram = new THREE.Group()
  private ramZoneMat: THREE.MeshBasicMaterial
  private gate: THREE.Mesh
  private gateCracks = [new THREE.Group(), new THREE.Group()]
  private mageMixer?: THREE.AnimationMixer
  private cast?: THREE.AnimationAction
  private hit?: THREE.AnimationAction
  private lastVolley = -1
  private lastFlash = 0
  private boss = new THREE.Group()
  private chars = new Map<string, three.PartyCharacter>()
  private keys: THREE.Group[] = []
  private arrows: THREE.Group[] = []
  private bombs: THREE.Group[] = []
  private fire: THREE.Mesh[] = []
  private hazardViews: HazardView[] = []
  private disposed = false

  constructor(ctx: GameContext) {
    this.engine = new three.PartyThreeEngine(ctx.stage, {
      skyTop: 0x38285d,
      skyBottom: 0x201631,
      fogColor: 0x2a1d44,
      fogNear: 58,
      fogFar: 160,
      fov: 42,
    })
    this.engine.canvas.dataset.testid = 'castle-crash-3d'
    this.artStyle = three.hostArtStyle.resolveEffective(ctx.gameId || '105-castle-crash')
    this.assets = new three.AssetManager(this.artStyle)
    this.engine.canvas.dataset.artStyle = this.artStyle
    const s = this.engine.scene
    s.add(this.assets.root)

    this.groupCamera = new three.GroupCameraController({
      preset: 'top-down-arena',
      direction: [0, 0.68, 0.73],
      lookAtOffset: [0, 0.6, 0],
      fov: 42,
      minDistance: 15,
      maxDistance: 27,
      bounds: { minX: -14, maxX: 14, minZ: -9, maxZ: 9 },
    })

    const outerGround = box(130, 0.6, 100, 0x291e42, 0, -0.65)
    s.add(outerGround)

    const stageFloors: THREE.Mesh[] = []
    const bounds = [STAGE1_BOUNDS, STAGE2_BOUNDS, STAGE3_BOUNDS]
    bounds.forEach((b, i) => {
      const g = new THREE.Group()
      s.add(g)
      this.stages.push(g)
      const fl = floor(b.left, b.top, b.right - b.left, b.bottom - b.top, [0x514a70, 0x546a83, 0x46305f][i])
      g.add(fl)
      stageFloors.push(fl)
      // 四周矮石牆圍框
      const bw = (b.right - b.left) * S
      const bh = (b.bottom - b.top) * S
      const bcx = wx((b.left + b.right) / 2)
      const bcz = wz((b.top + b.bottom) / 2)
      g.add(box(bw + 0.8, 0.75, 0.45, 0x3b3556, bcx, 0.32, wz(b.top) - 0.25))
      g.add(box(bw + 0.8, 0.55, 0.4, 0x3b3556, bcx, 0.22, wz(b.bottom) + 0.25))
      g.add(box(0.45, 0.75, bh + 0.8, 0x3b3556, wx(b.left) - 0.25, 0.32, bcz))
    })

    // ── Stage 1：攻城槌與城門 ──
    const a = this.stages[0]
    this.ramZoneMat = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.28 })
    const ramZonePad = new THREE.Mesh(new THREE.BoxGeometry(RAM_ZONE.w * S, 0.05, RAM_ZONE.h * S), this.ramZoneMat)
    ramZonePad.position.set(wx(RAM_ZONE.x + RAM_ZONE.w / 2), 0.06, wz(RAM_ZONE.y + RAM_ZONE.h / 2))
    a.add(ramZonePad)
    const wall1 = box(290 * S, 2.8, 815 * S, 0x68617f, wx(GATE_X + 145), 1.4, wz(582))
    a.add(wall1)
    for (let y = 195; y < 940; y += 110) a.add(box(50 * S, 1.0, 66 * S, 0x9590a9, wx(GATE_X + 260), 3.1, wz(y + 33)))
    this.gate = box(195 * S, 2.6, 445 * S, 0x8e582e, wx(GATE_X + 90), 1.35, wz(577))
    a.add(this.gate)
    for (const y of [435, 565, 695]) a.add(box(198 * S, 0.16, 24 * S, 0x414956, wx(GATE_X + 90), 2.72, wz(y + 12)))
    const crack = (group: THREE.Group, points: number[][]) => {
      for (let i = 1; i < points.length; i++) {
        const [x0, y0] = points[i - 1]
        const [x1, y1] = points[i]
        const dx = x1 - x0
        const dy = y1 - y0
        const m = box(Math.hypot(dx, dy) * S + 0.04, 0.05, 0.12, 0x27160f, wx(GATE_X + (x0 + x1) / 2), 2.76, wz((y0 + y1) / 2))
        m.rotation.y = -Math.atan2(dy, dx)
        m.castShadow = false
        group.add(m)
      }
    }
    crack(this.gateCracks[0], [
      [40, 480],
      [95, 535],
      [70, 595],
    ])
    crack(this.gateCracks[1], [
      [125, 430],
      [155, 560],
      [110, 660],
    ])
    this.gateCracks.forEach((g) => {
      g.visible = false
      a.add(g)
    })
    const ramLog = box(265 * S, 1.0, 1.15, 0xa66c37, 0, 0.9, 0)
    this.ram.add(ramLog, box(1.2, 1.25, 1.55, 0xc5ccd5, 2.65, 0.9, 0))
    for (const x of [-1.65, 0.35]) this.ram.add(box(0.35, 1.15, 1.3, 0x596574, x, 0.9, 0))
    a.add(this.ram)

    // ── Stage 2：箭塔城牆 ──
    const b = this.stages[1]
    b.add(box(3.4, 2.6, 16.3, 0x394963, wx(STAGE2_BOUNDS.right + 96), 1.3, wz(582)))
    for (let y = 240; y < 930; y += 105) b.add(box(0.7, 0.8, 0.65, 0x19253b, wx(STAGE2_BOUNDS.right + 28), 1.3, wz(y)))

    // ── Stage 3：王座大殿與暗黑魔鎧魔王 ──
    const c = this.stages[2]
    const dais = floor(110, 160, 1700, 170, 0x6b387f)
    const carpet = floor(830, STAGE3_BOUNDS.top, 260, STAGE3_BOUNDS.bottom - STAGE3_BOUNDS.top, 0x7c3749)
    carpet.position.y = 0.04
    c.add(dais, carpet)

    const r = BOSS_R * S
    const armorMat = new THREE.MeshStandardMaterial({ color: 0x261a3b, roughness: 0.32, metalness: 0.55 })
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xb45309, emissiveIntensity: 0.35, roughness: 0.25, metalness: 0.75 })
    const capeMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, emissive: 0x450a0a, emissiveIntensity: 0.35, roughness: 0.6 })
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0xff4d6d, emissive: 0xff1e42, emissiveIntensity: 1.4, roughness: 0.15 })
    const coreMat = new THREE.MeshStandardMaterial({ color: 0xc084fc, emissive: 0x9333ea, emissiveIntensity: 1.1, roughness: 0.2 })

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.72, r * 0.92, 1.55, 12), armorMat)
    torso.position.set(0, 0.95, 0)
    const chestGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), coreMat)
    chestGem.position.set(0, 1.05, 0.82)
    const cape = new THREE.Mesh(new THREE.BoxGeometry(r * 1.9, 1.35, 0.22), capeMat)
    cape.position.set(0, 0.85, -0.92)
    const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.76, 0.9, 10), armorMat)
    helm.position.set(0, 2.05, -0.1)
    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.1, 8, 20), trimMat)
    crown.rotation.x = Math.PI / 2
    crown.position.set(0, 2.48, -0.1)
    this.boss.add(torso, chestGem, cape, helm, crown)

    for (const d of [-1, 1]) {
      const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.76, 12, 10), armorMat)
      pauldron.scale.set(1.15, 0.72, 0.95)
      pauldron.position.set(d * 1.32, 1.42, 0)
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.78, 8), trimMat)
      spike.position.set(d * 1.72, 1.78, 0)
      spike.rotation.z = -d * 0.65
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 1.05, 10), armorMat)
      arm.position.set(d * 1.48, 0.75, 0.35)
      arm.rotation.x = 0.55
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.15, 8), trimMat)
      horn.position.set(d * 0.62, 2.75, -0.15)
      horn.rotation.z = -d * 0.48
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), eyeMat)
      eye.position.set(d * 0.28, 2.1, 0.62)
      this.boss.add(pauldron, spike, arm, horn, eye)
    }
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 2.1), coreMat)
    blade.position.set(1.58, 0.62, 1.55)
    this.boss.add(blade)
    this.boss.scale.setScalar(1.22)
    c.add(this.boss)

    // 人物放大並開啟 3D 頭頂名牌
    ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      ch.setLabelVisible(true)
      ch.root.scale.setScalar(1.36)
      s.add(ch.root)
      this.chars.set(p.id, ch)
    })

    if (this.artStyle === 'detailed') {
      this.engine.canvas.dataset.detailedScene = 'loading'
      void Promise.all([
        this.assets.loadAnimatedModel('boss.skeleton.mage.01', 3.6).then(({ group, mixer, clips }) => {
          if (this.disposed) return
          const action = (name: string) => {
            const clip = THREE.AnimationClip.findByName(clips, name)
            if (!clip) throw new Error('Missing mage animation ' + name)
            return mixer.clipAction(clip)
          }
          action('Idle_Combat').play()
          this.cast = action('Spellcast_Shoot').setLoop(THREE.LoopOnce, 1)
          this.hit = action('Hit_A').setLoop(THREE.LoopOnce, 1)
          this.mageMixer = mixer
          this.boss.children.forEach(child => { child.visible = false })
          this.boss.add(group)
          this.engine.canvas.dataset.bossModel = 'mage'
        }),
        this.assets.loadPbrMaterial('material.volcanic_tiles.01', { repeat: [10, 6], roughness: 0.84, color: 0x80799a }).then((m) => {
          if (!this.disposed) stageFloors.forEach((fl) => (fl.material = m))
        }),
        this.assets.loadPbrMaterial('material.ruins_wall.01', { repeat: [16, 12], roughness: 0.9, color: 0x4b3f68 }).then((m) => {
          if (!this.disposed) outerGround.material = m
        }),
        this.assets.loadPbrMaterial('material.planks.01', { repeat: [2, 4], roughness: 0.78, color: 0x9b6238 }).then((m) => {
          if (!this.disposed) {
            this.gate.material = m
            ramLog.material = m
          }
        }),
        this.assets.placeModel('scenery.dungeon.pillar.01', [
          { x: -15.5, y: 0, z: -7.5, height: 4.8, rotationY: 0 },
          { x: -5.5, y: 0, z: -7.5, height: 4.8, rotationY: 0 },
          { x: 4.5, y: 0, z: -7.5, height: 4.8, rotationY: 0 },
          { x: -15.5, y: 0, z: 8.8, height: 4.5, rotationY: 0 },
          { x: 4.5, y: 0, z: 8.8, height: 4.5, rotationY: 0 },
        ]),
        this.assets.placeModel('scenery.dungeon.torch.01', [
          { x: -15.5, y: 1.8, z: -6.9, height: 2.6, rotationY: 0 },
          { x: -5.5, y: 1.8, z: -6.9, height: 2.6, rotationY: 0 },
          { x: 4.5, y: 1.8, z: -6.9, height: 2.6, rotationY: 0 },
        ]),
        this.assets.placeModel('scenery.dungeon.banner.01', [
          { x: -10.5, y: 1.5, z: -7.5, height: 3.0, rotationY: 0 },
          { x: -0.5, y: 1.5, z: -7.5, height: 3.0, rotationY: 0 },
        ]),
        this.assets.placeModel('nature.rock.volcanic_face.01', [
          { x: -24, y: -3.5, z: -22, height: 15, rotationY: 0.35 },
          { x: 24, y: -3.5, z: -22, height: 15, rotationY: -0.35 },
        ]),
        this.assets.applyHdri(s, 'hdri.dusk.01', { asBackground: true, backgroundBlurriness: 0.06 }).then(() => {
          if (!this.disposed) this.engine.hideSkyDome()
        }),
      ])
        .then(() => {
          if (!this.disposed) this.engine.canvas.dataset.detailedScene = 'loaded'
        })
        .catch(() => {
          if (!this.disposed) this.engine.canvas.dataset.detailedScene = 'partial'
        })
    } else {
      this.engine.canvas.dataset.detailedScene = 'classic'
    }
  }

  projectLogic(lx: number, ly: number, yWorld = 0.4): { x: number; y: number } {
    const v = new THREE.Vector3(wx(lx), yWorld, wz(ly)).project(this.engine.camera)
    return { x: (v.x * 0.5 + 0.5) * 1920, y: (-v.y * 0.5 + 0.5) * 1080 }
  }

  private pool<T extends THREE.Object3D, U extends Item>(views: T[], items: U[], make: () => T, update: (v: T, item: U) => void) {
    while (views.length < items.length) {
      const v = make()
      this.engine.scene.add(v)
      views.push(v)
    }
    views.forEach((v, i) => {
      const item = items[i]
      v.visible = !!item
      if (item) update(v, item)
    })
  }

  update(dt: number, now: number, L: CastleCrashLogic) {
    this.stages.forEach((g, i) => {
      g.visible = L.stage === i + 1
    })
    this.ramZoneMat.opacity = 0.2 + 0.12 * Math.sin(now * 5)
    this.ram.position.set(wx(RAM_ZONE.x + 70 + 132.5 + Math.sin(L.ramSwing * Math.PI) * 95), 0, wz(RAM_ZONE.y + RAM_ZONE.h / 2))
    const gateRatio = L.gateHp / L.gateMaxHp
    ;(this.gate.material as THREE.MeshStandardMaterial).color.set(gateRatio < 0.4 ? 0x4d3024 : 0x8e582e)
    this.gateCracks[0].visible = gateRatio < 0.75
    this.gateCracks[1].visible = gateRatio < 0.4
    this.boss.position.set(wx(L.bossX), 0.13, wz(BOSS_Y))
    this.boss.rotation.y = Math.sin(now * 2) * 0.12
    this.boss.scale.setScalar((L.bossHitFlash > 0.1 ? 0.93 : 1) * 1.22)

    if (L.stage === 3 && this.mageMixer) {
      const volley = L.fireballs[L.fireballs.length - 1]?.id
      if (volley !== undefined && volley > this.lastVolley) {
        this.lastVolley = volley
        this.cast?.reset().play()
      }
      if (L.bossHitFlash > this.lastFlash) this.hit?.reset().play()
      this.lastFlash = L.bossHitFlash
      this.mageMixer.update(dt)
    }

    // Stage 1 3D 貼地紅圈預警
    const hazards = L.stage === 1 ? L.hazards : []
    while (this.hazardViews.length < hazards.length) {
      const root = new THREE.Group()
      const outer = new THREE.Mesh(
        new THREE.RingGeometry(0.86, 1.0, 32),
        new THREE.MeshBasicMaterial({ color: 0xff4d4d, side: THREE.DoubleSide }),
      )
      outer.rotation.x = -Math.PI / 2
      const inner = new THREE.Mesh(
        new THREE.CircleGeometry(1, 32),
        new THREE.MeshBasicMaterial({ color: 0xff4d4d, transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
      )
      inner.rotation.x = -Math.PI / 2
      inner.position.y = -0.01
      root.add(outer, inner)
      this.engine.scene.add(root)
      this.hazardViews.push({ root, outer, inner })
    }
    this.hazardViews.forEach((hv, i) => {
      const h = hazards[i]
      hv.root.visible = !!h
      if (!h) return
      const k = Math.min(1, h.elapsed / Math.max(0.01, h.warnDuration))
      const hr = h.r * S
      hv.root.position.set(wx(h.x), 0.14, wz(h.y))
      hv.outer.scale.setScalar(hr)
      hv.inner.scale.setScalar(Math.max(0.05, hr * k))
      ;(hv.outer.material as THREE.MeshBasicMaterial).color.set(k > 0.75 ? 0xffffff : 0xff4d4d)
    })

    const targets: three.CameraTarget[] = []
    if (L.stage === 1) targets.push({ id: 'ram-gate', x: wx(GATE_X - 240), y: 1.0, z: wz(580), radius: 5.0 })
    else if (L.stage === 2) targets.push({ id: 'wall-center', x: 0, y: 0.5, z: wz(580), radius: 5.5 })
    else targets.push({ id: 'boss', x: wx(L.bossX), y: 1.6, z: wz(BOSS_Y), radius: 4.5 })

    this.chars.forEach((ch, id) => {
      const p = L.players.get(id)!
      const px = wx(p.body.x)
      const pz = wz(p.body.y)
      ch.root.position.set(px, 0.15, pz)
      ch.setFacing(Math.atan2(p.facingX, p.facingY))
      ch.root.visible = !p.disconnected || Math.floor(now * 4) % 2 === 0
      ch.setAnimation(p.stunLeft > 0 ? 'hit' : p.ramFlash > 0 ? 'attack' : Math.hypot(p.body.vx, p.body.vy) > 25 ? 'run' : 'idle')
      ch.update(dt)
      targets.push({ id, x: px, y: 1.0, z: pz, radius: 2.2 })
    })

    this.pool(
      this.keys,
      L.stage === 2 ? L.keys : [],
      () => {
        const g = new THREE.Group()
        const r = ring(0.28, 0xffd23f)
        r.position.x = -0.28
        g.add(r, box(0.75, 0.16, 0.18, 0xffd23f, 0.15), box(0.16, 0.16, 0.34, 0xffd23f, 0.42, 0, 0.14))
        return g
      },
      (v, k) => {
        v.position.set(wx(k.x), 0.45 + Math.sin(k.bobPhase) * 0.14, wz(k.y))
        v.rotation.y = now * 2.2
      },
    )
    this.pool(
      this.arrows,
      L.stage === 2 ? L.arrows : [],
      () => {
        const g = new THREE.Group()
        g.add(box(1, 0.11, 0.11, 0xf8d5a3))
        const m = mesh(new THREE.ConeGeometry(0.15, 0.35, 6), 0xe2e8f0, -0.5)
        m.rotation.z = Math.PI / 2
        g.add(m, box(0.22, 0.08, 0.3, 0xff4d4d, 0.48))
        return g
      },
      (v, a) => {
        v.position.set(wx(a.x), 0.38, wz(a.y))
        v.scale.x = a.length * S
      },
    )
    this.pool(
      this.bombs,
      L.stage === 3 ? L.bombs : [],
      () => {
        const g = new THREE.Group()
        g.add(ball(0.68, 0x273345, 0, 0.68), box(0.1, 0.28, 0.1, 0xe2c18a, 0, 1.35), ball(0.14, 0xff9f1c, 0, 1.5))
        return g
      },
      (v, b) => {
        v.position.set(wx(b.x), 0.12, wz(b.y))
        v.rotation.y = now * 3
      },
    )
    this.pool(
      this.fire,
      L.stage === 3 ? L.fireballs : [],
      () => ball(1, 0xff782d),
      (v, f) => {
        v.position.set(wx(f.x), 0.45, wz(f.y))
        v.scale.setScalar(f.r * S)
        ;(v.material as THREE.MeshStandardMaterial).emissive.set(0xff7620)
      },
    )

    this.groupCamera.update(this.engine.camera, targets, Math.max(dt, 0.016), { snap: dt === 0 })
    this.engine.render()
  }

  dispose() {
    this.disposed = true
    this.mageMixer?.stopAllAction()
    this.assets.dispose()
    this.engine.dispose()
  }
}
