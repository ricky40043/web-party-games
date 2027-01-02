import { defineGame, draw, teams, type Canvas2D, type ControllerButton, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { ANSWER_SEC, buildTeams, pickQuestions, REVEAL_LABEL, ROUND_SIZE, ShadowSyncLogic, type TeamReveal } from './logic'
import { ShadowScene } from './scene3d'
import { QUESTIONS } from './questions'

const COLORS = ['#ff4d6d', '#3a86ff', '#2ec27e', '#f4a100']

/** 公布時的一句話；只剩一人時沒有隊友可以比對 */
const revealText = (r: TeamReveal) => (r.pairs ? `${r.maxCount} / ${r.size} 人一致・隊友相同 ${Math.round(r.sync * 100)}%` : '只剩一人，這題不列入平均')

class ShadowSync implements MiniGame {
  private logic!: ShadowSyncLogic
  private c!: Canvas2D
  private scene?: ShadowScene
  private now = 0

  constructor(private ctx: GameContext) {}

  initialize() {
    const ids = this.ctx.players.map((p) => p.id)
    this.logic = new ShadowSyncLogic(ids, buildTeams(ids, this.ctx.random), pickQuestions(QUESTIONS, this.ctx.random, this.ctx.options?.questions ?? ROUND_SIZE), this.ctx.duration)
    this.scene = new ShadowScene(this.ctx, this.logic)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents = 'none'
  }

  start() {
    this.advance(0)
  }

  private advance(now: number) {
    const ev = this.logic.tick(now)
    if (ev === 'next') this.sendQuestion()
    else if (ev === 'reveal') this.sendReveal()
    else if (ev === 'end') {
      if (this.logic.lastReveal.size && this.logic.history.length) this.sendReveal()
      this.ctx.sendToPlayers({ prompt: '默契測驗結束！', locked: true })
      this.ctx.end()
    }
  }

  private sendQuestion(targets?: string[]) {
    const q = this.logic.current!
    const buttons: ControllerButton[] = q.options.map((label, i) => ({ id: String(i), label, color: COLORS[i] }))
    if (!targets) this.ctx.audio.whoosh()
    this.ctx.sendToPlayers({ prompt: `${q.q}（猜隊友會選什麼！）`, buttons, columns: 1, locked: false, score: `第 ${this.logic.index + 1} / ${this.logic.items.length} 題` }, targets)
  }

  private sendReveal() {
    const best = Math.max(...[...this.logic.lastReveal.values()].map((r) => r.sync))
    if (best >= 0.99) this.ctx.audio.success()
    else this.ctx.audio.tick()
    this.ctx.players.forEach((p) => {
      const t = this.logic.teamOf.get(p.id)
      const r = t && this.logic.lastReveal.get(t.id)
      if (!t || !r) return
      const inMaj = r.majority.includes(p.id)
      this.ctx.sendToPlayers(
        {
          prompt: `${t.name}：${revealText(r)}`,
          locked: true,
          score: !r.pairs ? '隊友斷線，這題不列入平均' : inMaj ? '✔ 你跟隊友想的一樣！' : this.logic.picks.has(p.id) ? '✖ 這題你是少數派' : '這題沒有作答',
        },
        [p.id],
      )
    })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press') return
    const opt = Number(input.inputData?.id)
    if (!this.logic.choose(input.playerId, opt)) return
    this.ctx.audio.tick()
    const label = this.logic.current?.options[opt] ?? ''
    this.ctx.sendToPlayers({ locked: true, score: `已選 ${label}，等隊友…` }, [input.playerId])
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.logic.phase !== 'done') this.advance(now)
    if (this.scene?.engine.renderer) {
      this.scene.update(dt, now, this.logic)
      this.render3dHud()
    } else this.render()
  }

  private render3dHud() {
    const {g,width,height}=this.c
    g.clearRect(0,0,width,height)
    draw.timerBar(g,this.ctx.duration-this.now,this.ctx.duration)
    const q=this.logic.current, reveal=this.logic.phase==='reveal'
    draw.text(g,`默契影子・第 ${Math.max(1,this.logic.index+1)} / ${this.logic.items.length} 題`,40,48,34,'#fff','left')
    if(this.logic.phase==='done') draw.text(g,'默契大考驗結束！',960,160,64,'#fff')
    else if(!q) draw.text(g,'選和隊友一樣的答案！',960,160,62,'#fff')
    else {
      draw.roundRect(g,160,100,1600,150,36,'rgba(255,255,255,0.96)')
      draw.text(g,q.q,960,160,62,'#3b2a7a','center',900)
      if(!reveal){
        const left=Math.max(0,ANSWER_SEC-(this.now-this.logic.phaseStartedAt))
        draw.roundRect(g,200,222,1520,14,7,'#d8d2f0')
        draw.roundRect(g,200,222,Math.max(14,1520*left/ANSWER_SEC),14,7,'#7b5cff')
      } else draw.text(g,'公布！',1730,130,28,'#ff5ca8','right')
      q.options.forEach((label,i)=>{
        const x=(1920-(430*4+26*3))/2+i*(430+26)+215
        draw.text(g,label,x,reveal?365:405,44,'#fff')
        if(reveal)this.logic.teams.forEach((t,ti)=>{
          const count=this.logic.lastReveal.get(t.id)?.counts[i]??0
          const {left,width:w}=REVEAL_LABEL,y=505+ti*105
          draw.roundRect(g,x+left,y,w,40,14,'rgba(15,23,42,0.84)',t.color,3)
          draw.text(g,`${t.name} ${count} 人`,x+left+w/2,y+21,22,'#fff')
        })
      })
    }
    const ts=this.logic.teams
    ts.forEach((t,i)=>{
      const w=ts.length===1?1200:900,x=ts.length===1?360:40+i*940
      const top=reveal?815:575
      draw.roundRect(g,x,top,w,72,22,'rgba(15,23,42,0.84)',t.color,4)
      const pct=Math.round(this.logic.syncRate(t.id)*100)
      draw.text(g,t.name,x+26,top+36,32,t.color,'left')
      draw.text(g,`累積同步率 ${pct}%`,x+w-24,top+36,30,'#fff','right')
      if(reveal){
        const r=this.logic.lastReveal.get(t.id)
        draw.text(g,r?revealText(r):'',x+w/2,top+111,34,'#fff')
      }else{
        const cols=Math.min(4,t.members.length),cw=(w-40)/cols
        t.members.forEach((id,k)=>{
          const p=this.ctx.player(id);if(!p)return
          const mx=x+20+cw*(k%cols)+cw/2,my=835+Math.floor(k/cols)*120
          draw.text(g,p.name,mx,my+30,24,'#fff', 'center', 800, cw-12)
          if(this.logic.phase==='question'&&this.logic.picks.has(id))draw.text(g,'✔ 已作答',mx,my+65,24,'#7dffb0')
        })
      }
    })
  }

  // ---------- 繪圖 ----------

  private render() {
    const { g } = this.c
    draw.clear(g, '#8ec5ff', '#c58bff')
    // 背景的影子圓
    for (let i = 0; i < 14; i++) {
      const x = (i * 311 + this.now * 20 * ((i % 3) + 1)) % 2100
      const y = 160 + ((i * 197) % 860)
      g.beginPath()
      g.arc(x - 90, y, 30 + (i % 4) * 14, 0, Math.PI * 2)
      g.fillStyle = 'rgba(40,20,90,0.08)'
      g.fill()
    }
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.roundRect(g, 40, 22, 280, 50, 25, 'rgba(0,0,0,0.25)')
    const qNo = Math.max(1, Math.min(this.logic.index + 1, this.logic.items.length))
    draw.text(g, this.logic.phase === 'idle' ? '默契影子' : `第 ${qNo} / ${this.logic.items.length} 題`, 180, 48, 30)

    const q = this.logic.current
    if (this.logic.phase === 'done') {
      draw.text(g, '👥 默契大考驗結束！', 960, 330, 90, '#fff')
    } else if (!q) {
      draw.text(g, '👥 默契影子', 960, 420, 110, '#fff')
      draw.text(g, '選和隊友一樣的答案，越一致分數越高！', 960, 560, 46, '#fff')
    } else {
      draw.roundRect(g, 160, 100, 1600, 150, 36, '#fff', 'rgba(0,0,0,0.12)', 6)
      draw.text(g, q.q, 960, 160, 70, '#3b2a7a', 'center', 900)
      if (this.logic.phase === 'question') {
        const left = Math.max(0, ANSWER_SEC - (this.now - this.logic.phaseStartedAt))
        draw.roundRect(g, 200, 222, 1520, 14, 7, 'rgba(59,42,122,0.15)')
        draw.roundRect(g, 200, 222, Math.max(14, 1520 * (left / ANSWER_SEC)), 14, 7, '#7b5cff')
      } else {
        draw.text(g, '公布！', 1740, 130, 28, '#ff5ca8', 'right')
      }
      this.drawOptions(g, q.options)
    }
    this.drawTeams(g)
  }

  private drawOptions(g: CanvasRenderingContext2D, options: string[]) {
    const reveal = this.logic.phase === 'reveal'
    const w = 430
    const gap = 26
    const x0 = (1920 - (w * 4 + gap * 3)) / 2
    const top = 270
    const h = reveal ? 420 : 200
    options.forEach((label, i) => {
      const x = x0 + i * (w + gap)
      draw.roundRect(g, x, top, w, h, 28, COLORS[i], 'rgba(255,255,255,0.8)', 5)
      draw.text(g, label, x + w / 2, top + 70, 50, '#fff')
      if (!reveal) return
      // 每隊選這個選項的人
      this.logic.teams.forEach((t, ti) => {
        const ms = t.members.filter((m) => this.logic.picks.get(m) === i)
        const rowY = top + 170 + ti * 120
        draw.roundRect(g, x + 14, rowY - 50, w - 28, 100, 20, 'rgba(255,255,255,0.25)')
        draw.roundRect(g, x + 14, rowY - 50, 14, 100, 7, t.color)
        ms.forEach((m, k) => {
          const pl = this.ctx.player(m)
          if (pl) draw.avatar(g, pl, x + 70 + k * 74, rowY, 32)
        })
      })
    })
  }

  private drawTeams(g: CanvasRenderingContext2D) {
    const ts = this.logic.teams
    const top = this.logic.phase === 'reveal' ? 720 : 520
    const w = ts.length === 1 ? 1200 : 900
    ts.forEach((t, i) => {
      const x = ts.length === 1 ? 360 : 40 + i * 940
      const h = 1060 - top
      draw.roundRect(g, x, top, w, h, 30, 'rgba(255,255,255,0.85)', t.color, 6)
      const pct = Math.round(this.logic.syncRate(t.id) * 100)
      draw.text(g, t.name, x + 30, top + 45, 40, t.color, 'left')
      draw.text(g, `累積同步率 ${pct}%`, x + w - 30, top + 45, 34, '#3b2a7a', 'right')
      const r = this.logic.lastReveal.get(t.id)
      if (this.logic.phase === 'reveal' && r) {
        const msg = !r.pairs ? revealText(r) : r.sync >= 0.99 ? '💯 完美同步！' : r.sync > 0 ? revealText(r) : '各想各的 😅'
        draw.text(g, msg, x + w / 2, top + 45, 36, '#ff5ca8')
      }
      // 隊員
      const ms = t.members
      const cols = Math.min(4, ms.length)
      const cw = (w - 40) / cols
      ms.forEach((m, k) => {
        const pl = this.ctx.player(m)
        if (!pl) return
        const mx = x + 20 + cw * (k % cols) + cw / 2
        const my = top + 140 + Math.floor(k / cols) * 130
        if (my > top + h - 40) return
        draw.avatar(g, pl, mx, my, 38)
        draw.text(g, pl.name, mx, my + 60, 24, '#3b2a7a', 'center', 800, cw - 12)
        if (this.logic.phase === 'question' && this.logic.picks.has(m)) draw.text(g, '✔', mx + 42, my - 32, 34, '#2ec27e')
        const maj = this.logic.majorityCount.get(m) ?? 0
        if (this.logic.phase !== 'question') draw.text(g, `★${maj}`, mx + 48, my - 32, 22, '#f4a100')
      })
    })
  }

  pause() {}
  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.logic.setActive(playerId, false)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.setActive(playerId, true)
    if (this.logic.phase === 'question' && !this.logic.picks.has(playerId)) this.sendQuestion([playerId])
  }

  getResult() {
    if (!this.logic.isOver()) return null
    return { scores: this.logic.scores(), teams: teams.teamMap(this.logic.teams), details: this.logic.details() }
  }

  destroy() { this.scene?.dispose() }
}

export default defineGame({
  gameId: '087-shadow-sync',
  thumbnail: '👥',
  instructions: ({ questions }) => [
    `${questions ? `共 ${questions} 題` : ''}沒有標準答案的偏好題，每題 ${ANSWER_SEC} 秒`,
    '在手機上選你覺得「隊友也會選」的答案，不能偷看、不能說話',
    '隊伍得分看「任兩位隊友選同一答案」的比例，人數不同也公平；個人貢獻看你選到隊內多數的次數',
  ],
  controller: { type: 'multi-button', columns: 1 },
  scoring: { unit: '分' },
  create: (ctx) => new ShadowSync(ctx),
})
