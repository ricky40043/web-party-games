import { PhoneVisualSync, type PhoneVisual } from '@/sdk/phone-visual'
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
import { boardSize, ColorDominationLogic, makeStars, MIN_GAP_MS, STAR_LIFE } from './logic'
import { buildNeonArena, type NeonArenaRefs } from './scene3d'

const PODIUM_SEC = 3.0

interface CharMood {
  anim: three.CharacterAnim
  until: number
}

class ColorDomination implements MiniGame {
  private phoneVisual?: PhoneVisualSync
  private syncPhoneVisual(targets?: string[]) {
    if (!this.started || this.podiumStartAt !== null) return
    ;(this.phoneVisual ??= new PhoneVisualSync(this.ctx)).update(this.now, id => this.buildPhoneVisual(id), targets)
  }
  private buildPhoneVisual(_id: string): PhoneVisual | null {
    const stars=new Set(this.logic.activeStars(this.now).map(s=>s.cell))
return {kind:'grid',title:'點格子搶占顏色｜⭐特殊格',rows:this.logic.rows,cols:this.logic.cols,cells:this.logic.cells.map((c,i)=>({text:stars.has(i)?'⭐':c.crack?'⚡':'',color:c.owner?this.ctx.player(c.owner)?.hex:undefined}))}
  }
  private logic!: ColorDominationLogic
  private engine!: three.PartyThreeEngine
  private arena!: NeonArenaRefs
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

  // 手機分數節流同步
  private lastSent = new Map<string, number>()
  private dirty = new Set<string>()

  // 視覺演出回饋
  private rimFlash: { color: number; at: number } | null = null
  private shakeUntil = 0
  private banner: { text: string; color: string; at: number } | null = null
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  private get starSeconds() { return this.ctx.options?.starSeconds ?? STAR_LIFE }

