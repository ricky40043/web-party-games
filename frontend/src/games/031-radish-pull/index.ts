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
import { GREEN_HI, GREEN_LO, RADISHES, RadishPullLogic, type PullOutcome } from './logic'
import { buildFarmScene, updatePlotMeter, updatePlotRope, type FarmSceneRefs } from './scene3d'
import { ropePins } from '@/animations/holds'

const PODIUM_SEC = 5.5

const OUTCOME_TEXT: Record<PullOutcome, string> = {
  pulled: '🥕 拔起來了！',
  early: '太早放開，縮回去了',
  slip: '拉太猛，滑手了！',
  broken: '💥 繩子斷了！',
}

interface PlayerAnimState {
  anim: three.CharacterAnim
  until: number
  knockback: number
}

function isGoldenIndex(index: number, count: number) {
  return index === 2 || index === count - 1
}

class RadishPull implements MiniGame {
  private logic!: RadishPullLogic
  private engine!: three.PartyThreeEngine
  private farm!: FarmSceneRefs
  private particles!: three.ParticleSystem
  private podium!: three.PodiumRig
  private chars = new Map<string, three.PartyCharacter>()
  private hud!: Canvas2D

  private now = 0
  private started = false
  private preTime = 0
  private preLastMs = 0
  private destroyed = false

  private podiumStartAt: number | null = null
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private projVec = new THREE.Vector3()

