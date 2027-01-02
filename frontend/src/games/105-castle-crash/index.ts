import {
  defineGame,
  draw,
  type Canvas2D,
  type ControllerState,
  type GameContext,
  type MiniGame,
  type PlayerInput,
  type RosterPlayer,
} from '@/sdk'
import { stackTags } from './tags'
import {
  BOMB_KICK_RANGE,
  BOSS_R,
  BOSS_Y,
  CastleCrashLogic,
  DASH_COOLDOWN,
  GATE_X,
  KEY_SCORE,
  PLAYER_R,
  RAM_ZONE,
  STAGE1_BOUNDS,
  STAGE2_BOUNDS,
  STAGE3_BOUNDS,
  VICTORY_BONUS,
  type BombItem,
  type CastlePlayer,
  type Stage,
} from './logic'
import { CastleScene } from './scene3d'

const SEND_GAP_MS = 320

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  color: string
  life: number
  maxLife: number
}

interface RingFx {
  x: number
  y: number
  r0: number
  r1: number
  color: string
  life: number
  maxLife: number
  lw: number
}

interface Popup {
  x: number
  y: number
  text: string
  color: string
  size: number
  at: number
  /** 撞門傷害：3D 畫面固定顯示在血條下方 */
  gate?: boolean
}

const STAGE_PROMPTS: Record<Stage, string> = {
  1: '🏰 階段 1：走到發光攻城槌旁按「動作」合擊破門！',
  2: '🔑 階段 2：閃避弓箭撿鑰匙！按「動作」衝刺無敵閃避！',
  3: '⚔️ 階段 3：閃避火球，靠近炸彈按「動作」踢向魔王！',
}

