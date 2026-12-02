import {
  defineGame,
  draw,
  type Canvas2D,
  type GameContext,
  type GameResult,
  type MiniGame,
  type PlayerInput,
  type RosterPlayer,
} from '@/sdk'
import {
  ARENA_LEFT,
  ARENA_RIGHT,
  FLOOR_Y,
  STOMP_BASE_POINTS,
  STOMP_COMBO_BONUS,
  StompBattleLogic,
  type FighterState,
  type Platform,
  type StompEvent,
} from './logic'

interface FloatingText {
  x: number
  y: number
  text: string
  color: string
  size: number
  age: number
  life: number
}

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  color: string
  r: number
  age: number
  life: number
}

interface Shockwave {
  x: number
  y: number
  r: number
  maxR: number
  color: string
  age: number
  life: number
}

const PHONE_THROTTLE_SEC = 0.35

class StompBattleGame implements MiniGame {
  private logic!: StompBattleLogic
  private c!: Canvas2D
  private started = false
  private paused = false
  private endCalled = false
  private now = 0

  private floats: FloatingText[] = []
  private particles: Particle[] = []
  private waves: Shockwave[] = []
  private shakeTimer = 0
  private shakeStrength = 0
  private lastSentAt = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new StompBattleLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
    )
    this.c = this.ctx.createCanvas()
    this.render()
  }

  start() {
    this.started = true
    this.paused = false
    this.lastSentAt.clear()
    for (const p of this.ctx.players) {
      this.lastSentAt.set(p.id, -1)
    }
    this.ctx.sendToPlayers({
      prompt: '左右移動、按「跳！」踩對手頭頂得分！連踩不同人 +40！',
      locked: false,
      score: '0 分',
    })
  }

  pause() {
    this.paused = true
  }

  resume() {
    this.paused = false
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.paused || this.logic.ended) return
    if (input.inputType === 'axis') {
      const x = Number(input.inputData?.x) || 0
      const y = Number(input.inputData?.y) || 0
      this.logic.setAxis(input.playerId, x, y)
    } else if (input.inputType === 'press') {
      this.logic.pressJump(input.playerId)
    }
  }

  onPlayerDisconnected(playerId: string) {
    this.logic.setDisconnected(playerId)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.setReconnected(playerId)
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.started && !this.paused) {
      const events = this.logic.step(dt)
      for (const ev of events) {
        this.handleEvent(ev)
      }
      this.updateEffects(dt)

      if ((this.logic.ended || now >= this.ctx.duration) && !this.endCalled) {
        this.logic.ended = true
        this.endCalled = true
        this.sendFinalPhoneStates()
        this.ctx.end()
      }
    }
    this.render()
  }

  private handleEvent(ev: StompEvent) {
    if (ev.type === 'jump') {
      this.ctx.audio.beep(480, 0.06, 'triangle', 0.1)
      this.spawnBurst(ev.x, ev.y, 'rgba(255,255,255,0.85)', 5, 130, -40)
    } else if (ev.type === 'land') {
      this.spawnBurst(ev.x, ev.y, 'rgba(255,255,255,0.6)', 4, 90, -20)
    } else if (ev.type === 'stomp') {
      const attacker = this.logic.getFighter(ev.attackerId)
      const victim = this.logic.getFighter(ev.victimId)
      const attackerInfo = this.ctx.player(ev.attackerId)
      const victimInfo = this.ctx.player(ev.victimId)

      if (ev.isCombo) {
        this.ctx.audio.success()
        this.shakeTimer = 0.24
        this.shakeStrength = 10
      } else {
        this.ctx.audio.hit()
        this.ctx.audio.beep(760, 0.08, 'triangle', 0.15)
        this.shakeTimer = 0.16
        this.shakeStrength = 6
      }

      const burstColor = ev.isCombo ? '#ffd84d' : attackerInfo?.hex ?? '#ff5ca8'
      this.spawnBurst(ev.x, ev.y, burstColor, ev.isCombo ? 22 : 14, ev.isCombo ? 360 : 270, -100)
      this.waves.push({
        x: ev.x,
        y: ev.y,
        r: 18,
        maxR: ev.isCombo ? 128 : 92,
        color: ev.isCombo ? '#ffd84d' : '#ffffff',
        age: 0,
        life: 0.35,
      })

      this.floats.push({
        x: ev.x,
        y: ev.y - 26,
        text: ev.isCombo ? `🔥 ${ev.comboCount}連踩 +${ev.points}!` : `👟 +${ev.points}!`,
        color: ev.isCombo ? '#ffd84d' : '#3ddc84',
        size: ev.isCombo ? 42 : 34,
        age: 0,
        life: 0.95,
      })

      if (attacker) {
        this.syncPhone(
          attacker,
          ev.isCombo
            ? `🔥 ${ev.comboCount} 連踩！獲得 +${ev.points} 分！`
            : `👟 踩中 ${victimInfo?.name ?? '對手'}！+${ev.points} 分`,
          ev.isCombo,
        )
      }
      if (victim) {
        this.syncPhone(
          victim,
          `💫 被 ${attackerInfo?.name ?? '對手'} 踩扁了！暈眩中…`,
          true,
        )
      }
    }
  }

  private syncPhone(f: FighterState, prompt?: string, force = false) {
    const last = this.lastSentAt.get(f.id) ?? -1
    if (!force && this.now - last < PHONE_THROTTLE_SEC) return
    this.lastSentAt.set(f.id, this.now)
    this.ctx.sendToPlayers(
      {
        ...(prompt ? { prompt } : {}),
        score: `${f.score} 分 · 踩頭 ${f.stomps}`,
      },
      [f.id],
    )
  }

  private sendFinalPhoneStates() {
    for (const f of this.logic.fighters) {
      this.ctx.sendToPlayers(
        {
          prompt: `⏰ 時間到！總分 ${f.score} 分（踩頭 ${f.stomps} 次）`,
          locked: true,
          score: `${f.score} 分`,
        },
        [f.id],
      )
    }
  }

  private spawnBurst(x: number, y: number, color: string, count: number, speed: number, biasVy = 0) {
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + (this.ctx.random() - 0.5) * 0.45
      const v = speed * (0.45 + this.ctx.random() * 0.65)
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v + biasVy,
        color,
        r: 4 + this.ctx.random() * 5.5,
        age: 0,
        life: 0.35 + this.ctx.random() * 0.3,
      })
    }
  }

  private updateEffects(dt: number) {
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt)
    }
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i]
      f.age += dt
      f.y -= dt * 78
      if (f.age >= f.life) this.floats.splice(i, 1)
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]
      p.age += dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vy += 650 * dt
      if (p.age >= p.life) this.particles.splice(i, 1)
    }
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i]
      w.age += dt
      const t = w.age / w.life
      w.r = draw.lerp(18, w.maxR, 1 - (1 - t) * (1 - t))
      if (w.age >= w.life) this.waves.splice(i, 1)
    }
  }

  private render() {
    const { g } = this.c
    // 明亮晴朗的競技場天空
    draw.clear(g, '#35a7ff', '#bce7ff')

    g.save()
    if (this.shakeTimer > 0) {
      const factor = this.shakeTimer / 0.24
      const ox = (Math.sin(this.now * 95) * this.shakeStrength) * factor
      const oy = (Math.cos(this.now * 110) * this.shakeStrength) * factor
      g.translate(ox, oy)
    }

    this.drawBackdrop(g)
    this.drawArenaWalls(g)
    for (const plat of this.logic.platforms) {
      this.drawPlatform(g, plat)
    }

    // 計算即時名次（第 1 名戴皇冠）
    const sortedScores = [...this.logic.fighters].map((f) => f.score).sort((a, b) => b - a)
    const leaderScore = sortedScores[0] ?? 0

    // 先畫被踩暈眩者在下層，再畫未暈眩者在上層，讓踩頭畫面更清楚
    const ordered = [...this.logic.fighters].sort((a, b) => {
      if ((a.stunTimer > 0) !== (b.stunTimer > 0)) return a.stunTimer > 0 ? -1 : 1
      return b.y - a.y
    })

    for (const f of ordered) {
      const p = this.ctx.player(f.id)
      if (!p) continue
      const isLeader = leaderScore > 0 && f.score === leaderScore
      this.drawFighter(g, p, f, isLeader)
    }

    this.drawEffects(g)
    g.restore()

    // 頂部 HUD（不受畫面震動影響）
    this.drawHud(g, sortedScores)

    // 結束橫幅
    if (this.logic.ended) {
      this.drawEndBanner(g, leaderScore)
    }
  }

  private drawBackdrop(g: CanvasRenderingContext2D) {
    // 遠景漂浮白雲
    g.save()
    g.fillStyle = 'rgba(255,255,255,0.68)'
    for (let i = 0; i < 6; i++) {
      const cx = ((i * 360 + this.now * (14 + (i % 3) * 5)) % 2200) - 140
      const cy = 220 + (i % 3) * 95
      g.beginPath()
      g.arc(cx, cy, 42, 0, Math.PI * 2)
      g.arc(cx + 38, cy - 14, 52, 0, Math.PI * 2)
      g.arc(cx + 84, cy, 40, 0, Math.PI * 2)
      g.fill()
    }

    // 遠方山丘剪影
    g.fillStyle = '#7cd48e'
    g.beginPath()
    g.moveTo(0, FLOOR_Y)
    g.quadraticCurveTo(340, 790, 740, FLOOR_Y)
    g.quadraticCurveTo(1180, 750, 1620, FLOOR_Y)
    g.quadraticCurveTo(1820, 860, 1920, FLOOR_Y)
    g.lineTo(1920, 1080)
    g.lineTo(0, 1080)
    g.closePath()
    g.fill()

    // 近景柔和草坡
    g.fillStyle = '#5ec476'
    g.beginPath()
    g.moveTo(0, FLOOR_Y)
    g.quadraticCurveTo(500, 865, 1020, FLOOR_Y)
    g.quadraticCurveTo(1500, 845, 1920, FLOOR_Y)
    g.lineTo(1920, 1080)
    g.lineTo(0, 1080)
    g.closePath()
    g.fill()

    // 競技場慶典小彩旗線
    const flagColors = ['#ff5ca8', '#ffd84d', '#4cc9f0', '#3ddc84', '#ff7b54']
    g.strokeStyle = 'rgba(255,255,255,0.6)'
    g.lineWidth = 3
    g.beginPath()
    g.moveTo(ARENA_LEFT, 210)
    g.quadraticCurveTo(960, 290, ARENA_RIGHT, 210)
    g.stroke()
    for (let i = 1; i <= 15; i++) {
      const t = i / 16
      const fx = draw.lerp(ARENA_LEFT, ARENA_RIGHT, t)
      const fy = (1 - t) * (1 - t) * 210 + 2 * (1 - t) * t * 290 + t * t * 210
      const sway = Math.sin(this.now * 3 + i) * 4
      g.fillStyle = flagColors[i % flagColors.length]
      g.beginPath()
      g.moveTo(fx - 14, fy)
      g.lineTo(fx + 14, fy)
      g.lineTo(fx + sway, fy + 26)
      g.closePath()
      g.fill()
    }
    g.restore()
  }

  private drawArenaWalls(g: CanvasRenderingContext2D) {
    // 左右護欄柱
    for (const wx of [ARENA_LEFT - 26, ARENA_RIGHT]) {
      draw.roundRect(g, wx, 150, 26, FLOOR_Y - 140, 10, '#334155', '#ffffff', 3)
      // 柱頂裝飾球
      g.fillStyle = '#ffd84d'
      g.beginPath()
      g.arc(wx + 13, 152, 16, 0, Math.PI * 2)
      g.fill()
      g.lineWidth = 3
      g.strokeStyle = '#92400e'
      g.stroke()
    }
  }

  private drawPlatform(g: CanvasRenderingContext2D, plat: Platform) {
    if (plat.tier === 'floor') {
      // 底層寬敞草地運動場
      draw.roundRect(g, plat.x, plat.y, plat.w, plat.h, 12, '#8b5a2b')
      // 草皮頂層
      draw.roundRect(g, plat.x - 4, plat.y - 4, plat.w + 8, 28, 12, '#34c759', '#1f7a37', 3)
      // 場地白線刻度
      g.fillStyle = 'rgba(255,255,255,0.45)'
      for (let x = plat.x + 120; x < plat.x + plat.w - 80; x += 220) {
        g.fillRect(x, plat.y + 4, 52, 6)
      }
      return
    }

    if (plat.tier === 'high') {
      // 高空皇家金色跳台
      g.save()
      g.shadowColor = 'rgba(255, 200, 40, 0.45)'
      g.shadowBlur = 18
      draw.roundRect(g, plat.x, plat.y, plat.w, plat.h, 14, '#f59e0b', '#fef3c7', 4)
      g.restore()
      // 頂面高光條
      draw.roundRect(g, plat.x + 10, plat.y + 4, plat.w - 20, 8, 4, '#fde68a')
      // 跳台中央小星星徽章
      draw.text(g, '⭐ 高空制高點 ⭐', plat.x + plat.w / 2, plat.y + plat.h + 18, 18, '#92400e', 'center', 800)
      return
    }

    // 中層活力木質/競技跳台
    draw.roundRect(g, plat.x, plat.y + 6, plat.w, plat.h, 12, 'rgba(15,23,42,0.18)')
    draw.roundRect(g, plat.x, plat.y, plat.w, plat.h, 12, '#fb923c', '#ffffff', 3.5)
    // 頂面高光與防滑條紋
    draw.roundRect(g, plat.x + 12, plat.y + 4, plat.w - 24, 7, 3.5, '#ffedd5')
    g.fillStyle = 'rgba(154, 52, 18, 0.35)'
    for (let x = plat.x + 36; x < plat.x + plat.w - 36; x += 56) {
      g.fillRect(x, plat.y + 14, 24, 5)
    }
  }

  private drawFighter(g: CanvasRenderingContext2D, p: RosterPlayer, f: FighterState, isLeader: boolean) {
    // 落地陰影（投射在正下方最近的跳台或地板上）
    const shadowY = this.findShadowY(f)
    const distToShadow = Math.max(0, shadowY - (f.y + f.r))
    const shadowScale = draw.clamp(1 - distToShadow / 420, 0.25, 1)
    g.save()
    g.fillStyle = `rgba(15, 23, 42, ${0.26 * shadowScale})`
    g.beginPath()
    g.ellipse(f.x, shadowY + 2, f.r * 0.95 * shadowScale, 8 * shadowScale, 0, 0, Math.PI * 2)
    g.fill()
    g.restore()

    // 無敵閃爍效果
    const blinkingOff = f.invulnTimer > 0 && Math.floor(f.invulnTimer * 18) % 2 === 0

    g.save()
    if (f.disconnected) {
      g.globalAlpha = 0.42
    } else if (blinkingOff) {
      g.globalAlpha = 0.48
    }

    // 變扁與彈跳形變
    const squash = f.squashAmount
    let scaleX = 1 + squash * 0.48
    let scaleY = 1 - squash * 0.48
    if (squash < 0.05 && !f.onGround) {
      const stretch = draw.clamp(Math.abs(f.vy) / 1400, 0, 0.16)
      scaleX = 1 - stretch * 0.45
      scaleY = 1 + stretch
    }

    // 腳底錨點：變扁時腳依然貼地
    const anchorY = f.y + f.r
    g.translate(f.x, anchorY)

    // 連踩金色光環
    if (f.airCombo >= 2 && f.stunTimer <= 0) {
      g.save()
      g.strokeStyle = '#ffd84d'
      g.lineWidth = 5
      g.shadowColor = '#ffd84d'
      g.shadowBlur = 16
      g.beginPath()
      g.arc(0, -f.r, f.r + 10, 0, Math.PI * 2)
      g.stroke()
      g.restore()
    }

    // 無敵護盾外圈
    if (f.invulnTimer > 0) {
      g.save()
      g.strokeStyle = 'rgba(255, 255, 255, 0.9)'
      g.lineWidth = 3.5
      g.setLineDash([8, 6])
      g.beginPath()
      g.arc(0, -f.r * scaleY, f.r * Math.max(scaleX, 1.1) + 7, 0, Math.PI * 2)
      g.stroke()
      g.restore()
    }

    // 下落踩頭攻擊光暈（vy > 80 且未暈眩時腳底發亮）
    const isStompingDown = !f.onGround && f.vy > 80 && f.stunTimer <= 0
    if (isStompingDown) {
      g.save()
      const grad = g.createRadialGradient(0, -4, 4, 0, -4, f.r * 1.15)
      grad.addColorStop(0, 'rgba(255, 216, 77, 0.85)')
      grad.addColorStop(1, 'rgba(255, 216, 77, 0)')
      g.fillStyle = grad
      g.beginPath()
      g.ellipse(0, 0, f.r * 1.05, 16, 0, 0, Math.PI * 2)
      g.fill()
      g.restore()
    }

    // 動態小鞋（畫在身體底部）
    const stride = f.onGround ? Math.sin(f.walkPhase) * 9 : f.vy < 0 ? 5 : -3
    const shoeColor = isStompingDown ? '#ffd84d' : '#1e293b'
    g.fillStyle = shoeColor
    g.strokeStyle = '#ffffff'
    g.lineWidth = 2.5
    // 左鞋
    g.beginPath()
    g.ellipse(-13 * scaleX + stride * 0.5, -5, 13 * scaleX, 7 * Math.max(0.55, scaleY), 0, 0, Math.PI * 2)
    g.fill()
    g.stroke()
    // 右鞋
    g.beginPath()
    g.ellipse(13 * scaleX - stride * 0.5, -5, 13 * scaleX, 7 * Math.max(0.55, scaleY), 0, 0, Math.PI * 2)
    g.fill()
    g.stroke()

    // 角色主體（套用壓扁/拉長形變）
    g.save()
    g.scale(scaleX, scaleY)
    draw.avatar(g, p, 0, -f.r - 2, f.r - 2)
    g.restore()

    // 暈眩旋轉星星 💫
    if (f.stunTimer > 0) {
      const topY = -f.r * 2 * scaleY - 14
      for (let k = 0; k < 3; k++) {
        const angle = this.now * 8 + (k * Math.PI * 2) / 3
        const sx = Math.cos(angle) * 28
        const sy = topY + Math.sin(angle) * 8
        draw.text(g, '⭐', sx, sy, 20)
      }
    }

    g.restore()

    // 頭頂玩家名字與皇冠/連踩標籤（不隨閃爍完全消失，方便辨識）
    const labelY = f.y - f.r * (1 - squash * 0.45) - 24
    const displayName = p.name.length > 6 ? `${p.name.slice(0, 5)}…` : p.name
    const prefix = isLeader ? '👑 ' : ''
    g.save()
    g.font = '800 18px "PingFang TC","Noto Sans TC",system-ui,sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.lineWidth = 4
    g.strokeStyle = 'rgba(15,23,42,0.8)'
    g.strokeText(`${prefix}${displayName}`, f.x, labelY)
    g.fillStyle = isLeader ? '#ffd84d' : '#ffffff'
    g.fillText(`${prefix}${displayName}`, f.x, labelY)

    if (f.airCombo >= 2 && f.stunTimer <= 0) {
      draw.text(g, `🔥 ${f.airCombo}連踩`, f.x, labelY - 22, 18, '#ffd84d', 'center', 900)
    }
    g.restore()
  }

  private findShadowY(f: FighterState): number {
    let bestY = FLOOR_Y
    for (const plat of this.logic.platforms) {
      if (plat.y < f.y + f.r - 4) continue
      if (f.x + f.r * 0.5 > plat.x && f.x - f.r * 0.5 < plat.x + plat.w) {
        if (plat.y < bestY) bestY = plat.y
      }
    }
    return bestY
  }

  private drawEffects(g: CanvasRenderingContext2D) {
    // 衝擊波圓環
    for (const w of this.waves) {
      const alpha = Math.max(0, 1 - w.age / w.life)
      g.save()
      g.globalAlpha = alpha * 0.85
      g.strokeStyle = w.color
      g.lineWidth = 6 * alpha + 2
      g.beginPath()
      g.arc(w.x, w.y, w.r, 0, Math.PI * 2)
      g.stroke()
      g.restore()
    }

    // 粒子
    for (const pt of this.particles) {
      const alpha = Math.max(0, 1 - pt.age / pt.life)
      g.save()
      g.globalAlpha = alpha
      g.fillStyle = pt.color
      g.beginPath()
      g.arc(pt.x, pt.y, pt.r * alpha, 0, Math.PI * 2)
      g.fill()
      g.restore()
    }

    // 浮動得分文字
    for (const fl of this.floats) {
      const alpha = Math.max(0, 1 - fl.age / fl.life)
      g.save()
      g.globalAlpha = alpha
      g.font = `900 ${fl.size}px "PingFang TC","Noto Sans TC",system-ui,sans-serif`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.lineWidth = 6
      g.strokeStyle = 'rgba(15,23,42,0.85)'
      g.strokeText(fl.text, fl.x, fl.y)
      g.fillStyle = fl.color
      g.fillText(fl.text, fl.x, fl.y)
      g.restore()
    }
  }

  private drawHud(g: CanvasRenderingContext2D, sortedScores: number[]) {
    // 頂部半透明標題列
    draw.text(g, '👟 踩踩大戰', 36, 46, 38, '#0f172a', 'left', 900)
    draw.timerBar(g, this.ctx.duration - this.now, this.ctx.duration)
    draw.roundRect(g, 1320, 22, 566, 46, 23, 'rgba(15,23,42,0.68)', 'rgba(255,255,255,0.35)', 2)
    draw.text(
      g,
      `👟 踩頭 +${STOMP_BASE_POINTS}   🔥 空中連踩 +${STOMP_BASE_POINTS + STOMP_COMBO_BONUS}`,
      1603,
      46,
      22,
      '#ffffff',
      'center',
      800,
    )

    // 玩家即時計分列（置於 timerBar 下方 y = 80..134，2～8 人自動橫向等寬排開）
    const n = this.ctx.players.length
    const gap = n >= 7 ? 8 : 12
    const left = 36
    const right = 1884
    const maxCardW = 240
    const cardW = Math.min(maxCardW, (right - left - gap * (n - 1)) / Math.max(1, n))
    const totalW = cardW * n + gap * (n - 1)
    const startX = (draw.W - totalW) / 2
    const cardY = 80
    const cardH = 54

    this.ctx.players.forEach((p, i) => {
      const f = this.logic.getFighter(p.id)
      if (!f) return
      const x = startX + i * (cardW + gap)
      const rank = sortedScores.indexOf(f.score) + 1
      const isLeader = rank === 1 && f.score > 0
      draw.roundRect(
        g,
        x,
        cardY,
        cardW,
        cardH,
        14,
        'rgba(15, 23, 42, 0.72)',
        isLeader ? '#ffd84d' : p.hex,
        isLeader ? 3.5 : 2.5,
      )
      // 玩家小頭像圓點
      g.fillStyle = p.hex
      g.beginPath()
      g.arc(x + 24, cardY + cardH / 2, 16, 0, Math.PI * 2)
      g.fill()
      draw.text(g, p.emoji, x + 24, cardY + cardH / 2 + 1, 20)

      const nameMax = cardW < 210 ? 4 : 6
      const shortName = p.name.length > nameMax ? `${p.name.slice(0, nameMax - 1)}…` : p.name
      draw.text(g, shortName, x + 48, cardY + 18, 17, '#ffffff', 'left', 700)
      draw.text(
        g,
        `${f.score} 分`,
        x + 48,
        cardY + 39,
        20,
        isLeader ? '#ffd84d' : '#7dd3fc',
        'left',
        900,
      )

      if (f.stunTimer > 0) {
        draw.text(g, '💫', x + cardW - 22, cardY + cardH / 2, 22)
      } else if (isLeader) {
        draw.text(g, '👑', x + cardW - 22, cardY + cardH / 2, 22)
      }
    })
  }

  private drawEndBanner(g: CanvasRenderingContext2D, bestScore: number) {
    draw.roundRect(g, 520, 420, 880, 190, 36, 'rgba(15,23,42,0.9)', '#ffd84d', 6)
    const winners = this.ctx.players.filter((p) => (this.logic.getFighter(p.id)?.score ?? 0) === bestScore)
    const msg =
      winners.length === 1
        ? `🏆 ${winners[0].name} 稱霸跳台！（${bestScore} 分）`
        : `🏆 並列冠軍！（${bestScore} 分）`
    draw.text(g, '⏰ 比賽結束！', 960, 480, 42, '#ffd84d', 'center', 900)
    draw.text(g, msg, 960, 550, 44, '#ffffff', 'center', 900)
  }

  getResult(): GameResult | null {
    return this.logic.getResult()
  }

  destroy() {}
}

export default defineGame({
  gameId: '080-stomp-battle',
  thumbnail: '👟',
  instructions: [
    '用搖桿左右移動，按「跳！」（或搖桿往上推）在多層跳台間躍起',
    '下落時踩中對手頭頂獲得 +25 分並高高彈起，落地前連續踩中不同人觸發連踩 +40 分！',
    '被踩到會變扁暈眩 1 秒並有 1.6 秒無敵保護，60 秒內累積最高分獲勝！',
  ],
  controller: { type: 'joystick', actionButton: '跳！' },
  scoring: { unit: '分' },
  create: (ctx) => new StompBattleGame(ctx),
})