  initialize() {
    const { cols, rows } = boardSize(this.ctx.players.length)
    this.logic = new ColorDominationLogic(
      this.ctx.players.map((p) => p.id),
      cols,
      rows,
      this.ctx.duration,
      makeStars(this.ctx.random, this.ctx.duration, cols * rows, this.starSeconds),
    )

    // 1. 建立霓虹派對競技場 3D 引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x0f0a2e,
      skyBottom: 0x2e1f6b,
      fogColor: 0x1d144a,
      fogNear: 55,
      fogFar: 170,
      fov: 44,
    })

    // 2. 建立 3D 霓虹派對競技場與巨型發光棋盤
    this.arena = buildNeonArena(this.ctx.players, cols, rows, this.ctx.random)
    this.engine.scene.add(this.arena.root)

    // 3. 建立賽後共用 3D 頒獎台（置於獨立區域）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 88))
    this.engine.scene.add(this.podium.group)

    // 4. 建立 3D 粒子系統（火花、彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 5. 建立 1～8 隻 Low Poly 3D 動物角色，圍繞棋盤就位
    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const slot = this.arena.playerSlots.get(p.id)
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

    // 初始鏡頭（賽前俯瞰霓虹競技場起點）
    const { introPos, introLook } = this.cameraAnchors()
    this.camPos.copy(introPos)
    this.camLook.copy(introLook)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 倒數階段預覽動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.arena.updateEffects(dt, this.preTime, false)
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
    const isLarge = this.logic.cols >= 8 || n >= 7
    const extra = isLarge ? 1.8 : n >= 5 ? 0.9 : 0
    return {
      introPos: new THREE.Vector3(7.5, 19.5 + extra, 18.5 + extra),
      introLook: new THREE.Vector3(0, 0.9, 0.3),
      playPos: new THREE.Vector3(0, 18.8 + extra * 0.95, 11.4 + extra * 0.7),
      playLook: new THREE.Vector3(0, 0.85, 0.55),
    }
  }

  private prompt() {
    return '看大螢幕，點格子塗成你的顏色！別人的格子點兩下搶過來'
  }

  start() {
    this.started = true
    const { rows, cols } = this.logic
    this.ctx.audio.go()
    this.ctx.audio.startBgm(138)
    this.ctx.sendToPlayers({ prompt: this.prompt(), locked: false, rows, cols, score: '0 格' })
  }

  /** 點擊當下的遊戲時間（扣掉網路延遲） */
  private inputGameTime(input: PlayerInput) {
    const lag = Math.max(0, this.ctx.now() - this.ctx.inputTime(input)) / 1000
    return Math.max(0, this.ctx.gameTime() - lag)
  }

  onPlayerInput(input: PlayerInput) {
    if (this.podiumStartAt !== null || input.inputType !== 'tap') return
    const d = input.inputData ?? {}
    // 優先用 row/col（手機若還沒收到新的欄數，cell 編號會對不上）
    const cell =
      d.row !== undefined && d.col !== undefined ? this.logic.cellAt(Number(d.row), Number(d.col)) : Number(d.cell)
    const id = input.playerId
    const res = this.logic.tap(id, cell, this.ctx.inputTime(input), this.inputGameTime(input), this.ctx.gameTime())
    if (res.kind === 'ignored' || res.kind === 'own') return

    const player = this.ctx.player(id)
    const playerHex = player?.hex ?? '#facc15'
    const playerColor = new THREE.Color(playerHex).getHex()
    const targetTile = this.arena.tiles[cell]

    // 即時同步受影響格子的 3D 外觀
    if (res.kind === 'star') {
      const centerR = Math.floor(cell / this.logic.cols)
      const centerC = cell % this.logic.cols
      const neighbors = this.logic.neighborhood(cell)
      for (const k of neighbors) {
        const cData = this.logic.cells[k]
        this.arena.syncTileVisual(k, cData.owner ? this.ctx.player(cData.owner) : undefined, cData.crack)
        const kr = Math.floor(k / this.logic.cols)
        const kc = k % this.logic.cols
        const dist = Math.hypot(kr - centerR, kc - centerC)
        this.arena.triggerTileAnim(k, 'star', this.now, dist * 0.055)
        const tile = this.arena.tiles[k]
        if (tile) {
          this.particles.spawnSparks(tile.basePos.x, tile.basePos.y + 0.5, tile.basePos.z, 0xfacc15, 5)
        }
      }
      if (targetTile) {
        this.arena.spawnShockwave(cell, 0xfacc15, this.now, 5.2)
        this.arena.spawnShockwave(cell, playerColor, this.now + 0.06, 4.0)
        this.particles.spawnConfetti(targetTile.basePos.x, targetTile.basePos.y + 0.9, targetTile.basePos.z, 26)
        this.particles.spawnSparks(targetTile.basePos.x, targetTile.basePos.y + 0.8, targetTile.basePos.z, playerColor, 14)
      }
      const ch = this.chars.get(id)
      if (ch) {
        this.particles.spawnConfetti(ch.root.position.x, 2.8, ch.root.position.z, 18)
      }
      this.moods.set(id, { anim: 'victory', until: this.now + 1.15 })
      this.rimFlash = { color: 0xfacc15, at: this.now }
      this.shakeUntil = this.now + 0.35
      this.banner = {
        text: `⭐ ${player?.name ?? '玩家'} 觸發星光爆裂！+${res.changed.length} 格`,
        color: '#fde047',
        at: this.now,
      }
      this.ctx.audio.success()
      this.ctx.audio.score()
    } else if (res.kind === 'steal') {
      const cData = this.logic.cells[cell]
      this.arena.syncTileVisual(cell, cData.owner ? this.ctx.player(cData.owner) : undefined, cData.crack)
      this.arena.triggerTileAnim(cell, 'flip', this.now)
      if (targetTile) {
        this.particles.spawnSparks(targetTile.basePos.x, targetTile.basePos.y + 0.45, targetTile.basePos.z, playerColor, 10)
      }
      this.moods.set(id, { anim: 'jump', until: this.now + 0.55 })
      this.rimFlash = { color: playerColor, at: this.now }
      this.ctx.audio.hit()
      this.ctx.audio.score()
    } else if (res.kind === 'crack') {
      const cData = this.logic.cells[cell]
      this.arena.syncTileVisual(cell, cData.owner ? this.ctx.player(cData.owner) : undefined, cData.crack)
      this.arena.triggerTileAnim(cell, 'crack', this.now)
      if (targetTile) {
        this.particles.spawnSparks(targetTile.basePos.x, targetTile.basePos.y + 0.35, targetTile.basePos.z, 0xffffff, 5)
      }
      this.moods.set(id, { anim: 'attack', until: this.now + 0.42 })
      this.ctx.audio.beep(220, 0.06, 'square', 0.15)
    } else if (res.kind === 'repair') {
      const cData = this.logic.cells[cell]
      this.arena.syncTileVisual(cell, cData.owner ? this.ctx.player(cData.owner) : undefined, cData.crack)
      this.arena.triggerTileAnim(cell, 'pop', this.now)
      if (targetTile) {
        this.particles.spawnSparks(targetTile.basePos.x, targetTile.basePos.y + 0.4, targetTile.basePos.z, 0x4ade80, 6)
      }
      this.moods.set(id, { anim: 'swing', until: this.now + 0.4 })
      this.ctx.audio.beep(540, 0.06, 'sine', 0.14)
    } else {
      // paint
      const cData = this.logic.cells[cell]
      this.arena.syncTileVisual(cell, cData.owner ? this.ctx.player(cData.owner) : undefined, cData.crack)
      this.arena.triggerTileAnim(cell, 'pop', this.now)
      if (targetTile) {
        this.particles.spawnSparks(targetTile.basePos.x, targetTile.basePos.y + 0.4, targetTile.basePos.z, playerColor, 7)
      }
      this.moods.set(id, { anim: 'swing', until: this.now + 0.42 })
      this.ctx.audio.beep(660 + this.ctx.random() * 200, 0.04, 'triangle', 0.12)
    }

    // 被搶走地盤的玩家短暫驚訝反應
    for (const loserId of res.losers) {
      const curMood = this.moods.get(loserId)
      if (!curMood || curMood.anim !== 'victory' || this.now >= curMood.until) {
        this.moods.set(loserId, { anim: 'hit', until: this.now + 0.48 })
      }
    }

    this.dirty.add(id)
    res.losers.forEach((l) => this.dirty.add(l))
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    // 節流更新手機上的格數
    if (this.podiumStartAt === null) {
      this.dirty.forEach((id) => {
        if (now - (this.lastSent.get(id) ?? -1) < 0.3) return
        this.dirty.delete(id)
        this.lastSent.set(id, now)
        this.ctx.sendToPlayers({ score: `${this.logic.count(id)} 格` }, [id])
      })
    }

    if (this.started && this.podiumStartAt === null && this.logic.isOver(now)) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.arena.updateEffects(safeDt, now, true)
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC && !this.podiumEnded) {
        this.podiumEnded = true
        this.ctx.end()
      }
    } else if (this.started) {
      this.updateStars(now)
      this.updateBoardRim(now)
      this.updateCharacters(safeDt, now)
      this.arena.updateEffects(safeDt, now, this.rimFlash !== null && now - this.rimFlash.at < 0.65)
      this.updatePlayCamera(safeDt, now)
      this.particles.update(safeDt)
    } else {
      this.arena.updateEffects(0, 0, false)
      this.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
    this.syncPhoneVisual()
  }

  /** 更新場上懸浮 3D 黃金星星道具 */
  private updateStars(now: number) {
    const active = this.logic.activeStars(now)
    for (let i = 0; i < this.arena.starPool.length; i++) {
      const sp = this.arena.starPool[i]
      const st = active[i]
      if (!st) {
        sp.group.visible = false
        continue
      }
      const tile = this.arena.tiles[st.cell]
      if (!tile) {
        sp.group.visible = false
        continue
      }
      sp.group.visible = true
      sp.group.position.set(tile.basePos.x, tile.basePos.y + 0.18, tile.basePos.z)

      const remainRatio = Math.max(0, Math.min(1, (st.end - now) / this.starSeconds))
      const urgent = remainRatio < 0.35
      const spinSpeed = urgent ? 7.5 : 3.4
      const bob = Math.sin(now * (urgent ? 12 : 6) + st.id) * 0.22
      const pulse = 1 + Math.sin(now * (urgent ? 14 : 7) + st.id) * 0.14

      sp.starMesh.position.y = 0.88 + bob
      sp.starMesh.rotation.y = now * spinSpeed
      sp.starMesh.scale.setScalar(pulse)

      sp.ringMesh.rotation.z = -now * 3.0
      sp.ringMesh.scale.setScalar(0.65 + remainRatio * 0.45)

      sp.arcMesh.scale.setScalar(Math.max(0.2, remainRatio))
      sp.arcMat.opacity = 0.28 + 0.22 * Math.sin(now * 9)
    }
  }

  /** 更新霓虹棋盤外框光暈 */
  private updateBoardRim(now: number) {
    if (this.rimFlash && now - this.rimFlash.at < 0.65) {
      const t = (now - this.rimFlash.at) / 0.65
      this.arena.rimMat.color.setHex(this.rimFlash.color)
      this.arena.rimMat.emissive.setHex(this.rimFlash.color)
      this.arena.rimMat.emissiveIntensity = 1.35 * (1 - t) + 0.65 * t
    } else {
      this.arena.rimMat.color.setHex(0x38bdf8)
      this.arena.rimMat.emissive.setHex(0x38bdf8)
      this.arena.rimMat.emissiveIntensity = 0.55 + 0.2 * Math.sin(now * 3.2)
    }
  }

  /** 更新 1～8 隻動物角色動畫與領先者金色光環 */
  private updateCharacters(dt: number, now: number) {
    // 找出目前最高格數（> 0 才亮領先者光環）
    let maxScore = 0
    const scoreMap = new Map<string, number>()
    for (const p of this.ctx.players) {
      const c = this.logic.count(p.id)
      scoreMap.set(p.id, c)
      if (c > maxScore) maxScore = c
    }

    this.ctx.players.forEach((p) => {
      const ch = this.chars.get(p.id)
      const slot = this.arena.playerSlots.get(p.id)
      if (!ch || !slot) return

      const isLeader = maxScore > 0 && scoreMap.get(p.id) === maxScore
      slot.haloGroup.visible = isLeader
      if (isLeader) {
        slot.haloRing.rotation.z = now * 2.5
        slot.haloDiscMat.opacity = 0.22 + 0.14 * Math.sin(now * 6)
      }

      const mood = this.moods.get(p.id)
      if (mood && now < mood.until) {
        ch.setAnimation(mood.anim, mood.anim === 'victory' ? 1.15 : 1.05)
      } else {
        if (mood) this.moods.delete(p.id)
        ch.setAnimation('idle', isLeader ? 1.15 : 1.0)
      }
      ch.update(dt)
    })
  }

  private updateIntroCamera(dt: number) {
    const { introPos, introLook, playPos, playLook } = this.cameraAnchors()
    const p = Math.min(1, this.preTime / 2.2)
    const ease = 1 - Math.pow(1 - p, 3)
    this.camPos.lerpVectors(introPos, playPos, ease)
    this.camLook.lerpVectors(introLook, playLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 7 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number, now: number) {
    const { playPos, playLook } = this.cameraAnchors()
    const k = Math.min(1, dt * 5)
    this.camPos.lerp(playPos, k)
    this.camLook.lerp(playLook, k)

    // 星星爆裂時微幅鏡頭震動
    let sx = 0
    let sy = 0
    if (now < this.shakeUntil) {
      const amp = ((this.shakeUntil - now) / 0.35) * 0.24
      sx = Math.sin(now * 65) * amp
      sy = Math.cos(now * 58) * amp
    }

    this.engine.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z)
    this.engine.camera.lookAt(this.camLook)
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 結束！看大螢幕頒獎典禮', locked: true })

    // 隱藏場上星星與領先光環
    this.arena.starPool.forEach((sp) => {
      sp.group.visible = false
    })
    this.arena.playerSlots.forEach((s) => {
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
      three.drawPodiumHud(g, '色塊佔地頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 右上角道具提示膠囊（下移避開主持人右上角控制列）
    draw.roundRect(g, width - 356, 86, 320, 50, 25, 'rgba(15, 23, 42, 0.8)', 'rgba(250, 204, 21, 0.8)', 3)
    draw.text(g, '⭐ = 周圍 3×3 全變你的', width - 196, 112, 22, '#ffffff')

    // 頂部中央領地占比條（置於計時條下方）
    this.drawTerritoryBar(g, width)

    // 星星爆裂短暫歡呼橫幅
    if (this.banner) {
      const age = this.now - this.banner.at
      if (age < 1.6) {
        const alpha = age > 1.2 ? Math.max(0, (1.6 - age) / 0.4) : 1
        g.save()
        g.globalAlpha = alpha
        draw.roundRect(g, 620, 128, 680, 54, 27, 'rgba(15, 23, 42, 0.86)', this.banner.color, 4)
        draw.text(g, this.banner.text, 960, 156, 28, this.banner.color)
        g.restore()
      }
    }

    // 底部 1～8 人即時排名膠囊條
    three.drawHudRankBar(g, this.ctx.players, ranks, width, height)
  }

  /** 繪製頂部領地占比條（依各玩家目前格數比例著色） */
  private drawTerritoryBar(g: CanvasRenderingContext2D, width: number) {
    const barW = 740
    const barH = 30
    const x0 = (width - barW) / 2
    const y0 = 80
    const total = Math.max(1, this.logic.cells.length)

    // 外框底槽
    draw.roundRect(g, x0 - 4, y0 - 4, barW + 8, barH + 8, 20, 'rgba(15, 23, 42, 0.84)', 'rgba(255, 255, 255, 0.28)', 2.5)

    // 裁切圓角內繪製各玩家領地色段
    g.save()
    g.beginPath()
    g.roundRect(x0, y0, barW, barH, 16)
    g.clip()

    g.fillStyle = 'rgba(49, 40, 107, 0.9)'
    g.fillRect(x0, y0, barW, barH)

    let cursor = x0
    const claimed = this.ctx.players.map((p) => ({ p, cnt: this.logic.count(p.id) })).filter((e) => e.cnt > 0)
    claimed.sort((a, b) => b.cnt - a.cnt)

    for (const item of claimed) {
      const segW = (item.cnt / total) * barW
      g.fillStyle = item.p.hex
      g.fillRect(cursor, y0, segW + 0.5, barH)
      if (segW >= 44) {
        draw.text(g, `${item.cnt}`, cursor + segW / 2, y0 + barH / 2 + 1, 18, '#ffffff')
      }
      cursor += segW
    }

    // 頂部反光條增添立體感
    g.fillStyle = 'rgba(255, 255, 255, 0.18)'
    g.fillRect(x0, y0, barW, barH * 0.36)
    g.restore()
  }

  pause() {
    this.ctx.audio.pauseBgm()
  }

  resume() {
    if (this.started && this.podiumStartAt === null) {
      this.ctx.audio.resumeBgm()
    }
  }

  onPlayerDisconnected() {
    // 點擊遊戲沒有連續狀態；離線的人的格子留在棋盤上，別人可以搶
  }

  onPlayerReconnected(playerId: string) {
    if (this.podiumStartAt !== null) return
    const { rows, cols } = this.logic
    this.ctx.sendToPlayers(
      { prompt: this.prompt(), locked: false, rows, cols, score: `${this.logic.count(playerId)} 格` },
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
  gameId: '055-color-domination',
  thumbnail: '🎨',
  instructions: [
    '大家共用大螢幕上的 3D 霓虹棋盤，在手機點同一個座標（例如 C4）就塗成你的顏色',
    '別人的格子要點兩下：第一下出現裂痕、第二下搶過來；自己的裂痕點一下可以修好',
    `⭐ 出現時搶先點到，周圍一圈全變你的！每次點擊至少隔 ${MIN_GAP_MS / 1000} 秒，時間到格子最多登上頒獎台的人獲勝`,
  ],
  controller: { type: 'touchpad', mode: 'grid', rows: 8, cols: 6 },
  scoring: { unit: '格' },
  create: (ctx) => new ColorDomination(ctx),
})
