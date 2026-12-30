import { realSeconds } from '@/sdk/time-scale'
import { PhoneVisualSync, type PhoneVisual, visibleCards } from '@/sdk/phone-visual'
import * as THREE from 'three'
import {
  defineGame,
  draw,
  three,
  type Canvas2D,
  type GameContext,
  type MiniGame,
  type PlayerInput,
} from '@/sdk'
import { COLS, FlipMatchLogic, MISS_SHOW, PAIRS, ROWS, type TickEvent } from './logic'
import { buildMagicHall, type MagicHallRefs } from './scene3d'

const PODIUM_SEC = 5.5
const FLIP_SPEED = 4.4

interface CharMood {
  anim: three.CharacterAnim
  until: number
  nextAnim?: three.CharacterAnim
  nextUntil?: number
}

class FlipMatch implements MiniGame {
  private phoneVisual?: PhoneVisualSync
  private syncPhoneVisual(targets?: string[]) {
    if (!this.started || this.podiumStartAt !== null) return
    ;(this.phoneVisual ??= new PhoneVisualSync(this.ctx, .12)).update(this.now, id => this.buildPhoneVisual(id), targets)
  }
  private buildPhoneVisual(_id: string): PhoneVisual | null {
    return {kind:'grid',title:'記住翻開的圖案',rows:ROWS,cols:COLS,cells:visibleCards(this.logic.cards,i=>this.logic.isFaceUp(i),id=>this.ctx.player(id)?.hex)}
  }
  private logic!: FlipMatchLogic
  private engine!: three.PartyThreeEngine
  private hall!: MagicHallRefs
  private podium!: three.PodiumRig
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private moods = new Map<string, CharMood>()
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null
  private podiumEnded = false

