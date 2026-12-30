import * as THREE from 'three'
import { ropePins } from '@/animations/holds'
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
import { WIN_LINE } from './logic'

interface Puller {
  ch: three.PartyCharacter
  x: number
  dir: number
}

/** 實體繩索、地面標線、動物角色與拉動動畫。position 仍由 TugLogic 決定。 */
export class TugScene {
  readonly engine: three.PartyThreeEngine
  private pullers = new Map<string, Puller>()
  private rope = new THREE.Group()
  private flag: THREE.Mesh
  private ropeBody: THREE.Mesh
  private line: number
  private near: number

  constructor(ctx: GameContext, teams: Team[]) {
    const engine = this.engine = new three.PartyThreeEngine(ctx.stage, {
      skyTop: 0x50bfff, skyBottom: 0xc6edff, fogColor: 0xc4e8e0, fogNear: 55, fogFar: 110, fov: 40,
    })
    engine.canvas.dataset.testid = 'tug-3d'
    this.line = 2.2 + (Math.max(...teams.map((t) => t.members.length), 2) - 1) * 2.15
    this.near = this.nearFor(0)
    this.aim()
    const scene = engine.scene
    scene.add(box(60, 0.6, 30, 0x79bb57, 0, -0.35))
    scene.add(box(44, 0.12, 6.8, 0xe9c48c, 0, -0.02))
    for (const z of [-4.0, 4.0]) {
      scene.add(box(44, 0.06, 0.13, 0xffffff, 0, 0.08, z))
    }
    scene.add(box(0.15, 0.08, 6.8, 0xffffff, 0, 0.09))
    teams.forEach((t, i) => {
      const dir = i === 0 ? -1 : 1
      const x = dir * 7.5
      scene.add(box(0.22, 0.08, 6.8, t.color, x, 0.1))
      scene.add(box(0.16, 3.6, 0.16, 0xf8fafc, x, 1.8, -3.5))
      scene.add(box(1.5, 0.85, 0.12, t.color, x + dir * 0.65, 3, -3.5))
      t.members.forEach((id, k) => {
        const p = ctx.player(id)
        if (!p) return
        const ch = new three.PartyCharacter(p, ctx.players.indexOf(p))
        ch.root.scale.setScalar(1.05)
        ch.setFacing(-dir * Math.PI / 2)
        ch.root.position.set(dir * (2.2 + k * 2.15), 0.04, -dir * 0.42)
        scene.add(ch.root)
        this.pullers.set(id, { ch, x: dir * (2.2 + k * 2.15), dir })
      })
    })
    for (let x = -25; x <= 25; x += 5) {
      scene.add(three.createTree(x, -9, 0.9))
      scene.add(box(0.19, 1.2, 0.19, 0xffffff, x, 0.6, -5.5))
    }
    scene.add(box(50, 0.16, 0.16, 0xf8fafc, 0, 1, -5.5))
    this.rope.position.y = 1.05
    this.rope.position.z = 0.0
    this.ropeBody = mesh(new THREE.CylinderGeometry(0.105, 0.105, 25, 10), 0xc28a4e)
    this.ropeBody.rotation.z = Math.PI / 2
    this.rope.add(this.ropeBody)
    for (let x = -12; x <= 12; x += 0.55) {
      const ring = mesh(new THREE.TorusGeometry(0.107, 0.024, 4, 9), 0xf0c48c, x, 0, 0)
      ring.rotation.y = Math.PI / 2
      this.rope.add(ring)
    }
    this.flag = box(0.34, 0.72, 0.09, 0xef3340, 0, -0.34, 0.08)
    this.rope.add(this.flag)
    scene.add(this.rope)
  }

  update(dt: number, now: number, position: number, shakes: Map<string, number>) {
    const offset = -Math.max(-WIN_LINE, Math.min(WIN_LINE, position)) / WIN_LINE * 7.5
    this.near += (this.nearFor(offset) - this.near) * Math.min(1, dt * 2.5)
    this.aim()
    this.rope.position.x = offset
    this.rope.position.y = 0.95 + 0.025 * Math.sin(now * 20)
    this.flag.rotation.x = Math.sin(now * 10) * 0.16
    this.pullers.forEach(({ ch, x, dir }, id) => {
      const elapsed = now - (shakes.get(id) ?? -99)
      const active = elapsed >= 0 && elapsed < 0.22
      ch.root.position.x = x + offset
      // 拔河用力往後仰拉繩，帶出雙腳蹬地比力氣張力
      ch.root.rotation.z = dir * (active ? -0.30 : -0.14)
      ch.setAnimation(active ? 'swing' : 'idle', 1.85)
      const at = new THREE.Vector3(ch.root.position.x - dir * 0.34, this.rope.position.y, 0)
      ch.pin(ropePins(at, at.clone().setX(at.x - dir)))
      ch.update(dt)
    })
    this.engine.render()
  }

  /** Close on both flags while the teams are level, backing off only as far as the pull drags someone. */
  private nearFor(slide: number) {
    const reach = Math.max(8.7, this.line + Math.abs(slide) * 1.3 + 2.2) // 最後面那位的名牌也要在畫面內
    return Math.min(26, reach / (0.62 * Math.min(1, this.engine.camera.aspect / (16 / 9))))
  }

  private aim() {
    const cam = this.engine.camera
    cam.position.set(0, this.near * 0.36, this.near)
    cam.lookAt(0, 0.2, 0)
  }

  dispose() { this.engine.dispose() }
}