  private flash = new Map<string, { text: string; at: number; good: boolean }>()
  private lastSent = new Map<string, number>()
  private animState = new Map<string, PlayerAnimState>()
  private dustCooldown = new Map<string, number>()
  private ropeHiddenUntil = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new RadishPullLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
      this.ctx.options?.radishes,
    )

    // 1. 建立共用 Three.js 3D 引擎（陽光藍天農場色調）
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x38bdf8,
      skyBottom: 0xe0f2fe,
      fogColor: 0xdbeafe,
      fogNear: 52,
      fogFar: 140,
      fov: 44,
    })

    // 2. 建立 3D 陽光開心農場菜園（依人數 1～4 單排 / 5～8 雙排階梯式）
    this.farm = buildFarmScene(this.ctx.players, this.logic.radishCount)
    this.engine.scene.add(this.farm.root)

    // 3. 3D 粒子系統（泥土碎塊、金色星光、彩紙）
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    // 4. 3D 頒獎台（置於偏遠處，賽後切換鏡頭）
    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
    this.engine.scene.add(this.podium.group)

    // 5. 建立每位玩家的 3D 動物角色，站在專屬菜圃旁準備拉繩
    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const plot = this.farm.plots.get(p.id)!
      ch.root.position.copy(plot.charBasePos)
      ch.setFacing(Math.PI * 0.42)
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
      this.dustCooldown.set(p.id, -1)
      this.ropeHiddenUntil.set(p.id, -1)
    })

    // 6. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 開場預覽鏡頭起點
    this.camPos.copy(this.farm.cameraPreset.introPos)
    this.camLook.copy(this.farm.cameraPreset.introLook)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 賽前預覽運鏡與呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.farm.update(dt, this.preTime)
      this.syncPlots(dt, this.ctx.now(), this.preTime)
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
    this.ctx.audio.go()
    this.ctx.audio.startBgm(134)
    this.ctx.sendToPlayers({ prompt: '按住拉繩，張力到綠區就放開！', locked: false, score: `0 / ${this.logic.radishCount} 根` })
  }

  onPlayerInput(input: PlayerInput) {
    if (this.podiumStartAt !== null) return
    const id = input.playerId
    const at = this.ctx.inputTime(input)
    if (input.inputType === 'press') {
      if (this.logic.press(id, at, this.now)) {
        // 開始拉繩的繃緊音效
        this.ctx.audio.beep(260, 0.06, 'triangle', 0.06)
      }
      return
    }
    if (input.inputType !== 'release') return
    const r = this.logic.release(id, at, this.now)
    if (r) this.report(id, r.outcome, r.tension)
  }

  private report(id: string, outcome: PullOutcome, tension: number) {
    this.flash.set(id, {
      text: `${OUTCOME_TEXT[outcome]} ${Math.round(tension)}%`,
      at: this.now,
      good: outcome === 'pulled',
    })

    const plot = this.farm.plots.get(id)
    const u = this.logic.pullers.get(id)

    if (outcome === 'pulled') {
      // 清脆「啵！」拔起音效 + 得分音效
      this.ctx.audio.beep(520, 0.07, 'sine', 0.14)
      this.ctx.audio.score()
      this.ctx.audio.success()

      if (plot) {
        const pulledIdx = Math.max(0, (u?.index ?? 1) - 1)
        const wasGolden = isGoldenIndex(pulledIdx, this.logic.radishCount)
        this.farm.spawnFlyingRadish(plot.radishWorldPos, wasGolden, this.ctx.random)
        this.particles.spawnDust(plot.radishWorldPos.x, plot.radishWorldPos.y, plot.radishWorldPos.z, 10)
        this.particles.spawnSparks(
          plot.radishWorldPos.x,
          plot.radishWorldPos.y + 0.5,
          plot.radishWorldPos.z,
          wasGolden ? 0xfacc15 : 0x4ade80,
          wasGolden ? 20 : 12,
        )
        if (wasGolden) {
          this.particles.spawnConfetti(plot.radishWorldPos.x, plot.radishWorldPos.y + 1.0, plot.radishWorldPos.z, 24)
        }
        plot.popInAnim = 0
      }
      this.animState.set(id, { anim: 'victory', until: this.now + 0.85, knockback: 0 })
      this.ropeHiddenUntil.set(id, this.now + 0.35)
    } else if (outcome === 'broken') {
      // 斷繩音效 + 跌倒演出
      this.ctx.audio.fail()
      this.ctx.audio.beep(150, 0.16, 'sawtooth', 0.1)
      if (plot) {
        this.particles.spawnSparks(plot.radishWorldPos.x - 0.5, plot.radishWorldPos.y + 0.5, plot.radishWorldPos.z, 0xff4d4d, 12)
        this.particles.spawnDust(plot.charBasePos.x, plot.charBasePos.y, plot.charBasePos.z, 6)
        plot.popInAnim = 0
      }
      this.animState.set(id, { anim: 'fall', until: this.now + 0.85, knockback: 0.45 })
      this.ropeHiddenUntil.set(id, this.now + 0.7)
    } else if (outcome === 'slip') {
      this.ctx.audio.whoosh()
      if (plot) {
        this.particles.spawnDust(plot.charBasePos.x, plot.charBasePos.y, plot.charBasePos.z, 6)
        plot.recoilAnim = 1
      }
      this.animState.set(id, { anim: 'hit', until: this.now + 0.65, knockback: 0.32 })
      this.ropeHiddenUntil.set(id, this.now + 0.35)
    } else {
      // early：太早放開，蘿蔔縮回土裡
      this.ctx.audio.whoosh()
      if (plot) {
        this.particles.spawnDust(plot.radishWorldPos.x, plot.radishWorldPos.y, plot.radishWorldPos.z, 4)
        plot.recoilAnim = 1
      }
      this.animState.set(id, { anim: 'hit', until: this.now + 0.38, knockback: 0.15 })
    }

    const n = this.logic.pulled(id)
    if (this.logic.done(id)) {
      this.ctx.sendToPlayers({ prompt: `完成！拔起 ${n} 根`, locked: true, score: `${n} / ${this.logic.radishCount} 根` }, [id])
    } else if (this.now - (this.lastSent.get(id) ?? -9) >= 0.3) {
      // 同一人最多每 300ms 更新一次手機（快速亂點時不洗訊息）
      this.lastSent.set(id, this.now)
      this.ctx.sendToPlayers({ prompt: OUTCOME_TEXT[outcome], score: `${n} / ${this.logic.radishCount} 根` }, [id])
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))
    const serverNow = this.ctx.now()

    if (this.started && this.podiumStartAt === null) {
      this.ctx.players.forEach((p) => {
        const t = this.logic.checkOverhold(p.id, serverNow)
        if (t !== null) this.report(p.id, 'broken', t)
      })
      if (this.logic.isOver(now)) {
        this.enterPodium(now)
      }
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.farm.update(safeDt, now)
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      this.farm.update(safeDt, now)
      this.syncPlots(safeDt, serverNow, now)
      this.updatePlayCamera(safeDt, now)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
    } else {
      this.farm.update(0, 0)
      this.syncPlots(0, serverNow, 0)
      this.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  private syncPlots(dt: number, serverNow: number, time: number) {
    this.ctx.players.forEach((p) => {
      const plot = this.farm.plots.get(p.id)
      const ch = this.chars.get(p.id)
      const u = this.logic.pullers.get(p.id)
      if (!plot || !ch || !u) return

      const done = this.logic.done(p.id)
      const holding = !done && u.pressAt !== null
      const held = holding ? serverNow - u.pressAt! : 0
      const tension = holding ? this.logic.tension(p.id, held) : 0
      const ratio = Math.min(1, tension / 100)

      // 1. 同步 5 格收成槽
      for (let k = 0; k < this.logic.radishCount; k++) {
        const res = u.results[k]
        plot.slotPulled[k].visible = res === 'pulled'
        plot.slotBroken[k].visible = res === 'broken'
      }

      // 2. 同步目前蘿蔔外觀（普通白胖 vs 閃亮黃金）與縮放彈出動畫
      const golden = isGoldenIndex(u.index, this.logic.radishCount)
      plot.isGolden = golden
      plot.radishNormalGroup.visible = !golden
      plot.radishGoldenGroup.visible = golden
      plot.radishRoot.visible = !done

      if (plot.popInAnim < 1) {
        plot.popInAnim = Math.min(1, plot.popInAnim + dt * 3.6)
      }
      if (plot.recoilAnim > 0) {
        plot.recoilAnim = Math.max(0, plot.recoilAnim - dt * 3.8)
      }

      // 蘿蔔位置與劇烈搖晃
      const popScale = plot.popInAnim < 1 ? 0.25 + 0.75 * Math.sin(plot.popInAnim * Math.PI * 0.5) : 1
      const lift = holding ? ratio * 0.52 : 0
      const recoilDip = plot.recoilAnim > 0 ? Math.sin(plot.recoilAnim * Math.PI * 3) * 0.14 * plot.recoilAnim : 0
      const shakeAmp = holding ? 0.02 + ratio * 0.09 : 0
      const shakeX = holding ? Math.sin(time * 52 + plot.index) * shakeAmp : 0
      const shakeZ = holding ? Math.cos(time * 47 + plot.index) * shakeAmp * 0.6 : 0

      plot.radishRoot.position.set(0.22 + shakeX, 0.56 + lift + recoilDip, 0.04 + shakeZ)
      plot.radishRoot.rotation.z = holding ? Math.sin(time * 46 + plot.index) * (0.06 + ratio * 0.18) : 0
      plot.radishRoot.scale.setScalar(popScale)

      // 拉繩時持續噴出泥土碎塊
      if (holding && this.started && tension > 12) {
        const lastDust = this.dustCooldown.get(p.id) ?? -1
        const interval = Math.max(0.08, 0.22 - ratio * 0.13)
        if (time - lastDust >= interval) {
          this.dustCooldown.set(p.id, time)
          this.particles.spawnDust(plot.radishWorldPos.x, plot.radishWorldPos.y, plot.radishWorldPos.z, ratio > 0.65 ? 3 : 2)
        }
      }

      // 3. 動物動畫與後傾拉扯姿勢
      const state = this.animState.get(p.id)
      const inState = state !== undefined && time < state.until

      let targetCharX = plot.charBasePos.x
      let targetLeanZ = 0

      if (done && !inState) {
        ch.setFacing(0)
        ch.setAnimation('victory', 1.05)
      } else if (holding) {
        ch.setFacing(Math.PI * 0.42)
        ch.setAnimation('swing', 1.25 + ratio * 1.45)
        // 按住拉繩時身體向後傾奮力拔！
        targetCharX = plot.charBasePos.x - 0.12 - ratio * 0.22 + Math.sin(time * 38 + plot.index) * 0.025
        targetLeanZ = 0.16 + ratio * 0.24
      } else if (inState) {
        ch.setFacing(state.anim === 'victory' ? 0 : Math.PI * 0.42)
        ch.setAnimation(state.anim, 1.1)
        targetCharX = plot.charBasePos.x - state.knockback
        targetLeanZ = state.anim === 'fall' ? 0.35 : state.anim === 'hit' ? 0.18 : 0
      } else {
        ch.setFacing(Math.PI * 0.42)
        ch.setAnimation('idle', 1)
      }

      const lerpK = dt > 0 ? Math.min(1, dt * 14) : 1
      ch.root.position.x = THREE.MathUtils.lerp(ch.root.position.x, targetCharX, lerpK)
      ch.root.position.y = plot.charBasePos.y
      ch.root.position.z = plot.charBasePos.z
      ch.root.rotation.z = THREE.MathUtils.lerp(ch.root.rotation.z, targetLeanZ, lerpK)

      // 4. 更新 3D 拉繩（連接動物手部與蘿蔔葉根）
      const ropeHidden = done || time < (this.ropeHiddenUntil.get(p.id) ?? -1)
      const localCharX = ch.root.position.x - plot.group.position.x
      const handLocalX = localCharX + 0.36
      const handLocalY = plot.charBasePos.y - plot.group.position.y + (ch.shoulderHeight ?? 1.4) * 0.68 - targetLeanZ * 0.2
      const handLocalZ = 0.14
      updatePlotRope(
        plot,
        handLocalX,
        handLocalY,
        handLocalZ,
        plot.radishRoot.position.x,
        plot.radishRoot.position.y + 0.26,
        plot.radishRoot.position.z,
        holding ? tension : 0,
        !ropeHidden,
      )

      const onRope = !ropeHidden && ['idle', 'swing'].includes(ch.currentAction)
      ch.pin(onRope ? ropePins(plot.group.localToWorld(new THREE.Vector3(handLocalX, handLocalY, handLocalZ)), plot.group.localToWorld(plot.radishRoot.position.clone())) : null)

      // 5. 更新 3D 垂直張力計量柱
      updatePlotMeter(plot, tension, holding, time)
    })
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })

    // 還原所有動物身體傾斜角度
    this.chars.forEach((ch) => {
      ch.root.rotation.set(0, 0, 0)
    })

    const ranks = this.currentRanks()
    this.podium.placeCharacters(ranks, this.chars, this.particles)
  }

  private currentRanks(): three.RankItem[] {
    return three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details())
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.6)
    const ease = 1 - Math.pow(1 - p, 3)
    this.camPos.lerpVectors(this.farm.cameraPreset.introPos, this.farm.cameraPreset.playPos, ease)
    this.camLook.lerpVectors(this.farm.cameraPreset.introLook, this.farm.cameraPreset.playLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.2))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number, time: number) {
    const swayX = Math.sin(time * 0.45) * 0.28
    const swayY = Math.cos(time * 0.6) * 0.12
    const desiredPos = new THREE.Vector3(
      this.farm.cameraPreset.playPos.x + swayX,
      this.farm.cameraPreset.playPos.y + swayY,
      this.farm.cameraPreset.playPos.z,
    )
    const k = Math.min(1, dt * 5)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(this.farm.cameraPreset.playLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.currentRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '拔蘿蔔大賽頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 1. 頂部倒數計時條
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 2. 左上補充規則提示膠囊（嚴格位於 y >= 86，不與主持人工具列重疊）
    draw.roundRect(g, 36, 88, 396, 52, 26, 'rgba(15, 23, 42, 0.76)', '#4ade80', 3)
    draw.text(g, `🥕 綠區 ${GREEN_LO}～${GREEN_HI}% 放開拔起！`, 234, 115, 24, '#ecfdf5')

    // 3. 3D 菜圃上方即時回饋浮動氣泡（透過相機投影對準各自菜圃）
    if (this.engine.renderer) {
      this.ctx.players.forEach((p) => {
        const f = this.flash.get(p.id)
        if (!f || this.now - f.at >= 1.25) return
        const plot = this.farm.plots.get(p.id)
        if (!plot) return

        const age = this.now - f.at
        const alpha = age > 0.9 ? Math.max(0, (1.25 - age) / 0.35) : 1
        this.projVec.copy(plot.popupWorldPos)
        this.projVec.y += age * 0.45
        this.projVec.project(this.engine.camera)
        if (this.projVec.z > 1) return

        const sx = (this.projVec.x * 0.5 + 0.5) * width
        const sy = Math.max(172, (-this.projVec.y * 0.5 + 0.5) * height) // 上方留給提示與計時條
        if (sx < 80 || sx > width - 80 || sy > height - 110) return

        g.save()
        g.globalAlpha = alpha
        const pillW = Math.min(340, Math.max(210, f.text.length * 22 + 34))
        draw.roundRect(
          g,
          sx - pillW / 2,
          sy - 24,
          pillW,
          48,
          24,
          f.good ? 'rgba(20, 83, 45, 0.88)' : 'rgba(127, 29, 29, 0.88)',
          f.good ? '#4ade80' : '#fca5a5',
          3,
        )
        draw.text(g, f.text, sx, sy + 1, 24, f.good ? '#dcfce7' : '#fee2e2')
        g.restore()
      })
    }

    // 4. 底部即時排名膠囊條（顯示拔起根數，2～8 人自動縮放防重疊）
    const hudRanks: three.RankItem[] = ranks.map((r) => ({
      ...r,
      stat: `${this.logic.pulled(r.id)}/${this.logic.radishCount} 根`,
    }))
    three.drawHudRankBar(g, this.ctx.players, hudRanks, width, height)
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
    this.logic.cancel(playerId)
  }

  getResult() {
    if (this.podiumStartAt === null) return null
    if (this.now - this.podiumStartAt < PODIUM_SEC) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {
    this.destroyed = true
    this.ctx.audio.stopBgm()
    this.farm?.disposeFlying()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '031-radish-pull',
  thumbnail: '🥕',
  instructions: [
    '按住按鈕拉繩子，3D 張力柱會上升（每根速度不同）',
    `張力在綠區（${GREEN_LO}～${GREEN_HI}%）時放開就拔起來；太早放開要重拉，超過 100% 繩子會斷`,
    `每人預設 ${RADISHES} 根，拔起最多的人獲勝；同數量比誰最接近綠區中心`,
  ],
  controller: { type: 'hold-release', label: '按住拉' },
  scoring: { unit: '分' },
  create: (ctx) => new RadishPull(ctx),
})
