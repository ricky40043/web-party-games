import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
import { CUTS, HIT_R, chord, isValidCut, type Pt, type CookieLogic, type CutOutcome } from './logic'

function mesh(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.56, flatShading: true }))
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
const CX = 960
const CY = 590
const CR = 420
const pos = (p: Pt) => ({ x: wx(CX + (p.x - 0.5) * CR * 2), z: wz(CY + (p.y - 0.5) * CR * 2) })
type Phase = 'wait' | 'intro' | 'move' | 'cut' | 'reveal' | 'done'

interface PlayerView {
  ch: three.PartyCharacter
  ring: THREE.Mesh
}

/** 斜 3D 透視 + 動態多人縮放烘焙餅乾桌面；刀痕、預覽切線與命中光環均立體貼合餅乾表面，零透視錯位。 */
export class CookieScene {
  readonly engine: three.PartyThreeEngine
  private artStyle: three.ArtStyle
  private assets: three.AssetManager
  private groupCamera: three.GroupCameraController
  private chars = new Map<string, PlayerView>()
  private grooves: THREE.Mesh[] = []
  private previewLine: THREE.Mesh
  private previewChord: THREE.Mesh
  private knife: THREE.Group
  private previous = new Map<string, Pt>()
  private disposed = false

  constructor(ctx: GameContext, chips: Pt[]) {
    this.engine = new three.PartyThreeEngine(ctx.stage, {
      skyTop: 0xffedd5,
      skyBottom: 0xf4b67a,
      fogColor: 0xfbe0c4,
      fogNear: 52,
      fogFar: 140,
      fov: 42,
    })
    this.engine.canvas.dataset.testid = 'cookie-cutter-3d'
    this.artStyle = three.hostArtStyle.resolveEffective(ctx.gameId || '094-cookie-cutter')
    this.assets = new three.AssetManager(this.artStyle)
    this.engine.canvas.dataset.artStyle = this.artStyle
    const scene = this.engine.scene
    scene.add(this.assets.root)

    this.groupCamera = new three.GroupCameraController({
      preset: 'top-down-arena',
      direction: [0, 0.74, 0.67],
      lookAtOffset: [0, 0.6, wz(CY)],
      fov: 42,
      minDistance: 21,
      maxDistance: 34,
      bounds: { minX: -10, maxX: 10, minZ: -8, maxZ: 10 },
    })

    // 烘焙木桌
    const table = box(110, 0.7, 85, 0xd8a373, 0, -0.55)
    scene.add(table)

    // 桌布格紋（擺在桌子中央區域）
    const cloth = box(34, 0.08, 25, 0xfff1dc, 0, -0.17, wz(CY))
    scene.add(cloth)

    // 白瓷大烤盤與大餅乾
    const plate = mesh(new THREE.CylinderGeometry(CR * S + 0.55, CR * S + 0.25, 0.32, 80), 0xf8f6f0, 0, 0.04, wz(CY))
    ;(plate.material as THREE.MeshStandardMaterial).roughness = 0.22
    scene.add(plate)
    const cookieRim = mesh(new THREE.CylinderGeometry(CR * S, CR * S - 0.18, 0.55, 80), 0xb96a2e, 0, 0.37, wz(CY))
    const cookieTop = mesh(new THREE.CylinderGeometry(CR * S - 0.06, CR * S, 0.18, 80), 0xe6ae62, 0, 0.71, wz(CY))
    scene.add(cookieRim, cookieTop)

    // 巧克力豆
    chips.forEach((p, i) => {
      const v = pos(p)
      const chip = mesh(new THREE.DodecahedronGeometry(0.34, 0), i % 2 ? 0x5a2f19 : 0x713c21, v.x, 0.84, v.z)
      chip.scale.set(1, 0.44, 0.76)
      chip.rotation.y = i * 1.91
      scene.add(chip)
    })

    // 烘焙廚房周邊小擺設（擀麵棍、奶油塊、杯子）
    const pinBody = mesh(new THREE.CylinderGeometry(0.32, 0.32, 4.6, 18), 0xd49c62, -12.5, 0.28, wz(CY) - 4.5)
    pinBody.rotation.z = Math.PI / 2
    pinBody.rotation.y = 0.35
    scene.add(pinBody)
    const mug = mesh(new THREE.CylinderGeometry(0.68, 0.6, 1.35, 20), 0xf87171, 12.2, 0.52, wz(CY) - 5.2)
    scene.add(mug)
    scene.add(box(2.1, 0.65, 1.35, 0xfef08a, 12.5, 0.2, wz(CY) + 4.8))

    // 已切的立體刀痕
    for (let i = 0; i < CUTS; i++) {
      const g = box(1, 0.045, 0.22, 0x5d2e0f, 0, 0.83)
      g.visible = false
      scene.add(g)
      this.grooves.push(g)
    }

    // 3D 預覽切線（完全貼合餅乾表面）
    this.previewChord = new THREE.Mesh(
      new THREE.BoxGeometry(1, 0.035, 0.14),
      new THREE.MeshBasicMaterial({ color: 0xe11d48, transparent: true, opacity: 0.55 }),
    )
    this.previewChord.visible = false
    scene.add(this.previewChord)
    this.previewLine = new THREE.Mesh(
      new THREE.BoxGeometry(1, 0.05, 0.22),
      new THREE.MeshBasicMaterial({ color: 0xff0033 }),
    )
    this.previewLine.visible = false
    scene.add(this.previewLine)

    // 人物放大並開啟 3D 頭頂名牌 + 命中半徑立體光環
    const hitR = HIT_R * CR * 2 * S
    ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      ch.root.scale.setScalar(1.36)
      ch.setLabelVisible(true)
      ch.root.visible = false
      scene.add(ch.root)
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(hitR * 0.82, hitR, 32),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, side: THREE.DoubleSide }),
      )
      ring.rotation.x = -Math.PI / 2
      ring.visible = false
      scene.add(ring)
      this.chars.set(p.id, { ch, ring })
    })

    // 立體切刀
    this.knife = new THREE.Group()
    const blade = mesh(new THREE.BoxGeometry(1.5, 0.1, 0.42), 0xe2e8f0, 0.6, 0.06)
    ;(blade.material as THREE.MeshStandardMaterial).metalness = 0.78
    ;(blade.material as THREE.MeshStandardMaterial).roughness = 0.22
    const handle = box(0.85, 0.22, 0.46, 0x594036, -0.52, 0.04)
    this.knife.add(blade, handle)
    scene.add(this.knife)
    this.knife.visible = false

    if (this.artStyle === 'detailed') {
      this.engine.canvas.dataset.detailedScene = 'loading'
      void Promise.all([
        this.assets.loadPbrMaterial('material.wood.planks.01', { repeat: [14, 10], roughness: 0.75, color: 0xdfb184 }).then((m) => {
          if (!this.disposed) table.material = m
        }),
        this.assets.loadPbrMaterial('material.sand.01', { repeat: [3, 3], roughness: 0.92, color: 0xf4c57b }).then((m) => {
          if (!this.disposed) cookieTop.material = m
        }),
        this.assets.applyHdri(scene, 'hdri.day.01', { asBackground: true, backgroundBlurriness: 0.18 }).then(() => {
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

  projectCookie(p: Pt, yWorld = 0.9): { x: number; y: number } {
    const v = pos(p)
    const ndc = new THREE.Vector3(v.x, yWorld, v.z).project(this.engine.camera)
    return { x: (ndc.x * 0.5 + 0.5) * 1920, y: (-ndc.y * 0.5 + 0.5) * 1080 }
  }

  update(
    dt: number,
    phase: Phase,
    logic: CookieLogic,
    shown: Record<string, Pt>,
    cuts: [Pt, Pt][],
    last: CutOutcome | null,
    dragStart: Pt | null,
    dragCur: Pt | null,
  ) {
    this.grooves.forEach((g, i) => {
      const line = cuts[i]
      const c = line ? chord(line[0], line[1]) : null
      g.visible = !!c
      if (!c) return
      const a = pos(c[0])
      const b = pos(c[1])
      g.position.set((a.x + b.x) / 2, 0.83, (a.z + b.z) / 2)
      g.scale.x = Math.hypot(b.x - a.x, b.z - a.z)
      g.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x)
      ;(g.material as THREE.MeshStandardMaterial).color.set(i === cuts.length - 1 && phase === 'reveal' ? 0xffffff : 0x5d2e0f)
    })

    const targets: three.CameraTarget[] = [{ id: 'cookie-center', x: 0, y: 0.8, z: wz(CY), radius: 7.5 }]
    this.chars.forEach((view, id) => {
      const p = shown[id]
      const alive = logic.alive.has(id)
      const justOut = phase === 'reveal' && !!last?.out.includes(id)
      const vis = !!p && (alive || justOut)
      view.ch.root.visible = vis
      view.ring.visible = vis
      if (!p || !vis) {
        this.previous.delete(id)
        return
      }
      const v = pos(p)
      const prev = this.previous.get(id)
      const dx = prev ? p.x - prev.x : 0
      const dy = prev ? p.y - prev.y : 0
      view.ch.root.position.set(v.x, 0.82, v.z)
      view.ring.position.set(v.x, 0.835, v.z)
      ;(view.ring.material as THREE.MeshBasicMaterial).color.set(justOut ? 0xff3344 : 0xffffff)
      if (Math.hypot(dx, dy) > 0.0003) view.ch.setFacing(Math.atan2(dx, dy))
      view.ch.setAnimation(justOut ? 'hit' : phase === 'reveal' ? 'victory' : phase === 'move' && Math.hypot(dx, dy) > 0.0003 ? 'run' : 'idle')
      view.ch.update(dt)
      this.previous.set(id, { ...p })
      targets.push({ id, x: v.x, y: 1.5, z: v.z, radius: 2.0 })
    })

    const showDrag = phase === 'cut' && !!dragStart && !!dragCur
    this.knife.visible = showDrag
    this.previewLine.visible = showDrag
    this.previewChord.visible = false
    if (showDrag && dragStart && dragCur) {
      const a = pos(dragStart)
      const b = pos(dragCur)
      const len = Math.hypot(b.x - a.x, b.z - a.z)
      this.knife.position.set(b.x, 1.55, b.z)
      this.knife.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x)
      this.previewLine.position.set((a.x + b.x) / 2, 0.85, (a.z + b.z) / 2)
      this.previewLine.scale.x = Math.max(0.05, len)
      this.previewLine.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x)
      if (isValidCut(dragStart, dragCur)) {
        const ch = chord(dragStart, dragCur)
        if (ch) {
          const ca = pos(ch[0])
          const cb = pos(ch[1])
          this.previewChord.visible = true
          this.previewChord.position.set((ca.x + cb.x) / 2, 0.845, (ca.z + cb.z) / 2)
          this.previewChord.scale.x = Math.hypot(cb.x - ca.x, cb.z - ca.z)
          this.previewChord.rotation.y = -Math.atan2(cb.z - ca.z, cb.x - ca.x)
        }
      }
    }

    this.groupCamera.update(this.engine.camera, targets, Math.max(dt, 0.016), { snap: dt === 0 })
    this.engine.render()
  }

  dispose() {
    this.disposed = true
    this.assets.dispose()
    this.engine.dispose()
  }
}
