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
import { QuickFishingLogic, ROUNDS, WINDOW_MS, type Entry } from './logic'
import {
  buildQuickFishingScene,
  type FishTier,
  type QuickFishingSceneRefs,
} from './scene3d'

const MIN_SEND_MS = 300
const PODIUM_SEC = 5.5

/** 手機狀態節流：同一人至少間隔 300ms，期間的更新合併成最新的一筆 */
class PhoneSender {
  private pending = new Map<string, ControllerState>()
  private last = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  queue(state: ControllerState, targets = this.ctx.players.map((p) => p.id)) {
    targets.forEach((id) => this.pending.set(id, { ...(this.pending.get(id) ?? {}), ...state }))
  }

  flush(nowMs: number) {
    const groups = new Map<string, { state: ControllerState; ids: string[] }>()
    this.pending.forEach((state, id) => {
      if (nowMs - (this.last.get(id) ?? -Infinity) < MIN_SEND_MS) return
      const key = JSON.stringify(state)
      const g = groups.get(key) ?? { state, ids: [] }
      g.ids.push(id)
      groups.set(key, g)
    })
    groups.forEach(({ state, ids }) => {
      ids.forEach((id) => {
        this.pending.delete(id)
        this.last.set(id, nowMs)
      })
      this.ctx.sendToPlayers(state, ids)
    })
  }
}

interface ActionMark {
  kind: 'caught' | 'early'
  at: number
}

class QuickFishing implements MiniGame {
  private logic!: QuickFishingLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: QuickFishingSceneRefs
  private particles!: three.ParticleSystem
  private chars = new Map<string, three.PartyCharacter>()
  private hud!: Canvas2D
  private phone!: PhoneSender

  private now = 0
  private started = false
  private preTime = 0
  private preLastMs = 0
  private destroyed = false