  // 演出回饋
  private banner: { text: string; color: string; at: number } | null = null
  private rimFlash: { color: number; at: number } | null = null
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new FlipMatchLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
    this.ctx.options?.turnSeconds,
    )

    // 1. 建立奇幻魔法派對 3D 引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x160f3d,
      skyBottom: 0x3b267a,
      fogColor: 0x261a59,
      fogNear: 52,
      fogFar: 165,
      fov: 44,
    })

    // 2. 建立魔法大廳、3D 絨布圓角牌桌與 20 張立體翻轉卡片
    this.hall = buildMagicHall(
      this.ctx.players,
      this.logic.cards.map((c) => c.symbol),
      this.ctx.random,
    )
    this.engine.scene.add(this.hall.root)

    // 3. 建立賽後共用 3D 頒獎台（置於獨立區域）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 86))
    this.engine.scene.add(this.podium.group)

    // 4. 3D 粒子系統（彩紙、星光火花）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 5. 建立每位玩家的 Low Poly 3D 動物角色並就位牌桌旁
    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const slot = this.hall.playerSlots.get(p.id)
      if (slot) {
        ch.root.position.copy(slot.basePos)
        ch.setFacing(slot.facing)
      }
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
    })

    // 6. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始鏡頭（開場俯瞰魔法大廳運鏡起點）
    const { introPos, introLook } = this.cameraAnchors()
    this.camPos.copy(introPos)
    this.camLook.copy(introLook)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 倒數階段預覽動畫（start 前即呈現活生生的 3D 牌桌與呼吸中的動物）
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.hall.updateAmbient(dt, this.preTime, false)
      this.updateIntroCamera(dt)
      this.chars.forEach((ch) => ch.update(dt))
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  private cameraAnchors() {
    const n = this.ctx.players.length
    // 依人數微調鏡頭距離，確保 1～8 位動物與 4×5 牌桌都完整飽滿入鏡
    const extra = n >= 6 ? 1.5 : n >= 4 ? 0.8 : 0
    return {
      introPos: new THREE.Vector3(6.5, 16.5 + extra, 18.5 + extra),
      introLook: new THREE.Vector3(0, 1.4, 0),
      playPos: new THREE.Vector3(0, 13.4 + extra * 0.75, 13.0 + extra * 0.85),
      playLook: new THREE.Vector3(0, 1.15, 0.35),
    }
  }

  start() {
    this.started = true
    this.logic.begin(this.now)
    this.ctx.audio.go()
    this.ctx.audio.startBgm(132)
    this.sendTurn()
  }

  private name(id: string) {
    return this.ctx.player(id)?.name ?? '玩家'
  }

  /** 輪到的人解鎖，其他人鎖住並顯示輪到誰 */
  private sendTurn() {
    const cur = this.logic.current
    this.ctx.sendToPlayers({ prompt: '👉 輪到你！翻兩張牌', locked: false, rows: ROWS, cols: COLS }, [cur])
    const others = this.ctx.players.map((p) => p.id).filter((id) => id !== cur)
    if (others.length) {
      this.ctx.sendToPlayers({ prompt: `輪到 ${this.name(cur)}，記住翻出的牌！`, locked: true, rows: ROWS, cols: COLS }, others)
    }
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.podiumStartAt !== null || input.inputType !== 'tap') return
    const cell = Number(input.inputData?.cell)
    const id = input.playerId
    const r = this.logic.tap(id, cell, this.now)
    if (r.kind === 'ignored') return
    this.syncPhoneVisual()

    const playerColor = new THREE.Color(this.ctx.player(id)?.hex ?? '#facc15').getHex()

    if (r.kind === 'first') {
      this.ctx.audio.whoosh()
      this.ctx.audio.tick()
      const card = this.hall.cards[r.cell]
      if (card) {
        this.particles.spawnSparks(card.basePos.x, card.basePos.y + 0.6, card.basePos.z, playerColor, 6)
      }
      this.moods.set(id, { anim: 'swing', until: this.now + 0.5 })
      return
    }

    if (r.kind === 'match') {
      this.ctx.audio.score()
      this.ctx.audio.success()
      this.rimFlash = { color: 0xfacc15, at: this.now }
      this.banner = { text: `✨ ${this.name(id)} 配對成功！+1 對`, color: '#fde047', at: this.now }
      this.moods.set(id, { anim: 'victory', until: this.now + 1.2 })

      // 兩張配對牌 + 玩家頭頂噴發彩紙與金色星光
      for (const cIdx of r.cells) {
        const card = this.hall.cards[cIdx]
        if (card) {
          card.matchAt = this.now
          this.particles.spawnConfetti(card.basePos.x, card.basePos.y + 0.8, card.basePos.z, 18)
          this.particles.spawnSparks(card.basePos.x, card.basePos.y + 0.6, card.basePos.z, 0xfacc15, 10)
        }
      }
      const ch = this.chars.get(id)
      if (ch) {
        this.particles.spawnConfetti(ch.root.position.x, 2.8, ch.root.position.z, 20)
      }

      const n = this.logic.pairs.get(id) ?? 0
      if (this.logic.isOver(this.now)) return
      this.ctx.sendToPlayers({ prompt: '🎉 配對成功！輪到你再翻兩張', locked: false, score: `${n} 對` }, [id])
    } else {
      this.ctx.audio.fail()
      this.rimFlash = { color: 0xef4444, at: this.now }
      this.moods.set(id, {
        anim: 'hit',
        until: this.now + 0.45,
        nextAnim: 'lose',
        nextUntil: this.now + MISS_SHOW + 0.25,
      })
      this.ctx.sendToPlayers({ prompt: '😵 沒配到…換下一位', locked: true }, [id])
    }
  }

  private handle(ev: TickEvent) {
    if (!ev) return
    if (ev.kind === 'timeout') {
      this.ctx.audio.beep(220, 0.15, 'square', 0.2)
      this.rimFlash = { color: 0xef4444, at: this.now }
      this.moods.set(ev.playerId, { anim: 'lose', until: this.now + 0.9 })
    }
    this.sendTurn()
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.started && this.podiumStartAt === null) {
      const ev = this.logic.tick(now)
      this.handle(ev)
      if (this.logic.isOver(now)) {
        this.enterPodium(now)
      }
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.hall.updateAmbient(safeDt, now, true)
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC && !this.podiumEnded) {
        this.podiumEnded = true
        this.ctx.end()
      }
    } else if (this.started) {
      this.updateCards(safeDt, now)
      this.updateCharacters(safeDt, now)
      this.updateTableRim(now)
      this.hall.updateAmbient(safeDt, now, this.rimFlash !== null && now - this.rimFlash.at < 0.7)
      this.updatePlayCamera(safeDt)
      this.particles.update(safeDt)
    } else {
      this.hall.updateAmbient(0, 0, false)
      this.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
    this.syncPhoneVisual()
  }

  private updateCards(dt: number, now: number) {
    const L = this.logic
    for (let cell = 0; cell < L.cards.length; cell++) {
      const cardData = L.cards[cell]
      const card3d = this.hall.cards[cell]
      if (!card3d) continue

      const faceUp = L.isFaceUp(cell)
      const target = faceUp ? 1 : 0
      if (card3d.flipProgress < target) {
        card3d.flipProgress = Math.min(1, card3d.flipProgress + dt * FLIP_SPEED)
      } else if (card3d.flipProgress > target) {
        card3d.flipProgress = Math.max(0, card3d.flipProgress - dt * FLIP_SPEED)
      }

      const p = card3d.flipProgress
      const ease = p * p * (3 - 2 * p)

      // 180° 平滑 3D 翻轉 + 翻轉中途自然騰空弧線，絕不穿模
      card3d.group.rotation.z = ease * Math.PI
      const arcLift = Math.sin(ease * Math.PI) * 1.28

      // 配對成功彈跳與外圈閃光
      const matchAge = now - card3d.matchAt
      let matchLift = 0
      if (matchAge >= 0 && matchAge < 0.55) {
        const mt = matchAge / 0.55
        matchLift = Math.sin(mt * Math.PI) * 0.42
        card3d.glowMat.opacity = (1 - mt) * 0.85
        const s = 1 + mt * 0.25
        card3d.glowRing.scale.set(s, s, 1)
      } else {
        card3d.glowMat.opacity = 0
      }

      // 翻錯亮牌微幅搖晃提示
      const isMiss = L.phase === 'miss' && L.flipped.includes(cell)
      const shakeX = isMiss ? Math.sin(now * 38) * 0.065 : 0

      card3d.group.position.set(card3d.basePos.x + shakeX, card3d.basePos.y + arcLift + matchLift, card3d.basePos.z)

      // 更新正面紋理（owner 顏色球 / miss 紅框）與卡身厚度顏色
      const owner = cardData.owner ? this.ctx.player(cardData.owner) : undefined
      this.hall.updateCardFront(cell, cardData.symbol, owner, isMiss)

      if (isMiss) {
        card3d.edgeMat.color.setHex(0xef4444)
      } else if (owner) {
        card3d.edgeMat.color.set(owner.hex)
      } else if (faceUp) {
        card3d.edgeMat.color.setHex(0xfacc15)
      } else {
        card3d.edgeMat.color.setHex(0xc4b5fd)
      }
    }
  }

  private updateCharacters(dt: number, now: number) {
    const L = this.logic
    const curId = L.current
    const moveK = Math.min(1, dt * 8)

    this.ctx.players.forEach((p) => {
      const ch = this.chars.get(p.id)
      const slot = this.hall.playerSlots.get(p.id)
      if (!ch || !slot) return

      const isCur = p.id === curId
      const isOff = !L.connected.has(p.id)

      // 輪到誰時腳下亮起旋轉金色魔法光環，角色微往前跨步
      slot.haloGroup.visible = isCur && !isOff
      if (slot.haloGroup.visible) {
        slot.haloRing.rotation.z = now * 2.2
        slot.haloDiscMat.opacity = 0.2 + 0.14 * Math.sin(now * 6)
        slot.haloGroup.position.x = ch.root.position.x
        slot.haloGroup.position.z = ch.root.position.z
      }

      const targetPos = isCur && !isOff ? slot.activePos : slot.basePos
      ch.root.position.lerp(targetPos, moveK)
      ch.setFacing(slot.facing)

      // 角色動畫狀態機：優先播放事件情緒（victory / hit / lose），再回到輪次動作（swing / idle）
      const mood = this.moods.get(p.id)
      if (mood && now < mood.until) {
        ch.setAnimation(mood.anim, mood.anim === 'victory' ? 1.15 : 1.0)
      } else if (mood && mood.nextAnim && mood.nextUntil && now < mood.nextUntil) {
        ch.setAnimation(mood.nextAnim, 1.0)
      } else {
        if (mood) this.moods.delete(p.id)
        if (isOff) {
          ch.setAnimation('lose', 0.8)
        } else if (isCur) {
          ch.setAnimation('swing', 0.85)
        } else {
          ch.setAnimation('idle', 1.0)
        }
      }
      ch.update(dt)
    })
  }

  private updateTableRim(now: number) {
    if (this.rimFlash && now - this.rimFlash.at < 0.7) {
      const t = (now - this.rimFlash.at) / 0.7
      this.hall.tableRimMat.color.setHex(this.rimFlash.color)
      this.hall.tableRimMat.emissive.setHex(this.rimFlash.color)
      this.hall.tableRimMat.emissiveIntensity = 1.1 * (1 - t) + 0.35 * t
    } else {
      this.hall.tableRimMat.color.setHex(0xfacc15)
      this.hall.tableRimMat.emissive.setHex(0xfacc15)
      this.hall.tableRimMat.emissiveIntensity = 0.32 + 0.12 * Math.sin(now * 3)
    }
  }

  private updateIntroCamera(dt: number) {
    const { introPos, introLook, playPos, playLook } = this.cameraAnchors()
    const p = Math.min(1, this.preTime / 2.4)
    const ease = 1 - Math.pow(1 - p, 3)
    this.camPos.lerpVectors(introPos, playPos, ease)
    this.camLook.lerpVectors(introLook, playLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 7 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number) {
    const { playPos, playLook } = this.cameraAnchors()
    // 鏡頭微微朝目前輪到的玩家偏轉一點點，增添臨場感同時完全保持全盤清晰
    const curSlot = this.hall.playerSlots.get(this.logic.current)
    const biasX = curSlot ? THREE.MathUtils.clamp(curSlot.basePos.x * 0.08, -0.9, 0.9) : 0
    const desiredPos = new THREE.Vector3(playPos.x + biasX, playPos.y, playPos.z)
    const desiredLook = new THREE.Vector3(playLook.x + biasX * 0.25, playLook.y, playLook.z)
    const k = Math.min(1, dt * 4.5)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 結束！看大螢幕頒獎典禮', locked: true })

    // 隱藏牌桌腳下光環
    this.hall.playerSlots.forEach((s) => {
      s.haloGroup.visible = false
    })

    const ranks = this.currentRanks()
    this.podium.placeCharacters(ranks, this.chars, this.particles)
  }

  private currentRanks() {
    return three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.currentRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '魔法翻牌記憶頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    const L = this.logic
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 右上角配對進度膠囊（下移避開主持人右上角控制列）
    draw.roundRect(g, width - 296, 86, 260, 50, 25, 'rgba(15, 23, 42, 0.78)', 'rgba(192, 132, 252, 0.75)', 3)
    draw.text(g, `已配對 ${L.matchedCount()} / ${PAIRS}`, width - 166, 112, 24, '#ffffff')

    // 頂部中央「輪到誰」精簡膠囊（置於計時條下方，不壓住倒數條也不遮擋 3D 牌桌）
    const cur = this.ctx.player(L.current)
    if (cur && this.started) {
      const boxW = 660
      const boxX = (width - boxW) / 2
      const boxY = 78
      draw.roundRect(g, boxX, boxY, boxW, 56, 28, 'rgba(15, 23, 42, 0.84)', cur.hex, 4)

      // 玩家色點
      g.fillStyle = cur.hex
      g.beginPath()
      g.arc(boxX + 36, boxY + 28, 15, 0, Math.PI * 2)
      g.fill()

      const remain = L.phase === 'miss' ? 0 : L.turnRemaining(this.now)
      const ratio = Math.max(0, Math.min(1, remain / this.logic.turnSeconds))
      const tip = L.phase === 'miss' ? '沒配到！' : L.flipped.length === 1 ? '再翻一張…' : `翻兩張（${Math.ceil(realSeconds(remain, this.ctx.timeScale))}s）`

      draw.text(g, `輪到 ${cur.name.slice(0, 6)}`, boxX + 64, boxY + 29, 25, '#ffffff', 'left')
      draw.text(g, tip, boxX + boxW - 24, boxY + 29, 23, L.phase === 'miss' ? '#fca5a5' : '#fde047', 'right')

      // 回合倒數迷你進度條
      const barX = boxX + 275
      const barW = 175
      draw.roundRect(g, barX, boxY + 19, barW, 18, 9, 'rgba(255,255,255,0.18)')
      if (ratio > 0) {
        draw.roundRect(
          g,
          barX,
          boxY + 19,
          Math.max(18, barW * ratio),
          18,
          9,
          remain < 2 ? draw.palette.red : draw.palette.green,
        )
      }
    }

    // 配對成功短暫歡呼橫幅
    if (this.banner) {
      const age = this.now - this.banner.at
      if (age < 1.5) {
        const alpha = age > 1.1 ? Math.max(0, (1.5 - age) / 0.4) : 1
        g.save()
        g.globalAlpha = alpha
        draw.roundRect(g, 660, 146, 600, 56, 28, 'rgba(15, 23, 42, 0.84)', this.banner.color, 4)
        draw.text(g, this.banner.text, 960, 175, 30, this.banner.color)
        g.restore()
      }
    }

    // 底部 1～8 人即時排名膠囊條
    three.drawHudRankBar(g, this.ctx.players, ranks, width, height)
  }

  pause() {
    this.ctx.audio.pauseBgm()
  }

  resume() {
    if (this.started && this.podiumStartAt === null) {
      this.ctx.audio.resumeBgm()
    }
  }

  onPlayerDisconnected(playerId: string) {
    const ev = this.logic.disconnect(playerId, this.now)
    if (this.started && this.podiumStartAt === null) this.handle(ev)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.reconnect(playerId, this.now)
    if (!this.started || this.podiumStartAt !== null) return
    const mine = this.logic.current === playerId && this.logic.phase === 'pick'
    this.ctx.sendToPlayers(
      {
        prompt: mine ? '👉 輪到你！翻兩張牌' : `輪到 ${this.name(this.logic.current)}，記住翻出的牌！`,
        locked: !mine,
        rows: ROWS,
        cols: COLS,
        score: `${this.logic.pairs.get(playerId) ?? 0} 對`,
      },
      [playerId],
    )
    this.syncPhoneVisual([playerId])
  }

  getResult() {
    if (this.podiumStartAt === null) return null
    if (this.now - this.podiumStartAt < PODIUM_SEC) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {
    this.destroyed = true
    this.ctx.audio.stopBgm()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '050-flip-match',
  thumbnail: '🃏',
  instructions: ({ turnSeconds }) => [
    '大家輪流在 3D 魔法牌桌翻牌，輪到你時手機才能點',
    `在手機點兩格翻開兩張牌，相同就得 1 分並可再翻；不同 ${MISS_SHOW} 秒後蓋回換人`,
    `每回合${turnSeconds ? `限時 ${turnSeconds} 秒` : '有時間限制'}，配對最多登上 3D 頒獎台的人獲勝！`,
  ],
  controller: { type: 'touchpad', mode: 'grid', rows: ROWS, cols: COLS },
  scoring: { unit: '對' },
  create: (ctx) => new FlipMatch(ctx),
})
