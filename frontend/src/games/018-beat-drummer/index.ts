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
  BEAT_MS,
  BeatDrummerLogic,
  BPM,
  generateChart,
  chartForTrack,
  generateMusic,
  JUDGMENT_LABEL,
  LEAD_MS,
  type Judgment,
  type Tone,
} from './logic'
import { buildFestivalStage, type FestivalStageRefs } from './scene3d'

const PODIUM_SEC = 5.5
// 真實跨裝置手機連線的派對判定視窗（保留 logic.ts 預設 60/120/200 供單元測試）
const PARTY_WINDOW = { perfect: 95, great: 190, good: 320 } as const
const SCREEN_W = 1280
const SCREEN_H = 720
const JUDGE_X = 335
const PX_PER_MS = 0.62
const LANE_COLOR = ['#ff4d6d', '#3a86ff']
const LANE_NAME = ['咚', '噠']
const J_COLOR: Record<Judgment | 'break', string> = {
  perfect: '#ffd23f',
  great: '#3ddc84',
  good: '#4cc9f0',
  miss: '#ff6b6b',
  break: '#cbd5e1',
}

class BeatDrummer implements MiniGame {
  private logic!: BeatDrummerLogic
  private tones: Tone[] = []

  private engine!: three.PartyThreeEngine
  private stage!: FestivalStageRefs
  private particles!: three.ParticleSystem
  private podium!: three.PodiumRig
  private hud!: Canvas2D

  private now = 0
  private startMs = 0
  private started = false
  private preTime = 0
  private preLastMs = 0
  private destroyed = false

  private podiumStartAt: number | null = null
  private podiumRanks: three.RankItem[] = []
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  private hitFx = new Map<string, { lane: number; at: number }>()
  private animHoldUntil = new Map<string, number>()
  private feedbackSeq = 0

  constructor(private ctx: GameContext) {}

