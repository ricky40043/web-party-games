import * as THREE from 'three'
import { defineGame, draw, three, type GameContext } from '@/sdk'
import { box, ball, cylinder } from '@/sdk/expansion-round'
import { BatchStage } from '@/sdk/batch-176-stage'
import { Logic } from './logic'

export const PRODUCT_CASTLE_CAMERA_CONFIG: Partial<three.GroupCameraConfig> = {
  preset: 'fixed-stage',
  direction: [0, 0.44, 0.9],
  lookAtOffset: [0, 0.9, 0.2],
  fov: 43,
  minDistance: 17.5,
  maxDistance: 24.5,
  marginRatio: 0.11,
  hudSafetyFactor: 1.1,
}

function markSkipPbr<T extends THREE.Object3D>(obj: T): T {
  obj.traverse((child) => {
    child.userData.skipDetailedPbr = true
  })
  return obj
}

class Game extends BatchStage<Logic> {
  protected logic!: Logic
  private blocks: THREE.Mesh[][] = [[], []]
  private reels = new Map<string, { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; last: number }>()
  reelPlanes = new Map<string, THREE.Mesh>()
  private reelBoxes: THREE.Group[] = []
  private shots: THREE.Mesh[] = []

  constructor(ctx: GameContext) {
    super(ctx, '乘數砲塔對決', '按鍵鎖定循環數字。')
  }

