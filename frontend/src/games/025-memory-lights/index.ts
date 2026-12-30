import { realSeconds } from '@/sdk/time-scale'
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
import {
  answerSeconds,
  COLORS,
  LIGHT_GAP,
  LIGHT_ON,
  MemoryLightsLogic,
  showSeconds,
  type Color,
} from './logic'
import { MemoryLightsScene, TOWER_COLORS } from './scene3d'

const INTRO = 0.8
const RESULT = 1.3
const PODIUM_SEC = 5.5

type Phase = 'wait' | 'intro' | 'show' | 'input' | 'result' | 'podium' | 'done'

interface AnimHold {
  anim: three.CharacterAnim
  until: number
  next?: three.CharacterAnim
  nextUntil?: number
}

function isColor(v: string): v is Color {
  return (COLORS as readonly string[]).includes(v)
}

class MemoryLights implements MiniGame {
  private logic!: MemoryLightsLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: MemoryLightsScene
  private particles!: three.ParticleSystem
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0

  private phase: Phase = 'wait'
  private inputAtMs = 0
  private inputStartGameTime = 0
  private inputDuration = 0
  private lit: { color: Color; until: number; index: number } | null = null
  private closeTimer: (() => void) | null = null
  private podiumStartAt: number | null = null

  private animHold = new Map<string, AnimHold>()
  private currentFacing = new Map<string, number>()
  private pressToggle = new Map<string, boolean>()
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private screenDirty = true
  private lastScreenDrawAt = -1

  constructor(private ctx: GameContext) {}

