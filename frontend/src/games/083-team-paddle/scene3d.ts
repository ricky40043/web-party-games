import * as THREE from 'three'
import { pinOn } from '@/animations/core/limb-pin'
import { three, type GameContext } from '@/sdk'
import type { Team } from '@/sdk/teams'

function mesh(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.65 }))
  m.position.set(x, y, z)
  m.castShadow = true
  m.receiveShadow = true
  return m
}
function box(w: number, h: number, d: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0) {
  return mesh(new THREE.BoxGeometry(w, h, d), color, x, y, z)
}
import { FINISH } from './logic'

interface BoatView {
  root: THREE.Group
  characters: Map<string, three.PartyCharacter>
  oars: Map<string, THREE.Group>
  wake: THREE.Mesh[]
}

/** 真正 3D 龍舟與水道；只讀遊戲狀態，不改變勝負與計分。 */
export class PaddleScene {
  readonly engine: three.PartyThreeEngine
  private boats = new Map<string, BoatView>()
  private waves: THREE.Mesh[] = []
  private drum: THREE.Group
  private raceCamera = new three.SideRaceCamera({ finishX: 19, lead: 5, safe: { bottom: -0.58, top: 0.78 } })
  private raceCameraReady = false

  constructor(ctx: GameContext, teams: Team[]) {
    const engine = this.engine = new three.PartyThreeEngine(ctx.stage, {
      skyTop: 0x48baff, skyBottom: 0xc2f0ff, fogColor: 0xb8eaff, fogNear: 65, fogFar: 125, fov: 42,
    })
    engine.canvas.dataset.testid = 'paddle-3d'
    const scene = engine.scene
    const river = box(55, 0.5, 26, 0x1698be, 0, -0.3, 0)
    river.userData.skipDetailedPbr = true
    scene.add(river)
    for (const z of [-13.4, 13.4]) {
      scene.add(box(56, 0.9, 4, 0x8bca66, 0, 0, z))
      for (let x = -23; x <= 23; x += 7) scene.add(three.createTree(x, z, 0.7))
    }
    // 水面浮標與終點線
    for (let x = -24; x <= 24; x += 2) {
      scene.add(mesh(new THREE.SphereGeometry(0.19, 8, 6), x % 4 === 0 ? 0xffffff : 0xfacc15, x, 0.13, 0))
    }
    for (let z = -10; z < 10; z += 0.8) {
      scene.add(box(0.8, 0.045, 0.8, Math.round((z + 10) / 0.8) % 2 ? 0xffffff : 0x202837, 19, 0.02, z + 0.4))
    }
    for (const z of [-10.5, 10.5]) {
      scene.add(box(0.3, 4.4, 0.3, 0xf8fafc, 19, 2.2, z))
      scene.add(box(1.8, 0.85, 0.15, 0xfacc15, 19.7, 3.8, z))
    }
    for (let i = 0; i < 54; i++) {
      const x = -24 + (i * 13.73) % 48
      const z = -10 + (i * 7.17) % 20
      const wave = box(0.85 + (i % 3) * 0.3, 0.035, 0.13, 0x92e5f5, x, 0.04, z)
      scene.add(wave)
      this.waves.push(wave)
    }
    this.drum = new THREE.Group()
    this.drum.position.set(-23, 0, 0)
    this.drum.add(mesh(new THREE.CylinderGeometry(1.1, 0.85, 1.7, 16), 0xc24132, 0, 0.85))
    this.drum.add(mesh(new THREE.CylinderGeometry(1.12, 1.12, 0.12, 16), 0xffdf9f, 0, 1.75))
    scene.add(this.drum)

    teams.forEach((team, i) => {
      const root = new THREE.Group()
      root.position.set(-17, 0.12, i === 0 ? -5.2 : 5.2)
      const len = Math.max(4.2, team.members.length * 1.5 + 1.8)
      const hull = mesh(new THREE.CapsuleGeometry(0.78, len - 1.56, 4, 12), team.color, -len / 2 + 0.6, 0.22)
      hull.rotation.z = Math.PI / 2
      hull.scale.set(1, 1, 1.35)
      root.add(hull, box(len - 0.6, 0.18, 1.35, 0xf7d99a, -len / 2 + 0.6, 0.7))
      root.add(box(len - 0.8, 0.12, 0.12, 0xffdf77, -len / 2 + 0.6, 0.75, 0.76))
      root.add(box(len - 0.8, 0.12, 0.12, 0xffdf77, -len / 2 + 0.6, 0.75, -0.76))
      // 原創低多邊形龍頭、角與眼睛
      root.add(mesh(new THREE.CylinderGeometry(0.36, 0.54, 1.15, 8), team.color, 0.65, 0.9))
      const head = mesh(new THREE.DodecahedronGeometry(0.64, 0), team.color, 0.95, 1.6)
      head.scale.set(1.2, 0.9, 0.8)
      root.add(head, box(0.65, 0.34, 0.66, 0xffd36a, 1.5, 1.45))
      for (const z of [-0.38, 0.38]) {
        root.add(mesh(new THREE.SphereGeometry(0.1, 8, 6), 0x131a2b, 1.1, 1.76, z))
        const horn = mesh(new THREE.ConeGeometry(0.12, 0.55, 6), 0xffe3a0, 0.7, 2.22, z)
        horn.rotation.z = 0.3
        root.add(horn)
      }
      const characters = new Map<string, three.PartyCharacter>()
      const oars = new Map<string, THREE.Group>()
      team.members.forEach((id, k) => {
        const p = ctx.player(id)
        if (!p) return
        const x = -0.85 - k * 1.48
        const ch = new three.PartyCharacter(p, ctx.players.indexOf(p))
        ch.root.scale.setScalar(0.68)
        ch.root.position.set(x, 0.75, 0)
        ch.setFacing(Math.PI / 2)
        root.add(ch.root)
        characters.set(id, ch)
        const side = k % 2 === 0 ? 1 : -1
        const oar = new THREE.Group()
        oar.position.set(x + 0.34, 1.28, side * 0.2)
        const shaft = mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.7, 6), 0xa36a39, 0, -0.35, side * 0.72)
        shaft.rotation.x = -side * 1.1
        oar.add(shaft, box(0.25, 0.16, 0.65, 0xe5bd73, 0, -0.72, side * 1.45))
        root.add(oar)
        oars.set(id, oar)
      })
      const wake: THREE.Mesh[] = []
      for (let k = 0; k < 7; k++) {
        const foam = box(0.65, 0.05, 0.15, 0xe2fbff, -len - k * 0.27, 0.02, (k % 2 ? -1 : 1) * (0.5 + k * 0.12))
        root.add(foam)
        wake.push(foam)
      }
      scene.add(root)
      this.boats.set(team.id, { root, characters, oars, wake })
    })
  }

  update(dt: number, now: number, distances: Map<string, number>, swings: Map<string, number>, started: boolean) {
    this.waves.forEach((wave, i) => {
      wave.scale.x = 0.8 + 0.25 * Math.sin(now * 2 + i)
      wave.position.y = 0.045 + 0.018 * Math.sin(now * 3 + i)
    })
    this.drum.scale.setScalar(started ? 1 + Math.max(0, 1 - (now % 1) * 5) * 0.1 : 1)
    this.boats.forEach((boat, id) => {
      boat.root.position.x = -17 + 36 * Math.min(FINISH, distances.get(id) ?? 0) / FINISH
      boat.root.position.y = 0.12 + 0.06 * Math.sin(now * 3)
      boat.root.rotation.x = Math.sin(now * 2.8) * 0.035
      boat.characters.forEach((ch, pid) => {
        const elapsed = now - (swings.get(pid) ?? -99)
        const active = elapsed >= 0 && elapsed < 0.4
        ch.setAnimation(active ? 'swing' : 'idle', 1.2)
        const oar = boat.oars.get(pid)!
        oar.rotation.y = active ? Math.sin(elapsed / 0.4 * Math.PI) * 0.9 : 0
        oar.rotation.z = active ? Math.sin(elapsed / 0.4 * Math.PI) * 0.18 : 0
        // 外側手在槳桿下方、內側手在握把頂端
        const right = oar.position.z > 0, hand = (z: number, y: number) => pinOn(oar, { x: 0, y, z }, { fingers: { x: 1, y: -0.3, z: 0 }, palm: { x: 0, y: -1, z: 0 } })
        const top = hand(0, 0.02), low = hand(right ? 0.36 : -0.36, -0.16), seat = ch.root.position
        ch.pin({ hips: pinOn(boat.root, { x: seat.x, y: 1.0, z: 0 }).at, rightHand: right ? low : top, leftHand: right ? top : low })
        ch.update(dt)
      })
      boat.wake.forEach((foam, i) => { foam.scale.x = 0.65 + 0.4 * Math.sin(now * 8 + i) })
    })
    const targets: three.CameraTarget[] = []
    this.boats.forEach((boat) => boat.characters.forEach((ch, id) => {
      targets.push({ id, x: boat.root.position.x + ch.root.position.x, y: 0.6, z: boat.root.position.z, height: 2.6, radius: 1.8 })
    }))
    this.raceCamera.update(this.engine.camera, targets, dt, { snap: !this.raceCameraReady })
    this.raceCameraReady = true
    this.engine.render()
  }

  dispose() { this.engine.dispose() }
}