class CastleCrashGame implements MiniGame {
  private logic!: CastleCrashLogic
  private c!: Canvas2D
  private scene?: CastleScene
  private now = 0
  private started = false
  private endCalled = false
  private shake = 0
  private particles: Particle[] = []
  private rings: RingFx[] = []
  private popups: Popup[] = []
  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new CastleCrashLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    (this.ctx.options?.fuseMs ?? 7500) / 1000,
    )
    this.scene=new CastleScene(this.ctx)
    this.c = this.ctx.createCanvas()
    this.c.canvas.style.pointerEvents='none'
  }

  start() {
    this.started = true
    this.broadcastStageState(1)
  }

  private broadcastStageState(stage: Stage) {
    const prompt = STAGE_PROMPTS[stage]
    for (const rp of this.ctx.players) {
      const p = this.logic.players.get(rp.id)!
      this.sendImmediate(rp.id, {
        prompt,
        score: this.statusLabel(p),
        locked: false,
      })
    }
  }

  private statusLabel(p: CastlePlayer): string {
    if (p.stunLeft > 0) return `💫 暈眩 ${p.stunLeft.toFixed(1)}s · 貢獻 ${p.score}`
    if (this.logic.stage === 2 && p.actionCd > 0) {
      return `💨 衝刺冷卻 ${p.actionCd.toFixed(1)}s · 貢獻 ${p.score}`
    }
    return `⚔️ 貢獻 ${p.score} 分`
  }

  private sendThrottled(id: string, state: ControllerState) {
    const nowMs = this.ctx.now()
    const last = this.lastSent.get(id) ?? -Infinity
    const queued = this.pending.get(id)
    if (queued) {
      Object.assign(queued, state)
      return
    }
    if (nowMs - last >= SEND_GAP_MS) {
      this.lastSent.set(id, nowMs)
      this.ctx.sendToPlayers(state, [id])
      return
    }
    this.pending.set(id, { ...state })
    this.ctx.setTimeout(() => {
      const s = this.pending.get(id)
      this.pending.delete(id)
      if (!s || this.logic.ended) return
      this.lastSent.set(id, this.ctx.now())
      this.ctx.sendToPlayers(s, [id])
    }, SEND_GAP_MS - (nowMs - last))
  }

  private sendImmediate(id: string, state: ControllerState) {
    this.pending.delete(id)
    this.lastSent.set(id, this.ctx.now())
    this.ctx.sendToPlayers(state, [id])
  }

  private spawnBurst(x: number, y: number, count: number, colors: string[], speedMin = 120, speedMax = 340, rMin = 4, rMax = 8) {
    for (let i = 0; i < count; i++) {
      const a = this.ctx.random() * Math.PI * 2
      const sp = speedMin + this.ctx.random() * (speedMax - speedMin)
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r: rMin + this.ctx.random() * (rMax - rMin),
        color: colors[i % colors.length],
        life: 0,
        maxLife: 0.32 + this.ctx.random() * 0.25,
      })
    }
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType === 'axis') {
      const d = input.inputData ?? {}
      this.logic.setStick(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
      return
    }

    if (input.inputType === 'press' && input.inputData?.id === 'a') {
      if (!this.started) return
      const res = this.logic.triggerAction(input.playerId, this.now)
      const p = this.logic.players.get(input.playerId)
      const rp = this.ctx.player(input.playerId)
      if (!p) return

      if (res.kind === 'ram' && res.ram) {
        const { damage, comboCount, mult, x, y } = res.ram
        this.ctx.audio.hit()
        if (comboCount >= 2) {
          this.ctx.audio.beep(comboCount >= 3 ? 880 : 660, 0.14, 'triangle', 0.22)
        }
        this.shake = Math.min(16, Math.max(this.shake, 6 + comboCount * 3))
        this.rings.push({
          x,
          y,
          r0: 18,
          r1: 90 + comboCount * 28,
          color: comboCount >= 3 ? '#ff5ca8' : comboCount === 2 ? '#ffd23f' : '#ffffff',
          life: 0,
          maxLife: 0.34,
          lw: 7,
        })
        this.spawnBurst(x - 10, y, 10 + comboCount * 5, ['#ffd23f', '#ff9f43', '#ffffff', rp?.hex ?? '#4cc9f0'], 160, 420)
        const comboTag = comboCount >= 3 ? `🔥 ×${mult} 超合擊！` : comboCount === 2 ? `⚡ ×${mult} 合擊！` : ''
        this.popups.push({
          x: x - 90,
          y: y - 40 + (this.ctx.random() - 0.5) * 60,
          text: `${comboTag} -${damage}`,
          color: comboCount >= 3 ? '#ff5ca8' : comboCount === 2 ? '#ffd23f' : '#ffffff',
          size: comboCount >= 2 ? 40 : 32,
          at: this.now,
          gate: true,
        })

        if (res.stageCleared === 1) {
          this.ctx.audio.success()
          this.shake = 18
          this.spawnBurst(GATE_X, 580, 42, ['#ffd23f', '#ff9f43', '#c88a4b', '#ffffff'], 180, 560, 6, 12)
          this.broadcastStageState(2)
        } else {
          this.sendThrottled(input.playerId, {
            prompt: comboCount >= 2 ? `🔥 ${comboCount}人合擊破門！-${damage}` : STAGE_PROMPTS[1],
            score: this.statusLabel(p),
          })
        }
      } else if (res.kind === 'dash' && res.dash) {
        this.ctx.audio.whoosh()
        this.rings.push({
          x: res.dash.x,
          y: res.dash.y,
          r0: 12,
          r1: 68,
          color: '#4cc9f0',
          life: 0,
          maxLife: 0.26,
          lw: 6,
        })
        this.spawnBurst(res.dash.x, res.dash.y, 10, ['#4cc9f0', '#ffffff', rp?.hex ?? '#ffd23f'], 80, 220)
        this.sendThrottled(input.playerId, {
          prompt: '💨 衝刺閃避！',
          score: this.statusLabel(p),
        })
      } else if (res.kind === 'kick' && res.kick) {
        this.ctx.audio.whoosh()
        this.ctx.audio.beep(520, 0.09, 'triangle', 0.18)
        this.rings.push({
          x: res.kick.x,
          y: res.kick.y,
          r0: 14,
          r1: 76,
          color: '#ffd23f',
          life: 0,
          maxLife: 0.28,
          lw: 6,
        })
        this.spawnBurst(res.kick.x, res.kick.y, 12, ['#ffd23f', '#4cc9f0', '#ffffff'], 120, 290)
        this.sendThrottled(input.playerId, {
          prompt: '💣 漂亮踢出炸彈！砸向魔王！',
          score: this.statusLabel(p),
        })
      }
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(Math.max(dt, 0), 0.1)

    if (this.started && !this.logic.ended) {
      const ev = this.logic.step(safeDt, now)

      // 階段 1 落石/滾油落地
      for (const imp of ev.hazardImpacts) {
        this.shake = Math.min(12, Math.max(this.shake, 5))
        this.rings.push({
          x: imp.x,
          y: imp.y,
          r0: 16,
          r1: imp.r + 18,
          color: imp.kind === 'oil' ? '#ff6b35' : '#cbd5e1',
          life: 0,
          maxLife: 0.36,
          lw: 7,
        })
        this.spawnBurst(
          imp.x,
          imp.y,
          16,
          imp.kind === 'oil' ? ['#ff4d4d', '#ff9f43', '#ffd23f'] : ['#cbd5e1', '#94a3b8', '#f8fafc'],
          100,
          300,
        )
        if (imp.hitPlayerIds.length > 0) {
          this.ctx.audio.fail()
          for (const pid of imp.hitPlayerIds) {
            const p = this.logic.players.get(pid)!
            this.popups.push({
              x: p.body.x,
              y: p.body.y - 36,
              text: '💫 砸暈！',
              color: '#ff6b6b',
              size: 30,
              at: now,
            })
            this.sendThrottled(pid, {
              prompt: '💫 被砸暈了！注意避開紅圈！',
              score: this.statusLabel(p),
            })
          }
        }
      }

      // 階段 2 撿鑰匙
      for (const kp of ev.keyPickups) {
        const p = this.logic.players.get(kp.playerId)!
        this.ctx.audio.beep(880, 0.1, 'triangle', 0.18)
        this.rings.push({
          x: kp.x,
          y: kp.y,
          r0: 10,
          r1: 68,
          color: '#ffd23f',
          life: 0,
          maxLife: 0.32,
          lw: 5,
        })
        this.spawnBurst(kp.x, kp.y, 12, ['#ffd23f', '#fff3b0', '#ffffff'], 90, 260)
        this.popups.push({
          x: kp.x,
          y: kp.y - 26,
          text: `🔑 +${KEY_SCORE}`,
          color: '#ffd23f',
          size: 34,
          at: now,
        })
        this.sendThrottled(kp.playerId, {
          prompt: `🔑 拿到鑰匙！全隊 ${kp.collected}/${kp.target}`,
          score: this.statusLabel(p),
        })
      }

      // 階段 2 中箭
      for (const ah of ev.arrowHits) {
        const p = this.logic.players.get(ah.playerId)!
        this.ctx.audio.hit()
        this.shake = Math.min(10, Math.max(this.shake, 5))
        this.spawnBurst(ah.x, ah.y, 10, ['#ff4d4d', '#ffd23f', '#ffffff'], 90, 240)
        this.popups.push({
          x: p.body.x,
          y: p.body.y - 36,
          text: '🏹 中箭暈眩！',
          color: '#ff6b6b',
          size: 28,
          at: now,
        })
        this.sendThrottled(ah.playerId, {
          prompt: '🏹 被弓箭射中！按「動作」可衝刺閃避！',
          score: this.statusLabel(p),
        })
      }

      // 階段 2 通關
      if (ev.stageCleared === 2) {
        this.ctx.audio.success()
        this.shake = 14
        this.spawnBurst(960, 540, 36, ['#ffd23f', '#4cc9f0', '#ffffff'], 160, 500, 6, 11)
        this.broadcastStageState(3)
      }

      // 階段 3 火球命中玩家
      for (const fh of ev.fireballHits) {
        const p = this.logic.players.get(fh.playerId)!
        this.ctx.audio.hit()
        this.shake = Math.min(10, Math.max(this.shake, 5))
        this.spawnBurst(fh.x, fh.y, 14, ['#ff4d4d', '#ff9f43', '#ffd23f'], 110, 290)
        this.popups.push({
          x: p.body.x,
          y: p.body.y - 36,
          text: '🔥 火球暈眩！',
          color: '#ff7b54',
          size: 28,
          at: now,
        })
        this.sendThrottled(fh.playerId, {
          prompt: '🔥 被魔王火球擊中！快閃避並踢炸彈反擊！',
          score: this.statusLabel(p),
        })
      }

      // 階段 3 炸彈自爆
      for (const ex of ev.bombExplodes) {
        this.ctx.audio.fail()
        this.shake = Math.min(14, Math.max(this.shake, 8))
        this.rings.push({
          x: ex.x,
          y: ex.y,
          r0: 14,
          r1: 120,
          color: '#ff4d4d',
          life: 0,
          maxLife: 0.4,
          lw: 8,
        })
        this.spawnBurst(ex.x, ex.y, 20, ['#ff4d4d', '#ff9f43', '#ffd23f'], 130, 360)
        for (const pid of ex.hitPlayerIds) {
          const p = this.logic.players.get(pid)!
          this.sendThrottled(pid, {
            prompt: '💥 炸彈自爆震暈！記得趁早踢向魔王！',
            score: this.statusLabel(p),
          })
        }
      }

      // 階段 3 炸彈命中魔王
      for (const bh of ev.bossHits) {
        const p = this.logic.players.get(bh.playerId)!
        const rp = this.ctx.player(bh.playerId)
        this.ctx.audio.hit()
        this.ctx.audio.beep(740, 0.14, 'triangle', 0.22)
        this.shake = Math.min(18, Math.max(this.shake, 12))
        this.rings.push({
          x: bh.x,
          y: bh.y,
          r0: 24,
          r1: 150,
          color: '#ffd23f',
          life: 0,
          maxLife: 0.42,
          lw: 9,
        })
        this.spawnBurst(bh.x, bh.y, 26, ['#ffd23f', '#ff5ca8', '#a855f7', '#ffffff'], 160, 480, 5, 11)
        this.popups.push({
          x: bh.x + (this.ctx.random() - 0.5) * 80,
          y: bh.y - 60,
          text: `💥 ${rp?.name ?? ''} -${bh.damage}！`,
          color: '#ffd23f',
          size: 40,
          at: now,
        })
        if (!ev.victory) {
          this.sendThrottled(bh.playerId, {
            prompt: `💥 炸彈重擊魔王 -${bh.damage}！繼續反擊！`,
            score: this.statusLabel(p),
          })
        }
      }

      // 討伐魔王勝利！
      if (ev.victory) {
        this.ctx.audio.success()
        this.shake = 20
        this.spawnBurst(this.logic.bossX, BOSS_Y, 60, ['#ffd23f', '#ff5ca8', '#4cc9f0', '#3ddc84', '#ffffff'], 180, 620, 6, 13)
        for (const rp of this.ctx.players) {
          const p = this.logic.players.get(rp.id)!
          this.sendImmediate(rp.id, {
            locked: true,
            prompt: `🏆 討伐暗影魔王成功！全員 +${VICTORY_BONUS} 通關獎勵！`,
            score: `🏆 總貢獻 ${p.score} 分`,
          })
        }
      }
    }

    // 視覺特效更新
    this.shake = Math.max(0, this.shake - safeDt * 28)
    for (const pt of this.particles) {
      pt.life += safeDt
      pt.x += pt.vx * safeDt
      pt.y += pt.vy * safeDt
      pt.vx *= Math.exp(-3.4 * safeDt)
      pt.vy *= Math.exp(-3.4 * safeDt)
    }
    this.particles = this.particles.filter((pt) => pt.life < pt.maxLife)

    for (const rg of this.rings) rg.life += safeDt
    this.rings = this.rings.filter((rg) => rg.life < rg.maxLife)

    this.popups = this.popups.filter((pp) => now - pp.at < 1.35)

    if (this.logic.isOver(now) && !this.endCalled) {
      this.endCalled = true
      if (!this.logic.victory) {
        this.ctx.audio.beep(360, 0.22, 'sawtooth', 0.16)
      }
      this.ctx.end()
    }

    if(this.scene?.engine.renderer)this.scene.update(dt,now,this.logic)
    this.render()
  }

  private render() {
    const { g } = this.c
    const t = this.now
    if(this.scene?.engine.renderer)g.clearRect(0,0,this.c.width,this.c.height)

    g.save()
    if (this.shake > 0.25) {
      const sx = (Math.sin(t * 79) * 0.6 + Math.cos(t * 119) * 0.4) * this.shake
      const sy = (Math.cos(t * 91) * 0.6 + Math.sin(t * 107) * 0.4) * this.shake
      g.translate(sx, sy)
    }

    if (this.scene?.engine.renderer) {
      const { dataset } = this.scene.engine.canvas
      dataset.previewStage = this.logic.transitionLeft > 0 ? 'transition' : String(this.logic.stage)
      if (this.ctx.stage.closest('[data-media-capture]')) {
        dataset.previewTargets = JSON.stringify({
          players: this.ctx.players.map(({ id }) => {
            const { x, y } = this.logic.players.get(id)!.body
            return { x, y }
          }),
          keys: this.logic.keys.map(({ x, y }) => ({ x, y })),
          bombs: this.logic.bombs.filter(bomb => bomb.state === 'idle').map(({ x, y }) => ({ x, y })),
        })
      }
    }
    if (this.logic.stage === 1) {
      this.renderStage1(g, t)
    } else if (this.logic.stage === 2) {
      this.renderStage2(g, t)
    } else {
      this.renderStage3(g, t)
    }

    // 玩家角色
    for (const rp of this.ctx.players) {
      const p = this.logic.players.get(rp.id)!
      this.drawPlayer(g, rp, p, t)
    }
    if (this.scene?.engine.renderer) this.drawTags(g)

    // 衝擊波與粒子
    const active3d = !!this.scene?.engine.renderer
    for (const rg of this.rings) {
      const rp = active3d ? this.scene!.projectLogic(rg.x, rg.y, 0.6) : { x: rg.x, y: rg.y }
      const k = rg.life / rg.maxLife
      g.globalAlpha = Math.max(0, 1 - k)
      g.strokeStyle = rg.color
      g.lineWidth = rg.lw * (1 - k * 0.45)
      g.beginPath()
      g.arc(rp.x, rp.y, draw.lerp(rg.r0, rg.r1, k), 0, Math.PI * 2)
      g.stroke()
    }
    g.globalAlpha = 1

    for (const pt of this.particles) {
      const p2 = active3d ? this.scene!.projectLogic(pt.x, pt.y, 1.0) : { x: pt.x, y: pt.y }
      const k = pt.life / pt.maxLife
      g.globalAlpha = Math.max(0, 1 - k)
      g.fillStyle = pt.color
      g.beginPath()
      g.arc(p2.x, p2.y, pt.r * (1 - k * 0.4), 0, Math.PI * 2)
      g.fill()
    }
    g.globalAlpha = 1

    // 漂浮戰報文字
    // 撞門傷害固定顯示在城門血條下方，不壓在擠在門口的玩家身上；只留最新一筆
    const ram = active3d ? this.popups.filter((pp) => pp.gate).at(-1) : undefined
    if (ram) {
      g.globalAlpha = Math.max(0, 1 - ((t - ram.at) / 1.35) ** 3)
      draw.roundRect(g, 760, 152, 400, 50, 25, 'rgba(12, 10, 34, 0.85)', ram.color, 2.5)
      draw.text(g, ram.text.trim(), 960, 178, 30, ram.color)
      g.globalAlpha = 1
    }
    for (const pp of this.popups) {
      if (active3d && pp.gate) continue
      const p2 = active3d ? this.scene!.projectLogic(pp.x, pp.y, 2.2) : { x: pp.x, y: pp.y }
      const k = (t - pp.at) / 1.35
      g.globalAlpha = Math.max(0, 1 - k)
      draw.text(g, pp.text, p2.x, p2.y - k * 56, pp.size, pp.color)
      g.globalAlpha = 1
    }

    g.restore()

    // 頂部玩家 HUD（避開中央 timerBar）
    this.renderHud(g, t)

    // 階段轉場橫幅
    if (this.logic.transitionLeft > 0 && this.logic.clearedStage) {
      const bannerText =
        this.logic.clearedStage === 1
          ? '💥 城門突破！前進城牆奪取金色鑰匙！'
          : '🔑 鑰匙齊全！開啟王座大門決戰魔王！'
      draw.roundRect(g, 360, 460, 1200, 140, 36, 'rgba(16, 12, 42, 0.92)', '#ffd23f', 5)
      draw.text(g, bannerText, 960, 530, 44, '#ffd23f')
    }

    // 勝利橫幅
    if (this.logic.victory) {
      draw.roundRect(g, 380, 440, 1160, 170, 38, 'rgba(20, 14, 52, 0.94)', '#3ddc84', 6)
      draw.text(g, '🏆 暗影魔王討伐成功！', 960, 502, 52, '#ffd23f')
      draw.text(g, `全員獲得 +${VICTORY_BONUS} 通關獎勵！`, 960, 566, 34, '#3ddc84')
    }

    // 開場前提示
    if (!this.started) {
      draw.roundRect(g, 380, 490, 1160, 120, 34, 'rgba(14, 12, 42, 0.9)', '#ffd23f', 4)
      draw.text(g, '全員合作闖過三關：破城門 → 奪鑰匙 → 踢炸彈打倒魔王！', 960, 550, 36, '#ffffff')
    }
  }

  private renderStage1(g: CanvasRenderingContext2D, t: number) {
    const active3d=!!this.scene?.engine.renderer
    if(!active3d){
    // 黃昏城堡外景背景
    draw.clear(g, '#2e215c', '#1a1536')

    // 石磚庭院地板
    draw.roundRect(
      g,
      STAGE1_BOUNDS.left - 24,
      STAGE1_BOUNDS.top - 16,
      STAGE1_BOUNDS.right - STAGE1_BOUNDS.left + 48,
      STAGE1_BOUNDS.bottom - STAGE1_BOUNDS.top + 32,
      28,
      '#39345a',
      '#686094',
      4,
    )

    // 石磚紋路
    g.strokeStyle = 'rgba(255, 255, 255, 0.06)'
    g.lineWidth = 2
    for (let x = STAGE1_BOUNDS.left; x < STAGE1_BOUNDS.right; x += 120) {
      g.beginPath()
      g.moveTo(x, STAGE1_BOUNDS.top)
      g.lineTo(x, STAGE1_BOUNDS.bottom)
      g.stroke()
    }
    for (let y = STAGE1_BOUNDS.top; y < STAGE1_BOUNDS.bottom; y += 95) {
      g.beginPath()
      g.moveTo(STAGE1_BOUNDS.left, y)
      g.lineTo(STAGE1_BOUNDS.right, y)
      g.stroke()
    }

    }
    // 發光攻城槌區域（3D 模式已改由 3D 地面光區呈現，這裡僅用投影顯示文字）
    if (!active3d) {
      const pulse = 0.22 + 0.12 * Math.sin(t * 5)
      draw.roundRect(
        g,
        RAM_ZONE.x,
        RAM_ZONE.y,
        RAM_ZONE.w,
        RAM_ZONE.h,
        28,
        `rgba(255, 193, 46, ${pulse})`,
        '#ffd23f',
        4,
      )
      draw.text(g, '按「動作」合力撞門！', RAM_ZONE.x + RAM_ZONE.w / 2, RAM_ZONE.y + 34, 26, '#fff3b0')
      draw.text(g, '同時間一起按 ×1.5 / ×2.2 合擊', RAM_ZONE.x + RAM_ZONE.w / 2, RAM_ZONE.y + RAM_ZONE.h - 28, 22, '#ffd23f')
    } else {
      // 已經有人在攻城槌旁就不用再提示（畫面底部也有同一句），免得擋住他們
      const busy = [...this.logic.players.values()].some(({ body: b }) => b.x > RAM_ZONE.x - 60 && b.x < GATE_X && b.y > RAM_ZONE.y - 60 && b.y < RAM_ZONE.y + RAM_ZONE.h + 60)
      const rpt = this.scene!.projectLogic(RAM_ZONE.x + RAM_ZONE.w / 2, RAM_ZONE.y + RAM_ZONE.h / 2, 2.2)
      if (!busy) {
      draw.roundRect(g, rpt.x - 140, rpt.y - 20, 280, 40, 14, 'rgba(20,14,48,0.78)', '#ffd23f', 2.5)
      draw.text(g, '按「動作」合力撞門！', rpt.x, rpt.y, 22, '#fff3b0')
      }
    }

    if(!active3d){
    // 攻城槌主體（撞擊時向右猛衝）
    const swingOffset = Math.sin(this.logic.ramSwing * Math.PI) * 95
    const ramX = RAM_ZONE.x + 70 + swingOffset
    const ramY = RAM_ZONE.y + RAM_ZONE.h / 2
    // 吊架陰影
    g.fillStyle = 'rgba(0, 0, 0, 0.35)'
    g.beginPath()
    g.ellipse(ramX + 145, ramY + 42, 165, 22, 0, 0, Math.PI * 2)
    g.fill()
    // 巨木槌身
    draw.roundRect(g, ramX, ramY - 26, 265, 52, 14, '#8d5524', '#4e2c11', 4)
    // 鐵箍
    g.fillStyle = '#64748b'
    g.fillRect(ramX + 45, ramY - 27, 18, 54)
    g.fillRect(ramX + 150, ramY - 27, 18, 54)
    // 鐵製撞頭
    draw.roundRect(g, ramX + 245, ramY - 36, 56, 72, 16, '#cbd5e1', '#475569', 4)
    g.fillStyle = '#ffd23f'
    g.beginPath()
    g.arc(ramX + 284, ramY, 12, 0, Math.PI * 2)
    g.fill()

    // 右側厚重城門與城牆
    draw.roundRect(g, GATE_X, 175, 290, 815, 22, '#474266', '#94a3b8', 5)
    // 城垛
    for (let y = 195; y < 940; y += 110) {
      draw.roundRect(g, GATE_X + 235, y, 50, 66, 8, '#363252', '#64748b', 3)
    }
    // 厚重橡木城門板
    const gateRatio = this.logic.gateHp / this.logic.gateMaxHp
    draw.roundRect(g, GATE_X - 8, 355, 195, 445, 20, '#6e3f1d', '#ffd23f', 5)
    // 鐵條橫槓
    g.fillStyle = '#334155'
    g.fillRect(GATE_X - 6, 435, 190, 24)
    g.fillRect(GATE_X - 6, 565, 190, 24)
    g.fillRect(GATE_X - 6, 695, 190, 24)
    // 城門裂痕（HP 越低越多裂紋）
    if (gateRatio < 0.75) {
      g.strokeStyle = '#1e1008'
      g.lineWidth = 5
      g.beginPath()
      g.moveTo(GATE_X + 40, 480)
      g.lineTo(GATE_X + 95, 535)
      g.lineTo(GATE_X + 70, 595)
      if (gateRatio < 0.4) {
        g.moveTo(GATE_X + 125, 430)
        g.lineTo(GATE_X + 82, 560)
        g.lineTo(GATE_X + 145, 670)
      }
      g.stroke()
    }
    }
    if (!active3d) {
      draw.text(g, '🏰 城門', GATE_X + 90, 325, 30, '#ffd23f')
      // 滾油 / 石塊紅圈預警
      for (const h of this.logic.hazards) {
        const k = Math.min(1, h.elapsed / h.warnDuration)
        g.fillStyle = 'rgba(255, 77, 77, 0.18)'
        g.beginPath()
        g.arc(h.x, h.y, h.r, 0, Math.PI * 2)
        g.fill()

        g.fillStyle = 'rgba(255, 77, 77, 0.36)'
        g.beginPath()
        g.arc(h.x, h.y, h.r * k, 0, Math.PI * 2)
        g.fill()

        g.strokeStyle = k > 0.75 ? '#ffffff' : '#ff4d4d'
        g.lineWidth = 5
        g.beginPath()
        g.arc(h.x, h.y, h.r, 0, Math.PI * 2)
        g.stroke()

        draw.text(g, h.kind === 'oil' ? '🔥' : '🪨', h.x, h.y, 34, '#fff')
      }
    } else {
      const gpt = this.scene!.projectLogic(GATE_X + 230, 577, 3.4)
      gpt.x = Math.min(gpt.x, draw.W - 92)
      draw.roundRect(g, gpt.x - 68, gpt.y - 20, 136, 40, 14, 'rgba(20,14,48,0.8)', '#ffd23f', 2.5)
      draw.text(g, '🏰 城門', gpt.x, gpt.y, 24, '#ffd23f')
      for (const h of this.logic.hazards) {
        const hpt = this.scene!.projectLogic(h.x, h.y, 0.6)
        draw.text(g, h.kind === 'oil' ? '🔥' : '🪨', hpt.x, hpt.y, 32, '#fff')
      }
    }
  }

  private renderStage2(g: CanvasRenderingContext2D, t: number) {
    const active3d=!!this.scene?.engine.renderer
    if(!active3d){
    // 夕陽高空城牆背景
    draw.clear(g, '#1f365c', '#182442')

    // 城牆石磚走廊
    draw.roundRect(
      g,
      STAGE2_BOUNDS.left - 24,
      STAGE2_BOUNDS.top - 16,
      STAGE2_BOUNDS.right - STAGE2_BOUNDS.left + 48,
      STAGE2_BOUNDS.bottom - STAGE2_BOUNDS.top + 32,
      26,
      '#3e4c6b',
      '#7b92bd',
      4,
    )

    // 走廊石紋與警告橫線
    g.strokeStyle = 'rgba(255, 255, 255, 0.08)'
    g.lineWidth = 2
    for (let x = STAGE2_BOUNDS.left + 80; x < STAGE2_BOUNDS.right; x += 140) {
      g.beginPath()
      g.moveTo(x, STAGE2_BOUNDS.top)
      g.lineTo(x, STAGE2_BOUNDS.bottom)
      g.stroke()
    }

    // 右側弓箭防禦塔牆
    draw.roundRect(g, STAGE2_BOUNDS.right + 16, 175, 160, 815, 18, '#2b344d', '#94a3b8', 4)
    for (let y = 240; y < 930; y += 105) {
      draw.roundRect(g, STAGE2_BOUNDS.right + 28, y - 16, 28, 32, 6, '#0f172a', '#ff5ca8', 2.5)
    }
    }
    if (!active3d) {
      draw.text(g, '🏹 箭塔', STAGE2_BOUNDS.right + 98, 210, 26, '#ff9eb8')
      // 金色鑰匙
      for (const k of this.logic.keys) {
        const bob = Math.sin(k.bobPhase) * 6
        g.save()
        g.translate(k.x, k.y + bob)
        const glow = 0.28 + 0.16 * Math.sin(t * 6 + k.id)
        g.fillStyle = `rgba(255, 210, 63, ${glow})`
        g.beginPath()
        g.arc(0, 0, k.r + 14, 0, Math.PI * 2)
        g.fill()
        g.strokeStyle = '#ffd23f'
        g.lineWidth = 3.5
        g.beginPath()
        g.arc(0, 0, k.r + 4, 0, Math.PI * 2)
        g.stroke()
        draw.text(g, '🔑', 0, 2, 38, '#fff')
        g.restore()
      }
    } else {
      const tpt = this.scene!.projectLogic(STAGE2_BOUNDS.right + 98, 320, 3.0)
      draw.text(g, '🏹 箭塔', tpt.x, tpt.y, 24, '#ff9eb8')
    }

    // 橫向飛箭
    for (const a of active3d?[]:this.logic.arrows) {
      g.save()
      g.translate(a.x, a.y)
      // 速度尾光
      const grad = g.createLinearGradient(-a.length * 0.5, 0, a.length * 0.8, 0)
      grad.addColorStop(0, 'rgba(255, 92, 168, 0.9)')
      grad.addColorStop(1, 'rgba(255, 92, 168, 0)')
      g.fillStyle = grad
      g.fillRect(-a.length * 0.5, -5, a.length * 1.3, 10)

      // 箭桿
      g.strokeStyle = '#f8d5a3'
      g.lineWidth = 6
      g.beginPath()
      g.moveTo(-a.length * 0.5, 0)
      g.lineTo(a.length * 0.5, 0)
      g.stroke()

      // 鋼鐵箭頭（朝左）
      g.fillStyle = '#e2e8f0'
      g.beginPath()
      g.moveTo(-a.length * 0.5 - 14, 0)
      g.lineTo(-a.length * 0.5 + 8, -11)
      g.lineTo(-a.length * 0.5 + 8, 11)
      g.closePath()
      g.fill()

      // 紅色尾羽
      g.fillStyle = '#ff4d4d'
      g.beginPath()
      g.moveTo(a.length * 0.5, 0)
      g.lineTo(a.length * 0.5 + 14, -10)
      g.lineTo(a.length * 0.5 + 6, 0)
      g.lineTo(a.length * 0.5 + 14, 10)
      g.closePath()
      g.fill()
      g.restore()
    }
  }

  private renderStage3(g: CanvasRenderingContext2D, t: number) {
    const active3d=!!this.scene?.engine.renderer
    if(!active3d){
    // 暗紫王座大殿背景
    draw.clear(g, '#291042', '#120821')

    // 王座高台區
    draw.roundRect(g, 110, 160, 1700, 170, 26, '#231138', '#7e22ce', 4)
    // 玩家戰場地磚
    draw.roundRect(
      g,
      STAGE3_BOUNDS.left - 18,
      STAGE3_BOUNDS.top - 10,
      STAGE3_BOUNDS.right - STAGE3_BOUNDS.left + 36,
      STAGE3_BOUNDS.bottom - STAGE3_BOUNDS.top + 24,
      26,
      '#2d1b4a',
      '#9333ea',
      4,
    )
    // 中央暗紅地毯
    g.fillStyle = 'rgba(185, 28, 28, 0.28)'
    g.fillRect(830, STAGE3_BOUNDS.top, 260, STAGE3_BOUNDS.bottom - STAGE3_BOUNDS.top)
    g.strokeStyle = 'rgba(255, 210, 63, 0.35)'
    g.lineWidth = 3
    g.strokeRect(830, STAGE3_BOUNDS.top, 260, STAGE3_BOUNDS.bottom - STAGE3_BOUNDS.top)

    // 繪製原創「暗影鎧甲魔王」
    this.drawDarkArmorBoss(g, this.logic.bossX, BOSS_Y, t)

    }
    // 火球彈幕
    for (const f of active3d?[]:this.logic.fireballs) {
      g.save()
      g.translate(f.x, f.y)
      const glow = g.createRadialGradient(0, 0, 4, 0, 0, f.r + 14)
      glow.addColorStop(0, '#fff7cc')
      glow.addColorStop(0.45, '#ff7b00')
      glow.addColorStop(1, 'rgba(255, 45, 45, 0)')
      g.fillStyle = glow
      g.beginPath()
      g.arc(0, 0, f.r + 14, 0, Math.PI * 2)
      g.fill()

      g.fillStyle = '#ff4d4d'
      g.beginPath()
      g.arc(0, 0, f.r, 0, Math.PI * 2)
      g.fill()

      g.fillStyle = '#fff1a8'
      g.beginPath()
      g.arc(0, 0, f.r * 0.5, 0, Math.PI * 2)
      g.fill()
      g.restore()
    }

    // 炸彈（未踢 / 已踢出）
    for (const b of this.logic.bombs) {
      this.drawBomb(g, b, t)
    }
  }

  /** 原創暗影鎧甲魔王（純 Canvas 2D 幾何繪製） */
  private drawDarkArmorBoss(g: CanvasRenderingContext2D, x: number, y: number, t: number) {
    const enraged = this.logic.bossHp <= this.logic.bossMaxHp * 0.5
    const bob = Math.sin(t * 3.5) * 6
    const flash = this.logic.bossHitFlash > 0.1

    g.save()
    g.translate(x, y + bob)

    // 狂暴光環
    if (enraged) {
      const aura = 0.25 + 0.15 * Math.sin(t * 10)
      g.fillStyle = `rgba(255, 77, 77, ${aura})`
      g.beginPath()
      g.arc(0, 0, BOSS_R + 28, 0, Math.PI * 2)
      g.fill()
    }

    // 暗影披風
    g.fillStyle = flash ? '#ffffff' : '#3b0764'
    g.beginPath()
    g.moveTo(-66, -10)
    g.lineTo(-92, 68 + Math.sin(t * 6) * 6)
    g.lineTo(0, 56)
    g.lineTo(92, 68 - Math.sin(t * 6) * 6)
    g.lineTo(66, -10)
    g.closePath()
    g.fill()

    // 浮空尖刺肩甲（左/右）
    const shoulderY = -12 + Math.cos(t * 4) * 5
    for (const dir of [-1, 1]) {
      g.fillStyle = flash ? '#ffffff' : '#334155'
      g.strokeStyle = enraged ? '#ff5ca8' : '#a855f7'
      g.lineWidth = 4
      g.beginPath()
      g.moveTo(dir * 42, shoulderY - 22)
      g.lineTo(dir * 98, shoulderY - 38)
      g.lineTo(dir * 82, shoulderY + 22)
      g.lineTo(dir * 46, shoulderY + 18)
      g.closePath()
      g.fill()
      g.stroke()
    }

    // 重裝黑鐵胸甲主體
    g.fillStyle = flash ? '#ffffff' : '#1e1b4b'
    g.strokeStyle = '#94a3b8'
    g.lineWidth = 5
    g.beginPath()
    g.moveTo(-54, -26)
    g.lineTo(54, -26)
    g.lineTo(42, 48)
    g.lineTo(0, 62)
    g.lineTo(-42, 48)
    g.closePath()
    g.fill()
    g.stroke()

    // 胸口能量核心晶石
    g.fillStyle = enraged ? '#ff4d4d' : '#c084fc'
    g.beginPath()
    g.moveTo(0, -4)
    g.lineTo(18, 18)
    g.lineTo(0, 40)
    g.lineTo(-18, 18)
    g.closePath()
    g.fill()

    // 雙角王冠頭盔
    g.fillStyle = flash ? '#ffffff' : '#0f172a'
    g.strokeStyle = '#cbd5e1'
    g.lineWidth = 4
    g.beginPath()
    g.arc(0, -34, 34, 0, Math.PI * 2)
    g.fill()
    g.stroke()

    // 雙角
    g.fillStyle = enraged ? '#ffd23f' : '#a855f7'
    for (const dir of [-1, 1]) {
      g.beginPath()
      g.moveTo(dir * 22, -52)
      g.lineTo(dir * 48, -88)
      g.lineTo(dir * 34, -36)
      g.closePath()
      g.fill()
    }

    // 猩紅護目縫
    g.fillStyle = enraged ? '#ffdd57' : '#ff3b5c'
    g.beginPath()
    g.roundRect(-20, -40, 40, 11, 5)
    g.fill()

    g.restore()
  }

  private drawBomb(g: CanvasRenderingContext2D, b: BombItem, t: number) {
    if (this.scene?.engine.renderer) {
      if (b.state !== 'kicked') {
        let near = false
        for (const p of this.logic.players.values()) {
          if (Math.hypot(p.body.x - b.x, p.body.y - b.y) <= BOMB_KICK_RANGE) {
            near = true
            break
          }
        }
        if (near) {
          const bpt = this.scene.projectLogic(b.x, b.y, 2.0)
          draw.text(g, '踢！', bpt.x, bpt.y, 28, '#3ddc84')
        }
      }
      return
    }
    g.save()
    g.translate(b.x, b.y)

    if (b.state === 'kicked') {
      // 飛向魔王的高速尾焰光環
      g.fillStyle = 'rgba(76, 201, 240, 0.45)'
      g.beginPath()
      g.arc(0, 0, b.r + 16, 0, Math.PI * 2)
      g.fill()
      g.strokeStyle = '#ffd23f'
      g.lineWidth = 5
      g.beginPath()
      g.arc(0, 0, b.r + 6, 0, Math.PI * 2)
      g.stroke()
    } else {
      // 檢查是否有玩家在可踢範圍內
      let near = false
      for (const p of this.logic.players.values()) {
        if (Math.hypot(p.body.x - b.x, p.body.y - b.y) <= BOMB_KICK_RANGE) {
          near = true
          break
        }
      }
      const urgent = b.fuseLeft < 2.2
      const ringColor = urgent ? '#ff4d4d' : near ? '#3ddc84' : '#ffd23f'
      const pulse = 0.2 + 0.14 * Math.sin(t * (urgent ? 14 : 6))
      g.fillStyle = urgent ? `rgba(255, 77, 77, ${pulse})` : `rgba(255, 210, 63, ${pulse})`
      g.beginPath()
      g.arc(0, 0, b.r + (near ? 22 : 14), 0, Math.PI * 2)
      g.fill()

      g.strokeStyle = ringColor
      g.lineWidth = near ? 4.5 : 3
      g.beginPath()
      g.arc(0, 0, b.r + (near ? 18 : 10), 0, Math.PI * 2)
      g.stroke()

      if (near) {
        draw.text(g, '踢！', 0, -b.r - 22, 24, '#3ddc84')
      }
    }

    if(!this.scene?.engine.renderer){
    // 炸彈本體
    g.fillStyle = '#1e293b'
    g.strokeStyle = '#ffffff'
    g.lineWidth = 3
    g.beginPath()
    g.arc(0, 0, b.r, 0, Math.PI * 2)
    g.fill()
    g.stroke()
    draw.text(g, '💣', 0, 2, 34, '#fff')
    }
    g.restore()
  }

  private drawTags(g: CanvasRenderingContext2D) {
    const measure = draw.canvasMeasure(g, 800)
    const list = this.ctx.players.map((rp, i) => {
      const { x, y } = this.logic.players.get(rp.id)!.body
      const line = (name: string) => `${i + 1} ${name}`
      const fitted = draw.fitLabel((name, size) => measure(line(name), size), rp.name, 176, 19, 14)
      const text = line(fitted.text)
      return { id: rp.id, ...this.scene!.projectLogic(x, y, 3.35), w: Math.ceil(measure(text, fitted.size)) + 22, text, size: fitted.size, hex: rp.hex }
    })
    const at = stackTags(list)
    for (const tag of list) {
      const { x, y } = at.get(tag.id)!
      draw.roundRect(g, x - tag.w / 2, y - 15, tag.w, 30, 15, 'rgba(14, 12, 42, 0.84)', tag.hex, 2.5)
      draw.text(g, tag.text, x, y + 1, tag.size, '#fff')
    }
  }

  private drawPlayer(g: CanvasRenderingContext2D, rp: RosterPlayer, p: CastlePlayer, t: number) {
    if (this.scene?.engine.renderer) {
      if (p.stunLeft > 0) {
        const pt = this.scene.projectLogic(p.body.x, p.body.y, 3.1)
        draw.text(g, '💫', pt.x, pt.y, 30, '#ffd23f')
      }
      return
    }
    const x = p.body.x
    const y = p.body.y

    g.save()
    if (p.disconnected) g.globalAlpha = 0.45

    // 衝刺殘影光環
    if (p.dashLeft > 0) {
      g.strokeStyle = '#4cc9f0'
      g.lineWidth = 8
      g.beginPath()
      g.arc(x, y, PLAYER_R + 12, 0, Math.PI * 2)
      g.stroke()
    }

    // 無敵閃爍環
    if (p.invulnLeft > 0 && p.stunLeft <= 0 && Math.floor(t * 14) % 2 === 0) {
      g.strokeStyle = 'rgba(255, 255, 255, 0.7)'
      g.lineWidth = 4
      g.beginPath()
      g.arc(x, y, PLAYER_R + 7, 0, Math.PI * 2)
      g.stroke()
    }

    // 地板陰影
    g.fillStyle = 'rgba(0, 0, 0, 0.35)'
    g.beginPath()
    g.ellipse(x, y + PLAYER_R - 4, PLAYER_R * 0.9, 10, 0, 0, Math.PI * 2)
    g.fill()

    // 頭像本體
    if(!this.scene?.engine.renderer)draw.avatar(g, rp, x, y, PLAYER_R)

    // 名字小標籤
    draw.text(g, rp.name, x, y + PLAYER_R + 18, 20, '#ffffff', 'center', 800, 140)

    // 階段 2 衝刺冷卻小弧線
    if (this.logic.stage === 2 && p.actionCd > 0) {
      const ratio = 1 - p.actionCd / DASH_COOLDOWN
      g.strokeStyle = '#4cc9f0'
      g.lineWidth = 4
      g.beginPath()
      g.arc(x, y, PLAYER_R + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio)
      g.stroke()
    }

    // 暈眩旋轉星星
    if (p.stunLeft > 0) {
      for (let i = 0; i < 3; i++) {
        const a = t * 7 + (i * Math.PI * 2) / 3
        const sx = x + Math.cos(a) * 26
        const sy = y - PLAYER_R - 10 + Math.sin(a) * 8
        draw.text(g, '⭐', sx, sy, 18, '#ffd23f')
      }
    }

    g.restore()
  }

  private renderHud(g: CanvasRenderingContext2D, t: number) {
    // 頂部左右玩家貢獻計分牌（避開中央 660..1260 timerBar）
    const players = this.ctx.players
    const n = players.length
    const half = Math.ceil(n / 2)
    // 右上角留給共用設定齒輪：右側名牌最遠只到 x=1822，且不可壓到中間計時條（660～1260）。
    const w = Math.min(270, 560 / half)
    const cardW = w - 8
    const measure = draw.canvasMeasure(g, 800)

    players.forEach((rp, i) => {
      const p = this.logic.players.get(rp.id)!
      const left = i < half
      const j = left ? i : i - half
      const x = left ? 24 + j * w : 1830 - (n - half - j) * w
      draw.roundRect(g, x, 18, cardW, 56, 28, 'rgba(14, 12, 42, 0.84)', rp.hex, 3.5)
      if (w < 190) {
        draw.avatar(g, rp, x + 22, 46, 17)
        const nameMaxW = Math.max(48, cardW - 48)
        draw.fitText(g, rp.name, x + 44, 33, nameMaxW, 16, 12, '#ffffff', 'left', 800)
        draw.text(g, `${p.score} 分`, x + 44, 56, 17, '#ffd23f', 'left', 800)
      } else {
        draw.avatar(g, rp, x + 28, 46, 20)
        const scoreText = `${p.score}`
        const scoreW = measure(scoreText, 24)
        const nameMaxW = Math.max(48, cardW - 54 - scoreW - 22)
        draw.text(g, rp.name, x + 54, 46, 21, '#ffffff', 'left', 800, nameMaxW)
        draw.text(g, scoreText, x + cardW - 14, 46, 24, '#ffd23f', 'right')
      }
    })

    draw.timerBar(g, this.ctx.duration - t, this.ctx.duration)

    // 階段進度條（位於 timerBar 下方）
    const barX = 460
    const barY = 92
    const barW = 1000
    const barH = 48
    draw.roundRect(g, barX, barY, barW, barH, 24, 'rgba(12, 10, 34, 0.85)', 'rgba(255,255,255,0.28)', 3)

    if (this.logic.stage === 1) {
      const ratio = this.logic.gateHp / this.logic.gateMaxHp
      draw.roundRect(g, barX + 6, barY + 6, Math.max(24, (barW - 12) * ratio), barH - 12, 18, '#ff7b54')
      draw.text(g, `🏰 階段 1/3 城門耐久：${this.logic.gateHp} / ${this.logic.gateMaxHp}`, 960, barY + 25, 25, '#ffffff')
    } else if (this.logic.stage === 2) {
      const ratio = Math.min(1, this.logic.keysCollected / this.logic.keysTarget)
      draw.roundRect(g, barX + 6, barY + 6, Math.max(24, (barW - 12) * ratio), barH - 12, 18, '#ffd23f')
      draw.text(
        g,
        `🔑 階段 2/3 奪取鑰匙：${this.logic.keysCollected} / ${this.logic.keysTarget}`,
        960,
        barY + 25,
        25,
        ratio > 0.55 ? '#2a1a00' : '#ffffff',
      )
    } else {
      const ratio = this.logic.bossHp / this.logic.bossMaxHp
      const bossColor = ratio <= 0.5 ? '#ff4d4d' : '#a855f7'
      draw.roundRect(g, barX + 6, barY + 6, Math.max(24, (barW - 12) * ratio), barH - 12, 18, bossColor)
      draw.text(
        g,
        `👑 階段 3/3 暗影魔王 HP：${this.logic.bossHp} / ${this.logic.bossMaxHp}`,
        960,
        barY + 25,
        25,
        '#ffffff',
      )
    }

    // 底部階段提示條
    draw.roundRect(g, 320, 1004, 1280, 50, 25, 'rgba(12, 10, 34, 0.82)', 'rgba(255, 210, 63, 0.55)', 2.5)
    draw.text(g, STAGE_PROMPTS[this.logic.stage], 960, 1030, 24, '#fff3b0')
  }

  pause() {}

  resume() {}

  onPlayerDisconnected(playerId: string) {
    this.logic.setDisconnected(playerId, true)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.setDisconnected(playerId, false)
  }

  getResult() {
    return this.logic.getResult(this.now)
  }

  destroy() {
    this.scene?.dispose()
    this.particles = []
    this.rings = []
    this.popups = []
    this.pending.clear()
  }
}

export default defineGame({
  gameId: '105-castle-crash',
  thumbnail: '🏰',
  instructions: [
    '全員合作連闖三關！用搖桿移動，按「動作」執行各階段專屬行動',
    '階段 1：站進攻城槌區一起按「動作」合擊破門（越多人同時按倍率越高）',
    '階段 2：閃避城牆弓箭撿齊金色鑰匙（按「動作」短暫無敵衝刺）',
    '階段 3：閃避魔王火球，靠近發光炸彈按「動作」踢回砸向暗影魔王！',
  ],
  controller: {
    type: 'joystick',
    actionButton: '動作',
  },
  scoring: {
    unit: '分',
  },
  create: (ctx) => new CastleCrashGame(ctx),
})
