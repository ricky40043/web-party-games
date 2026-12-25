import type { Rect } from './nameplates'
import { SunQueen } from './queen'
import { Palace } from './palace'
import { DragonRig } from '@/sdk/three/dragon-rig'
import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
import { createSurfaceTexture } from '@/sdk/three/procedural-textures'
import { FIELD, BOSS_R, DIVE_RADIUS, JUMP_TIME, NEEDLE_R, type StingerStompLogic } from './logic'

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

export class BeeScene {
  readonly engine: three.PartyThreeEngine
  private artStyle: three.ArtStyle
  private assets: three.AssetManager
  private groupCamera: three.GroupCameraController
  private bee = new THREE.Group()
  private classicBee = new THREE.Group()
  private queen?: SunQueen
  private readonly projected = new THREE.Box3()
  private readonly partBounds = new THREE.Box3()
  private readonly clip = new THREE.Matrix4()
  private readonly localClip = new THREE.Matrix4()
  queenBounds?: Rect
  private palace?: Palace
  private dragon?: DragonRig
  private wings: THREE.Group[] = []
  private heroes = new Map<string, three.PartyCharacter>()
  private needles: THREE.Mesh[] = []
  private shadow: THREE.Mesh
  private diveFill: THREE.Mesh
  private diveRing: THREE.Mesh
  private restRing: THREE.Mesh
  private disposed = false

