import * as THREE from 'three'
import { defineGame, draw, three, type GameContext } from '@/sdk'
import { box, ball, cylinder, mesh, mat } from '@/sdk/expansion-round'
import { BatchStage } from '@/sdk/batch-176-stage'
import { Logic } from './logic'

export const BALL_SORTING_CAMERA_CONFIG: Partial<three.GroupCameraConfig> = {
  preset: 'fixed-stage',
  direction: [0, 0.52, 0.85],
  lookAtOffset: [0, 0.55, 0.35],
  fov: 43,
  minDistance: 17.5,
  maxDistance: 24.5,
  marginRatio: 0.11,
  hudSafetyFactor: 1.12,
}

/** 純視覺站位：同工位多人改左右與前後交錯站位，消除前排擋死後排。 */
export function stationSlotPose(station: number, slotIndex: number, slotCount: number): { x: number; z: number } {
  const sx = (station - 1.5) * 4
  if (slotCount <= 1) return { x: sx, z: 2.35 }
  if (slotCount === 2) {
    return slotIndex === 0 ? { x: sx - 0.95, z: 2.15 } : { x: sx + 0.95, z: 2.95 }
  }
  const offset = -1.45 + (slotIndex / (slotCount - 1)) * 2.9
  return { x: sx + offset, z: slotIndex % 2 === 0 ? 2.05 : 3.35 }
}

class Game extends BatchStage<Logic> {
  protected logic!: Logic
  private balls: THREE.Group[] = []
  private kinds = ['棒球', '排球', '足球', '籃球']
  private colors = [0xf0e7d1, 0xf2c763, 0x92a4b7, 0xe69155]

  constructor(ctx: GameContext) {
    super(ctx, '球類傳遞分類線', '左右推回中選球，推住＋按鍵傳球，向下＋按鍵投筐。')
  }

  private slotOf(id: string) {
    const st = this.logic.players[id].cursor
    const members = this.logic.ids.filter((pid) => this.logic.players[pid].cursor === st)
    return stationSlotPose(st, members.indexOf(id), members.length)
  }

  protected setup() {
    this.logic = new Logic(
      this.ctx.players.map((p) => p.id),
      this.ctx.random,
      this.ctx.duration,
      (this.ctx.options?.spawnMs ?? 720) / 1000,
    )
    this.arena(18, 11, 0x8fa4b8)
    box(this.field, 16, 0.36, 2.7, 0x6a7e96, 0, 0.18, 0)
    for (let j = 0; j < 4; j++) {
      const x = (j - 1.5) * 4
      const g = new THREE.Group()
      this.field.add(g)
      g.position.set(x, 0, -2.5)
      cylinder(g, 0.75, 0.16, this.colors[j], 0, 0.15, 0)
      for (let k = 0; k < 12; k++) {
        const a = (k * Math.PI) / 6
        box(g, 0.07, 0.83, 0.07, 0x52687e, Math.sin(a) * 0.73, 0.6, Math.cos(a) * 0.73)
      }
      const rim = mesh(g, new THREE.TorusGeometry(0.76, 0.07, 8, 32), mat(this.colors[j]), 0, 1, 0)
      rim.rotation.x = Math.PI / 2
      ball(g, 0.34, this.colors[j], 0, 1.45, 0)
      box(this.field, 0.1, 0.05, 2.4, 0xdbe5e7, x + 2, 0.4, 0)
    }
    for (let i = 0; i < 16; i++) {
      const g = new THREE.Group()
      this.field.add(g)
      const b = ball(g, 0.3, 0xffffff, 0, 0.3, 0)
      for (let j = 0; j < 3; j++) {
        const m = mesh(g, new THREE.TorusGeometry(0.3, 0.023, 5, 20), mat(0x46566c), 0, 0.3, 0)
        m.rotation.set((j * Math.PI) / 3, 0, (j * Math.PI) / 2)
      }
      g.userData.body = b
      this.balls.push(g)
    }
    for (const id of this.logic.ids) {
      const pose = this.slotOf(id)
      this.character(id, this.field, pose.x, 0.06, pose.z).root.scale.setScalar(0.7)
    }
    this.camPos.set(0, 13, 23)
    this.camLook.set(0, 0.5, 0)
    this.groupCamera = new three.GroupCameraController(BALL_SORTING_CAMERA_CONFIG)
  }

  protected cameraTargets(): three.CameraTarget[] {
    return [
      ...this.logic.ids.map((id) => {
        const c = this.chars.get(id)!
        return { id, x: c.root.position.x, y: 0.06, z: c.root.position.z, height: 1.9, radius: 0.9 }
      }),
      { id: 'basket-left', x: -6.8, y: 0, z: -2.5, height: 1.8, radius: 0.8 },
      { id: 'basket-right', x: 6.8, y: 0, z: -2.5, height: 1.8, radius: 0.8 },
    ]
  }

  protected renderGame(_dt: number, now: number) {
    this.balls.forEach((g, i) => {
      const b = this.logic.balls[i]
      g.visible = !!b
      if (b) {
        const j = this.logic.balls.filter((q) => q.station === b.station).indexOf(b)
        g.position.set((b.station - 1.5) * 4 + (j - 1.5) * 0.68, 0.41, 0)
        g.rotation.y = now * 0.8
        const chosen = this.logic.front(b.station) === b
        g.scale.setScalar(chosen ? 1.18 : 0.88)
        g.position.y += chosen ? 0.24 : 0
        ;(g.userData.body.material as THREE.MeshStandardMaterial).color.setHex(this.colors[b.kind])
      }
    })
    for (const id of this.logic.ids) {
      const pose = this.slotOf(id)
      this.actor(id, pose.x, 0.06, pose.z, now)
    }
    this.snapshot(now, {
      balls: this.logic.balls,
      total: this.logic.total,
      stations: Object.fromEntries(this.logic.ids.map((id) => [id, this.logic.stations(id)])),
    })
  }

  protected status(id: string) {
    const s = this.logic.players[id].cursor
    const b = this.logic.front(s)
    if (!this.logic.available(id)) return '隊友操作中｜2 秒後可接手'
    return '本站 ' + this.kinds[s] + '｜' + (b ? '已選 ' + this.kinds[b.kind] : '等待傳球')
  }

  protected visual(id: string) {
    return {
      kind: 'grid' as const,
      title: this.status(id),
      rows: 1,
      cols: 4,
      cells: this.kinds.map((text, i) => ({
        text,
        detail: this.logic.front(i) ? this.kinds[this.logic.front(i)!.kind] : '空',
        selected: i === this.logic.players[id].cursor,
        color: '#' + this.colors[i].toString(16),
      })),
    }
  }

  protected extraHud(g: CanvasRenderingContext2D) {
    draw.statusLine(g, '合作總分 ' + this.logic.total + '｜正確 +1、錯誤 -1')
  }
}

export default defineGame({
  gameId: '224-ball-sorting-line',
  thumbnail: '🏀',
  instructions: ['左右推回中選球，推住＋按鍵傳球，向下＋按鍵投筐。', '向上切站。同站輪流，等 2 秒可接手。', '全員合作，正確加1，錯誤扣1。'],
  controller: { type: 'joystick', actionButton: '傳球／投筐' },
  scoring: { unit: '分' },
  create: (ctx) => new Game(ctx),
})
