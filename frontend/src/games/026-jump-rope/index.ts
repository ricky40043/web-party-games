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
import { serverClock } from '@/sdk/clock'
import { AIR, GRACE, JumpRopeLogic, START_INTERVAL, WINDOW } from './logic'
import { buildJumpRopeScene, type JumpRopeSceneRefs } from './scene3d'

const PODIUM_SEC = 5.5

class JumpRope implements MiniGame {
  private logic!: JumpRopeLogic
  private engine!: three.PartyThreeEngine
  private stage3d!: JumpRopeSceneRefs
  private podium!: three.PodiumRig
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private playerIndex = new Map<string, number>()
  private hud!: Canvas2D

  private now = 0
  private zeroMs = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0

  private lastBeatIdx = 0
  private halfCued = -1
  private paused = false
  private syncedZeroMs = -Infinity
  private trippedAt = new Map<string, number>()
  /** 已淘汰、但還在等晚到封包的玩家；定案後手機才鎖住 */
  private pendingOut = new Set<string>()
  private feedbackSeq = 0
  private podiumStartAt: number | null = null
  private podiumRanks: three.RankItem[] = []

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    const ids = this.ctx.players.map((p) => p.id)
    this.logic = new JumpRopeLogic(ids, this.ctx.duration, this.ctx.options?.rampBeats, GRACE / (this.ctx.timeScale ?? 1))

