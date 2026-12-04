import { PhoneVisualSync, type PhoneVisual } from '@/sdk/phone-visual'
import * as THREE from 'three'
import {
  defineGame,
  draw,
  three,
  type Canvas2D,
  type ControllerState,
  type GameContext,
  type MiniGame,
  type PlayerInput,
} from '@/sdk'
import { cellLabel, COLS, N, ROWS, SlideLogic } from './logic'
import { drawBalloonScene } from './picture'
import {
  buildSlideWorkshopDecor,
  renderSlideScreen,
  type MissAnimState,
  type SlideAnimState,
  type SlideWorkshopDecor,
} from './scene3d'

const PIC = 600
const PODIUM_SEC = 3.0

class SlidePuzzle implements MiniGame {
  private phoneVisual?: PhoneVisualSync
  private phoneSamples: number[]=[]
  private syncPhoneVisual(targets?: string[]) {
    if (!this.started || this.podiumStartAt !== null) return
    ;(this.phoneVisual ??= new PhoneVisualSync(this.ctx)).update(this.now, id => this.buildPhoneVisual(id), targets)
  }
  private buildPhoneVisual(id: string): PhoneVisual | null {
    const s=this.logic.solvers.get(id);if(!s)return null
return {kind:'grid',title:'參考原圖，移動空格旁的拼圖',rows:ROWS,cols:COLS,art:{kind:'slide',samples:this.phoneSamples},cells:s.board.map(n=>n===0?{text:'空',color:'#172033'}:{piece:n-1,text:String(n)})}
  }
  private logic!: SlideLogic
  private engine!: three.PartyThreeEngine
  private stage!: three.ShowStageRefs
  private decor!: SlideWorkshopDecor
  private particles!: three.ParticleSystem
  private podium!: three.PodiumRig
  private hud!: Canvas2D
  private pic!: HTMLCanvasElement

  private now = 0
  private started = false
  private ended = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0

  private podiumStartAt: number | null = null
  private firstBannerAt: number | null = null
  private firstBannerName = ''