  private actionMarks = new Map<string, ActionMark>()
  private podiumStartAt: number | null = null
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private projVec = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new QuickFishingLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
      this.ctx.options?.rounds ?? ROUNDS,
      this.ctx.options?.windowMs ?? WINDOW_MS,
    )
    this.phone = new PhoneSender(this.ctx)

    // 1. 建立共用 Three.js 3D 引擎（晴朗湖畔藍天）
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x22a7f0,
      skyBottom: 0xdcf4ff,
      fogColor: 0xdcf4ff,
      fogNear: 68,
      fogFar: 210,
      fov: 42,
    })

    // 2. 建立陽光湖畔木碼頭與 1～8 套立體釣具組
    this.scene3d = buildQuickFishingScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.scene3d.root)

    // 太陽陰影對焦碼頭中央
    this.engine.sun.position.set(18, 34, 20)
    this.engine.sun.target.position.copy(this.scene3d.boundsCenter)

    // 3. 3D 粒子系統（水花、星光、彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 建立 1～8 隻 Low Poly 3D 動物選手（排排站於木碼頭邊緣面向湖面）
    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const rig = this.scene3d.anglers.get(p.id)
      if (rig) {
        ch.root.position.copy(rig.charHome)
        ch.hold(rig.rodPivot, { aimed: true, both: true }) // 竿子的仰角由遊戲決定，握把跟著手
      }
      ch.setFacing(0) // 面向 +Z（面向湖面、浮標與鏡頭）
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
    })

    // 5. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始相機設於開場運鏡起點
    this.camPos.copy(this.scene3d.introCamPos)
    this.camLook.copy(this.scene3d.introCamLook)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    this.engine.render()
    this.renderHud()

    // 賽前預覽運鏡與角色呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.syncAnglers(dt, this.preTime)
      this.scene3d.updateAmbient(dt, this.preTime)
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
    this.logic.start(this.ctx.gameTime())
    this.now = this.ctx.gameTime()
    this.ctx.audio.go()
    this.ctx.audio.startBgm(124)
    this.sendWaitPrompt()
  }

  private sendWaitPrompt() {
    this.phone.queue({ prompt: `第 ${this.logic.round + 1} / ${this.logic.rounds} 輪：盯著浮標，看到「！」再拉竿`, locked: false })
    this.ctx.players.forEach((p) => this.phone.queue({ score: `${this.logic.totals.get(p.id)!.points} 分` }, [p.id]))
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.podiumStartAt !== null || input.inputType !== 'press') return
    const id = input.playerId
    const out = this.logic.press(id, this.ctx.inputTime(input))
    const rig = this.scene3d.anglers.get(id)

    if (out === 'early') {
      this.ctx.audio.fail()
      this.actionMarks.set(id, { kind: 'early', at: this.now })
      if (rig) {
        rig.earlyBounce = 1
        rig.rodTargetPitch = -1.08
        this.scene3d.triggerSplash(rig, 2, 2.8)
        this.particles.spawnSparks(rig.bobberBasePos.x, 0.35, rig.bobberBasePos.z, 0xff6b6b, 8)
        this.particles.spawnDust(rig.bobberBasePos.x, 0.2, rig.bobberBasePos.z, 4)
      }
      this.phone.queue({ prompt: '太早了！魚被嚇跑了 💨', locked: true }, [id])
    } else if (out === 'caught') {
      this.ctx.audio.hit()
      this.ctx.audio.score()
      const reaction = this.logic.entries.get(id)!.reaction ?? 500
      this.actionMarks.set(id, { kind: 'caught', at: this.now })
      if (rig) {
        rig.rodTargetPitch = -1.18
        const tier = this.pickFishTier(reaction)
        this.scene3d.startFishJump(rig, tier)
        this.scene3d.triggerSplash(rig, 2, 3.8)
        this.particles.spawnSparks(rig.bobberBasePos.x, 0.45, rig.bobberBasePos.z, 0x7dd3fc, 10)
        this.particles.spawnSparks(
          rig.bobberBasePos.x,
          0.9,
          rig.bobberBasePos.z,
          tier === 'legend' || tier === 'gold' ? 0xfacc15 : 0xfde047,
          tier === 'legend' ? 16 : 9,
        )
      }
      this.phone.queue({ prompt: `🐟 釣到了！${reaction} ms`, locked: true }, [id])
    } else if (out === 'late') {
      this.phone.queue({ prompt: '太慢了，魚溜走了…', locked: true }, [id])
    }
  }

  private pickFishTier(reactionMs: number): FishTier {
    if (reactionMs <= 230) return 'legend'
    if (reactionMs <= 340) return 'gold'
    if (reactionMs <= 520) return 'big'
    return 'common'
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.scene3d.updateAmbient(safeDt, now)
      this.scene3d.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      const ev = this.logic.tick(now, this.ctx.now())
      if (ev === 'bite') {
        this.ctx.audio.beep(880, 0.08, 'triangle', 0.14)
        this.ctx.audio.beep(1174.66, 0.1, 'sine', 0.09)
        this.ctx.audio.whoosh()
        const waiting = [...this.logic.entries].filter(([, e]) => e.status === 'none').map(([id]) => id)
        if (waiting.length) {
          this.phone.queue({ prompt: '！！ 拉竿！', locked: false }, waiting)
          waiting.forEach((id) => {
            const rig = this.scene3d.anglers.get(id)
            if (rig) {
              this.scene3d.triggerSplash(rig, 2, 3.4)
              this.particles.spawnSparks(rig.bobberBasePos.x, 0.25, rig.bobberBasePos.z, 0xbae6fd, 7)
            }
          })
        }
      } else if (ev === 'result') {
        if (this.logic.fastest()) this.ctx.audio.success()
        else this.ctx.audio.fail()
        this.logic.entries.forEach((e, id) => {
          const t = this.logic.totals.get(id)!
          this.phone.queue(
            { prompt: `第 ${this.logic.round + 1} 輪：${this.entryLabel(e)}`, locked: true, score: `${t.points} 分` },
            [id],
          )
        })
      } else if (ev === 'next') {
        this.actionMarks.clear()
        this.scene3d.anglers.forEach((rig) => {
          this.scene3d.resetFish(rig)
          rig.rodTargetPitch = -0.34
          rig.earlyBounce = 0
        })
        this.sendWaitPrompt()
      } else if (ev === 'done') {
        this.phone.queue({ prompt: '收竿！看看誰釣最多 🎣', locked: true })
        this.phone.flush(this.ctx.now())
        this.enterPodium(now)
      }
      if (this.podiumStartAt === null) {
        this.phone.flush(this.ctx.now())
        this.syncAnglers(safeDt, now)
        this.scene3d.updateAmbient(safeDt, now)
        this.updatePlayCamera(safeDt)
        this.chars.forEach((ch) => ch.update(safeDt))
        this.particles.update(safeDt)
      }
    } else {
      this.syncAnglers(0, 0)
      this.scene3d.updateAmbient(0, 0)
      this.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  private syncAnglers(dt: number, t: number) {
    const phase = this.logic.phase
    const lerpK = Math.min(1, dt * 11)

    this.ctx.players.forEach((p, idx) => {
      const rig = this.scene3d.anglers.get(p.id)
      const ch = this.chars.get(p.id)
      const entry = this.logic.entries.get(p.id)
      if (!rig || !ch || !entry) return

      const mark = this.actionMarks.get(p.id)
      const isBiting = this.started && phase === 'bite' && entry.status === 'none'

      // 1. 浮標動態（平時輕輕漂浮、咬鉤時劇烈下沉跳動、太早按時彈空）
      let bobY = 0.06 + Math.sin(t * 2.6 + idx * 1.3) * 0.065
      let bobTilt = Math.sin(t * 2.1 + idx) * 0.08
      if (isBiting) {
        bobY = -0.18 + Math.sin(t * 36 + idx) * 0.16
        bobTilt = Math.sin(t * 42 + idx) * 0.35
      } else if (rig.earlyBounce > 0) {
        rig.earlyBounce = Math.max(0, rig.earlyBounce - dt * 1.9)
        bobY = 0.06 + Math.sin(rig.earlyBounce * Math.PI) * 1.45
        bobTilt = rig.earlyBounce * 1.4
      } else if (entry.status === 'caught') {
        bobY = 0.25 + Math.sin(t * 6 + idx) * 0.05
      }
      rig.bobberGroup.position.set(rig.bobberBasePos.x, bobY, rig.bobberBasePos.z)
      rig.bobberGroup.rotation.z = bobTilt

      // 2. 3D 驚嘆號標記（咬鉤且尚未拉竿時彈出）
      rig.alertGroup.visible = isBiting
      if (isBiting) {
        const pulse = 1 + Math.sin(t * 24) * 0.16
        rig.alertGroup.scale.setScalar(pulse)
        rig.alertGroup.position.y = 1.42 + Math.abs(Math.sin(t * 14)) * 0.28
        rig.alertGroup.rotation.y = Math.sin(t * 8) * 0.25
      }

      // 3. 釣竿仰角與抖動
      let targetPitch = -0.34 + Math.sin(t * 1.8 + idx) * 0.03
      if (isBiting) {
        targetPitch = -0.22 + Math.sin(t * 34) * 0.08
      } else if (entry.status === 'caught') {
        targetPitch = -1.08
      } else if (entry.status === 'early') {
        targetPitch = rig.earlyBounce > 0.3 ? -0.96 : -0.45
      }
      rig.rodTargetPitch = targetPitch
      rig.rodPitch = THREE.MathUtils.lerp(rig.rodPitch, rig.rodTargetPitch, lerpK || 1)
      rig.rodPivot.rotation.x = rig.rodPitch

      // 4. 更新釣線
      this.scene3d.updateLine(rig, isBiting || entry.status === 'caught')

      // 5. 3D 動物角色動畫
      if (!this.started) {
        ch.setAnimation('idle', 1)
      } else if (entry.status === 'caught') {
        const age = mark ? this.now - mark.at : 1
        if (age < 0.32) ch.setAnimation('swing', 1.65)
        else ch.setAnimation('victory', 1.15)
      } else if (entry.status === 'early') {
        const age = mark ? this.now - mark.at : 1
        if (age < 0.24) ch.setAnimation('swing', 1.4)
        else if (age < 0.72) ch.setAnimation('hit', 1.2)
        else ch.setAnimation('lose', 1)
      } else if (entry.status === 'miss') {
        ch.setAnimation('lose', 1)
      } else if (isBiting) {
        ch.setAnimation('idle', 2.2)
      } else {
        ch.setAnimation('idle', 1)
      }
    })
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()

    // 隱藏碼頭上的魚與驚嘆號
    this.scene3d.anglers.forEach((rig) => {
      rig.alertGroup.visible = false
      this.scene3d.resetFish(rig)
    })

    const ranks = this.currentRanks()
    this.scene3d.podium.placeCharacters(ranks, this.chars, this.particles)

    const pOrigin = this.scene3d.podium.group.position
    this.engine.sun.position.set(pOrigin.x + 16, 30, pOrigin.z + 18)
    this.engine.sun.target.position.copy(pOrigin)
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.2)
    const ease = 1 - Math.pow(1 - p, 3)
    this.camPos.lerpVectors(this.scene3d.introCamPos, this.scene3d.camPos, ease)
    this.camLook.lerpVectors(this.scene3d.introCamLook, this.scene3d.camLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number) {
    const k = Math.min(1, dt * 6)
    this.camPos.lerp(this.scene3d.camPos, k)
    this.camLook.lerp(this.scene3d.camLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private entryLabel(e: Entry) {
    if (e.status === 'caught') return `🐟 ${e.reaction} ms　+${e.points}`
    if (e.status === 'early') return '太早了 💨'
    return '沒釣到'
  }

  private currentRanks(): three.RankItem[] {
    const shortDetails: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      const t = this.logic.totals.get(p.id)
      if (!t) return
      shortDetails[p.id] = `${t.points}分 🐟${t.fish}`
    })
    return three.rankByScores(this.ctx.players, this.logic.scores(), shortDetails)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.currentRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '快手釣魚頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    const t = this.now
    const phase = this.logic.phase

    // 頂部倒數條
    draw.timerBar(g, Math.max(0, this.ctx.duration - t), this.ctx.duration)

    // 左上輪次膠囊（y >= 86，避開左上角主持人標題）
    const roundNo = Math.min(this.logic.round + 1, this.logic.rounds)
    draw.roundRect(g, 32, 92, 232, 52, 26, 'rgba(15, 23, 42, 0.78)', '#38bdf8', 3)
    draw.text(g, `第 ${roundNo} / ${this.logic.rounds} 輪`, 148, 118, 28, '#f8fafc')

    // 中央上方狀態橫幅（位於天空區，不遮擋動物與浮標）
    if (!this.started) {
      draw.roundRect(g, 660, 102, 600, 66, 33, 'rgba(15, 23, 42, 0.78)', '#38bdf8', 4)
      draw.text(g, '盯緊浮標，看到「！」再拉竿', 960, 135, 34, '#ffffff')
    } else if (phase === 'wait') {
      draw.roundRect(g, 710, 102, 500, 64, 32, 'rgba(15, 23, 42, 0.74)', 'rgba(255,255,255,0.45)', 3)
      draw.text(g, '噓…靜待魚兒上鉤', 960, 134, 34, '#e0f2fe')
    } else if (phase === 'bite') {
      const pulse = 1 + Math.sin((t - this.logic.phaseStart) * 28) * 0.08
      const left = Math.max(0, this.logic.windowMs / 1000 - (t - this.logic.phaseStart))
      draw.roundRect(g, 735, 92, 450, 92, 46, 'rgba(220, 38, 38, 0.92)', '#fef08a', 5)
      draw.text(g, `！拉竿！ ${left.toFixed(1)}s`, 960, 138, Math.round(46 * pulse), '#ffffff', 'center', 900)
    } else if (phase === 'result') {
      const f = this.logic.fastest()
      const p = f && this.ctx.player(f.id)
      draw.roundRect(g, 580, 96, 760, 76, 38, 'rgba(15, 23, 42, 0.84)', '#facc15', 5)
      if (p) draw.text(g, `⚡ 最快：${p.name}　${f!.reaction} ms`, 960, 134, 40, '#fde047')
      else draw.text(g, '這一輪沒人釣到魚 💨', 960, 134, 38, '#f8fafc')
    }

    // 投影各玩家浮標位置，顯示本輪即時結果小氣泡（僅於有狀態時顯示）
    this.engine.camera.updateMatrixWorld()
    const compact = this.ctx.players.length >= 6
    this.ctx.players.forEach((p) => {
      const e = this.logic.entries.get(p.id)
      const rig = this.scene3d.anglers.get(p.id)
      if (!e || !rig || e.status === 'none') return

      let label = ''
      let bg = 'rgba(15, 23, 42, 0.84)'
      let border = p.hex
      let textColor = '#ffffff'
      if (e.status === 'early') {
        label = '太早了 💨'
        bg = 'rgba(153, 27, 27, 0.88)'
        border = '#fca5a5'
        textColor = '#fee2e2'
      } else if (e.status === 'caught') {
        label = phase === 'bite' ? `${e.reaction}ms` : `${e.reaction}ms +${e.points}`
        bg = 'rgba(20, 83, 45, 0.9)'
        border = '#facc15'
        textColor = '#fef08a'
      } else if (e.status === 'miss') {
        label = '沒釣到'
        bg = 'rgba(51, 65, 85, 0.85)'
        border = '#94a3b8'
        textColor = '#e2e8f0'
      }
      if (!label) return

      this.projVec.set(rig.bobberBasePos.x, 0.55, rig.bobberBasePos.z).project(this.engine.camera)
      if (this.projVec.z > 1) return
      const sx = Math.max(120, Math.min(width - 120, (this.projVec.x * 0.5 + 0.5) * width))
      const sy = Math.max(240, Math.min(height - 140, (-this.projVec.y * 0.5 + 0.5) * height + 36))
      const bw = compact ? 156 : 196
      const bh = 44
      draw.roundRect(g, sx - bw / 2, sy - bh / 2, bw, bh, 22, bg, border, 3)
      draw.text(g, label, sx, sy, compact ? 22 : 25, textColor)
    })

    // 底部即時排名膠囊條（2～8 人緊湊防重疊）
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

  onPlayerDisconnected() {
    // 單鍵反應遊戲沒有連續狀態；斷線的人這輪就是沒釣到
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
  gameId: '002-quick-fishing',
  thumbnail: '🎣',
  instructions: ({ rounds, windowMs }) => [
    rounds ? `共 ${rounds} 輪，盯著大螢幕上的浮標` : '盯著大螢幕上的浮標',
    windowMs ? `看到「！」，在 ${windowMs/1000} 秒內按拉竿` : '看到「！」馬上按拉竿',
    '太早按會嚇跑魚，這輪 0 分',
    '每輪最快 5 分、第二 3 分、其他有釣到 1 分',
  ],
  controller: { type: 'single-button', label: '拉竿！' },
  scoring: { unit: '分' },
  create: (ctx) => new QuickFishing(ctx),
})