  constructor(ctx: GameContext, flowers: { x: number; y: number; c: string; s: number }[]) {
    this.artStyle = three.hostArtStyle.resolveEffective(ctx.gameId || '102-stinger-stomp')
    const isDetailed = this.artStyle === 'detailed'
    this.engine = new three.PartyThreeEngine(ctx.stage, {
      skyTop: isDetailed ? 0x2a1426 : 0x38bdf8,
      skyBottom: isDetailed ? 0x9a3412 : 0xbbf7d0,
      fogColor: isDetailed ? 0x3b1c2a : 0xcffafe,
      fogNear: 52,
      fogFar: 145,
      fov: 42,
    })
    this.engine.canvas.dataset.testid = 'stinger-stomp-3d'
    this.assets = new three.AssetManager(this.artStyle)
    this.engine.canvas.dataset.artStyle = this.artStyle
    const s = this.engine.scene
    s.add(this.assets.root)

    // 動態多人跟隨鏡頭（斜 3D 透視，隨玩家與赤紅巨龍位置平滑縮放）
    this.groupCamera = new three.GroupCameraController({
      preset: 'boss-raid',
      direction: [0, 0.66, 0.75],
      lookAtOffset: isDetailed ? [0, 1.5, -0.6] : [0, 0.5, 0.88],
      fov: 42,
      minDistance: 15,
      maxDistance: isDetailed ? 28 : 36,
      ...(isDetailed ? {} : { marginRatio: 0.06, hudSafetyFactor: 1.04, zoomOutTau: 0.15, panTau: 0.18 }),
      bounds: { minX: -12, maxX: 12, minZ: -8, maxZ: 8 },
    })

    const grassTex = createSurfaceTexture('grass', 8)
    const outerGrassMat = new THREE.MeshStandardMaterial({ color: isDetailed ? 0x33273d : 0x4b873d, map: isDetailed ? undefined : grassTex ?? undefined, roughness: 0.88 })
    const innerGrassMat = new THREE.MeshStandardMaterial({ color: isDetailed ? 0x4b3f59 : 0x7bc257, map: isDetailed ? undefined : grassTex ?? undefined, roughness: 0.84 })
    const outerFloor = addM(s, new THREE.BoxGeometry(120, 0.5, 95), outerGrassMat, 0, -0.5, 0)
    const fw = (FIELD.right - FIELD.left) * S
    const fh = (FIELD.bottom - FIELD.top) * S
    const fcx = wx((FIELD.left + FIELD.right) / 2)
    const fcz = wz((FIELD.top + FIELD.bottom) / 2)
    const innerFloor = addM(s, new THREE.BoxGeometry(fw, 0.24, fh), innerGrassMat, fcx, -0.08, fcz)

    // Keep the meadow available if either Classic GLB fails to load.
    const meadow = new THREE.Group()
    s.add(meadow)
    if (isDetailed) {
      const stoneWallMat = mat(0x47415c, 0.82, 0.08)
      const trimMat = mat(0x6b6382, 0.76, 0.1)
      addM(s, new THREE.BoxGeometry(fw + 1.0, 0.95, 0.55), stoneWallMat, fcx, 0.45, fcz - fh / 2 - 0.3)
      addM(s, new THREE.BoxGeometry(fw + 1.0, 0.65, 0.45), stoneWallMat, fcx, 0.3, fcz + fh / 2 + 0.3)
      addM(s, new THREE.BoxGeometry(0.55, 0.95, fh + 1.0), stoneWallMat, fcx - fw / 2 - 0.3, 0.45, fcz)
      addM(s, new THREE.BoxGeometry(0.55, 0.95, fh + 1.0), stoneWallMat, fcx + fw / 2 + 0.3, 0.45, fcz)
      for (let x = -fw / 2; x <= fw / 2 + 0.01; x += fw / 10) {
        addM(s, new THREE.BoxGeometry(0.75, 0.45, 0.65), trimMat, fcx + x, 1.1, fcz - fh / 2 - 0.3)
      }
      // 廣場中央微發光古老魔法紋章環
      const rune = addM(s, new THREE.TorusGeometry(4.2, 0.08, 8, 48), mat(0xf97316, 0.3, 0.2, 0xea580c, 0.65), fcx, 0.06, fcz)
      rune.rotation.x = Math.PI / 2
    } else {
      const fenceWood = mat(0x9a6437, 0.78, 0.04)
      const railH = 0.65
      addM(meadow, new THREE.BoxGeometry(fw + 0.6, 0.24, 0.28), fenceWood, fcx, railH, fcz - fh / 2 - 0.25)
      addM(meadow, new THREE.BoxGeometry(fw + 0.6, 0.24, 0.28), fenceWood, fcx, railH, fcz + fh / 2 + 0.25)
      addM(meadow, new THREE.BoxGeometry(0.28, 0.24, fh + 0.6), fenceWood, fcx - fw / 2 - 0.25, railH, fcz)
      addM(meadow, new THREE.BoxGeometry(0.28, 0.24, fh + 0.6), fenceWood, fcx + fw / 2 + 0.25, railH, fcz)
      for (let x = -fw / 2; x <= fw / 2 + 0.01; x += fw / 8) {
        for (const sz of [-fh / 2 - 0.25, fh / 2 + 0.25]) {
          addM(meadow, new THREE.BoxGeometry(0.32, 1.15, 0.32), fenceWood, fcx + x, 0.55, fcz + sz)
        }
      }
      const centerMat = mat(0xffc53d, 0.5, 0.05)
      flowers.forEach((f) => {
        const r = f.s * S
        const pMat = mat(f.c, 0.6, 0)
        for (let k = 0; k < 5; k++) {
          const a = (k * Math.PI * 2) / 5
          addM(meadow, new THREE.SphereGeometry(r * 0.7, 8, 6), pMat, wx(f.x) + Math.cos(a) * r, 0.12, wz(f.y) + Math.sin(a) * r)
        }
        addM(meadow, new THREE.SphereGeometry(r * 0.58, 8, 6), centerMat, wx(f.x), 0.18, wz(f.y))
      })
    }

    // A lightweight bee stays available until the selected GLB is ready.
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

    const segSpecs = [
      { z: -0.25, r1: R * 0.58, r2: R * 0.72, len: 0.95, m: goldPlate },
      { z: 0.45, r1: R * 0.72, r2: R * 0.62, len: 0.85, m: obsidian },
      { z: 1.15, r1: R * 0.62, r2: R * 0.42, len: 0.85, m: goldPlate },
      { z: 1.78, r1: R * 0.42, r2: R * 0.16, len: 0.75, m: obsidian },
    ]
    for (const seg of segSpecs) {
      const m = addM(this.classicBee, new THREE.CylinderGeometry(seg.r1, seg.r2, seg.len, 10), seg.m, 0, 0.15, seg.z)
      m.rotation.x = Math.PI / 2
    }
    const sting = addM(this.classicBee, new THREE.ConeGeometry(0.28, 1.35, 8), plasmaRed, 0, 0.1, 2.7)
    sting.rotation.x = Math.PI / 2
    const thorax = addM(this.classicBee, new THREE.OctahedronGeometry(R * 0.58, 1), obsidian, 0, 0.35, -0.95)
    thorax.scale.set(1.05, 0.85, 1.15)
    for (const d of [-1, 1]) {
      const pod = addM(this.classicBee, new THREE.CylinderGeometry(0.24, 0.34, 1.05, 8), goldPlate, d * 1.12, 0.52, -0.82)
      pod.rotation.x = Math.PI / 2
      addM(this.classicBee, new THREE.SphereGeometry(0.2, 8, 6), visorGlow, d * 1.12, 0.52, -0.28)
    }
    const head = addM(this.classicBee, new THREE.ConeGeometry(R * 0.48, 1.25, 6), obsidian, 0, 0.32, -1.85)
    head.rotation.x = -Math.PI / 2
    const crownRing = addM(this.classicBee, new THREE.TorusGeometry(0.45, 0.08, 8, 18), goldPlate, 0, 0.92, -1.62)
    crownRing.rotation.x = Math.PI / 2
    for (let k = -1; k <= 1; k++) {
      addM(this.classicBee, new THREE.ConeGeometry(0.11, 0.46, 5), goldPlate, k * 0.32, 1.2, -1.62)
    }
    for (const d of [-1, 1]) {
      const visor = addM(this.classicBee, new THREE.BoxGeometry(0.55, 0.24, 0.52), visorGlow, d * 0.44, 0.42, -1.96)
      visor.rotation.y = -d * 0.42
      visor.rotation.z = -d * 0.18
      for (const [layer, scale, zOff] of [[0, 1.0, -0.45], [1, 0.72, 0.25]] as const) {
        const wg = new THREE.Group()
        wg.position.set(d * 0.72, 0.78 - layer * 0.12, zOff)
        const blade = addM(wg, new THREE.BoxGeometry(2.65 * scale, 0.06, 0.92 * scale), wingMat, d * 1.32 * scale, 0, 0.18)
        blade.rotation.y = -d * 0.22
        wg.userData.side = d
        this.wings.push(wg)
        this.classicBee.add(wg)
      }
    }
    this.bee.add(this.classicBee)
    s.add(this.bee)

    // 3D 地面警示圈（俯衝紅圈 + 喘氣金圈，與透視地面 100% 貼合）
    this.shadow = addM(s, new THREE.TorusGeometry(R, 0.11, 8, 48), mat(0x1e3a1e, 0.8, 0), 0, 0.09, 0)
    this.shadow.rotation.x = Math.PI / 2

    const diveR = DIVE_RADIUS * S
    this.diveFill = new THREE.Mesh(
      new THREE.CircleGeometry(diveR, 48),
      new THREE.MeshBasicMaterial({ color: 0xff2b2b, transparent: true, opacity: 0.3, depthWrite: false }),
    )
    this.diveFill.rotation.x = -Math.PI / 2
    this.diveFill.position.y = 0.08
    this.diveFill.visible = false
    s.add(this.diveFill)

    this.diveRing = new THREE.Mesh(
      new THREE.RingGeometry(diveR - 0.18, diveR + 0.06, 48),
      new THREE.MeshBasicMaterial({ color: 0xff3b3b, side: THREE.DoubleSide, transparent: true, opacity: 0.92, depthWrite: false }),
    )
    this.diveRing.rotation.x = -Math.PI / 2
    this.diveRing.position.y = 0.09
    this.diveRing.visible = false
    s.add(this.diveRing)

    this.restRing = new THREE.Mesh(
      new THREE.RingGeometry(R + 0.25, R + 0.55, 48),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthWrite: false }),
    )
    this.restRing.rotation.x = -Math.PI / 2
    this.restRing.position.y = 0.1
    this.restRing.visible = false
    s.add(this.restRing)

    // 人物全面放大 2 倍，開啟 3D 頭頂名牌
    ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      ch.root.scale.setScalar(1.38)
      ch.setLabelVisible(true)
      s.add(ch.root)
      this.heroes.set(p.id, ch)
    })

    // 精細版：寫實赤紅炎龍 GLB（調色為火紅鱗甲＋熔岩橘金翼膜）+ 古堡火山石磚廣場 + 騎士石柱/火炬/戰旗 + 暮色 HDRI
    if (this.artStyle === 'detailed') {
      this.engine.canvas.dataset.detailedScene = 'loading'
      void Promise.all([
        DragonRig.load(this.assets, 'crimson').then(dragon => {
          if (this.disposed) { dragon.dispose(); return }
          this.dragon = dragon
          this.bee.add(dragon.root)
          this.classicBee.visible = false
          this.engine.canvas.dataset.bossRig = 'wyrm'
        }),
        this.assets.loadPbrMaterial('material.ruins_wall.01', { repeat: [18, 14], roughness: 0.9, color: new THREE.Color(0.75, 0.62, 0.66) }).then((m) => {
          if (!this.disposed) outerFloor.material = m
        }),
        this.assets.loadPbrMaterial('material.volcanic_tiles.01', { repeat: [8, 5], roughness: 0.84, color: new THREE.Color(1.9, 1.66, 1.55) }).then((m) => {
          if (!this.disposed) innerFloor.material = m
        }),
        this.assets.placeModel('scenery.dungeon.pillar.01', [
          { x: fcx - fw / 2 - 0.4, y: 0, z: fcz - fh / 2 - 0.5, height: 5.2, rotationY: 0 },
          { x: fcx - fw / 6, y: 0, z: fcz - fh / 2 - 0.6, height: 5.2, rotationY: 0 },
          { x: fcx + fw / 6, y: 0, z: fcz - fh / 2 - 0.6, height: 5.2, rotationY: 0 },
          { x: fcx + fw / 2 + 0.4, y: 0, z: fcz - fh / 2 - 0.5, height: 5.2, rotationY: 0 },
          { x: fcx - fw / 2 - 0.4, y: 0, z: fcz + fh / 2 + 0.5, height: 4.6, rotationY: 0 },
          { x: fcx + fw / 2 + 0.4, y: 0, z: fcz + fh / 2 + 0.5, height: 4.6, rotationY: 0 },
        ]),
        this.assets.placeModel('scenery.dungeon.torch.01', [
          { x: fcx - fw / 2 - 0.4, y: 1.9, z: fcz - fh / 2 + 0.2, height: 2.7, rotationY: 0 },
          { x: fcx - fw / 6, y: 1.9, z: fcz - fh / 2 + 0.1, height: 2.7, rotationY: 0 },
          { x: fcx + fw / 6, y: 1.9, z: fcz - fh / 2 + 0.1, height: 2.7, rotationY: 0 },
          { x: fcx + fw / 2 + 0.4, y: 1.9, z: fcz - fh / 2 + 0.2, height: 2.7, rotationY: 0 },
        ]),
        this.assets.placeModel('scenery.dungeon.banner.01', [
          { x: fcx - fw / 3, y: 1.6, z: fcz - fh / 2 - 0.5, height: 3.2, rotationY: 0 },
          { x: fcx, y: 1.6, z: fcz - fh / 2 - 0.5, height: 3.4, rotationY: 0 },
          { x: fcx + fw / 3, y: 1.6, z: fcz - fh / 2 - 0.5, height: 3.2, rotationY: 0 },
        ]),
        this.assets.placeModel('nature.rock.volcanic_face.01', [
          { x: -25, y: -3.5, z: -22, height: 16, rotationY: 0.4 },
          { x: 0, y: -3.5, z: -26, height: 18, rotationY: 0.05 },
          { x: 25, y: -3.5, z: -22, height: 16, rotationY: -0.4 },
        ]),
        this.assets.applyHdri(s, 'hdri.dusk.01', { asBackground: true, backgroundBlurriness: 0.05 }).then(() => {
          if (!this.disposed) this.engine.hideSkyDome()
        }),
      ]).then(() => {
        if (!this.disposed) this.engine.canvas.dataset.detailedScene = 'loaded'
      }).catch(() => {
        if (!this.disposed) this.engine.canvas.dataset.detailedScene = 'partial'
      })
    } else {
      const data=this.engine.canvas.dataset
      data.detailedScene = 'classic'
      data.palace = 'loading'
      void Promise.all([
        this.assets.loadGltf('boss.sun.queen.01'),
        this.assets.loadGltf('scenery.honey.palace.01'),
      ]).then(([model,court])=>{
        if(this.disposed)return
        const queen=new SunQueen(model.scene)
        this.palace=new Palace(court.scene,s)
        this.queen=queen
        this.heroes.forEach(ch => ch.setLabelVisible(false))
        this.assets.root.add(court.scene)
        this.bee.add(queen.root)
        meadow.visible=outerFloor.visible=innerFloor.visible=this.classicBee.visible=false
        this.engine.sun.intensity=1.75
        this.engine.sun.position.set(14,42,12)
        const edge=new THREE.DirectionalLight(0xb6ddff,1.6)
        edge.position.set(-4,5,-8)
        s.add(edge)
        const fill = new THREE.DirectionalLight(0xffddbc,1.05)
        fill.position.set(-6,6,11)
        s.add(fill)
        data.bossRig='queen'
        data.palace='loaded'
      }).catch(()=>{if(!this.disposed)data.palace='fallback'})
    }
  }

  /** 將邏輯座標 (x, y) 與高度 (yWorld) 投影到 1920×1080 2D HUD 座標 */
  projectLogic(lx: number, ly: number, yWorld = 0.5): { x: number; y: number } {
    const v = new THREE.Vector3(wx(lx), yWorld, wz(ly)).project(this.engine.camera)
    return { x: (v.x * 0.5 + 0.5) * 1920, y: (-v.y * 0.5 + 0.5) * 1080 }
  }

  // Project each moving part after render, when the rig and camera matrices match the displayed pose.
  private updateQueenBounds(root: THREE.Group) {
    const camera = this.engine.camera
    this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    const box = this.projected.makeEmpty()
    root.traverseVisible(node => {
      if (!(node instanceof THREE.Mesh)) return
      const geometry = node.geometry
      if (!geometry.boundingBox) geometry.computeBoundingBox()
      this.localClip.multiplyMatrices(this.clip, node.matrixWorld)
      box.union(this.partBounds.copy(geometry.boundingBox!).applyMatrix4(this.localClip))
    })
    this.queenBounds = {
      x: (1 + (box.min.x + box.max.x) / 2) * 960,
      y: (1 - (box.min.y + box.max.y) / 2) * 540,
      w: (box.max.x - box.min.x) * 960 + 12,
      h: (box.max.y - box.min.y) * 540 + 12,
    }
  }

  labelAnchor(id: string) {
    const root = this.heroes.get(id)!.root
    const v = new THREE.Vector3(0, 2.75, 0).applyMatrix4(root.matrixWorld).project(this.engine.camera)
    return { x: (1 + v.x) * 960, y: (1 - v.y) * 540 }
  }

  update(dt: number, now: number, L: StingerStompLogic) {
    const b = L.boss
    const alt = L.altitude()
    const tired = b.state === 'rest' || b.state === 'defeated'
    const bx = wx(b.x)
    const bz = wz(b.y)
    this.bee.position.set(bx, 1.5 + alt * 3.2, bz)
    this.bee.rotation.y = -b.facing + Math.PI / 2
    this.bee.rotation.z = tired ? 0.22 : Math.sin(now * 6) * 0.05
    if (this.queen) {
      this.bee.rotation.set(0,0,0)
      this.bee.position.y=1.63+alt*3.26
      this.engine.canvas.dataset.bossAnimation=this.queen.update(dt,now,b,L.enraged)
      this.palace?.update(now,b.state,bx,bz)
    } else if (this.dragon) {
      const pose = b.state === 'hover' ? 'fly' : b.state === 'warn' ? 'inhale' :
        b.state === 'defeated' ? 'death' : b.state
      this.dragon.update(dt, pose, b.t / Math.max(0.01, b.dur))
      this.engine.canvas.dataset.dragonAnimation = pose
    }
    if (this.classicBee.visible) this.wings.forEach((w) => {
      const d = (w.userData.side as number) ?? 1
      w.rotation.z = d * (0.18 + Math.sin(now * (tired ? 5 : 44)) * (tired ? 0.12 : 0.55))
    })
    const floorY=this.queen ? .14 : .09
    this.shadow.position.set(bx, floorY, bz)
    this.shadow.scale.setScalar(1 - alt * 0.15)
    this.shadow.visible = !this.queen || b.state==='hover' || b.state==='takeoff'

    // 3D 俯衝警示紅圈與喘氣金環
    const showDive = b.state === 'warn' || b.state === 'dive'
    this.diveFill.visible = showDive
    this.diveRing.visible = showDive
    if (showDive) {
      const p = b.state === 'warn' ? Math.min(1, b.t / b.dur) : 1
      const tx = wx(b.tx)
      const tz = wz(b.ty)
      this.diveFill.position.set(tx, floorY-.01, tz)
      this.diveFill.scale.setScalar(Math.max(0.08, p))
      this.diveRing.position.set(tx, floorY, tz)
    }
    this.restRing.visible = b.state === 'rest'
    if (b.state === 'rest') {
      const pulse = 1 + 0.08 * Math.sin(now * 12)
      this.restRing.position.set(bx, floorY+.01, bz)
      this.restRing.scale.setScalar(pulse)
    }

    // Frame the airborne crown and the ground warning together at the top of the dive.
    const targets: three.CameraTarget[] = [this.dragon
      ? { id: 'boss', x: bx, y: this.bee.position.y, z: bz, height: 4.35, radius: 3.8 }
      : this.queen ? {id:'boss',x:bx,y:this.bee.position.y,z:bz,height:3.6,radius:3.8,weight:2}
      : { id: 'boss', x: bx, y: 1.5, z: bz, radius: 2.8 }]
    if (this.queen && showDive) targets.push({id:'landing',x:wx(b.tx),y:0,z:wz(b.ty),radius:DIVE_RADIUS * S,weight:.3})
    this.heroes.forEach((ch, id) => {
      const h = L.heroes.get(id)!
      const lift = h.air > 0 ? Math.sin((1 - h.air / JUMP_TIME) * Math.PI) * 90 : 0
      const hx = wx(h.x)
      const hz = wz(h.y)
      // Pushing against the wall keeps the speed but not the movement: stand, do not run on the spot.
      const step = Math.hypot(hx - ch.root.position.x, hz - ch.root.position.z)
      const stuck = dt > 0 && step < dt * 20 * S
      ch.root.position.set(hx, 0.08 + lift * S, hz)
      if (Math.hypot(h.vx, h.vy) > 5) ch.setFacing(Math.atan2(h.vx, h.vy))
      ch.root.visible = h.stun > 0 || h.invuln <= 0 || Math.floor(now * 12) % 2 !== 0
      ch.setAnimation(h.stun > 0 ? 'hit' : h.air > 0 ? 'jump' : Math.hypot(h.vx, h.vy) > 20 && !stuck ? 'run' : 'idle')
      ch.update(dt)
      targets.push({ id, x: hx, y: 1.0, z: hz, radius: 1.6 })
    })

    while (this.needles.length < L.needles.length) {
      const m = addM(
        this.engine.scene,
        new THREE.ConeGeometry(NEEDLE_R * S * 1.0, NEEDLE_R * S * 4.8, 8),
        this.queen ? mat(0x5d0c98,0.23,0.18,0xbf006c,.5) : mat(0xff6b2b, 0.2, 0.2, 0xff3b00, 1.35),
      )
      if (this.queen) {
        // Fuchsia barbs give poisonous shots a dark edge against the wax tiles.
        const flare = addM(m,new THREE.TorusGeometry(.192,.048,6,12),mat(0xffbaff,.2,.1,0xff44cf,1.22),0,-.32,0)
        flare.rotation.x = Math.PI/2
        const trail = new THREE.Mesh(
          new THREE.ConeGeometry(.154,.95,8),
          new THREE.MeshBasicMaterial({color:0xf511ae,transparent:true,opacity:.65,depthWrite:false}),
        )
        trail.position.y=-.99
        trail.rotation.x=Math.PI
        m.add(trail)
      }
      this.needles.push(m)
    }
    this.needles.forEach((m, i) => {
      const n = L.needles[i]
      m.visible = !!n
      if (n) {
        m.position.set(wx(n.x), 0.55, wz(n.y))
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(n.vx, 0, n.vy).normalize())
      }
    })

    // 動態跟隨縮放並使用主引擎渲染
    this.groupCamera.update(this.engine.camera, targets, Math.max(dt, 0.016), { snap: dt === 0 })
    this.engine.render()
    if (this.queen) this.updateQueenBounds(this.queen.root)
  }

  dispose() {
    this.disposed = true
    this.queen?.root.removeFromParent()
    this.dragon?.dispose()
    this.assets.dispose()
    this.engine.dispose()
  }
}
