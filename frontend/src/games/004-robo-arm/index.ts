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
import { machineForce, RoboArmLogic } from './logic'
import { buildRoboArena, type ArenaRefs } from './scene3d'

const PODIUM_SEC = 3.0

class RoboArm implements MiniGame {
  private logic!: RoboArmLogic
  private engine!: three.PartyThreeEngine
  private arena!: ArenaRefs
  private particles!: three.ParticleSystem
  private podium!: three.PodiumRig
  private chars = new Map<string, three.PartyCharacter>()
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0

  private pulse = new Map<string, number>() // 最近一次搖晃的遊戲時間
  private sparkCooldown = new Map<string, number>()
  private lostAt = new Map<string, number>()
  private lastSent = new Map<string, { at: number; text: string }>()
  private shownAngle = new Map<string, number>()

  // 演出狀態
  private podiumStartAt: number | null = null
  private finalRanks: three.RankItem[] = []
  private banner: { text: string; color: string; at: number } | null = null
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private tmpVec = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new RoboArmLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.options?.forceRamp,
    )

    // 1. 建立科幻霓虹電競風格 Three.js 3D 引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x0b1026,
      skyBottom: 0x1e1b4b,
      fogColor: 0x151936,
      fogNear: 45,
      fogFar: 130,
      fov: 44,
    })

    // 2. 建立 3D 霓虹未來角力競技場（1～4 單排、5～8 雙排階梯）
    this.arena = buildRoboArena(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.arena.root)

    // 3. 建立 3D 粒子系統（藍金推力火花、摩擦火花、紅光淘汰爆破、頒獎彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 建立共用 3D 頒獎台（置於遠方區域，賽後切換鏡頭）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
    this.engine.scene.add(this.podium.group)

    // 5. 建立每位玩家的 Low Poly 3D 動物選手並就位於各自角力台左側
    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const st = this.arena.stations.get(p.id)!
      ch.root.position.copy(st.charBasePos)
      ch.setFacing(Math.PI / 2) // 面向 +X（右側機械臂機器人）
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
      this.shownAngle.set(p.id, 50)
    })

    // 6. 建立透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 賽前預覽初始鏡頭
    this.camPos.copy(this.arena.introCamPos)
    this.camLook.copy(this.arena.introCamLook)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 倒數階段啟動預覽運鏡與角色呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.updateIntro(dt)
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    this.started = true
    this.ctx.audio.go()
    this.ctx.audio.startBgm(146)
    this.ctx.sendToPlayers({ prompt: '用力搖！把機械手臂壓倒！', locked: false, score: '角度 50 / 100' })
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.podiumStartAt !== null || input.inputType !== 'shake') return
    const data = (input.inputData ?? {}) as { power?: number; fallback?: boolean }
    const atMs = this.ctx.inputTime(input)
    // 把輸入時間換算成遊戲時間（抵消網路延遲），最多往回推 1 秒
    const lag = Math.max(0, Math.min(1, (this.ctx.now() - atMs) / 1000))
    const gameTime = Math.max(0, this.now - lag)
    if (this.logic.shake(input.playerId, Number(data.power ?? 0), data.fallback === true, atMs, gameTime)) {
      this.pulse.set(input.playerId, this.now)
      const rate = this.logic.rate(input.playerId, this.now)
      // 發力音效（推力越高音調越激昂）
      this.ctx.audio.beep(260 + Math.min(80, rate) * 3.2, 0.04, 'triangle', 0.04)

      // 交握點爆出藍金能量火花
      const lastSpark = this.sparkCooldown.get(input.playerId) ?? -1
      if (this.now - lastSpark >= 0.08) {
        this.sparkCooldown.set(input.playerId, this.now)
        const st = this.arena.stations.get(input.playerId)
        if (st) {
          st.claspCore.getWorldPosition(this.tmpVec)
          const sparkColor = this.ctx.random() > 0.45 ? 0x38bdf8 : 0xfacc15
          this.particles.spawnSparks(this.tmpVec.x, this.tmpVec.y, this.tmpVec.z, sparkColor, 4)
        }
      }
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.started && this.podiumStartAt === null) {
      for (const { id, outcome } of this.logic.update(now)) {
        const a = this.logic.arms.get(id)!
        const st = this.arena.stations.get(id)
        const pName = this.ctx.player(id)?.name ?? '玩家'
        if (outcome === 'won') {
          this.ctx.audio.success()
          this.ctx.sendToPlayers(
            { prompt: '🏆 你把機器壓倒了！', locked: true, score: `${a.endedAt!.toFixed(1)} 秒獲勝` },
            [id],
          )
          this.banner = { text: `🏆 ${pName} 壓倒機械臂！（${a.endedAt!.toFixed(1)} 秒）`, color: '#facc15', at: now }
          if (st) {
            st.claspCore.getWorldPosition(this.tmpVec)
            this.particles.spawnSparks(this.tmpVec.x, this.tmpVec.y, this.tmpVec.z, 0xfacc15, 22)
            this.particles.spawnConfetti(st.worldPos.x, st.worldPos.y + 3.2, st.worldPos.z, 36)
          }
        } else {
          this.lostAt.set(id, now)
          this.ctx.audio.fail()
          this.ctx.sendToPlayers(
            { prompt: '被壓倒了！', locked: true, score: `撐了 ${a.endedAt!.toFixed(1)} 秒` },
            [id],
          )
          if (st) {
            st.claspCore.getWorldPosition(this.tmpVec)
            this.particles.spawnSparks(this.tmpVec.x, this.tmpVec.y, this.tmpVec.z, 0xff1744, 24)
            this.particles.spawnDust(st.worldPos.x - 0.8, st.worldPos.y + 1.3, st.worldPos.z, 6)
          }
        }
      }
      this.sendProgress()

      // 首次分出全域勝負或時間到 → 進入 3.0 秒 3D 頒獎台
      if (this.logic.isOver(now)) {
        this.enterPodium(now)
      }
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      this.updateBattleScene(safeDt, now)
    } else {
      // 尚未 start（例如 runtime 初始幀）
      this.updateIntro(0)
    }

    this.engine.render()
    this.renderHud()
  }

  private updateIntro(dt: number) {
    const p = Math.min(1, this.preTime / 2.4)
    const ease = 1 - Math.pow(1 - p, 3)
    this.camPos.lerpVectors(this.arena.introCamPos, this.arena.idealCamPos, ease)
    this.camLook.lerpVectors(this.arena.introCamLook, this.arena.idealCamLook, ease)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    this.arena.updateAmbient(dt, this.preTime, 0.2)
    this.arena.stationOrder.forEach((st) => {
      // 賽前機械臂小幅蓄力微晃
      const idleAngle = 50 + Math.sin(this.preTime * 2.5 + st.worldPos.x) * 4
      this.arena.updateStation(st, idleAngle, 'playing', false, machineForce(0), this.preTime, dt)
    })
    this.chars.forEach((ch) => ch.update(dt))
  }

  private updateBattleScene(dt: number, now: number) {
    const force = machineForce(Math.min(now, this.ctx.duration), this.logic.forceRamp)
    let activePushingCount = 0

    this.ctx.players.forEach((p) => {
      const a = this.logic.arms.get(p.id)!
      const st = this.arena.stations.get(p.id)!
      const ch = this.chars.get(p.id)!

      const prev = this.shownAngle.get(p.id) ?? a.angle
      const shown = prev + (a.angle - prev) * Math.min(1, dt * 14 + 0.2)
      this.shownAngle.set(p.id, shown)

      const pushing = a.outcome === 'playing' && now - (this.pulse.get(p.id) ?? -9) < 0.28
      if (pushing) activePushingCount++

      this.arena.updateStation(st, shown, a.outcome, pushing, force, now, dt)

      // 摩擦偶發火花（激戰中的張力感）
      if (a.outcome === 'playing' && this.ctx.random() < dt * (pushing ? 5.5 : 1.4)) {
        st.claspCore.getWorldPosition(this.tmpVec)
        const col = shown >= 60 ? 0x4ade80 : shown <= 30 ? 0xff4d6d : 0xfacc15
        this.particles.spawnSparks(this.tmpVec.x, this.tmpVec.y, this.tmpVec.z, col, 2)
      }

      // 3D 動物角色動作切換
      if (a.outcome === 'won') {
        ch.setFacing(0) // 勝利面向鏡頭歡呼
        ch.setAnimation('victory', 1.15)
      } else if (a.outcome === 'lost') {
        const lostSince = now - (this.lostAt.get(p.id) ?? now)
        if (lostSince < 0.85) {
          ch.setAnimation('fall', 1.2)
        } else {
          ch.setFacing(0)
          ch.setAnimation('lose', 1.0)
        }
      } else if (pushing) {
        const rate = this.logic.rate(p.id, now)
        const speed = 1.0 + Math.min(1.6, rate * 0.025)
        ch.setAnimation(rate >= 32 ? 'attack' : 'swing', speed)
      } else if (a.angle <= 26) {
        ch.setAnimation('hit', 1.0)
      } else {
        ch.setAnimation('idle', 1.0)
      }
      ch.update(dt)
    })

    const intensity = Math.min(1, activePushingCount / Math.max(1, this.ctx.players.length) + force / 90)
    this.arena.updateAmbient(dt, now, intensity)
    this.particles.update(dt)

    // 戰鬥鏡頭微幅呼吸，保持全員清晰滿版
    const breatheX = Math.sin(now * 0.55) * 0.35
    const breatheY = Math.cos(now * 0.8) * 0.12
    this.camPos.lerp(
      this.tmpVec.set(this.arena.idealCamPos.x + breatheX, this.arena.idealCamPos.y + breatheY, this.arena.idealCamPos.z),
      Math.min(1, dt * 5),
    )
    this.camLook.lerp(this.arena.idealCamLook, Math.min(1, dt * 5))
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })

    this.finalRanks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
    this.podium.placeCharacters(this.finalRanks, this.chars, this.particles)
  }

  /** 手機上的角度，每人最多 0.4 秒更新一次，數字沒變就不送 */
  private sendProgress() {
    this.logic.arms.forEach((a, id) => {
      if (a.outcome !== 'playing') return
      const text = `角度 ${Math.round(a.angle)} / 100`
      const last = this.lastSent.get(id)
      if (last && (this.now - last.at < 0.4 || last.text === text)) return
      this.lastSent.set(id, { at: this.now, text })
      this.ctx.sendToPlayers({ score: text }, [id])
    })
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '機械腕力王頒獎典禮', this.ctx.players, this.finalRanks, width, height)
      return
    }

    // 1. 頂部倒數條
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 2. 右上機器馬力膠囊（遵守 y >= 86 規範，不與頂部主持人工具列重疊）
    const force = machineForce(Math.min(this.now, this.ctx.duration), this.logic.forceRamp)
    const forceColor = force >= 50 ? '#ff4d6d' : force >= 32 ? '#facc15' : '#38bdf8'
    draw.roundRect(g, width - 310, 92, 274, 56, 28, 'rgba(15, 23, 42, 0.82)', forceColor, 3.5)
    draw.text(g, `🤖 機器馬力 ${Math.round(force)}`, width - 173, 121, 26, '#ffffff')

    // 3. 壓倒機器的瞬間慶祝橫幅（同樣置於 y >= 92）
    if (this.banner) {
      const age = this.now - this.banner.at
      if (age < 2.2) {
        const alpha = age > 1.7 ? Math.max(0, (2.2 - age) / 0.5) : 1
        g.save()
        g.globalAlpha = alpha
        draw.roundRect(g, 560, 92, 800, 62, 31, 'rgba(15, 23, 42, 0.86)', this.banner.color, 4)
        draw.text(g, this.banner.text, 960, 124, 32, this.banner.color)
        g.restore()
      }
    }

    // 4. 底部即時排名膠囊條（不遮中央 3D 角力台）
    const liveDetails: Record<string, string> = {}
    this.logic.arms.forEach((a, id) => {
      if (a.outcome === 'won') liveDetails[id] = `🏆${a.endedAt!.toFixed(1)}s`
      else if (a.outcome === 'lost') liveDetails[id] = `💥${a.endedAt!.toFixed(1)}s`
      else liveDetails[id] = `${Math.round(a.angle)}°`
    })
    const liveRanks = three.rankByScores(this.ctx.players, this.logic.scores(), liveDetails)
    three.drawHudRankBar(g, this.ctx.players, liveRanks, width, height)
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
    // 斷線的人推力歸零（機器會繼續往下壓）
    this.logic.release(playerId)
  }

  onPlayerReconnected(playerId: string) {
    const a = this.logic.arms.get(playerId)
    if (!a || !this.started) return
    this.lastSent.delete(playerId)
    if (a.outcome === 'won') this.ctx.sendToPlayers({ prompt: '🏆 你把機器壓倒了！', locked: true }, [playerId])
    else if (a.outcome === 'lost') this.ctx.sendToPlayers({ prompt: '被壓倒了！', locked: true }, [playerId])
    else this.ctx.sendToPlayers({ prompt: '用力搖！把機械手臂壓倒！', locked: false }, [playerId])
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
  gameId: '004-robo-arm',
  thumbnail: '🦾',
  instructions: [
    '你要和機械手臂比腕力！用力搖手機（或連打按鈕）往前推',
    '機器的力量會越來越大，角度掉到 0 就被壓倒',
    '把角度推到 100 就贏，越早壓倒機器分數越高；撐到時間到則比角度',
  ],
  controller: { type: 'shake' },
  scoring: { unit: '分' },
  create: (ctx) => new RoboArm(ctx),
})
