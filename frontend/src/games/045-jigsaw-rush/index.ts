import { PhoneVisualSync, type PhoneVisual, type Art } from '@/sdk/phone-visual'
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
import { cellLabel, COLS, JigsawLogic, N, ROWS } from './logic'
import { drawScene, pickStyle } from './picture'
import { buildWorkshopDecor, renderJigsawScreen, type WorkshopDecor } from './scene3d'

const PIC = 600 // 離屏拼圖原圖邊長
const PODIUM_SEC = 3.0

class JigsawRush implements MiniGame {
  private phoneVisual?: PhoneVisualSync
  private phoneArt?: Art
  private syncPhoneVisual(targets?: string[]) {
    if (!this.started || this.podiumStartAt !== null) return
    ;(this.phoneVisual ??= new PhoneVisualSync(this.ctx)).update(this.now, id => this.buildPhoneVisual(id), targets)
  }
  private buildPhoneVisual(id: string): PhoneVisual | null {
    const s=this.logic.solvers.get(id);if(!s||!this.phoneArt)return null
return {kind:'grid',title:'參考原圖，點兩塊交換',rows:ROWS,cols:COLS,art:this.phoneArt,cells:s.board.map((piece,i)=>({piece,selected:s.selected===i}))}
  }
  private logic!: JigsawLogic
  private engine!: three.PartyThreeEngine
  private stage!: three.ShowStageRefs
  private decor!: WorkshopDecor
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