  initialize() {
    const music = this.ctx.music
    const chart = music
      ? chartForTrack(this.ctx.random, music.beats, Math.min(this.ctx.duration, music.track.duration))
      : generateChart(this.ctx.random)
    this.tones = generateMusic(chart, this.ctx.random)
    if(this.ctx.music)this.tones=[]
    this.logic = new BeatDrummerLogic(
      this.ctx.players.map((p) => p.id),
      chart,
      this.ctx.options?.comboAt,
      PARTY_WINDOW,
    )

    // 1. 建立 Three.js 霓虹搖滾夜空引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x0b0520,
      skyBottom: 0x2e1065,
      fogColor: 0x1b0b3e,
      fogNear: 55,
      fogFar: 175,
      fov: 43,
    })

    // 2. 建立 3D 霓虹音樂節舞台、巨型 LED 節拍大螢幕與動物鼓手群
    this.stage = buildFestivalStage(this.ctx.players)
    this.engine.scene.add(this.stage.root)

    // 3. 3D 粒子系統（Perfect 金黃星光、敲擊火花、頒獎彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 共用 3D 頒獎台（置於偏遠區域，賽後切換運鏡至此）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
    this.engine.scene.add(this.podium.group)

    // 5. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始預覽鏡頭位置
    this.camPos.set(4.5, 9.2, 21.0)
    this.camLook.set(0, 5.1, -2.0)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    this.renderScreen(0, 0)
    this.engine.render()
    this.renderHud()

    // 賽前預覽運鏡與舞台呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      const idlePulse = 0.25 + 0.25 * Math.sin(this.preTime * 4.2)
      this.stage.update(dt, this.preTime, idlePulse)
      this.stage.chars.forEach((ch) => ch.update(dt))
      this.updateIntroCamera(dt)
      this.renderScreen(0, idlePulse)
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    this.startMs = this.ctx.now() - this.ctx.gameTime() * 1000
    this.ctx.audio.setRhythmTrack?.(this.tones)
    this.started = true
    this.ctx.sendToPlayers({
      prompt: '🔴 左邊＝大鼓「咚」　🔵 右邊＝小鼓「噠」',
      locked: false,
      score: '0 分',
      phoneVisual: {
        kind: 'rhythm',
        title: '節拍同步軌道（看手機也能直接打！）',
        originMs: this.startMs,
        lanes: 2,
        laneLabels: [
          { label: '咚', color: '#ff4d6d' },
          { label: '噠', color: '#3a86ff' },
        ],
        lookaheadMs: 1700,
        notes: this.logic.chart.map((n) => ({ t: n.t, lane: n.lane })),
      },
    })
  }

  /** 曲目時間（ms，伺服器時鐘） */
  private songMs() {
    return this.started ? this.ctx.gameTime() * 1000 : 0
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'beat' || !this.started || this.podiumStartAt !== null) return
    const lane = Number(input.inputData?.lane)
    const song = this.songMs()
    const rawAt = this.ctx.inputTime(input) - this.startMs
    const at = Number.isFinite(rawAt) && Math.abs(rawAt - song) <= 1500 ? Math.max(0, rawAt) : song
    const r = this.logic.hit(input.playerId, lane, at)

    const ch = this.stage.chars.get(input.playerId)
    const kit = this.stage.drums.get(input.playerId)

    if (r.kind === 'judged') {
      this.hitFx.set(input.playerId, { lane: r.lane, at: this.songMs() })
      this.stage.triggerDrumHit(input.playerId, r.lane, r.judgment)
      if (r.lane === 0) {
        this.ctx.audio.beep(r.judgment === 'perfect' ? 115 : 102, 0.09, 'sine', r.judgment === 'perfect' ? 0.14 : 0.1)
        this.ctx.audio.beep(260, 0.025, 'triangle', 0.045)
      } else {
        this.ctx.audio.beep(r.judgment === 'perfect' ? 392 : 330, 0.055, 'triangle', r.judgment === 'perfect' ? 0.1 : 0.075)
        this.ctx.audio.beep(1180, 0.025, 'sine', 0.04)
      }

      if (ch && kit) {
        const px = kit.group.position.x
        const pz = kit.group.position.z
        if (r.judgment === 'perfect') {
          ch.setAnimation('jump', 1.35)
          this.animHoldUntil.set(input.playerId, this.now + 0.42)
          this.particles.spawnSparks(px, 1.7, pz, 0xffd23f, 12)
        } else {
          ch.setAnimation(r.lane === 0 ? 'attack' : 'swing', 1.7)
          this.animHoldUntil.set(input.playerId, this.now + 0.28)
          const col = r.lane === 0 ? 0xff4d6d : 0x3a86ff
          this.particles.spawnSparks(px, 1.15, pz, col, 5)
        }
      }
    } else if (r.kind === 'empty') {
      this.ctx.audio.beep(150, 0.05, 'triangle', 0.04)
      this.stage.triggerDrumHit(input.playerId, Number.isInteger(lane) ? lane : 0, 'break')
      if (ch) {
        ch.setAnimation('hit', 1.3)
        this.animHoldUntil.set(input.playerId, this.now + 0.34)
      }
    }

    if (r.kind !== 'ignored') {
      const grade = r.kind === 'judged' ? r.judgment : 'miss'
      const styles = { perfect: ['完美！', '#fef08a'], great: ['很棒！', '#86efac'], good: ['有打到', '#7dd3fc'], miss: ['未命中', '#fda4af'] }
      const [text, color] = styles[grade]
      const p = this.logic.players.get(input.playerId)!
      this.ctx.sendToPlayers({ score: `${p.score} 分・連擊 ${p.combo}`,
        feedback: { text, color, kind: grade, lane, seq: ++this.feedbackSeq } }, [input.playerId])
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))
    const song = this.songMs()

    const beatPhase = (((song - LEAD_MS) % BEAT_MS) + BEAT_MS) % BEAT_MS
    const pulse = this.ctx.music ? this.ctx.music.pulse(song/1000,.21) : song > 0 ? Math.max(0, 1 - beatPhase / 210) : 0

    // 判斷是否進入 3.0 秒 3D 頒獎台階段
    if (this.started && this.podiumStartAt === null && this.logic.isOver(song, now, this.ctx.duration)) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.stage.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      const missedIds = this.logic.sweep(song, 180 / (this.ctx.timeScale ?? 1))
      for (const id of missedIds) {
        this.stage.triggerDrumHit(id, 0, 'miss')
        const ch = this.stage.chars.get(id)
        if (ch) {
          ch.setAnimation('hit', 1.2)
          this.animHoldUntil.set(id, now + 0.32)
        }
        const p = this.logic.players.get(id)
        if (p) {
          this.ctx.sendToPlayers(
            {
              score: `${p.score} 分・連擊 ${p.combo}`,
              feedback: { text: 'MISS', color: '#fda4af', kind: 'miss', seq: ++this.feedbackSeq },
            },
            [id],
          )
        }
      }

      // 角色動作回復為節奏律動 idle
      this.stage.chars.forEach((ch, id) => {
        const holdUntil = this.animHoldUntil.get(id) ?? 0
        if (now >= holdUntil && ch.currentAnim !== 'idle') {
          ch.setAnimation('idle', 1.2)
        }
        ch.update(safeDt)
      })

      this.stage.update(safeDt, now, pulse)
      this.particles.update(safeDt)
      this.updateStageCamera(safeDt, now, pulse)
      this.renderScreen(song, pulse)
    } else {
      this.stage.update(0, 0, 0)
      this.stage.chars.forEach((ch) => ch.update(0))
      this.renderScreen(0, 0)
    }

    this.engine.render()
    this.renderHud()
  }

  private enterPodium(now: number) {
    this.ctx.audio.setRhythmTrack?.([])
    this.podiumStartAt = now
    this.ctx.music?.stop()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 演奏結束！頒獎典禮！', locked: true })

    this.podiumRanks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
    this.podium.placeCharacters(this.podiumRanks, this.stage.chars, this.particles)
  }

  private mainCameraTarget() {
    const extra = Math.max(0, this.ctx.players.length - 4) * 0.42
    return {
      pos: new THREE.Vector3(0, 5.35 + extra * 0.15, 15.6 + extra),
      look: new THREE.Vector3(0, 4.85, -1.8),
    }
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.6)
    const ease = 1 - Math.pow(1 - p, 3)
    const target = this.mainCameraTarget()
    const startPos = new THREE.Vector3(4.5, 9.2, 21.0)
    const startLook = new THREE.Vector3(0, 5.1, -2.0)
    this.camPos.lerpVectors(startPos, target.pos, ease)
    this.camLook.lerpVectors(startLook, target.look, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 7 + 0.18))
    this.engine.camera.lookAt(this.camLook)
  }

  private updateStageCamera(dt: number, now: number, pulse: number) {
    const target = this.mainCameraTarget()
    // 極輕微節奏呼吸感，確保 LED 大螢幕節拍軌道 100% 穩定好讀
    const desiredPos = new THREE.Vector3(
      target.pos.x + Math.sin(now * 0.65) * 0.18,
      target.pos.y + pulse * 0.08,
      target.pos.z - pulse * 0.12,
    )
    const k = Math.min(1, dt * 6)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(target.look, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  /** 在巨型 3D LED 大螢幕（1280×720）繪製高對比零延遲節拍軌道 */
  private renderScreen(song: number, pulse: number) {
    const g = this.stage.screenCtx
    if (!g) return

    // 深紫霓虹漸層背景
    const bg = g.createLinearGradient(0, 0, 0, SCREEN_H)
    bg.addColorStop(0, '#14082e')
    bg.addColorStop(1, '#26114d')
    g.fillStyle = bg
    g.fillRect(0, 0, SCREEN_W, SCREEN_H)

    // 頂部標題列（大螢幕內部）
    g.fillStyle = 'rgba(15, 23, 42, 0.72)'
    g.fillRect(0, 0, SCREEN_W, 64)
    g.fillStyle = `rgba(255, 210, 63, ${0.45 + pulse * 0.55})`
    g.fillRect(0, 62, SCREEN_W, 3)

    draw.text(g, `🥁 節拍鼓手・BPM ${Math.round(this.ctx.music?.bpm??BPM)}`, 28, 34, 30, '#ffffff', 'left')
    draw.roundRect(g, 920, 14, 156, 36, 18, 'rgba(255,77,109,0.28)', '#ff4d6d', 2.5)
    draw.text(g, '🔴 大鼓 咚', 998, 33, 22, '#ffffff')
    draw.roundRect(g, 1094, 14, 156, 36, 18, 'rgba(58,134,255,0.28)', '#3a86ff', 2.5)
    draw.text(g, '🔵 小鼓 噠', 1172, 33, 22, '#ffffff')

    // 1～8 人節拍軌道
    const topPad = 72
    const bottomPad = SCREEN_H - 10
    const lanes = draw.lanes(this.ctx.players.length, topPad, bottomPad)

    this.ctx.players.forEach((pl, i) => {
      const L = lanes[i]
      const st = this.logic.players.get(pl.id)!
      draw.roundRect(g, 12, L.top + 3, SCREEN_W - 24, L.h - 6, 14, 'rgba(15, 8, 36, 0.78)', pl.hex, 3)

      const subH = (L.h - 12) / 2
      // 兩條小軌：上 = 小鼓（藍）、下 = 大鼓（紅）
      for (let lane = 0; lane < 2; lane++) {
        const y = this.subY(L.top, subH, lane)
        g.fillStyle = lane === 0 ? 'rgba(255,77,109,0.16)' : 'rgba(58,134,255,0.16)'
        g.fillRect(JUDGE_X - 30, y - subH / 2 + 2, SCREEN_W - JUDGE_X + 12, subH - 4)
      }

      // 判定線（隨拍點脈動）
      g.fillStyle = `rgba(255,255,255,${0.55 + pulse * 0.45})`
      g.fillRect(JUDGE_X - 3, L.top + 6, 6, L.h - 12)
      for (let lane = 0; lane < 2; lane++) {
        const y = this.subY(L.top, subH, lane)
        g.beginPath()
        g.arc(JUDGE_X, y, subH * 0.41, 0, Math.PI * 2)
        g.strokeStyle = LANE_COLOR[lane]
        g.lineWidth = 3.5
        g.stroke()
      }

      // 打擊光圈
      const fx = this.hitFx.get(pl.id)
      if (fx && song - fx.at < 180) {
        const k = (song - fx.at) / 180
        g.beginPath()
        g.arc(JUDGE_X, this.subY(L.top, subH, fx.lane), subH * (0.45 + k * 0.42), 0, Math.PI * 2)
        g.fillStyle = `rgba(255,255,255,${0.65 * (1 - k)})`
        g.fill()
      }

      // 滾動音符
      for (const n of this.logic.chart) {
        const x = JUDGE_X + (n.t - song) * PX_PER_MS
        if (x > SCREEN_W + 40) break
        if (x < JUDGE_X - 180) continue
        const j = st.judged.get(n.id)
        if (j && j !== 'miss') continue
        const y = this.subY(L.top, subH, n.lane)
        const r = Math.max(10, subH * (n.lane === 0 ? 0.4 : 0.35))
        g.globalAlpha = j === 'miss' ? 0.28 : 1
        g.beginPath()
        g.arc(x, y, r, 0, Math.PI * 2)
        g.fillStyle = LANE_COLOR[n.lane]
        g.fill()
        g.lineWidth = 2.8
        g.strokeStyle = '#ffffff'
        g.stroke()
        draw.text(g, LANE_NAME[n.lane], x, y + 1, Math.max(12, r * 1.1), '#ffffff')
        g.globalAlpha = 1
      }

      // 左側玩家資訊面板
      g.fillStyle = 'rgba(15, 8, 36, 0.92)'
      g.fillRect(16, L.top + 6, JUDGE_X - 54, L.h - 12)
      const fs = Math.min(26, Math.max(15, L.h * 0.28))
      const ar = Math.min(26, Math.max(14, L.h * 0.3))
      draw.avatar(g, pl, 24 + ar, L.y, ar)
      draw.text(g, pl.name, 62 + ar, L.y - fs * 0.56, fs, '#ffffff', 'left', 800, JUDGE_X - 108 - ar)
      draw.text(g, `${st.score}`, 62 + ar, L.y + fs * 0.58, fs, '#ffd23f', 'left')
      if (st.combo >= 2) {
        draw.text(
          g,
          `${st.combo} 連擊`,
          JUDGE_X - 46,
          L.y + fs * 0.58,
          fs * 0.78,
          st.combo >= 10 ? '#ff9de2' : '#ffffff',
          'right',
        )
      }

      // 即時判定回饋文字
      if (st.last && song - st.last.at < 650) {
        const a = 1 - (song - st.last.at) / 650
        g.globalAlpha = a
        const label = st.last.judgment === 'break' ? '連擊中斷' : JUDGMENT_LABEL[st.last.judgment]
        draw.text(g, label, JUDGE_X + 108, L.top + 8 + fs * 0.62, fs, J_COLOR[st.last.judgment])
        g.globalAlpha = 1
      }
    })

    // 預備倒數與演奏結束提示
    if (song < LEAD_MS && this.started) {
      const activeBeatMs = this.ctx.music ? 60000 / this.ctx.music.bpm : BEAT_MS
      draw.roundRect(g, SCREEN_W / 2 - 90, SCREEN_H / 2 - 90, 180, 180, 90, 'rgba(15,23,42,0.82)', '#ffd23f', 6)
      draw.text(g, `${Math.ceil((LEAD_MS - song) / activeBeatMs)}`, SCREEN_W / 2, SCREEN_H / 2 + 4, 112, '#ffd23f')
    }
    if (this.started && song > this.logic.lastNoteMs + 300) {
      draw.roundRect(g, SCREEN_W / 2 - 260, SCREEN_H / 2 - 64, 520, 128, 32, 'rgba(15,23,42,0.88)', '#ffd23f', 5)
      draw.text(g, '🎉 演奏結束！', SCREEN_W / 2, SCREEN_H / 2 + 2, 68, '#ffffff')
    }

    this.stage.screenTex.needsUpdate = true
  }

  private subY(top: number, subH: number, lane: number) {
    // 小鼓在上、大鼓在下
    return top + 6 + subH * (lane === 1 ? 0.5 : 1.5)
  }

  /** 透明 2D HUD 疊加層（不擋中央 3D 舞台與頂部主持人工具列） */
  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '節拍鼓手頒獎典禮', this.ctx.players, this.podiumRanks, width, height)
      return
    }

    // 1. 頂部倒數時間條
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 2. 左上節奏資訊膠囊（y = 88 >= 86，絕不與頂部主持人工具列重疊）
    draw.roundRect(g, 36, 88, 330, 56, 28, 'rgba(15, 23, 42, 0.76)', '#ff4d6d', 3)
    draw.text(g, `🥁 節拍鼓手・BPM ${Math.round(this.ctx.music?.bpm??BPM)}`, 201, 117, 25, '#ffffff')

    // 3. 底部即時排名膠囊條（2～8 人緊湊防重疊）
    const ranks = three.rankByScores(this.ctx.players, this.logic.scores(), this.compactStats())
    three.drawHudRankBar(g, this.ctx.players, ranks, width, height)
  }

  private compactStats(): Record<string, string> {
    const out: Record<string, string> = {}
    this.logic.players.forEach((p, id) => {
      out[id] = p.combo >= 3 ? `${p.score}分 🔥${p.combo}` : `${p.score} 分`
    })
    return out
  }

  pause() {}

  resume() {}

  onPlayerDisconnected() {
    // 節奏遊戲沒有連續輸入；斷線的人之後的音符自然記為 Miss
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
  gameId: '018-beat-drummer',
  thumbnail: '🥁',
  instructions: ({ comboAt }) => [
    '手機左鍵＝大鼓「咚」（紅），右鍵＝小鼓「噠」（藍）',
    '鼓點移到左邊的判定圈時敲下去，越準分數越高',
    comboAt ? `Perfect 300、Great 200、Good 100；連擊第 ${comboAt + 1} 拍起多 10%` : 'Perfect 300、Great 200、Good 100；連擊有加分',
    '亂敲不扣分，但會中斷連擊',
  ],
  controller: { type: 'rhythm', lanes: 2, buttons: [{ id: '0', label: '咚' }, { id: '1', label: '噠' }] },
  scoring: { unit: '分' },
  create: (ctx) => new BeatDrummer(ctx),
})