    // 1. 建立 Three.js Low Poly 3D 引擎（陽光校園藍天）
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x2563eb,
      skyBottom: 0xbae6fd,
      fogColor: 0xcbeafe,
      fogNear: 65,
      fogFar: 185,
      fov: 42,
    })

    // 2. 建立 3D 陽光校園大操場跳長繩舞台
    this.stage3d = buildJumpRopeScene(
      this.ctx.players.length,
      this.ctx.players.map((p) => p.hex),
      this.ctx.random,
    )
    this.engine.scene.add(this.stage3d.root)

    // 3. 建立 3D 頒獎台（置於操場後方遠處，平時隱藏）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, -72))
    this.engine.scene.add(this.podium.group)

    // 4. 建立 3D 粒子系統（煙塵、彩紙、星光火花）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 5. 建立 1～8 隻 3D 動物選手一字排開站在長繩正下方（面向 +Z 鏡頭）
    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      ch.root.position.set(this.stage3d.playerX[i] ?? 0, 0, 0)
      ch.setFacing(0)
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      // 7 人以上並排時名牌比站位寬，一高一低錯開才不會蓋掉隔壁的號碼
      if (this.ctx.players.length >= 7 && i % 2) ch.liftLabel((ch.labelBox()?.h ?? 0.4) * 1.1)
      this.chars.set(p.id, ch)
      this.playerIndex.set(p.id, i)
    })

    // 6. 建立透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始預覽鏡頭位置
    const span = this.stage3d.halfSpan
    this.camPos.set(-span * 0.42, 7.6 + span * 0.28, 14.5 + span * 1.15)
    this.camLook.set(0, 1.85, 0)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 賽前倒數預覽運鏡與角色呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.stage3d.updateAmbient(dt, this.preTime)
      // 賽前長繩在頭頂微幅晃動預備
      this.stage3d.updateRope(0.5 + Math.sin(this.preTime * 2.2) * 0.04, false)
      this.updateIntroCamera(dt)
      this.chars.forEach((ch) => ch.update(dt))
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    this.started = true
    this.zeroMs = this.ctx.now() - this.ctx.gameTime() * 1000
    this.ctx.audio.go()
    this.ctx.audio.startBgm(138)
    this.sendController()
  }

  private clockSample() {
    return {
      serverMs: serverClock.now(),
      songMs: this.now * 1000,
      timeScale: this.ctx.timeScale ?? 1,
      paused: this.paused,
    }
  }

  private sendController(id?: string) {
    const j = id ? this.logic.jumpers.get(id) : undefined
    const clock = this.clockSample()
    const finished = this.podiumStartAt !== null
    this.ctx.sendToPlayers({
      prompt: j?.miss ? `${j.miss}，已淘汰！共跳過 ${j.cleared} 下`
        : finished ? '比賽結束！' : '黃點發光時按「跳！」，每圈只能跳一次',
      locked: !!j?.miss || finished,
      score: `跳過 ${j?.cleared ?? 0} 下`,
      rhythmClock: clock,
      phoneVisual: {
        kind: 'rhythm',
        title: '黃點到線時掃腳，晚 0.2 秒內仍有效',
        originMs: clock.serverMs - clock.songMs * clock.timeScale,
        lookaheadMs: 1450,
        earlyWindowMs: Math.round(AIR * 1000),
        hitWindowMs: Math.round(WINDOW * 1000),
        lanes: 1,
        laneLabels: [{ label: '跳', color: '#facc15' }],
        notes: this.logic.beats.map((b) => ({ t: Math.round(b * 1000), lane: 0 })),
      },
    }, id ? [id] : undefined)
  }

  onPlayerReconnected(id: string) {
    if (this.started) this.sendController(id)
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.paused || input.inputType !== 'press' || this.podiumStartAt !== null) return
    // SDK 已驗證時間戳並套用倍率。動畫和判定共用按下時刻，收到封包時不重播起跳。
    const t = (this.ctx.inputTime(input) - this.zeroMs) / 1000
    const received = (this.ctx.now() - this.zeroMs) / 1000
    const res = this.logic.pressDetailed(input.playerId, t, received)
    if (!res.jumped) return

    const idx = this.playerIndex.get(input.playerId)
    if (res.revived) {
      this.trippedAt.delete(input.playerId)
      this.pendingOut.delete(input.playerId)
      if (idx !== undefined) this.stage3d.setRingIn(idx)
    }
    if (idx !== undefined) {
      this.stage3d.triggerJumpRing(idx)
      const px = this.stage3d.playerX[idx] ?? 0
      const hex = new THREE.Color(this.ctx.player(input.playerId)?.hex ?? '#facc15').getHex()
      this.particles.spawnSparks(px, 0.25, 0, hex, 6)
    }
    this.ctx.audio.beep(540, 0.06, 'sine', 0.065)

    // 命中有效視窗當下立刻回饋過關＋加分，不用等 GRACE 才更新！
    if (res.clearedBeat !== null) {
      if (idx !== undefined) {
        const px = this.stage3d.playerX[idx] ?? 0
        this.particles.spawnSparks(px, 2.55, 0, 0xfacc15, 8)
      }
      this.ctx.audio.score()
      this.ctx.sendToPlayers(
        {
          prompt: `✨ 跳過 ${res.cleared} 下！繼續挑戰！`,
          locked: false,
          score: `跳過 ${res.cleared} 下`,
          feedback: { text: `跳過 +1`, color: '#86efac', kind: 'perfect', lane: 0, seq: ++this.feedbackSeq },
        },
        [input.playerId],
      )
    }
  }

  update(dt: number, now: number) {
    this.now = now
    this.zeroMs = this.ctx.now() - now * 1000
    // 首幀、恢復或主機時鐘校正後重新對齊，避免每幀傳送整份譜面。
    if (this.podiumStartAt === null && Math.abs(this.zeroMs - this.syncedZeroMs) > 30) {
      this.syncedZeroMs = this.zeroMs
      this.ctx.sendToPlayers({ rhythmClock: this.clockSample() })
    }
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.podiumStartAt !== null) {
      // 3D 頒獎台演出階段（持續 3.0 秒）
      const elapsed = now - this.podiumStartAt
      this.stage3d.updateAmbient(safeDt, now)
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
      this.engine.render()
      this.renderHud()
      return
    }

    const overBefore = this.logic.isOver(now)
    if (this.started && !overBefore) {
      // 節拍音效與最低點掃地煙塵火花
      const { index, phase } = this.logic.ropePhase(now)
      if (index > this.lastBeatIdx) {
        this.lastBeatIdx = index
        this.ctx.audio.beep(260, 0.075, 'triangle', 0.11)
        // 長繩掃過地面激起煙塵與白金火花
        const sparkCount = Math.min(5, Math.max(3, Math.ceil(this.stage3d.halfSpan / 2.2)))
        for (let k = 0; k < sparkCount; k++) {
          const u = sparkCount === 1 ? 0.5 : k / (sparkCount - 1)
          const sx = THREE.MathUtils.lerp(-this.stage3d.halfSpan * 0.72, this.stage3d.halfSpan * 0.72, u)
          this.particles.spawnDust(sx, 0.06, 0, 2)
          this.particles.spawnSparks(sx, 0.14, 0, 0xfef08a, 3)
        }
      }
      if (phase >= 0.5 && this.halfCued !== index) {
        this.halfCued = index
        this.ctx.audio.beep(780, 0.045, 'sine', 0.055)
      }
    }

    const before = this.logic.scores()
    const outs = this.logic.update(now)
    for (const [id, j] of this.logic.jumpers) {
      if (j.cleared > before[id]) {
        this.ctx.sendToPlayers({ score: `跳過 ${j.cleared} 下`, prompt: `✨ 跳過 ${j.cleared} 下！繼續挑戰！` }, [id])
      }
    }
    for (const id of this.pendingOut) {
      if (!this.logic.isFinal(id, now)) continue
      this.pendingOut.delete(id)
      this.ctx.sendToPlayers({ locked: true }, [id])
    }
    outs.forEach((id) => {
      this.trippedAt.set(id, now)
      this.pendingOut.add(id)
      const j = this.logic.jumpers.get(id)!
      const idx = this.playerIndex.get(id)
      if (idx !== undefined) {
        this.stage3d.setRingOut(idx)
        const px = this.stage3d.playerX[idx] ?? 0
        this.particles.spawnDust(px, 0.25, 0, 6)
        this.particles.spawnSparks(px, 0.9, 0, 0xff3b5c, 14)
      }
      this.ctx.sendToPlayers(
        {
          prompt: `${j.miss}，已淘汰！共跳過 ${j.cleared} 下`,
          score: `淘汰・${j.cleared} 下`,
          feedback: { text: `${j.miss}！`, color: '#fda4af', kind: 'miss', lane: 0, seq: ++this.feedbackSeq },
        },
        [id],
      )
    })
    if (outs.length) this.ctx.audio.fail()

    // 判斷是否進入 3D 頒獎台
    if (this.started && this.logic.isOver(now)) {
      this.enterPodium(now)
      this.engine.render()
      this.renderHud()
      return
    }

    // 更新 3D 場景、彩虹長繩與動物角色動作
    const { phase, index } = this.logic.ropePhase(now)
    if (this.ctx.stage.closest('[data-media-capture]')) {
      this.engine.canvas.dataset.previewRope = JSON.stringify({ index, phase })
    }
    this.stage3d.updateRope(this.started ? phase : 0.5, this.started)
    this.stage3d.updateAmbient(safeDt, now)
    this.stage3d.updateJumpRings(safeDt)

    this.ctx.players.forEach((p, i) => {
      const ch = this.chars.get(p.id)
      const j = this.logic.jumpers.get(p.id)
      if (!ch || !j) return
      const baseX = this.stage3d.playerX[i] ?? 0

      if (j.outAt !== null) {
        // 被絆倒：向後方翻滾彈開出局並落地
        const tripped = this.trippedAt.get(p.id) ?? now
        const age = Math.max(0, now - tripped)
        const t = Math.min(1, age / 0.55)
        const side = i % 2 === 0 ? -1 : 1
        ch.root.position.set(baseX + side * t * 0.45, Math.sin(t * Math.PI) * 1.15, -t * 2.35)
        ch.root.rotation.set(-t * 1.25, 0, side * t * 0.42)
        ch.setAnimation(age < 0.32 ? 'hit' : 'fall', 1.1)
      } else {
        const air = now - j.lastJump
        ch.root.rotation.set(0, 0, 0)
        if (this.logic.isAirborne(p.id, now)) {
          const lift = Math.sin((air / AIR) * Math.PI) * 2.05
          ch.root.position.set(baseX, lift, 0)
          ch.setAnimation('jump', 1.35)
        } else {
          ch.root.position.set(baseX, 0, 0)
          ch.setAnimation('idle', 1.1)
        }
      }
      ch.update(safeDt)
    })

    if (this.started) {
      this.updatePlayCamera(safeDt)
    }
    this.particles.update(safeDt)
    this.engine.render()
    this.renderHud()
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    const survivors = this.logic.alive()
    if (survivors.length) this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true }, survivors)

    // 復原所有角色翻滾旋轉，讓大家精神抖擻站上頒獎台
    this.chars.forEach((ch) => {
      ch.root.rotation.set(0, 0, 0)
    })

    this.podiumRanks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
    this.podium.placeCharacters(this.podiumRanks, this.chars, this.particles)
  }

  private updateIntroCamera(dt: number) {
    const span = this.stage3d.halfSpan
    const p = Math.min(1, this.preTime / 2.4)
    const ease = 1 - Math.pow(1 - p, 3)
    const startPos = new THREE.Vector3(-span * 0.42, 7.6 + span * 0.28, 14.5 + span * 1.15)
    const playPos = this.desiredPlayCameraPos()
    const startLook = new THREE.Vector3(0, 1.85, 0)
    const playLook = new THREE.Vector3(0, 1.65, 0)

    this.camPos.lerpVectors(startPos, playPos, ease)
    this.camLook.lerpVectors(startLook, playLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private desiredPlayCameraPos() {
    const span = this.stage3d.halfSpan
    // 依選手人數動態縮放，保證左右機械臂柱與全體動物滿版清晰
    const distZ = 10.6 + span * 1.38
    const heightY = 4.5 + span * 0.24
    return new THREE.Vector3(0, heightY, distZ)
  }

  private updatePlayCamera(dt: number) {
    const desiredPos = this.desiredPlayCameraPos()
    const desiredLook = new THREE.Vector3(0, 1.65, 0)
    const k = Math.min(1, dt * 5.5)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private buildLiveRanks(): three.RankItem[] {
    const scores = this.logic.scores()
    const stats: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      const j = this.logic.jumpers.get(p.id)
      const cleared = j?.cleared ?? 0
      stats[p.id] = j?.outAt !== null ? `😵 ${cleared} 下` : `${cleared} 下`
    })
    return three.rankByScores(this.ctx.players, scores, stats)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '跳繩大賽頒獎典禮', this.ctx.players, this.podiumRanks, width, height)
      return
    }

    // 1. 頂部標準倒數條
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 2. 中央上方狀態膠囊（y >= 86 避免與主持人工具列重疊）
    const alive = this.logic.alive().length
    const { interval, index } = this.logic.ropePhase(this.now)
    const speedMult = START_INTERVAL / Math.max(0.4, interval)
    draw.roundRect(g, 610, 92, 700, 66, 33, 'rgba(15, 23, 42, 0.78)', '#fde047', 3.5)
    draw.text(
      g,
      `🪢 已甩 ${index} 圈 ・ 存活 ${alive} 人 ・ 節奏 ${speedMult.toFixed(1)}x`,
      960,
      126,
      30,
      '#ffffff',
    )

    // 3. 起跳瞬間醒目提示（不遮住中央 3D 動物）
    const cue = this.started && !this.logic.isOver(this.now) ? this.logic.jumpCue(this.now) : 'wait'
    this.hud.canvas.dataset.jumpCue = cue
    if (cue !== 'wait') {
      const jump = cue === 'jump'
      draw.roundRect(g, 835, 174, 250, 72, 36, jump ? '#16803d' : '#854d0e', '#fffbeb', 4)
      draw.text(g, jump ? '跳！' : '準備', 960, 211, 48, '#ffffff', 'center', 900)
    }

    // 4. 底部即時排名膠囊條（2～8 人緊湊防重疊）
    three.drawHudRankBar(g, this.ctx.players, this.buildLiveRanks(), width, height)
  }

  pause() {
    this.paused = true
    if (this.started) this.ctx.sendToPlayers({ rhythmClock: this.clockSample() })
    this.ctx.audio.pauseBgm()
  }

  resume() {
    this.paused = false
    if (this.started && this.podiumStartAt === null) {
      this.zeroMs = this.ctx.now() - this.now * 1000
      this.ctx.sendToPlayers({ rhythmClock: this.clockSample() })
      this.ctx.audio.resumeBgm()
    }
  }

  onPlayerDisconnected() {
    // 單鍵遊戲沒有連續狀態；斷線的人不跳就會在下一拍被絆倒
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
  gameId: '026-jump-rope',
  thumbnail: '🪢',
  instructions: [
    '黃點發光或大畫面顯示「跳！」時按一下，每圈只能跳一次，太早跳不能補跳',
    '跳過的人立刻得分並繼續挑戰下一圈，沒跳過的人個別絆倒淘汰',
    '繩子會越甩越快，撐到全員淘汰或時間結束，比誰跳過的次數最多！',
  ],
  controller: { type: 'single-button', label: '跳！' },
  scoring: { unit: '下' },
  create: (ctx) => new JumpRope(ctx),
})
