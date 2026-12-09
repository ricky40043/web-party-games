import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
import { FIELD, PENS, BIG_VALUE, COIN_R, BIG_COIN_R, type CoinCorralLogic } from './logic'

function mesh(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.58, flatShading: true }))
  m.position.set(x, y, z)
  m.castShadow = true
  m.receiveShadow = true
  return m
}
function box(w: number, h: number, d: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0) {
  return mesh(new THREE.BoxGeometry(w, h, d), color, x, y, z)
}

const S = 0.02
const wx = (x: number) => (x - 960) * S
const wz = (y: number) => (y - 540) * S

interface CoinView {
  root: THREE.Group
  face: THREE.Mesh
  rim: THREE.Mesh
  tag: THREE.Mesh
}
interface PusherView {
  root: THREE.Group
  ch: three.PartyCharacter
}

function coinView(): CoinView {
  const root = new THREE.Group()
  const face = mesh(new THREE.CylinderGeometry(1, 1, 0.24, 24), 0xffcf3d)
  const rim = mesh(new THREE.TorusGeometry(0.84, 0.055, 6, 24), 0xb98619, 0, 0.14)
  rim.rotation.x = Math.PI / 2
  const tag = mesh(new THREE.SphereGeometry(0.2, 8, 6), 0xffffff, 0.68, 0.16, -0.68)
  root.add(face, rim, tag)
  return { root, face, rim, tag }
}

/** 斜 3D 透視 + 動態多人縮放牧場場景；金幣、推板與木欄碰撞座標維持與 logic 100% 同步。 */
export class CoinScene {
  readonly engine: three.PartyThreeEngine
  private artStyle: three.ArtStyle
  private assets: three.AssetManager
  private groupCamera: three.GroupCameraController
  private coins: CoinView[] = []
  private collected: CoinView[] = []
  private pushers = new Map<string, PusherView>()
  private droplets: THREE.Mesh[] = []
  private disposed = false