  protected setup() {
    this.logic = new Logic(this.ctx.players.map((p) => p.id), this.ctx.random, this.ctx.duration, this.ctx.options?.rounds)
    this.arena(19, 13, 0x8fa79d)

    for (let s = 0; s < 2; s++) {
      const cx = s === 0 ? -5 : 5
      box(this.field, 7, 0.4, 3, 0x7e8a9e, cx, 0.2, -3.5)
      for (let i = 0; i < 50; i++) {
        this.blocks[s].push(
          box(
            this.field,
            0.64,
            0.62,
            0.7,
            s === 0 ? 0xe58e7e : 0x79aed8,
            cx + ((i % 10) - 4.5) * 0.67,
            0.73 + Math.floor(i / 10) * 0.65,
            -3.5,
          ),
        )
      }
      for (const [j, id] of this.logic.members[s].entries()) {
        // 每隊 4 人間距放寬 1.5 → 1.75；角色站後面 (z=2.55)，低位微仰數字看板移到前方 (z=3.95) 互不遮擋
        const x = cx + (j - (this.logic.members[s].length - 1) / 2) * 1.75
        const reelGroup = new THREE.Group()
        reelGroup.position.set(x, 0.48, 3.95)
        reelGroup.rotation.x = -0.52
        box(reelGroup, 1.22, 0.96, 0.48, 0x53657d, 0, 0, 0)
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 128
        const tex = new THREE.CanvasTexture(canvas)
        tex.colorSpace = THREE.SRGBColorSpace
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 1.06), new THREE.MeshBasicMaterial({ map: tex }))
        plane.position.set(0, 0, 0.26)
        reelGroup.add(plane)
        markSkipPbr(reelGroup)
        this.field.add(reelGroup)
        this.reelBoxes.push(reelGroup)
        this.reelPlanes.set(id, plane)
        this.reels.set(id, { canvas, tex, last: 0 })

        this.character(id, this.field, x, 0.05, 2.55).root.scale.setScalar(0.65)
        cylinder(this.field, 0.22, 0.75, 0x42546a, x, 0.58, 0.85).rotation.x = Math.PI / 2
      }
    }

    for (let i = 0; i < 16; i++) this.shots.push(ball(this.field, 0.14, 0xf1bd65))
    this.camPos.set(0, 11, 25)
    this.camLook.set(0, 1.7, 0)
    this.groupCamera = new three.GroupCameraController(PRODUCT_CASTLE_CAMERA_CONFIG)
  }

  protected cameraTargets(): three.CameraTarget[] {
    return [
      ...this.logic.ids.map((id) => {
        const c = this.chars.get(id)!
        return { id, x: c.root.position.x, y: 0.05, z: 2.55, height: 1.9, radius: 0.95 }
      }),
      ...this.reelBoxes.map((g, i) => ({
        id: `reel-${i}`,
        x: g.position.x,
        y: 0,
        z: g.position.z,
        height: 0.95,
        radius: 0.75,
      })),
      { id: 'castle-left', x: -8.5, y: 0, z: -3.5, height: 4.0, radius: 0.6 },
      { id: 'castle-right', x: 8.5, y: 0, z: -3.5, height: 4.0, radius: 0.6 },
    ]
  }

  protected renderGame(_dt: number, now: number) {
    for (let s = 0; s < 2; s++) {
      this.blocks[s].forEach((m, i) => {
        const visible = i < this.logic.health[s]
        if (this.started && m.visible && !visible && i % 3 === 0) {
          const v = m.getWorldPosition(new THREE.Vector3())
          this.particles.spawnSparks(v.x, v.y, v.z, 0xffb66d, 3)
        }
        m.visible = visible
      })
    }
    for (const id of this.logic.ids) {
      const r = this.reels.get(id)!
      const l = this.logic.locks[id]
      const v = l.length === (this.logic.members[this.logic.teamOf[id]].length === 1 ? 2 : 1) ? l[l.length - 1] : this.logic.value(id, now)
      if (r.last !== v) {
        r.last = v
        const c = r.canvas.getContext('2d')
        if (c) {
          c.fillStyle = v === 6 ? '#d75c62' : '#6a96b9'
          c.fillRect(0, 0, 128, 128)
          c.fillStyle = 'white'
          c.font = 'bold 92px sans-serif'
          c.textAlign = 'center'
          c.textBaseline = 'middle'
          c.fillText(String(v), 64, 66)
          r.tex.needsUpdate = true
        }
      }
      this.chars.get(id)!.setAnimation(now - this.logic.players[id].last < 0.25 ? 'attack' : 'idle')
    }
    const t = now - this.logic.round * 8 - 6
    this.shots.forEach((m, i) => {
      const s = i % 2
      const f = Math.min(1, Math.max(0, (t - i * 0.035) / 0.65))
      m.visible = this.logic.settled && t >= i * 0.035 && f < 1
      m.position.set((s === 0 ? -5 : 5) * (1 - 2 * f), 0.65 + Math.sin(f * Math.PI) * 3, 0.3 - f * 3.8)
    })
    this.snapshot(now, {
      round: this.logic.round,
      health: this.logic.health,
      locks: this.logic.locks,
      values: Object.fromEntries(this.logic.ids.map((id) => [id, this.logic.value(id, now)])),
      settled: this.logic.settled,
      teamOf: this.logic.teamOf,
    })
  }

  protected status(id: string) {
    return this.logic.settled ? '同步砲擊！' : '數字 ' + this.logic.value(id) + '｜已鎖 ' + this.logic.locks[id].join(' × ')
  }

  protected visual(id: string) {
    return {
      kind: 'text' as const,
      title: this.status(id),
      text: this.logic.settled ? '砲擊量 ' + this.logic.lastDamage[this.logic.teamOf[id]] : String(this.logic.value(id)),
      color: '#f9d486',
    }
  }

  protected extraHud(g: CanvasRenderingContext2D) {
    draw.statusLine(g, '第 ' + (this.logic.round + 1) + '/' + this.logic.rounds + ' 輪｜紅城 ' + this.logic.health[0] + '/50　藍城 ' + this.logic.health[1] + '/50', 27)
  }

  protected details() {
    return this.logic.details()
  }

  protected teams() {
    return this.logic.teamMap()
  }
}

export default defineGame({
  gameId: '220-product-castle',
  thumbnail: '🎲',
  instructions: ['按鍵鎖定循環數字。', '兩組數字平均值相乘為砲擊量；單人隊鎖兩次。', '所有輪次結束後剩餘城堡較多隊伍勝。'],
  controller: { type: 'joystick', actionButton: '鎖定數字' },
  scoring: { unit: '分' },
  create: (ctx) => new Game(ctx),
})