  private slide = new Map<string, SlideAnimState>()
  private miss = new Map<string, MissAnimState>()
  private swingUntil = new Map<string, number>()
  private deskFlashUntil = new Map<string, number>()
  private deskMissUntil = new Map<string, number>()

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  // 手機狀態節流：同一人 ≥300ms 送一次；太快的先存起來，在 update 補送最新的
  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new SlideLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.random,
      this.ctx.duration,
    )

    // 1. 離屏繪製本回合熱氣球目標圖
    this.pic = document.createElement('canvas')
    this.pic.width = PIC
    this.pic.height = PIC
    const picCtx = this.pic.getContext('2d')
    if (picCtx) {
      drawBalloonScene(picCtx, PIC, () => { const value=this.ctx.random(); this.phoneSamples.push(value); return value })
    }

    // 2. 建立 Three.js Low Poly 3D 綜藝積木工坊引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x1e1b4b,
      skyBottom: 0x4f46e5,
      fogColor: 0x261f5e,
      fogNear: 48,
      fogFar: 140,
      fov: 44,
    })

    // 3. 建立 3D 綜藝大螢幕舞台 + 前排 1～8 隻動物選手與發光操作台
    this.stage = three.buildShowStage(this.ctx.players, {
      floorColor: 0x2b2166,
      wallColor: 0x1b1447,
      screenW: 14.8,
      screenH: 8.325,
    })
    this.engine.scene.add(this.stage.root)

    // 舞台暖色主補光（凸顯前排動物與積木塔立體層次）
    const spotWarm = new THREE.PointLight(0xfef08a, 1.35, 28)
    spotWarm.position.set(0, 9.5, 6.2)
    this.stage.root.add(spotWarm)

    // 4. 滑塊積木工坊專屬 3D 裝飾（積木塔、旋轉編號方塊、氣球柱、迷你滑塊盤）
    this.decor = buildSlideWorkshopDecor()
    this.engine.scene.add(this.decor.group)

    // 5. 3D 粒子系統（星光火花、慶祝彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 6. 賽後 3D 頒獎台（置於獨立區域，賽後切換鏡頭）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
    this.engine.scene.add(this.podium.group)

    // 7. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始大螢幕畫面與開場鏡頭起點
    this.updateScreen()
    const targetZ = this.stageCameraZ()
    this.camPos.set(3.2, 6.4, targetZ + 3.8)
    this.camLook.set(0, 4.4, -3.2)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 倒數預覽期間維持 3D 動畫與進場運鏡
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.stage.updateAmbient(dt, this.preTime)
      this.decor.update(dt, this.preTime)
      this.stage.chars.forEach((ch) => ch.update(dt))
      this.updateIntroCamera(dt)
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    this.started = true
    this.ctx.sendToPlayers({ prompt: '點貼著空格的方塊，它就會滑過去', locked: false, rows: ROWS, cols: COLS })
    this.ctx.audio.whoosh()
    this.ctx.audio.startBgm(130)
  }

  private stageCameraZ() {
    const n = this.ctx.players.length
    return n <= 4 ? 10.8 : n <= 6 ? 11.7 : 12.6
  }

  /** 同一人 ≥300ms 送一次；太快的先存起來，在 update 補送最新的 */
  private send(id: string, state: ControllerState, force = false) {
    const last = this.lastSent.get(id) ?? -9
    if (!force && this.now - last < 0.3) {
      this.pending.set(id, { ...(this.pending.get(id) ?? {}), ...state })
      return
    }
    this.pending.delete(id)
    this.lastSent.set(id, this.now)
    this.ctx.sendToPlayers(state, [id])
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'tap') return
    if (this.podiumStartAt !== null) return
    const id = input.playerId
    const prevCorrect = this.logic.correct(id)
    const res = this.logic.tap(id, Number(input.inputData?.cell), this.ctx.inputTime(input), this.now)
    if (res.result === 'ignored') return

    const ch = this.stage.chars.get(id)
    const light = this.stage.deskLights.get(id)
    const player = this.ctx.player(id)

    if (res.result === 'invalid') {
      this.ctx.audio.beep(180, 0.08, 'square', 0.1)
      this.miss.set(id, { cell: res.cell, at: this.now })
      this.deskMissUntil.set(id, this.now + 0.35)
      if (light) {
        light.color.setHex(0xfca5a5)
        light.emissive.setHex(0xef4444)
        light.emissiveIntensity = 1.25
      }
      this.send(id, { prompt: `${cellLabel(res.cell)} 沒有貼著空格` })
      return
    }

    this.slide.set(id, { tile: res.tile, from: res.from, to: res.to, at: this.now })
    const s = this.logic.solvers.get(id)!

    if (res.result === 'finish') {
      this.ctx.audio.success()
      this.ctx.audio.score()
      if (res.rank === 1 && this.firstBannerAt === null) {
        this.firstBannerAt = this.now
        this.firstBannerName = player?.name ?? '冠軍'
      }
      this.swingUntil.delete(id)
      this.deskMissUntil.delete(id)
      this.deskFlashUntil.delete(id)
      if (ch) {
        ch.setAnimation('victory', 1.15)
        this.particles.spawnConfetti(ch.root.position.x, 2.8, ch.root.position.z, 55)
        this.particles.spawnSparks(ch.root.position.x, 2.0, ch.root.position.z + 0.6, 0xfacc15, 18)
      }
      if (light) {
        light.color.setHex(0x86efac)
        light.emissive.setHex(0x22c55e)
        light.emissiveIntensity = 1.65
      }
      this.send(id, { prompt: `🎉 完成！第 ${res.rank} 名`, score: `${s.moves} 步`, locked: true }, true)
      return
    }

    const nowCorrect = this.logic.correct(id)
    if (nowCorrect > prevCorrect) {
      this.ctx.audio.score()
    } else {
      this.ctx.audio.beep(440 + res.tile * 30, 0.04, 'triangle', 0.12)
    }

    // 滑動時動物播放 swing 動畫、操作台亮玩家色燈 + 噴發小火花
    this.deskMissUntil.delete(id)
    this.deskFlashUntil.set(id, this.now + 0.4)
    if (ch) {
      ch.setAnimation('swing', 1.35)
      this.swingUntil.set(id, this.now + 0.5)
      const colorHex = player ? new THREE.Color(player.hex).getHex() : 0xfacc15
      this.particles.spawnSparks(
        ch.root.position.x,
        1.35,
        ch.root.position.z + 0.85,
        colorHex,
        nowCorrect > prevCorrect ? 10 : 6,
      )
    }
    if (light && player) {
      light.color.setHex(0xffffff)
      light.emissive.set(player.hex)
      light.emissiveIntensity = 1.35
    }

    this.send(id, {
      prompt: '點貼著空格的方塊，它就會滑過去',
      score: `放對 ${nowCorrect} / ${N - 1}・${s.moves} 步`,
    })
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    this.pending.forEach((state, id) => {
      if (now - (this.lastSent.get(id) ?? -9) >= 0.3) this.send(id, state)
    })

    if (this.started && this.podiumStartAt === null && this.logic.isOver(now)) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.stage.updateAmbient(safeDt, now)
      this.decor.update(safeDt, now)
      this.stage.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      if (!this.ended && elapsed >= PODIUM_SEC) {
        this.ended = true
        this.ctx.end()
      }
    } else if (this.started) {
      this.ctx.players.forEach((p) => {
        const ch = this.stage.chars.get(p.id)
        const light = this.stage.deskLights.get(p.id)
        const done = this.logic.rank(p.id) !== null

        if (ch) {
          if (done) {
            ch.setAnimation('victory', 1.15)
          } else {
            const until = this.swingUntil.get(p.id)
            if (until !== undefined && now >= until) {
              this.swingUntil.delete(p.id)
              ch.setAnimation('idle', 1)
            }
          }
          ch.update(safeDt)
        }

        // 操作台燈光自動回復玩家預設色
        if (light && !done) {
          const missUntil = this.deskMissUntil.get(p.id)
          const flashUntil = this.deskFlashUntil.get(p.id)
          if (missUntil !== undefined && now >= missUntil) {
            this.deskMissUntil.delete(p.id)
            light.color.setHex(0xffffff)
            light.emissive.set(p.hex)
            light.emissiveIntensity = 0.45
          } else if (flashUntil !== undefined && now >= flashUntil) {
            this.deskFlashUntil.delete(p.id)
            light.color.setHex(0xffffff)
            light.emissive.set(p.hex)
            light.emissiveIntensity = 0.45
          }
        }
      })

      this.stage.updateAmbient(safeDt, now)
      this.decor.update(safeDt, now)
      this.particles.update(safeDt)
      this.updateStageCamera(safeDt, now)
      this.updateScreen()
    } else {
      this.stage.updateAmbient(0, 0)
      this.decor.update(0, 0)
      this.stage.chars.forEach((ch) => ch.update(0))
      this.updateScreen()
    }

    this.engine.render()
    this.renderHud()
    this.syncPhoneVisual()
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 結束！看大螢幕頒獎典禮', locked: true })

    const ranks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
    this.podium.placeCharacters(ranks, this.stage.chars, this.particles)
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.4)
    const ease = 1 - Math.pow(1 - p, 3)
    const targetZ = this.stageCameraZ()
    const startPos = new THREE.Vector3(3.2, 6.4, targetZ + 3.8)
    const readyPos = new THREE.Vector3(0, 4.85, targetZ)
    this.camPos.lerpVectors(startPos, readyPos, ease)
    this.camLook.set(0, 4.4, -3.2)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.2))
    this.engine.camera.lookAt(this.camLook)
  }

  private updateStageCamera(dt: number, now: number) {
    const targetZ = this.stageCameraZ()
    const desiredPos = new THREE.Vector3(
      Math.sin(now * 0.45) * 0.22,
      4.85 + Math.sin(now * 0.6) * 0.08,
      targetZ,
    )
    const desiredLook = new THREE.Vector3(0, 4.4, -3.2)
    const k = Math.min(1, dt * 5)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(desiredLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private updateScreen() {
    renderSlideScreen({
      g: this.stage.screenCtx,
      pic: this.pic,
      picSize: PIC,
      players: this.ctx.players,
      logic: this.logic,
      slide: this.slide,
      miss: this.miss,
      now: this.now,
    })
    this.stage.screenTex.needsUpdate = true
  }

  private buildHudRanks(): three.RankItem[] {
    const hudDetails: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      const s = this.logic.solvers.get(p.id)
      const r = this.logic.rank(p.id)
      hudDetails[p.id] =
        r !== null && s?.finishedAt !== null
          ? `🏆${s!.finishedAt!.toFixed(1)}s`
          : `${this.logic.correct(p.id)}/${N - 1}・${s?.moves ?? 0}步`
    })
    return three.rankByScores(this.ctx.players, this.logic.scores(), hudDetails)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.podiumStartAt === null) {
      draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)

      // 首位完成慶祝橫幅
      if (this.firstBannerAt !== null) {
        const age = this.now - this.firstBannerAt
        if (age < 2.2) {
          const alpha = age > 1.7 ? Math.max(0, (2.2 - age) / 0.5) : 1
          g.save()
          g.globalAlpha = alpha
          draw.roundRect(g, 610, 92, 700, 70, 35, 'rgba(15,23,42,0.85)', '#facc15', 4.5)
          draw.text(g, `🧊 ${this.firstBannerName} 搶先拼完！`, 960, 128, 38, '#fde047')
          g.restore()
        }
      }

      three.drawHudRankBar(g, this.ctx.players, this.buildHudRanks(), width, height)
    } else {
      const podiumRanks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
      three.drawPodiumHud(g, '滑塊快拼頒獎典禮', this.ctx.players, podiumRanks, width, height)
    }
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
    // 點選類遊戲沒有連續狀態；離線的人不擋「全員完成」提前結束
    this.logic.connected.delete(playerId)
  }

  onPlayerReconnected(playerId: string) {
    this.logic.connected.add(playerId)
    const done = this.logic.rank(playerId) !== null
    this.send(
      playerId,
      { prompt: done ? '已經完成了，等其他人…' : '點貼著空格的方塊，它就會滑過去', locked: done, rows: ROWS, cols: COLS },
      true,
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
  gameId: '056-slide-puzzle',
  thumbnail: '🧊',
  instructions: [
    '大螢幕上每人一份 3×3 滑塊拼圖，有一格是空的（左側是目標完成圖）',
    '在手機點「貼著空格」的那一格，方塊就滑進空格；不相鄰的點了沒用',
    '把 1～8 排好最快的人獲勝；時間到比放對的塊數，同樣多時步數少的贏',
  ],
  controller: { type: 'touchpad', mode: 'grid', rows: ROWS, cols: COLS },
  scoring: { unit: '分' },
  create: (ctx) => new SlidePuzzle(ctx),
})
