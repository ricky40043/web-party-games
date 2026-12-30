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
import { weakLift, busyFor, FLIP_MAX, FLIP_MIN, PancakeLogic, PERFECT_MAX, PERFECT_MIN, type FlipKind } from './logic'
import { buildKitchenScene, type KitchenSceneRefs } from './scene3d'

const PODIUM_SEC = 5.5
const PAN_REST_X = -0.18
const PAN_REST_Y = 1.63
const PAN_REST_Z = 0.08

const PROMPT: Record<FlipKind, string> = {
  weak: '😅 太小力，沒翻過來',
  flip: '👍 翻面成功！',
  perfect: '🌟 完美翻面！+0.5',
  drop: '💥 太大力，飛出去了！',
}

class PancakeFlip implements MiniGame {
  private logic!: PancakeLogic
  private engine!: three.PartyThreeEngine
  private kitchen!: KitchenSceneRefs
  private podium!: three.PodiumRig
  private particles!: three.ParticleSystem
  private hud!: Canvas2D
  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new PancakeLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      (this.ctx.options?.dropRecoveryMs ?? 1500) / 1000,
    )

    // 1. 暖黃明亮早午餐 3D 引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0xf59e0b,
      skyBottom: 0xfef3c7,
      fogColor: 0xfef3c7,
      fogNear: 48,
      fogFar: 135,
      fov: 42,
    })

    // 廚房暖色室內補光
    const warmLight = new THREE.PointLight(0xffedd5, 0.9, 32)
    warmLight.position.set(0, 8.5, 4)
    this.engine.scene.add(warmLight)

    // 2. 建立 3D 美式早午餐廚房舞台（1～4 單排、5～8 雙排階梯）
    this.kitchen = buildKitchenScene(this.ctx.players)
    this.engine.scene.add(this.kitchen.root)

    // 3. 建立共用 3D 頒獎台（置於偏遠處，賽後切鏡頭）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
    this.engine.scene.add(this.podium.group)

    // 4. 3D 粒子系統（星光、煙塵、彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 5. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始鏡頭（開場運鏡起點）
    this.camPos.copy(this.kitchen.camIntroPos)
    this.camLook.copy(this.kitchen.camIntroLook)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 賽前預覽（倒數期間）：廚房爐火跳動、彩旗飄揚、動物戴廚師帽呼吸待機
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.kitchen.updateAmbient(dt, this.preTime)
      this.updateIntroCamera(dt)
      this.kitchen.chars.forEach((ch) => ch.update(dt))
      this.engine.render()
      this.renderHud()
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    this.started = true
    this.ctx.audio.go()
    this.ctx.audio.startBgm(136)
    this.ctx.sendToPlayers({ prompt: '往上揮，力道剛好才翻得漂亮！', score: '0 次', locked: false })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'swing') return
    if (this.podiumStartAt !== null) return
    const power = Number(input.inputData?.power)
    const ev = this.logic.swing(input.playerId, power, this.now)
    if (!ev) return

    // 翻鍋音效回饋
    if (ev.kind === 'perfect') {
      this.ctx.audio.success()
      this.ctx.audio.score()
    } else if (ev.kind === 'flip') {
      this.ctx.audio.hit()
      this.ctx.audio.score()
    } else if (ev.kind === 'drop') {
      this.ctx.audio.fail()
    } else {
      this.ctx.audio.beep(220, 0.12, 'sine', 0.3)
    }

    // 觸發 3D 甩鍋、角色揮動動畫與頭頂回饋標籤
    const st = this.kitchen.stations.get(input.playerId)
    const ch = this.kitchen.chars.get(input.playerId)
    if (st) {
      st.swingKick = ev.kind === 'weak' ? ev.power / FLIP_MIN : 1
      st.landedAt = -1
      st.dropDir = this.ctx.random() < 0.5 ? -1 : 1
    }
    if (ch) {
      ch.setAnimation('swing', 1.65)
    }
    this.kitchen.setFeedback(input.playerId, ev.kind, this.now)

    const pan = this.logic.pans.get(input.playerId)!
    this.ctx.sendToPlayers(
      {
        prompt: `${PROMPT[ev.kind]}（力道 ${Math.round(ev.power * 100)}%）`,
        score: `${pan.flips} 次・完美 ${pan.perfects}`,
      },
      [input.playerId],
    )
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    // 時間到：進入 3.0 秒 3D 頒獎台階段
    if (this.started && this.podiumStartAt === null && this.logic.isOver(now)) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.kitchen.updateAmbient(safeDt, now)
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.kitchen.chars.forEach((ch, id) => {
        ch.update(safeDt)
        this.syncChefHat(id, ch.currentAnim, now)
      })
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      this.kitchen.updateAmbient(safeDt, now)
      this.updateStations(safeDt, now)
      this.updatePlayCamera(safeDt, now)
      this.particles.update(safeDt)
    } else {
      this.kitchen.updateAmbient(0, 0)
      this.kitchen.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 時間到！頒獎典禮！', locked: true })

    // 隱藏廚房浮空回饋標籤
    this.kitchen.stations.forEach((st) => {
      st.feedbackSprite.visible = false
    })

    const ranks = this.getRanks()
    this.podium.placeCharacters(ranks, this.kitchen.chars, this.particles)
  }

  private updateStations(dt: number, now: number) {
    this.ctx.players.forEach((p) => {
      const pan = this.logic.pans.get(p.id)
      const st = this.kitchen.stations.get(p.id)
      const ch = this.kitchen.chars.get(p.id)
      if (!pan || !st || !ch) return

      // 1. 平底鍋甩鍋回彈
      st.swingKick = THREE.MathUtils.lerp(st.swingKick, 0, Math.min(1, dt * 11))
      st.panPivot.rotation.z = st.swingKick * 0.42

      // 2. 浮空回饋標籤緩慢上飄淡出
      if (st.feedbackSprite.visible) {
        if (now >= st.feedbackUntil) {
          st.feedbackSprite.visible = false
        } else {
          const age = Math.max(0, now - st.feedbackStart)
          const total = Math.max(0.1, st.feedbackUntil - st.feedbackStart)
          const t = age / total
          st.feedbackSprite.position.y = 2.95 + t * 0.65
          const alpha = t > 0.65 ? Math.max(0, (1 - t) / 0.35) : 1
          ;(st.feedbackSprite.material as THREE.SpriteMaterial).opacity = alpha
        }
      }

      // 3. 鬆餅 3D 拋物線與翻轉動畫
      const last = pan.last
      const baseRot = pan.side * Math.PI
      if (last) {
        const dur = busyFor(last.kind, this.logic.dropBusy)
        const elapsed = now - last.at
        const s = Math.min(1, Math.max(0, elapsed / dur))

        if (s < 1) {
          const height = 1.55 + Math.min(1.45, last.power / 0.5) * 1.45
          if (last.kind === 'drop') {
            const flyPhase = 0.62
            if (s < flyPhase) {
              const fly = s / flyPhase
              const arcY = height * 4 * fly * (1 - fly) - fly * fly * 1.55
              st.pancakeGroup.position.set(
                PAN_REST_X + st.dropDir * 1.45 * fly,
                Math.max(0.08, PAN_REST_Y + arcY),
                PAN_REST_Z + 0.85 * fly,
              )
              st.pancakeMesh.rotation.set(
                baseRot + fly * Math.PI * 5,
                0,
                st.dropDir * fly * Math.PI * 2.4,
              )
              st.pancakeGroup.scale.setScalar(1)

              if (fly >= 0.88 && st.landedAt !== last.at) {
                st.landedAt = last.at
                const wx = st.panWorldPos.x + st.dropDir * 1.3
                const wy = Math.max(0.1, st.panWorldPos.y - 1.45)
                const wz = st.panWorldPos.z + 0.8
                this.particles.spawnDust(wx, wy, wz, 8)
                ch.setAnimation('hit', 1.2)
              }
            } else {
              // 新鬆餅從平底鍋裡慢慢出現
              const appear = (s - flyPhase) / (1 - flyPhase)
              st.pancakeGroup.position.set(PAN_REST_X, PAN_REST_Y, PAN_REST_Z)
              st.pancakeMesh.rotation.set(baseRot, 0, 0)
              st.pancakeGroup.scale.setScalar(Math.max(0.01, appear))
              if (s > 0.72) ch.setAnimation('lose', 1.0)
            }
          } else if (last.kind === 'weak') {
            const hop = weakLift(last.power) * 4 * s * (1 - s)
            st.pancakeGroup.position.set(PAN_REST_X, PAN_REST_Y + hop, PAN_REST_Z)
            st.pancakeMesh.rotation.set(
              baseRot + Math.sin(s * Math.PI) * 0.85 * last.power / FLIP_MIN,
              0,
              Math.sin(s * Math.PI * 2) * 0.16 * last.power / FLIP_MIN,
            )
            st.pancakeGroup.scale.setScalar(1)

            if (s >= 0.88 && st.landedAt !== last.at) {
              st.landedAt = last.at
              this.particles.spawnDust(st.panWorldPos.x, st.panWorldPos.y, st.panWorldPos.z, 3)
              ch.setAnimation('lose', 1.1)
            }
          } else {
            // flip / perfect：高拋並精準翻轉 180°
            const arcY = height * 4 * s * (1 - s)
            const prevRot = (pan.side - 1) * Math.PI
            st.pancakeGroup.position.set(PAN_REST_X, PAN_REST_Y + arcY, PAN_REST_Z)
            st.pancakeMesh.rotation.set(
              prevRot + s * Math.PI,
              last.kind === 'perfect' ? s * Math.PI * 0.5 : 0,
              0,
            )
            st.pancakeGroup.scale.setScalar(1)

            if (s >= 0.88 && st.landedAt !== last.at) {
              st.landedAt = last.at
              st.swingKick = -0.32
              this.kitchen.syncStack(p.id, pan.flips)
              if (last.kind === 'perfect') {
                this.particles.spawnSparks(st.panWorldPos.x, st.panWorldPos.y + 0.12, st.panWorldPos.z, 0xffd23f, 16)
                this.particles.spawnSparks(st.panWorldPos.x, st.panWorldPos.y + 0.35, st.panWorldPos.z, 0xffffff, 7)
                ch.setAnimation('victory', 1.25)
              } else {
                this.particles.spawnSparks(st.panWorldPos.x, st.panWorldPos.y + 0.12, st.panWorldPos.z, 0xfbbf24, 9)
                ch.setAnimation('jump', 1.15)
              }
            }
          }
        } else {
          // 動畫結束，鬆餅穩穩停在平底鍋中
          st.pancakeGroup.position.set(PAN_REST_X, PAN_REST_Y, PAN_REST_Z)
          st.pancakeMesh.rotation.set(baseRot, 0, 0)
          st.pancakeGroup.scale.setScalar(1)
          // 確保堆疊數與邏輯同步
          this.kitchen.syncStack(p.id, pan.flips)
          // 反應動畫短暫保持後回到 idle
          if (elapsed > dur + 0.52) {
            ch.setAnimation('idle', 1)
          }
        }
      } else {
        st.pancakeGroup.position.set(PAN_REST_X, PAN_REST_Y, PAN_REST_Z)
        st.pancakeMesh.rotation.set(baseRot, 0, 0)
        st.pancakeGroup.scale.setScalar(1)
      }

      ch.update(dt)
      this.syncChefHat(p.id, ch.currentAnim, now)
    })
  }

  /** 讓可愛白色廚師帽隨角色動畫微幅跳動貼合頭頂 */
  private syncChefHat(playerId: string, anim: three.CharacterAnim, t: number) {
    const st = this.kitchen.stations.get(playerId)
    if (!st) return
    let y = 2.06
    let tilt = 0
    if (anim === 'victory') {
      y = 2.06 + Math.abs(Math.sin(t * 7.2)) * 0.4
    } else if (anim === 'jump') {
      y = 2.52
    } else if (anim === 'lose') {
      y = 1.94
      tilt = 0.18
    } else if (anim === 'swing') {
      y = 2.08
      tilt = Math.sin(t * 14) * 0.14
    } else if (anim === 'hit') {
      y = 2.16
      tilt = -0.22
    } else {
      y = 2.06 + Math.sin(t * 3.2) * 0.04
    }
    st.chefHat.position.y = y
    st.chefHat.rotation.z = tilt
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.6)
    const ease = 1 - Math.pow(1 - p, 3)
    this.camPos.lerpVectors(this.kitchen.camIntroPos, this.kitchen.camReadyPos, ease)
    this.camLook.lerpVectors(this.kitchen.camIntroLook, this.kitchen.camReadyLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.2))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number, now: number) {
    const swayX = Math.sin(now * 0.55) * 0.35
    const swayY = Math.cos(now * 0.7) * 0.12
    const targetPos = new THREE.Vector3(
      this.kitchen.camReadyPos.x + swayX,
      this.kitchen.camReadyPos.y + swayY,
      this.kitchen.camReadyPos.z,
    )
    const k = Math.min(1, dt * 4.5)
    this.camPos.lerp(targetPos, k)
    this.camLook.lerp(this.kitchen.camReadyLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private getRanks(): three.RankItem[] {
    const scores = this.logic.scores()
    const details = this.logic.details()
    const ranks = three.rankByScores(this.ctx.players, scores, details)
    return ranks.map((r) => ({
      ...r,
      stat: `${Number.isInteger(r.score) ? r.score : r.score.toFixed(1)} 分`,
    }))
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.getRanks()

    if (this.podiumStartAt === null) {
      // 頂部倒數條
      const remaining = Math.max(0, this.ctx.duration - this.now)
      draw.timerBar(g, remaining, this.ctx.duration)

      // 左上力道指南：置於主持人標題列及倒數條下方，完全避開右上工具列。
      const pillW = 470
      const pillH = 50
      const pillX = 36
      const pillY = 128
      draw.roundRect(g, pillX, pillY, pillW, pillH, 25, 'rgba(15, 23, 42, 0.74)', '#fde047', 3)
      draw.text(
        g,
        `剛好 ${Math.round(FLIP_MIN * 100)}～${Math.round(FLIP_MAX * 100)}% ｜ 🌟 完美 ${Math.round(PERFECT_MIN * 100)}～${Math.round(PERFECT_MAX * 100)}%`,
        pillX + pillW / 2,
        pillY + pillH / 2 + 1,
        21,
        '#fef9c3',
      )

      // 底部即時排名膠囊條
      three.drawHudRankBar(g, this.ctx.players, ranks, width, height)
    } else {
      // 賽後 3D 頒獎台 HUD
      const podiumRanks = three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
      three.drawPodiumHud(g, '煎餅翻翻頒獎典禮', this.ctx.players, podiumRanks, width, height)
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

  onPlayerDisconnected() {
    // 揮動是一次性的輸入，沒有連續狀態要清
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
  gameId: '014-pancake-flip',
  thumbnail: '🥞',
  instructions: ({ dropRecoveryMs }) => [
    '手機往上揮，讓煎餅翻面。太輕翻不動，太重會飛出去。',
    dropRecoveryMs ? `飛出鍋要等 ${dropRecoveryMs / 1000} 秒才有新煎餅。` : '飛出鍋就要等新煎餅。',
    '翻面得 1 分，力道完美再加 0.5 分。總分最高的人贏！',
  ],
  controller: { type: 'swing', swingDirection: 'up', safetyNotice: true },
  scoring: { unit: '分' },
  create: (ctx) => new PancakeFlip(ctx),
})
