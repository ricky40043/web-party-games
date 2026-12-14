import * as THREE from 'three'
import { defineGame, type GameContext, type PlayerInput } from '@/sdk'
import { box, ball, cylinder, mesh, mat } from '@/sdk/expansion-round'
import { RhythmStage } from '@/sdk/rhythm-stage'
import { Logic, type PullDir } from './logic'

const DIR_ARROW: Record<PullDir, string> = { left: '⬅️', down: '⬇️', right: '➡️' }
const DIR_TEXT: Record<PullDir, string> = { left: '往左抽', down: '往下抽', right: '往右抽' }
const DIR_COLOR: Record<PullDir, string> = { left: '#38bdf8', down: '#fbbf24', right: '#34d399' }

class Game extends RhythmStage<Logic> {
  protected logic!: Logic
  protected rhythmTitle = '看方向抽桌布（💣 紅布別抽！）'
  protected rhythmLabels = [{ label: '抽布', color: '#fbbf24' }]

  protected rhythmNotes() {
    return this.logic.cues.map((cue) => ({
      t: Math.round(cue.at * 1000),
      lane: 0,
      label: cue.kind === 'trap' ? '💣' : cue.kind === 'gold' ? `🥂${DIR_ARROW[cue.dir]}` : DIR_ARROW[cue.dir],
      color: cue.kind === 'trap' ? '#ef4444' : cue.kind === 'gold' ? '#fde047' : DIR_COLOR[cue.dir],
    }))
  }

  constructor(ctx: GameContext) {
    super(ctx, '餐桌抽布節奏', '對準拍點與方向猛抽桌布！連擊越高香檳塔越高，看到 💣 紅布別抽！')
  }

  private tables = new Map<
    string,
    { cloth: THREE.Mesh; cups: THREE.Group[]; goldTop: THREE.Group; lamp: THREE.Mesh }
  >()
  private resultFx = new Map<string, number>()

  protected setup() {
    const timingSec = Math.min(0.24, (this.ctx.options?.timingMs ?? 210) / 1000)
    this.logic = new Logic(
      this.ctx.players.map((p) => p.id),
      this.ctx.random,
      this.ctx.duration,
      this.ctx.music ? (t) => this.ctx.music!.nearest(t) : undefined,
      timingSec,
      this.ctx.music?.beats,
    )
    for (const { p, group } of this.stationGrid(4.6, 5.6)) {
      box(group, 4.2, 0.17, 4.3, 0xb8a79a, 0, 0.06, 0)
      for (const x of [-1.15, 1.15]) for (const z of [-0.75, 0.75]) box(group, 0.17, 1.1, 0.17, 0x8b6e56, x, 0.55, z)
      box(group, 2.7, 0.18, 1.95, 0xd3b58a, 0, 1.15, 0)
      const cloth = box(group, 2.77, 0.045, 2.01, 0xd98585, 0, 1.27, 0)

      const makeCup = (parent: THREE.Object3D, x: number, y: number) => {
        const g = new THREE.Group()
        g.position.set(x, y, 0)
        parent.add(g)
        cylinder(g, 0.22, 0.12, 0xc7d6d8, 0, 0.06, 0)
        cylinder(g, 0.055, 0.36, 0xb1c7cc, 0, 0.3, 0)
        mesh(g, new THREE.CylinderGeometry(0.26, 0.1, 0.37, 16), mat(0x9ec9d9), 0, 0.58, 0)
        cylinder(g, 0.23, 0.035, 0xe7c17b, 0, 0.74, 0)
        return g
      }

      const cups = [-0.78, 0, 0.78].map((x) => makeCup(group, x, 1.31))
      const goldTop = new THREE.Group()
      group.add(goldTop)
      makeCup(goldTop, -0.39, 2.08)
      makeCup(goldTop, 0.39, 2.08)
      makeCup(goldTop, 0, 2.85)
      goldTop.visible = false

      const lamp = ball(group, 0.22, 0xe6b65c, 0, 2.1, -1.25)
      this.character(p.id, group, 0, 0.1, 1.65).root.scale.setScalar(0.7)
      this.tables.set(p.id, { cloth, cups, goldTop, lamp })
    }
    this.cameraForStations()
  }

  protected play(input: PlayerInput) {
    if (!this.rhythmInput(input)) {
      if (input.inputType === 'axis') super.play(input)
      return
    }
    const player = this.logic.players[input.playerId]
    if (!player) return
    const before = player.score
    const hitAt = Math.max(0, this.ctx.inputTime(input) - this.ctx.now() + this.now * 1000)
    // 直接使用父類同樣的邏輯時間戳
    super.play(input)
    const outcome = this.logic.outcome[input.playerId]
    const delta = player.score - before
    const combo = this.logic.combo[input.playerId] ?? 0
    let text = ''
    let color = '#fda4af'
    let kind: 'perfect' | 'good' | 'miss' = 'miss'
    if (outcome === 'trap') {
      text = '💣 抽到陷阱 -2'
      color = '#f87171'
    } else if (outcome === 'wrong-dir') {
      text = '❌ 方向抽反！'
      color = '#fb7185'
    } else if (outcome === 'perfect') {
      kind = 'perfect'
      text = combo >= 3 ? `🔥 完美 +${delta} (${combo}連擊)` : `✨ 完美 +${delta}`
      color = '#fde047'
    } else if (outcome === 'good') {
      kind = 'good'
      text = `👍 穩住 +${delta}`
      color = '#86efac'
    } else if (delta === 0) {
      text = '太早或太晚！'
    }
    if (text) {
      this.ctx.sendToPlayers(
        {
          score: `${player.score} 分${combo >= 2 ? ` · 🔥${combo}` : ''}`,
          feedback: { kind, text, color, lane: 0, seq: Math.floor(hitAt) + Math.floor(Math.random() * 10000) },
        },
        [input.playerId],
      )
    }
  }

