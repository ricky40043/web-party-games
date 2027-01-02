import { defineGame, draw, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import {
  COURSE,
  LAT_LIMIT,
  MountainRelayLogic,
  PATH_HALF,
  TERRAIN_NAME,
  ZONE_LEN,
  centerAt,
  terrainAt,
  type RelayEvent,
  type TeamRun,
  type Terrain,
} from './logic'
import { MountainScene } from './scene3d'

const PX_PER_M = 9
const LAT_PX = 300
const RUNNER_Y = 840
const VIEW_TOP = 120
/** 交棒／山頂牌子的 3D 高度：跑者名牌中心約 3.9，再高 0.9 才不會互蓋 */
const GATE_SIGN_H = 4.8
const GROUND: Record<Terrain, [string, string]> = {
  slope: ['#7cc96b', '#5aa64c'],
  curve: ['#9ed36a', '#78b24c'],
  gravel: ['#c9b48a', '#a8916a'],
}
const ROAD: Record<Terrain, string> = { slope: '#d9b77e', curve: '#e3c48c', gravel: '#b7a58a' }

class MountainRelay implements MiniGame {
  private logic!: MountainRelayLogic
  private c!: Canvas2D
  private scene?: MountainScene
  private now = 0
  private started = false
  private hitFx = new Map<string, number>()
  private handFx = new Map<string, number>()
  private lastScore = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new MountainRelayLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.maxSpeed,
    )
    this.scene=new MountainScene(this.ctx,this.logic)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents='none'
    if(this.scene.engine.renderer)this.scene.update(0,0,this.logic)
    this.render()
  }

  start() {
    this.started = true
    this.logic.runs.forEach((r) => this.announce(r))
  }

  private name(id: string) {
    return this.ctx.player(id)?.name ?? '?'
  }

  /** 依每位隊員的棒次狀態送手機畫面：當棒可操作，其他人鎖住 */
  private announce(run: TeamRun) {
    const members = run.team.members
    members.forEach((id, i) => {
      let state: Record<string, unknown>
      if (run.finishedAt !== null) state = { prompt: `🏔️ ${run.team.name}登頂了！`, locked: true }
      else if (id === this.logic.runner(run)) {
        const legEnd = Math.round((run.leg + 1) * run.legLen)
        state = { prompt: `🏃 ${i === run.leg ? "輪到你了" : "隊友斷線，請代跑"}！搖桿往上推前進、左右閃落石，跑到 ${legEnd} m 交棒`, locked: false, score: `第 ${run.leg + 1} / ${members.length} 棒` }
      } else if (i === run.leg + 1) state = { prompt: `⏭️ 下一棒是你！${this.name(this.logic.runner(run))} 跑完就換你`, locked: true, score: `第 ${i + 1} 棒` }
      else if (i > run.leg) state = { prompt: `📣 幫隊友加油！你是第 ${i + 1} 棒`, locked: true, score: `第 ${i + 1} 棒` }
      else state = { prompt: '✅ 你這棒跑完了，幫隊友加油！', locked: true }
      this.ctx.sendToPlayers(state, [id])
    })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'axis') return
    const d = input.inputData ?? {}
    // 只有當棒的人的搖桿有作用
    if (!this.logic.isRunner(input.playerId)) return
    this.logic.setStick(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.started && !this.logic.over) {
      this.handle(this.logic.step(Math.min(0.05, Math.max(0, dt)), now))
      this.syncProgress()
    }
    if (this.started && this.logic.isOver(now)) this.ctx.end()
    if (this.scene?.engine.renderer) {
      this.scene.update(dt, now, this.logic)
      const { dataset } = this.scene.engine.canvas
      const leader = this.logic.runs.reduce((a, b) => a.d >= b.d ? a : b)
      dataset.previewStage = this.logic.over ? 'transition' : leader.leg > 0 ? '4'
        : String(['slope', 'curve', 'gravel'].indexOf(terrainAt(leader.d)) + 1)
      if (this.ctx.stage.closest('[data-media-capture]')) {
        dataset.previewCourse = JSON.stringify(this.ctx.players.map(({ id }) => {
          const run = this.logic.runs.find(candidate => candidate.team.members.includes(id))
          if (!run || !this.logic.isRunner(id)) return null
          const rock = run.rocks.find(obstacle => obstacle.d >= run.d && obstacle.d < run.d + 10)
          return { x: run.x, center: centerAt(run.d + 5), rockX: rock?.x }
        }))
      }
    }
    this.render()
  }

  private handle(events: RelayEvent[]) {
    for (const e of events) {
      const run = this.logic.runs.find((r) => r.team.id === e.team)!
      if (e.type === 'hit') {
        this.hitFx.set(e.team, this.now)
        this.ctx.audio.hit()
      } else if (e.type === 'handoff') {
        this.handFx.set(e.team, this.now)
        if (e.from !== e.to) this.logic.release(e.from)
        this.ctx.audio.beep(660, 0.12, 'triangle', 0.2)
        this.ctx.audio.beep(990, 0.12, 'triangle', 0.2)
        this.announce(run)
      } else if (e.type === 'finish') {
        this.ctx.audio.success()
        this.announce(run)
      }
    }
  }

  /** 當棒的人手機上顯示剩下距離，每秒一次 */
  private syncProgress() {
    for (const run of this.logic.runs) {
      if (run.finishedAt !== null) continue
      const id = this.logic.runner(run)
      if (this.now - (this.lastScore.get(id) ?? -9) < 1) continue
      this.lastScore.set(id, this.now)
      const left = Math.max(0, Math.ceil((run.leg + 1) * run.legLen - run.d))
      this.ctx.sendToPlayers({ score: `交棒還有 ${left} m．${TERRAIN_NAME[terrainAt(run.d)]}` }, [id])
    }
  }

  private render() {
    const { g } = this.c
    if(this.scene?.engine.renderer)g.clearRect(0,0,this.c.width,this.c.height)
    else draw.clear(g, '#8fd3ff', '#cdeeff')
    // 左右兩隊各 900 寬，中間 120 留給山形進度圖
    this.logic.runs.forEach((run, i) => this.drawLane(run, i, i * 1020, 900))
    this.drawMiniMap()
    if (this.logic.over) {
      const winner = [...this.logic.runs].sort((a, b) => this.logic.teamScore(b) - this.logic.teamScore(a))[0]
      draw.roundRect(g, 560, 430, 800, 160, 30, 'rgba(27,19,64,0.85)')
      draw.text(g, winner.finishedAt !== null ? `🏔️ ${winner.team.name}先登頂！` : '時間到！比進度', 960, 490, 52, '#ffc12e')
      draw.text(g, this.logic.runs.map((r) => `${r.team.name} ${Math.round(this.logic.progress(r) * 100)}%`).join('　'), 960, 555, 34, '#fff')
    }
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
  }

  private drawLane(run: TeamRun, laneIdx: number, x0: number, w: number) {
    const { g } = this.c
    const cx = x0 + w / 2
    const yOf = (d: number) => RUNNER_Y - (d - run.d) * PX_PER_M
    g.save()
    g.beginPath()
    g.rect(x0, VIEW_TOP - 20, w, 1080 - VIEW_TOP + 20)
    g.clip()
    const active3d=!!this.scene?.engine.renderer
    if(!active3d){
    // 地面依地形區上色
    const dTop = run.d + (RUNNER_Y - VIEW_TOP + 20) / PX_PER_M
    const dBottom = run.d - (1080 - RUNNER_Y) / PX_PER_M
    for (let z = Math.floor(Math.max(0, dBottom) / ZONE_LEN) * ZONE_LEN; z < Math.min(COURSE + 200, dTop); z += ZONE_LEN) {
      const t = terrainAt(z + 1)
      const yA = yOf(z + ZONE_LEN)
      const yB = yOf(z)
      g.fillStyle = GROUND[t][0]
      g.fillRect(x0, yA, w, yB - yA)
    }
    if (dTop > COURSE) {
      g.fillStyle = '#f4f8ff'
      g.fillRect(x0, VIEW_TOP - 20, w, yOf(COURSE) - VIEW_TOP + 20)
    }
    // 路面
    const step = 1.5
    for (let d = Math.max(0, dBottom - 2); d < Math.min(COURSE, dTop); d += step) {
      const t = terrainAt(d)
      const c = cx + centerAt(d) * LAT_PX
      g.fillStyle = ROAD[t]
      g.fillRect(c - PATH_HALF * LAT_PX, yOf(d + step) - 1, PATH_HALF * LAT_PX * 2, step * PX_PER_M + 2)
      if (t === 'gravel' && Math.floor(d) % 3 === 0) {
        g.fillStyle = 'rgba(90,70,50,0.35)'
        g.fillRect(c - 80 + ((d * 37) % 150), yOf(d), 8, 6)
      }
      // 路邊草叢
      if (Math.floor(d / step) % 8 === 0) {
        g.fillStyle = GROUND[t][1]
        g.beginPath()
        g.arc(c - PATH_HALF * LAT_PX - 30, yOf(d), 14, 0, Math.PI * 2)
        g.arc(c + PATH_HALF * LAT_PX + 30, yOf(d), 14, 0, Math.PI * 2)
        g.fill()
      }
    }
    // 懸崖邊界
    g.fillStyle = 'rgba(80,60,40,0.5)'
    g.fillRect(cx - LAT_LIMIT * LAT_PX - 40, VIEW_TOP - 20, 10, 1080)
    g.fillRect(cx + LAT_LIMIT * LAT_PX + 30, VIEW_TOP - 20, 10, 1080)
    }
    // 交棒線與山頂（僅顯示尚未通過者，且避開頂部資訊條與底部棒次列）
    for (let k = 1; k <= run.team.members.length; k++) {
      if (k <= run.leg) continue
      const d = k * run.legLen
      const y = yOf(d)
      if (y < VIEW_TOP - 40 || y > 1100) continue
      const top = k === run.team.members.length
      if (!active3d) {
        g.fillStyle = top ? '#ff4d6d' : '#ffffff'
        for (let x = x0 + 40; x < x0 + w - 40; x += 40) g.fillRect(x, y - 6, 20, 12)
        if (y - 30 >= VIEW_TOP + 106 && y - 30 <= 930) {
          if (top) draw.text(g, '🚩 山頂', cx, y - 30, 30, '#1b2a4a', 'center', 800, w - 40)
          else {
            const line = (name: string) => `🔁 交棒 → ${name}`
            const measure = draw.canvasMeasure(g, 800)
            const fitted = draw.fitLabel((name, size) => measure(line(name), size), this.name(run.team.members[k] ?? ''), w - 40, 30, 16)
            draw.text(g, line(fitted.text), cx, y - 30, fitted.size, '#1b2a4a', 'center', 800)
          }
        }
      } else {
        // 比跑者頭上的名牌再高一點，跑到線前時不會壓住名字
        const gpt = this.scene!.projectLogic(laneIdx, cx, y, GATE_SIGN_H)
        if (gpt.y < VIEW_TOP + 106 || gpt.y > 920) continue
        draw.roundRect(g, gpt.x - 115, gpt.y - 20, 230, 40, 14, 'rgba(255,255,255,0.88)')
        if (top) draw.text(g, '🚩 山頂', gpt.x, gpt.y, 24, '#1b2a4a', 'center', 800, 214)
        else {
          const line = (name: string) => `🔁 交棒 → ${name}`
          const measure = draw.canvasMeasure(g, 800)
          const fitted = draw.fitLabel((name, size) => measure(line(name), size), this.name(run.team.members[k] ?? ''), 214, 24, 14)
          draw.text(g, line(fitted.text), gpt.x, gpt.y, fitted.size, '#1b2a4a', 'center', 800)
        }
      }
    }
    // 落石
    for (const r of active3d ? [] : run.rocks) {
      const y = yOf(r.d)
      if (y < VIEW_TOP - 60) continue
      g.save()
      g.translate(cx + r.x * LAT_PX, y)
      g.rotate(-r.traveled * 0.6)
      draw.text(g, '🪨', 0, 0, 58)
      g.restore()
    }
    // 跑者
    const id = this.logic.runner(run)
    const p = this.ctx.player(id)
    if (p) {
      const stunned = this.now < run.stunUntil
      if (!active3d) {
        const bob = stunned ? 0 : Math.sin(run.d * 0.8) * 6
        draw.avatar(g, p, cx + run.x * LAT_PX, RUNNER_Y + bob, 38)
        if (stunned) draw.text(g, '💫', cx + run.x * LAT_PX, RUNNER_Y - 56, 40)
        draw.text(g, p.name, cx + run.x * LAT_PX, RUNNER_Y + 62, 26, '#1b2a4a')
      } else if (stunned) {
        const spt = this.scene!.projectLogic(laneIdx, cx + run.x * LAT_PX, RUNNER_Y, 3.2)
        draw.text(g, '💫', spt.x, spt.y, 38)
      }
    }
    // 交棒、被砸的閃光
    const hit = this.now - (this.hitFx.get(run.team.id) ?? -9)
    if (hit < 0.3) {
      g.fillStyle = `rgba(255,80,80,${0.35 * (1 - hit / 0.3)})`
      g.fillRect(x0, 0, w, 1080)
    }
    g.restore()

    // 上方資訊（最右邊的跑道讓開加入房號側標）
    const barW = Math.min(x0 + w - 20, draw.safeRight(VIEW_TOP - 10, VIEW_TOP + 86)) - x0 - 20
    draw.roundRect(g, x0 + 20, VIEW_TOP - 10, barW, 96, 22, 'rgba(255,255,255,0.88)', run.team.color, 6)
    draw.text(g, run.team.name, x0 + 50, VIEW_TOP + 20, 34, run.team.color, 'left')
    const n = run.team.members.length
    if (run.finishedAt !== null) {
      draw.text(g, `🏔️ 登頂 ${run.finishedAt.toFixed(1)} 秒`, x0 + 180, VIEW_TOP + 20, 28, '#1b2a4a', 'left', 800, barW - 180)
    } else {
      const line = (name: string) => `第 ${run.leg + 1}/${n} 棒 ${name}．${TERRAIN_NAME[terrainAt(run.d)]}`
      const measure = draw.canvasMeasure(g, 800)
      const fitted = draw.fitLabel((name, size) => measure(line(name), size), this.name(id), barW - 180, 28, 14)
      draw.text(g, line(fitted.text), x0 + 180, VIEW_TOP + 20, fitted.size, '#1b2a4a', 'left', 800)
    }
    draw.roundRect(g, x0 + 50, VIEW_TOP + 50, barW - 60, 18, 9, 'rgba(0,0,0,0.15)')
    draw.roundRect(g, x0 + 50, VIEW_TOP + 50, Math.max(18, (barW - 60) * this.logic.progress(run)), 18, 9, run.team.color)
    for (let k = 1; k < n; k++) {
      g.fillStyle = '#fff'
      g.fillRect(x0 + 50 + ((barW - 60) * k) / n - 2, VIEW_TOP + 46, 4, 26)
    }
    // 交棒提示
    const hand = this.now - (this.handFx.get(run.team.id) ?? -9)
    if (hand < 1.2) draw.text(g, `🔁 交棒！${this.name(id)} 出發`, cx, 420, 54, '#ffffff', 'center', 800, w - 40)
    // 隊員棒次
    run.team.members.forEach((mid, i) => {
      const mp = this.ctx.player(mid)
      if (!mp) return
      const y = 960
      const x = x0 + 70 + i * Math.min(110, (w - 140) / n)
      draw.avatar(g, mp, x, y + 50, 26)
      const mark = run.finishedAt === null && i === run.team.members.indexOf(this.logic.runner(run)) ? '🏃' : i < run.leg || run.finishedAt !== null ? '✅' : `${i + 1}`
      draw.text(g, mark, x, y + 6, 24, '#1b2a4a')
    })
  }

  private drawMiniMap() {
    const { g } = this.c
    // 中央的山形進度圖
    draw.roundRect(g, 900, 200, 120, 720, 20, 'rgba(255,255,255,0.9)', '#5a4a20', 4)
    g.fillStyle = '#9ad08a'
    g.beginPath()
    g.moveTo(910, 900)
    g.lineTo(960, 230)
    g.lineTo(1010, 900)
    g.fill()
    draw.text(g, '🚩', 960, 220, 34)
    this.logic.runs.forEach((run, i) => {
      const y = 900 - 660 * this.logic.progress(run)
      const p = this.ctx.player(this.logic.runner(run))
      g.beginPath()
      g.arc(935 + i * 50, y, 16, 0, Math.PI * 2)
      g.fillStyle = run.team.color
      g.fill()
      g.lineWidth = 3
      g.strokeStyle = '#fff'
      g.stroke()
      if (p) draw.text(g, p.emoji, 935 + i * 50, y + 1, 18)
    })
  }

  pause() {}
  resume() {}

  private connection(id: string, online: boolean) {
    this.logic.setConnected(id, online)
    const run = this.logic.runOf(id)
    if (run && this.started && !this.logic.over) this.announce(run)
  }

  onPlayerDisconnected(id: string) {
    this.connection(id, false)
  }
  onPlayerReconnected(id: string) {
    this.connection(id, true)
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), teams: this.logic.teamMap(), details: this.logic.details() }
  }

  destroy(){this.scene?.dispose()}
}

export default defineGame({
  gameId: '112-mountain-relay',
  thumbnail: '🏔️',
  instructions: [
    '自動分成兩隊，隊員依序接力爬同一條山路，每人負責一段',
    '輪到你時：搖桿往上推前進、左右閃開滾下來的落石；彎道別跑出路面、碎石區會打滑',
    '跑到交棒線自動換下一位。先登頂的隊伍獲勝，時間到比進度；個人貢獻看自己那棒跑多快',
  ],
  controller: { type: 'joystick' },
  scoring: { unit: '分' },
  create: (ctx) => new MountainRelay(ctx),
})
