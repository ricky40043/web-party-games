import { defineGame, draw, teams, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import type { Team } from '@/sdk/teams'
import { FAKE_MS, FINISH, JumpGunLogic, planRound, WINDOW_MS, type PressKind, type RoundOutcome } from './logic'
import { RaceScene } from './scene3d'

const GRACE_MS = 300 // 綠燈視窗後再等一下，讓網路慢的按鍵趕上
const RESULT_SEC = 1.6
type Phase = 'intro' | 'ready' | 'fake' | 'green' | 'result' | 'over'

class JumpTheGun implements MiniGame {
  private logic!: JumpGunLogic
  private c!: Canvas2D
  private scene?: RaceScene
  private teamList: Team[] = []
  private now = 0
  private phase: Phase = 'intro'
  private nextRoundAt = 1
  private shown = new Map<string, number>()
  private marks = new Map<string, { kind: PressKind; at: number }>()
  private outcomes: RoundOutcome[] = []
  private lastSent = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.teamList = teams.makeTeams(
      this.ctx.players.map((p) => p.id),
      2,
      this.ctx.random,
    )
    this.logic = new JumpGunLogic(this.teamList, this.ctx.duration,this.ctx.options?.finish ?? FINISH)
    this.teamList.forEach((t) => this.shown.set(t.id, 0))
    this.scene = new RaceScene(this.ctx, this.teamList)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents = 'none'
  }

  start() {
    this.teamList.forEach((t) =>
      this.ctx.sendToPlayers({ prompt: `你是${t.name}！綠燈亮了全隊一起按`, score: '準時 0・偷跑 0', locked: false }, t.members),
    )
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press') return
    const id = input.playerId
    const kind = this.logic.press(id, this.ctx.inputTime(input))
    if (kind === 'ignored') return
    this.marks.set(id, { kind, at: this.now })
    if (kind === 'false-start') this.ctx.audio.fail()
    else if (kind === 'on-time') this.ctx.audio.tick()
    const last = this.lastSent.get(id) ?? -1
    if (this.now - last >= 0.3) {
      this.lastSent.set(id, this.now)
      const label = kind === 'false-start' ? '偷跑了！' : kind === 'on-time' ? '準時！' : '慢了一點'
      this.ctx.sendToPlayers({ score: `${label}　準時 ${this.logic.onTime.get(id)}・偷跑 ${this.logic.falseStarts.get(id)}` }, [id])
    }
  }

  private setPhase(p: Phase, prompt?: string) {
    this.phase = p
    if (prompt) this.ctx.sendToPlayers({ prompt })
  }

  update(dt: number, now: number) {
    this.now = now
    const nowMs = this.ctx.now()
    const r = this.logic.round

    if (this.phase !== 'over') {
      if ((this.phase === 'intro' || this.phase === 'result') && now >= this.nextRoundAt && !this.logic.isOver(now)) {
        this.logic.beginRound(planRound(nowMs, this.ctx.random))
        this.marks.clear()
        this.outcomes = []
        this.setPhase('ready', '🔴 準備…綠燈才按，別偷跑！')
      } else if (r && (this.phase === 'ready' || this.phase === 'fake')) {
        if (nowMs >= r.greenAtMs) {
          this.ctx.audio.beep(988, 0.18, 'square', 0.12)
          this.setPhase('green', '🟢 按！')
        } else if (this.phase === 'ready' && r.fakeAtMs !== null && nowMs >= r.fakeAtMs && nowMs < r.fakeAtMs + FAKE_MS) {
          this.ctx.audio.beep(520, 0.1, 'triangle', 0.08)
          this.setPhase('fake', '🟡 黃燈…還沒！')
        } else if (this.phase === 'fake' && r.fakeAtMs !== null && nowMs >= r.fakeAtMs + FAKE_MS) {
          this.setPhase('ready', '🔴 準備…綠燈才按，別偷跑！')
        }
      } else if (r && this.phase === 'green' && nowMs >= r.greenAtMs + WINDOW_MS + GRACE_MS) {
        this.resolve(now)
      }
      if (this.logic.isOver(now)) this.finish()
    }

    this.logic.position.forEach((pos, id) => {
      const cur = this.shown.get(id) ?? 0
      this.shown.set(id, cur + (pos - cur) * Math.min(1, dt * 6))
    })
    if(this.scene?.engine.renderer){
      this.scene.update(dt,this.phase,this.shown,this.marks,this.outcomes,this.logic.winner())
      this.render3dHud(nowMs)
    } else this.render(nowMs)
  }

  private resolve(now: number) {
    this.outcomes = this.logic.resolveRound()
    if (this.outcomes.some((o) => o.result === 'dash')) this.ctx.audio.whoosh()
    this.outcomes.forEach((o) => {
      const t = this.teamList.find((x) => x.id === o.teamId)!
      const text = o.result === 'dash' ? '💨 全隊準時，衝刺！' : o.result === 'back' ? '😱 有人偷跑，退一步！' : '😅 有人沒按到，原地不動'
      this.ctx.sendToPlayers({ prompt: `${text}（${o.position}/${this.logic.finish}）` }, t.members)
    })
    this.phase = 'result'
    this.nextRoundAt = now + RESULT_SEC
  }

  private finish() {
    if (this.phase === 'over') return
    this.logic.cancelRound()
    this.phase = 'over'
    this.ctx.audio.success()
    const w = this.logic.winner()
    this.teamList.forEach((t) =>
      this.ctx.sendToPlayers({ prompt: w === null ? '平手！' : w === t.id ? '🏆 你們贏了！' : '差一點！', locked: true }, t.members),
    )
    this.ctx.end()
  }

  private render3dHud(nowMs:number){
    const {g,width,height}=this.c
    g.clearRect(0,0,width,height)
    draw.timerBar(g,this.ctx.duration-this.now,this.ctx.duration)
    draw.roundRect(g,30,16,214,60,30,'rgba(15,23,42,0.82)');draw.text(g,'搶先起跑',137,47,38,'#ffffff')
    draw.roundRect(g,1660,16,170,60,30,'rgba(15,23,42,0.82)');draw.text(g,`第 ${this.logic.roundNo} 輪`,1745,47,32,'#ffffff')
    const lit=this.phase==='green'?2:this.phase==='fake'?1:this.phase==='ready'?0:-1
    draw.roundRect(g,760,85,400,96,26,'rgba(15,23,42,0.90)')
    ;['#ff3b3b','#ffd43b','#40c057'].forEach((col,i)=>{
      g.beginPath();g.arc(840+i*120,133,30,0,Math.PI*2);g.fillStyle=lit===i?col:'#475569';g.fill()
    })
    const msg=this.phase==='green'?'按！':this.phase==='fake'?'假動作！別按！':this.phase==='ready'?'準備…':this.phase==='intro'?'馬上開始':''
    if(msg){draw.roundRect(g,960-msg.length*24-28,190,msg.length*48+56,58,29,'rgba(15,23,42,0.9)');draw.text(g,msg,960,220,42,this.phase==='green'?'#6ee787':this.phase==='fake'?'#fda4af':'#fde68a')}
    if(this.phase==='green'&&this.logic.round){
      const left=Math.max(0,1-(nowMs-this.logic.round.greenAtMs)/WINDOW_MS)
      draw.roundRect(g,760,256,400,14,7,'rgba(0,0,0,0.2)')
      if(left>0)draw.roundRect(g,760,256,400*left,14,7,'#40c057')
    }
    this.teamList.forEach((t,i)=>{
      const x=40+i*940,y=868
      draw.roundRect(g,x,y,900,165,24,'rgba(15,23,42,0.88)',t.color,4)
      draw.text(g,`${t.name}  ${this.logic.position.get(t.id)}/${this.logic.finish}`,x+26,y+38,36,t.color,'left')
      const o=this.outcomes.find(v=>v.teamId===t.id)
      if(o&&this.phase==='result')draw.text(g,o.result==='dash'?'衝刺！':o.result==='back'?'偷跑！退一步':'沒到齊…',x+860,y+38,32,'#fff','right')
      t.members.forEach((id,k)=>{
        const p=this.ctx.player(id);if(!p)return
        const mark=this.marks.get(id),label=mark?.kind==='false-start'?'偷跑':mark?.kind==='on-time'?'準時':mark?'太慢':'等待'
        draw.text(g,p.name,x+(k+0.5)*900/t.members.length,y+92,26,'#fff','center',800,900/t.members.length-14)
        draw.text(g,label,x+(k+0.5)*900/t.members.length,y+132,24,mark?.kind==='on-time'?'#7dffb0':mark?.kind==='false-start'?'#ff8a8a':'#fff')
      })
    })
    if(this.phase==='over'){
      const t=this.teamList.find(v=>v.id===this.logic.winner())
      draw.roundRect(g,610,460,700,160,30,'rgba(0,0,0,0.75)')
      draw.text(g,t?`${t.name} 獲勝！`:'平手！',960,540,64,t?.color??'#fff')
    }
  }

  private render(nowMs: number) {
    const { g } = this.c
    draw.clear(g, '#ffd8a8', '#f08c52')
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.text(g, '🚦 搶先起跑', 40, 46, 38, '#5c2b00', 'left')
    draw.text(g, `第 ${this.logic.roundNo} 輪`, 1800, 46, 32, '#5c2b00', 'right')

    // 起跑燈
    const lit = this.phase === 'green' ? 2 : this.phase === 'fake' ? 1 : this.phase === 'ready' ? 0 : -1
    draw.roundRect(g, 760, 90, 400, 150, 40, '#2b2b2b', '#fff', 6)
    ;['#ff3b3b', '#ffd43b', '#40c057'].forEach((col, i) => {
      g.beginPath()
      g.arc(840 + i * 120, 165, 48, 0, Math.PI * 2)
      g.fillStyle = lit === i ? col : 'rgba(255,255,255,0.12)'
      g.fill()
      if (lit === i) {
        g.lineWidth = 6
        g.strokeStyle = '#fff'
        g.stroke()
      }
    })
    const msg =
      this.phase === 'green' ? '按！' : this.phase === 'fake' ? '假動作！別按！' : this.phase === 'ready' ? '準備…' : this.phase === 'intro' ? '馬上開始' : ''
    if (msg) draw.text(g, msg, 960, 285, 46, this.phase === 'green' ? '#1b7a2f' : '#5c2b00')
    if (this.phase === 'green' && this.logic.round) {
      const left = Math.max(0, 1 - (nowMs - this.logic.round.greenAtMs) / WINDOW_MS)
      draw.roundRect(g, 760, 315, 400, 14, 7, 'rgba(0,0,0,0.2)')
      if (left > 0) draw.roundRect(g, 760, 315, 400 * left, 14, 7, '#40c057')
    }

    // 跑道
    const startX = 330
    const endX = 1760
    const toX = (s: number) => startX + ((endX - startX) * s) / this.logic.finish
    const lanes = draw.lanes(this.teamList.length, 350, 1060)
    this.teamList.forEach((t, i) => {
      const lane = lanes[i]
      draw.roundRect(g, 30, lane.top + 8, 1860, lane.h - 16, 24, i % 2 ? '#c4563a' : '#d0643f')
      for (let s = 0; s <= this.logic.finish; s++) {
        g.fillStyle = s === this.logic.finish ? '#fff' : 'rgba(255,255,255,0.4)'
        g.fillRect(toX(s) - 3, lane.top + 16, s === this.logic.finish ? 10 : 6, lane.h - 32)
      }
      draw.roundRect(g, 46, lane.top + 22, 230, 56, 28, t.color, '#fff', 4)
      draw.text(g, `${t.name} ${this.logic.position.get(t.id)}/${this.logic.finish}`, 161, lane.top + 50, 28, '#fff')

      // 隊員擠成一團一起跑
      const x = toX(this.shown.get(t.id) ?? 0)
      const n = t.members.length
      const r = Math.min(36, (lane.h - 60) / 5.5)
      t.members.forEach((id, k) => {
        const p = this.ctx.player(id)
        if (!p) return
        const col = k % 2
        const row = Math.floor(k / 2)
        const px = x - col * r * 2.6
        const py = lane.y + 10 + (row - (Math.ceil(n / 2) - 1) / 2) * r * 2.7
        draw.avatar(g, p, px, py, r)
        const m = this.marks.get(id)
        if (m) {
          const icon = m.kind === 'false-start' ? '❌' : m.kind === 'on-time' ? '✅' : '🐢'
          draw.text(g, icon, px + r * 0.8, py - r * 0.8, r * 0.8)
        }
        draw.text(g, p.name, px, py + r + 14, Math.max(16, r * 0.5), '#fff', 'center', 800, r * 2.5)
      })
      const o = this.outcomes.find((x) => x.teamId === t.id)
      if (o && this.phase === 'result') {
        const text = o.result === 'dash' ? '💨 衝刺！' : o.result === 'back' ? '偷跑！退一步' : '沒到齊…'
        draw.text(g, text, Math.min(1700, x + 160), lane.y, 40, o.result === 'dash' ? '#fff3bf' : '#ffe3e3', 'left')
      }
    })

    if (this.phase === 'over') {
      const w = this.logic.winner()
      const team = this.teamList.find((t) => t.id === w)
      draw.roundRect(g, 610, 560, 700, 160, 30, 'rgba(0,0,0,0.55)')
      draw.text(g, team ? `${team.name} 獲勝！` : '平手！', 960, 640, 64, team?.color ?? '#fff')
    }
  }

  pause() {}
  resume() {
    // 暫停期間伺服器時鐘照走：這一輪作廢，稍後重新開始
    if (this.phase === 'ready' || this.phase === 'fake' || this.phase === 'green') {
      this.logic.cancelRound()
      this.phase = 'result'
      this.outcomes = []
      this.nextRoundAt = this.now + 1
    }
  }
  onPlayerDisconnected(playerId: string) {
    this.logic.setActive(playerId, false)
  }
  onPlayerReconnected(playerId: string) {
    this.logic.setActive(playerId, true)
  }

  getResult() {
    if (!this.logic.isOver(this.now)) return null
    return { scores: this.logic.scores(), teams: teams.teamMap(this.teamList), details: this.logic.details() }
  }

  destroy() { this.scene?.dispose() }
}

export default defineGame({
  gameId: '089-jump-the-gun',
  thumbnail: '🚦',
  instructions: [
    '自動分成兩隊賽跑，看主畫面的起跑燈',
    `綠燈亮後 ${WINDOW_MS / 1000} 秒內全隊每個人都按到，隊伍才衝刺一段；黃燈是假動作！`,
    `綠燈前按＝偷跑，全隊退一步。先跑完 6（預設） 段的隊伍獲勝`,
  ],
  controller: { type: 'single-button', label: '起跑！' },
  scoring: { unit: '分' },
  create: (ctx) => new JumpTheGun(ctx),
})