  constructor(private ctx: GameContext, logic: CoinCorralLogic) {
    this.engine = new three.PartyThreeEngine(ctx.stage, {
      skyTop: 0x38bdf8,
      skyBottom: 0xd9f99d,
      fogColor: 0xecfccb,
      fogNear: 55,
      fogFar: 150,
      fov: 42,
    })
    this.engine.canvas.dataset.testid = 'coin-corral-3d'
    this.artStyle = three.hostArtStyle.resolveEffective(ctx.gameId || '091-coin-corral')
    this.assets = new three.AssetManager(this.artStyle)
    this.engine.canvas.dataset.artStyle = this.artStyle
    const scene = this.engine.scene
    scene.add(this.assets.root)

    this.groupCamera = new three.GroupCameraController({
      preset: 'top-down-arena',
      direction: [0, 0.72, 0.69],
      lookAtOffset: [0, 0.4, 0],
      fov: 42,
      minDistance: 20,
      maxDistance: 38,
      bounds: { minX: -12, maxX: 12, minZ: -8, maxZ: 8 },
    })

    const outerGround = box(120, 0.5, 95, 0x5d9444, 0, -0.55)
    scene.add(outerGround)

    const w = FIELD.right - FIELD.left
    const h = FIELD.bottom - FIELD.top
    const fcx = wx((FIELD.left + FIELD.right) / 2)
    const fcz = wz((FIELD.top + FIELD.bottom) / 2)
    const strips: THREE.Mesh[] = []
    for (let i = 0; i < 12; i++) {
      const st = box((w * S) / 12, 0.18, h * S, i % 2 ? 0x79bc58 : 0x94d16d, wx(FIELD.left + (i + 0.5) * (w / 12)), -0.12, fcz)
      scene.add(st)
      strips.push(st)
    }

    // 牧場外圍立體木欄
    scene.add(box(w * S + 0.5, 0.55, 0.3, 0x8a5229, fcx, 0.28, wz(FIELD.top) - 0.18))
    scene.add(box(w * S + 0.5, 0.55, 0.3, 0x8a5229, fcx, 0.28, wz(FIELD.bottom) + 0.18))
    scene.add(box(0.3, 0.55, h * S + 0.5, 0x8a5229, wx(FIELD.left) - 0.18, 0.28, fcz))
    scene.add(box(0.3, 0.55, h * S + 0.5, 0x8a5229, wx(FIELD.right) + 0.18, 0.28, fcz))

    PENS.forEach((p) => {
      const t = logic.teams[p.team]
      if (!t) return
      const r = p.inner
      scene.add(box(r.w * S, 0.08, r.h * S, t.color, wx(r.x + r.w / 2), 0.03, wz(r.y + r.h / 2)))
      for (const f of p.fences) {
        scene.add(box(f.w * S, 0.65, f.h * S, 0x995b32, wx(f.x + f.w / 2), 0.32, wz(f.y + f.h / 2)))
        for (let x = f.x + 10; x <= f.x + f.w; x += 40) {
          scene.add(box(0.24, 0.95, 0.28, 0xd49758, wx(x), 0.48, wz(f.y + f.h / 2)))
        }
      }
      for (let y = r.y + 12; y < r.y + r.h; y += 28) {
        scene.add(box(0.14, 0.04, 0.32, 0xffffff, wx(p.mouthX), 0.1, wz(y)))
      }
    })

    // 中央立體石造噴泉
    const basin = mesh(new THREE.TorusGeometry(1.15, 0.16, 10, 32), 0xe9d8a6, 0, 0.14, fcz)
    basin.rotation.x = Math.PI / 2
    scene.add(basin)
    scene.add(mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.08, 32), 0x38bdf8, 0, 0.08, fcz))
    scene.add(mesh(new THREE.CylinderGeometry(0.18, 0.28, 0.7, 12), 0xd6c79c, 0, 0.38, fcz))
    for (let i = 0; i < 10; i++) {
      const d = mesh(new THREE.SphereGeometry(0.085, 8, 6), 0xb9efff)
      scene.add(d)
      this.droplets.push(d)
    }

    // 人物全面放大並開啟 3D 頭頂名牌
    ctx.players.forEach((p, i) => {
      const pu = logic.pushers.get(p.id)
      if (!pu) return
      const root = new THREE.Group()
      const r = pu.body.r * S
      root.add(mesh(new THREE.CylinderGeometry(r, r, 0.26, 32), logic.teams[pu.team].color, 0, 0.13))
      root.add(mesh(new THREE.CylinderGeometry(r - 0.14, r - 0.14, 0.1, 32), 0xf5f5ef, 0, 0.28))
      const ch = new three.PartyCharacter(p, i)
      ch.root.scale.setScalar(1.38)
      ch.root.position.y = 0.33
      ch.setLabelVisible(true)
      root.add(ch.root)
      scene.add(root)
      this.pushers.set(p.id, { root, ch })
    })

    if (this.artStyle === 'detailed') {
      this.engine.canvas.dataset.detailedScene = 'loading'
      void Promise.all([
        this.assets.loadPbrMaterial('material.grass.01', { repeat: [20, 16], roughness: 0.92 }).then((m) => {
          if (!this.disposed) outerGround.material = m
        }),
        this.assets.loadPbrMaterial('material.grass.01', { repeat: [1, 7], roughness: 0.88, color: 0xdff8c8 }).then((m) => {
          if (!this.disposed) strips.forEach((st, idx) => { if (idx % 2 === 0) st.material = m })
        }),
        this.assets.loadPbrMaterial('material.grass.01', { repeat: [1, 7], roughness: 0.9, color: 0xbfe6a2 }).then((m) => {
          if (!this.disposed) strips.forEach((st, idx) => { if (idx % 2 === 1) st.material = m })
        }),
        this.assets.placeModel('nature.tree.oak.01', [
          { x: -20, y: -0.2, z: -13, height: 9.2, rotationY: 0.5 },
          { x: -9, y: -0.2, z: -14, height: 8.5, rotationY: 1.8 },
          { x: 0, y: -0.2, z: -15, height: 9.8, rotationY: 2.6 },
          { x: 9, y: -0.2, z: -14, height: 8.7, rotationY: 0.9 },
          { x: 20, y: -0.2, z: -13, height: 9.4, rotationY: 2.1 },
          { x: -23, y: -0.2, z: 0, height: 8.6, rotationY: 1.2 },
          { x: 23, y: -0.2, z: 0, height: 8.8, rotationY: -0.7 },
        ]),
        this.assets.placeModel('nature.rock.volcanic_face.01', [
          { x: -28, y: -3.5, z: -27, height: 15, rotationY: 0.35 },
          { x: 28, y: -3.5, z: -27, height: 15, rotationY: -0.35 },
        ]),
        this.assets.applyHdri(scene, 'hdri.day.01', { asBackground: true, backgroundBlurriness: 0.04 }).then(() => {
          if (!this.disposed) this.engine.hideSkyDome()
        }),
      ]).then(() => {
        if (!this.disposed) this.engine.canvas.dataset.detailedScene = 'loaded'
      }).catch(() => {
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

  update(dt: number, now: number, logic: CoinCorralLogic) {
    while (this.coins.length < logic.coins.length) {
      const c = coinView()
      this.engine.scene.add(c.root)
      this.coins.push(c)
    }
    this.coins.forEach((v, i) => {
      const c = logic.coins[i]
      v.root.visible = !!c
      if (!c) return
      v.root.position.set(wx(c.body.x), 0.22, wz(c.body.y))
      v.root.scale.setScalar(c.body.r * S * Math.max(0.4, Math.min(1, (now - c.spawnedAt) * 2.4 + 0.4)))
      v.root.rotation.y = now * 3 + c.id
      ;(v.face.material as THREE.MeshStandardMaterial).color.set(c.value >= BIG_VALUE ? 0xffa916 : 0xffd23f)
      const p = c.lastToucher ? this.ctx.player(c.lastToucher) : undefined
      v.tag.visible = !!p
      if (p) (v.tag.material as THREE.MeshStandardMaterial).color.set(p.hex)
    })

    const visible = logic.teams.flatMap((_, ti) => logic.locked.filter((c) => c.team === ti).slice(-54))
    while (this.collected.length < visible.length) {
      const c = coinView()
      this.engine.scene.add(c.root)
      this.collected.push(c)
    }
    const counts = new Map<number, number>()
    this.collected.forEach((v, i) => {
      const c = visible[i]
      v.root.visible = !!c
      if (!c) return
      const k = counts.get(c.team) ?? 0
      counts.set(c.team, k + 1)
      const p = PENS[c.team].inner
      const col = k % 6
      const row = Math.floor(k / 6)
      const x = c.team === 0 ? p.x + 30 + col * 38 : p.x + p.w - 30 - col * 38
      v.root.position.set(wx(x), 0.17, wz(p.y + 30 + row * 42))
      v.root.scale.setScalar((c.value >= BIG_VALUE ? BIG_COIN_R : COIN_R) * S * 0.65)
      ;(v.face.material as THREE.MeshStandardMaterial).color.set(c.value >= BIG_VALUE ? 0xffa916 : 0xffd23f)
      v.tag.visible = false
    })

    const targets: three.CameraTarget[] = [{ id: 'center', x: 0, y: 0.4, z: wz((FIELD.top + FIELD.bottom) / 2), radius: 5 }]
    this.pushers.forEach((v, id) => {
      const p = logic.pushers.get(id)
      if (!p) return
      const px = wx(p.body.x)
      const pz = wz(p.body.y)
      v.root.position.set(px, 0, pz)
      const speed = Math.hypot(p.body.vx, p.body.vy)
      if (speed > 5) v.ch.setFacing(Math.atan2(p.body.vx, p.body.vy))
      v.ch.setAnimation(speed > 30 ? 'run' : 'idle', Math.max(0.8, speed / 220))
      v.ch.update(dt)
      targets.push({ id, x: px, y: 1.0, z: pz, radius: 2.2 })
    })

    const fcz = wz((FIELD.top + FIELD.bottom) / 2)
    this.droplets.forEach((d, i) => {
      const f = (now * 1.1 + i / 10) % 1
      const a = i * 2.4
      d.position.set(Math.cos(a) * f * 0.78, 0.55 + Math.sin(f * Math.PI) * 0.75, fcz + Math.sin(a) * f * 0.78)
    })

    this.groupCamera.update(this.engine.camera, targets, Math.max(dt, 0.016), { snap: dt === 0 })
    this.engine.render()
  }

  dispose() {
    this.disposed = true
    this.assets.dispose()
    this.engine.dispose()
  }
}