  protected renderGame(_dt: number, now: number) {
    const cue = this.logic.currentCue()
    for (const id of this.logic.ids) {
      const p = this.logic.players[id]
      const a = this.tables.get(id)!
      const v = this.logic.result[id]
      const out = this.logic.outcome[id]
      const combo = this.logic.combo[id] ?? 0
      const age = now - p.last
      const done = p.answered === this.logic.round
      const f = done ? Math.min(1, age / 0.25) : 0

      if (this.started && done && this.resultFx.get(id) !== this.logic.round) {
        this.resultFx.set(id, this.logic.round)
        const pt = a.cloth.getWorldPosition(new THREE.Vector3())
        if (v === 3) this.particles.spawnSparks(pt.x, pt.y + 0.6, pt.z, cue?.kind === 'gold' ? 0xfde047 : 0x7dd3fc, 12)
        else if (v === 0) this.particles.spawnDust(pt.x, pt.y + 0.2, pt.z, 6)
      }

      // 依當前拍型態切換桌布顏色
      const clothMat = a.cloth.material as THREE.MeshStandardMaterial
      if (cue?.kind === 'trap') clothMat.color.setHex(0x991b1b)
      else if (cue?.kind === 'gold') clothMat.color.setHex(0xfacc15)
      else clothMat.color.setHex(0xd98585)

      // 依抽布方向把桌布拉飛！
      const pullDir = cue?.dir ?? 'down'
      a.cloth.position.x = done && pullDir === 'left' ? -f * 3.1 : done && pullDir === 'right' ? f * 3.1 : 0
      a.cloth.position.z = done && pullDir === 'down' ? f * 2.9 : 0
      a.cloth.visible = !done || age < 0.45

      const collapsed = done && (v === 0 || out === 'trap' || out === 'wrong-dir')
      a.goldTop.visible = !collapsed && (combo >= 3 || cue?.kind === 'gold')
      a.goldTop.rotation.z = done && v === 1 ? 0.14 * Math.sin(age * 22) * Math.max(0, 1 - age) : 0

      a.cups.forEach((m, j) => {
        m.position.set((j - 1) * 0.78, 1.31 - (collapsed ? Math.min(1.2, age * 2.0) : 0), 0)
        m.rotation.z = collapsed
          ? Math.min(1.5, age * 3.8) * (j % 2 ? 1 : -1)
          : done && v === 1
            ? 0.15 * Math.sin(age * 22) * Math.max(0, 1 - age)
            : 0
      })

      const targetAt = cue?.at ?? now + 1
      const onBeat = now >= targetAt - 0.08 && now <= targetAt + 0.12
      const lampMat = a.lamp.material as THREE.MeshStandardMaterial
      if (cue?.kind === 'trap') lampMat.color.setHex(onBeat ? 0xef4444 : 0x7f1d1d)
      else if (cue?.kind === 'gold') lampMat.color.setHex(onBeat ? 0xfef08a : 0xca8a04)
      else lampMat.color.setHex(onBeat ? 0x34d399 : 0xe6b65c)

      this.chars.get(id)!.setAnimation(age < 0.26 ? 'swing' : 'idle', 1.7)
    }
    this.snapshot(now, { target: cue?.at ?? 0, round: this.logic.round, result: this.logic.result })
  }

  protected status(id: string) {
    const out = this.logic.outcome[id]
    const combo = this.logic.combo[id] ?? 0
    if (out === 'perfect') return combo >= 3 ? `🔥 ${combo} 連擊！` : '✨ 完美抽布！'
    if (out === 'good') return '👍 杯具穩住'
    if (out === 'trap') return '💣 抽到陷阱！'
    if (out === 'wrong-dir') return '❌ 方向抽反！'
    if (out === 'miss') return '💥 杯具倒下'
    const cue = this.logic.currentCue()
    if (!cue) return '準備抽布'
    if (cue.kind === 'trap') return '💣 紅布別抽！'
    const prefix = cue.kind === 'gold' ? '🥂 ' : ''
    return `${prefix}${DIR_ARROW[cue.dir]} ${DIR_TEXT[cue.dir]}`
  }
}

export default defineGame({
  gameId: '250-tablecloth-pull',
  thumbnail: '🍷',
  instructions: [
    '看拍點與方向箭頭，搖桿推對方向＋準時按抽布拿高分！',
    '越後面節奏越快，還會出現金色香檳塔（雙倍分）！',
    '看到 💣 紅色陷阱布千萬別抽，抽錯會翻桌扣分！',
  ],
  controller: { type: 'joystick', rhythmTap: true, actionButton: '抽布' },
  scoring: { unit: '分' },
  create: (ctx) => new Game(ctx),
})