  initialize() {
    const ids = this.ctx.players.map((p) => p.id)
    this.logic = new MemoryLightsLogic(ids, this.ctx.random, this.ctx.options?.sequenceLength)

    // 1. 深紫星夜科幻派對舞台 Three.js 引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x09041f,
      skyBottom: 0x261559,
      fogColor: 0x1b1042,
      fogNear: 48,
      fogFar: 135,
      fov: 45,
    })
    this.engine.sun.intensity = 0.85
    this.engine.sun.color.setHex(0xd8b4fe)

    // 2. 建立 3D 霓虹記憶燈塔綜藝舞台
    this.scene3d = new MemoryLightsScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.scene3d.root)

    // 3. 3D 粒子系統（星光火花、彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    this.ctx.players.forEach((p) => {
      this.currentFacing.set(p.id, 0)
    })

    // 4. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始鏡頭（賽前預覽起點）
    const extraZ = this.playerCamExtraZ()
    this.camPos.set(-9.5, 9.2, 16.5 + extraZ)
    this.camLook.set(0, 3.6, -1.6)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    this.redrawBackScreen()

    // 倒數階段啟動預覽運鏡與角色呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.updatePreviewCamera(dt)
      this.scene3d.update(dt, this.preTime, null, this.logic.status, this.logic.alive)
      this.scene3d.chars.forEach((ch) => ch.update(dt))
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    this.started = true
    // 不啟動 BGM，避免蓋過記憶燈號的四色音階提示音
    this.nextRound()
  }

  private playerCamExtraZ(): number {
    const n = this.ctx.players.length
    return n > 5 ? (n - 5) * 0.75 : 0
  }

  private setPhase(p: Phase) {
    this.phase = p
    this.screenDirty = true
  }

  private nextRound() {
    if (this.phase === 'podium' || this.phase === 'done') return
    const len = this.logic.length + 1
    // 剩下的時間連看完燈號再按都不夠，就直接結束（避免一輪做到一半被截斷）
    const need = INTRO + showSeconds(len) + len * 0.7 + 0.5
    if (this.logic.over || this.ctx.duration - this.ctx.gameTime() < need) {
      this.enterPodium()
      return
    }
    this.logic.startRound()
    this.lit = null
    this.setPhase('intro')
    this.ctx.sendToPlayers({ prompt: `第 ${this.logic.round} 輪：看清楚燈號…`, locked: true }, [...this.logic.alive])

    this.ctx.after(INTRO, () => {
      if (this.destroyed || this.phase !== 'intro') return
      this.setPhase('show')
      this.logic.seq.forEach((color, i) => {
        this.ctx.after(i * (LIGHT_ON + LIGHT_GAP), () => {
          if (this.destroyed || this.phase !== 'show') return
          this.lit = { color, until: this.ctx.gameTime() + LIGHT_ON, index: i }
          this.screenDirty = true
          this.scene3d.triggerLamp(color, this.particles)
          this.ctx.audio.beep(TOWER_COLORS[color].freq, LIGHT_ON * 0.9, 'triangle', 0.13)
        })
      })
      this.ctx.after(showSeconds(this.logic.length), () => {
        if (!this.destroyed && this.phase === 'show') this.openInput()
      })
    })
  }

  private openInput() {
    this.setPhase('input')
    this.lit = null
    this.logic.openInput()
    this.inputAtMs = this.ctx.now()
    this.inputStartGameTime = this.ctx.gameTime()
    this.inputDuration = answerSeconds(this.logic.length)
    this.ctx.audio.tick()
    this.ctx.sendToPlayers({ prompt: `換你！依序按出 ${this.logic.length} 個燈`, locked: false }, [...this.logic.alive])
    this.closeTimer = this.ctx.after(this.inputDuration, () => this.closeRound())
  }

  private closeRound() {
    if (this.phase !== 'input') return
    this.closeTimer?.()
    this.closeTimer = null
    const before = new Set([...this.logic.status].filter(([, s]) => s === 'playing').map(([id]) => id))
    this.logic.closeRound()
    if (before.size) {
      this.ctx.sendToPlayers({ prompt: '時間到！出局，觀看中…', locked: true }, [...before])
      this.ctx.audio.fail()
      before.forEach((id) => this.triggerEliminationFx(id))
    }
    this.setPhase('result')
    this.ctx.after(RESULT, () => {
      if (!this.destroyed && this.phase === 'result') this.nextRound()
    })
  }

  private triggerEliminationFx(id: string) {
    this.scene3d.flashDesk(id, 0xff3b5c)
    const pos = this.scene3d.getPlayerPosition(id)
    if (pos) {
      this.particles.spawnSparks(pos.x, 1.5, pos.z + 0.55, 0xff3b5c, 18)
    }
    this.animHold.set(id, {
      anim: 'hit',
      until: this.now + 0.45,
      next: 'fall',
      nextUntil: this.now + 1.35,
    })
  }

  private enterPodium() {
    if (this.phase === 'podium' || this.phase === 'done') return
    if (this.phase === 'input') {
      this.closeTimer?.()
      this.closeTimer = null
      this.logic.closeRound()
    }
    this.lit = null
    this.podiumStartAt = this.now
    this.setPhase('podium')
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })

    const ranks = this.computeRanks()
    this.scene3d.podium.placeCharacters(ranks, this.scene3d.chars, this.particles)
  }

  private computeRanks() {
    return three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press' || this.phase !== 'input') return
    const id = input.playerId
    const colorStr = String(input.inputData?.id)
    const elapsed = (this.ctx.inputTime(input) - this.inputAtMs) / 1000
    const res = this.logic.press(id, colorStr, elapsed)
    if (res === 'ignored') return

    this.screenDirty = true
    const pos = this.scene3d.getPlayerPosition(id)

    if (res === 'fail') {
      this.ctx.audio.fail()
      this.triggerEliminationFx(id)
      const len = this.logic.bestLength.get(id) ?? 0
      this.ctx.sendToPlayers({ prompt: `按錯了！出局，觀看中…（紀錄 ${len} 個）`, locked: true }, [id])
    } else if (res === 'ok') {
      const colHex = isColor(colorStr) ? TOWER_COLORS[colorStr].num : 0x38bdf8
      const freq = isColor(colorStr) ? TOWER_COLORS[colorStr].freq : 520
      this.ctx.audio.beep(freq, 0.08, 'sine', 0.055)
      this.scene3d.flashDesk(id, colHex)
      if (pos) {
        this.particles.spawnSparks(pos.x, 1.55, pos.z + 0.55, colHex, 10)
      }
      const alt = !this.pressToggle.get(id)
      this.pressToggle.set(id, alt)
      this.animHold.set(id, {
        anim: alt ? 'swing' : 'jump',
        until: this.now + 0.32,
      })
    } else if (res === 'pass') {
      this.ctx.audio.score()
      this.scene3d.flashDesk(id, 0x4ade80)
      if (pos) {
        this.particles.spawnConfetti(pos.x, 2.3, pos.z + 0.3, 32)
        this.particles.spawnSparks(pos.x, 1.7, pos.z + 0.5, 0x4ade80, 14)
      }
      this.animHold.delete(id)
      this.ctx.sendToPlayers(
        { prompt: `過關！${realSeconds(elapsed, this.ctx.timeScale).toFixed(1)} 秒，等其他人…`, locked: true, score: `紀錄 ${this.logic.length} 個` },
        [id],
      )
    }

    if (this.logic.roundSettled()) this.closeRound()
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.started && this.phase !== 'podium' && this.phase !== 'done' && now >= this.ctx.duration) {
      this.enterPodium()
    }

    const activeLitColor = this.lit && now < this.lit.until ? this.lit.color : null
    if (this.ctx.stage.closest('[data-media-capture]')) {
      this.engine.canvas.dataset.previewMemory = JSON.stringify({
        round: this.logic.round, phase: this.phase, index: this.lit?.index, color: activeLitColor,
      })
    }

    if (this.phase === 'podium' && this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.scene3d.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.scene3d.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.setPhase('done')
        this.ctx.end()
      }
    } else if (this.started) {
      this.updateCharacters(safeDt, activeLitColor)
      this.scene3d.update(safeDt, now, activeLitColor, this.logic.status, this.logic.alive)
      this.updateStageCamera(safeDt)
      this.particles.update(safeDt)

      // 輸入階段定時更新後方 LED 作答進度條，其他階段只在變動時重繪
      if (this.screenDirty || (this.phase === 'input' && now - this.lastScreenDrawAt > 0.08)) {
        this.redrawBackScreen()
      }
    } else {
      this.scene3d.update(0, 0, null, this.logic.status, this.logic.alive)
      this.scene3d.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  private updateCharacters(dt: number, activeLitColor: Color | null) {
    const lampPos = activeLitColor ? TOWER_COLORS[activeLitColor].pos : null

    this.ctx.players.forEach((p) => {
      const ch = this.scene3d.chars.get(p.id)
      if (!ch) return
      const st = this.logic.status.get(p.id)
      const isOut = !this.logic.alive.has(p.id) || st === 'out'
      const pos = this.scene3d.getPlayerPosition(p.id)

      // 朝向控制：示範階段存活者轉頭觀看亮起的燈塔，其餘時間面向鏡頭
      let targetFacing = 0
      if (!isOut && (this.phase === 'intro' || this.phase === 'show') && pos) {
        const tx = lampPos ? lampPos[0] : 0
        const tz = lampPos ? lampPos[2] : -1.6
        // 往燈塔方向轉頭（保持微側臉角度，讓大螢幕觀眾同時看清角色表情與轉頭動作）
        const rawAngle = Math.atan2(tx - pos.x, tz - pos.z)
        targetFacing = rawAngle * 0.72
      }
      const curF = this.currentFacing.get(p.id) ?? 0
      const nextF = lerpAngle(curF, targetFacing, Math.min(1, dt * 8))
      this.currentFacing.set(p.id, nextF)
      ch.setFacing(nextF)

      // 動畫狀態機
      const hold = this.animHold.get(p.id)
      if (hold) {
        if (this.now < hold.until) {
          ch.setAnimation(hold.anim, hold.anim === 'hit' ? 1.3 : 1.15)
        } else if (hold.next && hold.nextUntil && this.now < hold.nextUntil) {
          ch.setAnimation(hold.next, 1.0)
        } else {
          this.animHold.delete(p.id)
          ch.setAnimation(isOut ? 'lose' : st === 'passed' ? 'victory' : 'idle', 1)
        }
      } else if (isOut) {
        ch.setAnimation('lose', 1)
      } else if (st === 'passed') {
        ch.setAnimation('victory', 1.1)
      } else {
        ch.setAnimation('idle', 1)
      }

      ch.update(dt)
    })
  }

  private updatePreviewCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.8)
    const ease = 1 - Math.pow(1 - p, 3)
    const extraZ = this.playerCamExtraZ()
    const startPos = new THREE.Vector3(-9.5, 9.2, 16.5 + extraZ)
    const readyPos = new THREE.Vector3(0, 5.4, 14.2 + extraZ)
    const startLook = new THREE.Vector3(0, 4.2, -1.6)
    const readyLook = new THREE.Vector3(0, 3.3, -1.6)

    this.camPos.lerpVectors(startPos, readyPos, ease)
    this.camLook.lerpVectors(startLook, readyLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 7 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updateStageCamera(dt: number) {
    const extraZ = this.playerCamExtraZ()
    const swayX = Math.sin(this.now * 0.45) * 0.65
    const desiredPos = new THREE.Vector3(swayX, 5.45, 14.2 + extraZ)
    const desiredLook = new THREE.Vector3(0, 3.35, -1.6)
    const k = Math.min(1, dt * 4.5)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private redrawBackScreen() {
    this.screenDirty = false
    this.lastScreenDrawAt = this.now
    const inputRemain =
      this.phase === 'input' ? Math.max(0, this.inputDuration - (this.now - this.inputStartGameTime)) : 0
    this.scene3d.renderBackScreen({
      phase: this.phase,
      round: Math.max(1, this.logic.round),
      seqLength: this.logic.length,
      litIndex: this.lit ? this.lit.index : -1,
      aliveCount: this.logic.alive.size,
      totalCount: this.ctx.players.length,
      inputRemain,
      inputTotal: this.inputDuration,
      players: this.ctx.players,
      status: this.logic.status,
      progress: this.logic.progress,
      bestLength: this.logic.bestLength,
    })
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.computeRanks()

    if (this.phase === 'podium' || this.phase === 'done') {
      three.drawPodiumHud(g, '記憶燈號頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 避開背板上方的遊戲提示。
    g.save()
    g.translate(0, 58)
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)
    g.restore()

    // 2. 左上補充狀態膠囊（y = 92 >= 86，避免與主持人工具列重疊）
    const roundNum = Math.max(1, this.logic.round)
    const phaseLabel =
      this.phase === 'intro' || this.phase === 'show'
        ? '👀 記住燈號'
        : this.phase === 'input'
          ? '🎮 換你按！'
          : this.phase === 'result'
            ? '✨ 本輪結算'
            : '🚦 準備開始'
    const phaseColor =
      this.phase === 'input' ? '#4ade80' : this.phase === 'show' || this.phase === 'intro' ? '#38bdf8' : '#facc15'
    draw.roundRect(g, 36, 92, 340, 62, 31, 'rgba(15, 23, 42, 0.82)', phaseColor, 3.5)
    draw.text(g, `第 ${roundNum} 輪・${this.logic.length} 燈  ${phaseLabel}`, 206, 124, 24, '#ffffff')

    // 3. 右上存活人數／作答倒數膠囊（y = 92 >= 86）
    const rightText =
      this.phase === 'input'
        ? `⏱ ${realSeconds(Math.max(0, this.inputDuration - (this.now - this.inputStartGameTime)), this.ctx.timeScale).toFixed(1)}s  存活 ${this.logic.alive.size}/${this.ctx.players.length}`
        : `存活 ${this.logic.alive.size} / ${this.ctx.players.length} 人`
    draw.roundRect(g, width - 356, 92, 320, 62, 31, 'rgba(15, 23, 42, 0.82)', '#c084fc', 3.5)
    draw.text(g, rightText, width - 196, 124, 24, '#fde047')

    // 4. 底部即時排名膠囊條（2～8 人緊湊防重疊）
    three.drawHudRankBar(g, this.ctx.players, ranks, width, height)
  }

  pause() {
    this.ctx.audio.pauseBgm()
  }

  resume() {
    // 記憶燈號不使用 BGM，保持音階提示清晰
  }

  onPlayerDisconnected() {
    // 離散按鍵，沒有連續狀態；斷線的人時間到沒按完就出局
  }

  getResult() {
    if (this.phase !== 'done') return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {
    this.destroyed = true
    this.closeTimer?.()
    this.closeTimer = null
    this.ctx.audio.stopBgm()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI
  if (diff < -Math.PI) diff += Math.PI * 2
  return a + diff * t
}

export default defineGame({
  gameId: '025-memory-lights',
  thumbnail: '🚦',
  instructions: ({ sequenceLength }) => [
    '中央 3D 記憶燈塔的 4 顆燈柱會依序發亮並奏出音階，記住順序！',
    '照順序按燈，' + (sequenceLength ? `從 ${sequenceLength} 個開始，` : '') + '每輪多 1 個',
    '按錯一顆就出局（保留紀錄）；記得越長越高分，同長度按得越快越前面',
  ],
  controller: {
    type: 'multi-button',
    columns: 2,
    buttons: [
      { id: 'r', label: '紅', color: '#ff4d6d' },
      { id: 'g', label: '綠', color: '#2ec27e' },
      { id: 'b', label: '藍', color: '#3a86ff' },
      { id: 'y', label: '黃', color: '#f5b700' },
    ],
  },
  scoring: { unit: '個' },
  create: (ctx) => new MemoryLights(ctx),
})