  private flash = new Map<string, { at: number; a: number; b: number }>()
  private swingUntil = new Map<string, number>()
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  // 手機狀態節流：同一人 ≥300ms 一次，太快的先存起來，在 update 補送最新的一筆
  private lastSent = new Map<string, number>()
  private pending = new Map<string, ControllerState>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new JigsawLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.random,
      this.ctx.duration,
    )

    // 1. 離屏繪製本回合隨機原創拼圖原圖
    this.pic = document.createElement('canvas')
    this.pic.width = PIC
    this.pic.height = PIC
    const picCtx = this.pic.getContext('2d')
    if (picCtx) {
      const style = pickStyle(this.ctx.random)
      this.phoneArt = {kind:'jigsaw',style}
      drawScene(picCtx, PIC, style)
    }

    // 2. 建立共用 Three.js 3D 引擎（綜藝工坊派對攝影棚氛圍）
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x312e81,
      skyBottom: 0x6366f1,
      fogColor: 0x312e81,
      fogNear: 48,
      fogFar: 135,
      fov: 44,
    })

    // 3. 建立 3D 綜藝大螢幕舞台 + 1～8 隻動物選手與搶答台
    this.stage = three.buildShowStage(this.ctx.players, {
      floorColor: 0x2e236c,
      wallColor: 0x1e1650,
      screenW: 14.8,
      screenH: 8.325,
    })
    this.engine.scene.add(this.stage.root)

    // 4. 拼圖工坊彩色積木與漂浮 3D 拼圖塊裝飾
    this.decor = buildWorkshopDecor()
    this.engine.scene.add(this.decor.group)

    // 5. 3D 粒子系統（火花、慶祝彩紙）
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
    this.camPos.set(-3.2, 6.4, targetZ + 3.8)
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
    this.ctx.sendToPlayers({ prompt: '點一格、再點另一格，兩塊就會交換', locked: false, rows: ROWS, cols: COLS })
    this.ctx.audio.whoosh()
    this.ctx.audio.startBgm(132)
  }

  private stageCameraZ() {
    const n = this.ctx.players.length
    return n <= 4 ? 10.8 : n <= 6 ? 11.7 : 12.6
  }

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
    const ch = this.stage.chars.get(id)
    const light = this.stage.deskLights.get(id)
    const player = this.ctx.player(id)

    switch (res.result) {
      case 'ignored':
        return
      case 'select':
        this.ctx.audio.beep(660, 0.05, 'triangle', 0.15)
        if (light) light.emissiveIntensity = 1.05
        this.send(id, { prompt: `已選 ${cellLabel(res.cell)}，再點要交換的格子` })
        return
      case 'deselect':
        if (light) light.emissiveIntensity = 0.45
        this.send(id, { prompt: '取消選取' })
        return
      case 'swap': {
        const nowCorrect = this.logic.correct(id)
        if (nowCorrect > prevCorrect) {
          this.ctx.audio.score()
        } else {
          this.ctx.audio.beep(520, 0.06, 'square', 0.12)
        }
        this.flash.set(id, { at: this.now, a: res.a, b: res.b })
        if (ch) {
          ch.setAnimation('swing', 1.35)
          this.swingUntil.set(id, this.now + 0.55)
          const colorHex = player ? new THREE.Color(player.hex).getHex() : 0xfacc15
          this.particles.spawnSparks(ch.root.position.x, 1.35, ch.root.position.z + 0.85, colorHex, nowCorrect > prevCorrect ? 10 : 6)
        }
        if (light) light.emissiveIntensity = 0.55
        this.send(id, { prompt: `交換 ${cellLabel(res.a)} ↔ ${cellLabel(res.b)}`, score: `放對 ${nowCorrect} / ${N}` })
        return
      }
      case 'finish': {
        this.ctx.audio.success()
        this.ctx.audio.score()
        this.flash.set(id, { at: this.now, a: res.a, b: res.b })
        if (res.rank === 1 && this.firstBannerAt === null) {
          this.firstBannerAt = this.now
          this.firstBannerName = player?.name ?? '冠軍'
        }
        if (ch) {
          this.swingUntil.delete(id)
          ch.setAnimation('victory', 1.15)
          this.particles.spawnConfetti(ch.root.position.x, 2.8, ch.root.position.z, 55)
          this.particles.spawnSparks(ch.root.position.x, 2.0, ch.root.position.z + 0.6, 0x4ade80, 16)
        }
        if (light) {
          light.color.setHex(0x4ade80)
          light.emissive.setHex(0x22c55e)
          light.emissiveIntensity = 1.65
        }
        this.send(id, { prompt: `🧩 拼好了！第 ${res.rank} 名`, score: `${this.now.toFixed(1)} 秒`, locked: true }, true)
        return
      }
    }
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
      // 更新選手動作狀態（swing 結束後恢復 idle；已拼完維持 victory）
      this.ctx.players.forEach((p) => {
        const ch = this.stage.chars.get(p.id)
        if (!ch) return
        if (this.logic.rank(p.id) !== null) {
          ch.setAnimation('victory', 1.15)
        } else {
          const until = this.swingUntil.get(p.id)
          if (until !== undefined && now >= until) {
            this.swingUntil.delete(p.id)
            ch.setAnimation('idle', 1)
          }
        }
        ch.update(safeDt)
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
    const startPos = new THREE.Vector3(-3.2, 6.4, targetZ + 3.8)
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
    renderJigsawScreen({
      g: this.stage.screenCtx,
      pic: this.pic,
      picSize: PIC,
      players: this.ctx.players,
      logic: this.logic,
      flash: this.flash,
      now: this.now,
    })
    this.stage.screenTex.needsUpdate = true
  }

  private buildHudRanks(): three.RankItem[] {
    const hudDetails: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      const s = this.logic.solvers.get(p.id)
      const r = this.logic.rank(p.id)
      hudDetails[p.id] = r !== null && s?.finishedAt !== null ? `🏆${s!.finishedAt!.toFixed(1)}s` : `${this.logic.correct(p.id)}/${N}塊`
    })
    return three.rankByScores(this.ctx.players, this.logic.scores(), hudDetails)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.podiumStartAt === null) {
      draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)

      // 首位完成橫幅
      if (this.firstBannerAt !== null) {
        const age = this.now - this.firstBannerAt
        if (age < 2.2) {
          const alpha = age > 1.7 ? Math.max(0, (2.2 - age) / 0.5) : 1
          g.save()
          g.globalAlpha = alpha
          draw.roundRect(g, 610, 92, 700, 70, 35, 'rgba(15,23,42,0.85)', '#facc15', 4.5)
          draw.text(g, `🧩 ${this.firstBannerName} 搶先拼完！`, 960, 128, 38, '#fde047')
          g.restore()
        }
      }

      three.drawHudRankBar(g, this.ctx.players, this.buildHudRanks(), width, height)
    } else {
      const podiumRanks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
      three.drawPodiumHud(g, '拼圖快手頒獎典禮', this.ctx.players, podiumRanks, width, height)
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
      { prompt: done ? '已經拼好了，等其他人…' : '點一格、再點另一格，兩塊就會交換', locked: done, rows: ROWS, cols: COLS },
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
  gameId: '045-jigsaw-rush',
  thumbnail: '🧩',
  instructions: [
    '大螢幕上每人都有一份打亂的 3×3 拼圖（左側是目標完成圖）',
    '在手機點一格、再點另一格，兩塊拼圖就會交換位置',
    '最先拼好的人獲勝；時間到還沒拼好，就比誰放對的塊數多',
  ],
  controller: { type: 'touchpad', mode: 'grid', rows: ROWS, cols: COLS },
  scoring: { unit: '分' },
  create: (ctx) => new JigsawRush(ctx),
})
