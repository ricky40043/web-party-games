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
import { LumberChopLogic, makeBranches, STUN_SEC, type Chopper } from './logic'
import {
  buildLumberScene,
  PLAYER_OFFSET_X,
  SEG_H,
  STUMP_H,
  type LumberSceneRefs,
  type TreeTower,
} from './scene3d'

const PODIUM_SEC = 5.5

class LumberChop implements MiniGame {
  private logic!: LumberChopLogic
  private engine!: three.PartyThreeEngine
  private scene3d!: LumberSceneRefs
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

  private lastSent = new Map<string, number>()
  private dirty = new Set<string>()
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()
  private projVec = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new LumberChopLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      makeBranches(this.ctx.random),
    (this.ctx.options?.stunMs ?? 1500) / 1000,
    )

    // 1. 建立 Three.js Low Poly 3D 引擎（晴朗森林藍天）
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x2563eb,
      skyBottom: 0xbae6fd,
      fogColor: 0xcbeafe,
      fogNear: 68,
      fogFar: 185,
      fov: 42,
    })

    // 2. 建立 3D 陽光森林伐木嘉年華場景
    this.scene3d = buildLumberScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.scene3d.root)

    // 3. 建立 3D 粒子系統與 3D 頒獎台
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 75))
    this.engine.scene.add(this.podium.group)

    // 4. 建立每位玩家的 3D 動物角色
    this.ctx.players.forEach((pl, i) => {
      const ch = new three.PartyCharacter(pl, i)
      const tower = this.scene3d.towers.get(pl.id)!
      ch.root.position.set(tower.x - PLAYER_OFFSET_X, 0.08, 0.15)
      ch.setFacing(Math.PI / 2) // 站在左側面向右側樹幹
      ch.setAnimation('idle', 1)
      ch.hold(tower.axePivot, { turn: three.HOLD_UPRIGHT, grip: new THREE.Vector3(0, 0.12, 0), both: true })
      this.engine.scene.add(ch.root)
      this.chars.set(pl.id, ch)
    })

    // 5. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 初始同步所有樹幹與樹枝
    this.syncAllTowers(0, 0, true)

    // 開場預覽鏡頭起點（森林上空俯瞰滑入）
    this.camPos.set(
      this.scene3d.baseCamPos.x - 4.5,
      this.scene3d.baseCamPos.y + 6.5,
      this.scene3d.baseCamPos.z + 7.5,
    )
    this.camLook.set(0, 3.6, -2)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 倒數階段啟動預覽運鏡與森林微風動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.scene3d.updateAmbient(dt, this.preTime)
      this.updateIntroCamera(dt)
      this.syncAllTowers(dt, 0, false)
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
    this.ctx.audio.startBgm(142)
    this.ctx.sendToPlayers({ prompt: '左右砍樹，小心樹枝！', locked: false, score: '0 節' })
  }

  /** 輸入發生時的遊戲時間（秒）：用伺服器時鐘的延遲回推 */
  private inputGameTime(input: PlayerInput) {
    const lag = Math.max(0, this.ctx.now() - this.ctx.inputTime(input)) / 1000
    return Math.max(0, this.ctx.gameTime() - lag)
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press') return
    if (this.podiumStartAt !== null) return
    const side = input.inputData?.id
    if (side !== 'L' && side !== 'R') return
    const id = input.playerId
    const prevChopped = this.logic.players.get(id)?.chopped ?? 0
    const cutBranch = this.logic.branchAt(prevChopped)

    const res = this.logic.chop(id, side, this.inputGameTime(input), this.ctx.gameTime())
    if (res === 'ignored') return

    const tower = this.scene3d.towers.get(id)
    const ch = this.chars.get(id)
    const p = this.logic.players.get(id)!

    if (tower) {
      tower.dropOffset = Math.min(2.0, tower.dropOffset + 1)
      tower.shakeTimer = 0.12
      tower.swingTimer = 0.16
      tower.swingSide = side
      this.scene3d.spawnFlyingLog(tower.x, side, cutBranch, prevChopped)

      // 木屑與煙塵粒子
      this.particles.spawnSparks(tower.x, STUMP_H + SEG_H * 0.45, 0.35, 0xd99b52, 6)
      this.particles.spawnDust(tower.x + (side === 'L' ? 0.55 : -0.55), STUMP_H + 0.15, 0.25, 2)
    }

    if (res === 'hit') {
      this.ctx.audio.fail()
      if (ch) {
        this.particles.spawnSparks(ch.root.position.x, 1.85, 0.25, 0xff4d4d, 9)
        this.particles.spawnSparks(ch.root.position.x, 2.05, 0.25, 0xfacc15, 6)
      }
      this.ctx.sendToPlayers({ prompt: '💫 被樹枝打到了！', locked: true, score: `${p.chopped} 節` }, [id])
      this.lastSent.set(id, this.now)
      this.dirty.delete(id)
      // 暈眩結束（依遊戲時間）解鎖
      this.ctx.after(Math.max(0.05, p.stunUntil - this.ctx.gameTime()), () => {
        if (p.outAt !== null || this.logic.isOver(this.ctx.gameTime()) || this.podiumStartAt !== null) return
        this.ctx.sendToPlayers({ prompt: '繼續砍！', locked: false, score: `${p.chopped} 節` }, [id])
        this.lastSent.set(id, this.now)
      })
    } else {
      // 清脆砍木音效（依左右微調音高 + 低沉木響）
      this.ctx.audio.beep(side === 'L' ? 320 : 380, 0.05, 'triangle', 0.14)
      this.ctx.audio.beep(155, 0.035, 'square', 0.06)
      if (p.chopped > 0 && p.chopped % 10 === 0) {
        this.ctx.audio.score()
        if (tower) {
          this.particles.spawnSparks(tower.x, STUMP_H + SEG_H, 0.5, 0xfacc15, 10)
        }
      }
      this.dirty.add(id)
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.started && this.podiumStartAt === null) {
      for (const id of this.logic.tick(safeDt, now)) {
        const p = this.logic.players.get(id)!
        this.ctx.audio.fail()
        this.ctx.sendToPlayers({ prompt: '😵 體力耗盡！', locked: true, score: `${p.chopped} 節` }, [id])
        this.dirty.delete(id)
      }

      // 個人分數最多每 300ms 送一次
      this.dirty.forEach((id) => {
        if (now - (this.lastSent.get(id) ?? -1) < 0.3) return
        this.dirty.delete(id)
        this.lastSent.set(id, now)
        this.ctx.sendToPlayers({ score: `${this.logic.players.get(id)!.chopped} 節` }, [id])
      })

      if (this.logic.isOver(now)) {
        this.enterPodium(now)
      }
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.scene3d.updateAmbient(safeDt, now)
      this.scene3d.updateFlyingLogs(safeDt)
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      this.scene3d.updateAmbient(safeDt, now)
      this.scene3d.updateFlyingLogs(safeDt)
      this.syncAllTowers(safeDt, now, false)
      this.updatePlayCamera(safeDt, now)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
    } else {
      this.scene3d.updateAmbient(0, 0)
      this.syncAllTowers(0, 0, true)
      this.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 比賽結束！頒獎典禮！', locked: true })

    // 隱藏斧頭與暈眩星星
    this.scene3d.towers.forEach((tower) => {
      tower.axePivot.visible = false
      tower.stunStars.visible = false
    })

    const ranks = this.currentRanks()
    this.podium.placeCharacters(ranks, this.chars, this.particles)

    // 太陽光追焦頒獎台
    this.engine.sun.position.set(16, 32, 92)
    this.engine.sun.target.position.set(0, 0, 75)
  }

  private currentRanks(): three.RankItem[] {
    // 主畫面排名膠囊很窄：只放「節數＋😵」，完整的體力耗盡秒數留給結算畫面（logic.details()）
    const short: Record<string, string> = {}
    this.logic.players.forEach((p, id) => (short[id] = `${p.chopped} 節${p.outAt !== null ? ' 😵' : ''}`))
    return three.rankByScores(this.ctx.players, this.logic.scores(), short, false)
  }

  private syncAllTowers(dt: number, now: number, snap: boolean) {
    this.ctx.players.forEach((pl) => {
      const p = this.logic.players.get(pl.id)
      const tower = this.scene3d.towers.get(pl.id)
      const ch = this.chars.get(pl.id)
      if (!p || !tower || !ch) return
      this.syncTower(tower, p, pl.hex, ch, dt, now, snap)
    })
  }

  private syncTower(
    tower: TreeTower,
    p: Chopper,
    playerHex: string,
    ch: three.PartyCharacter,
    dt: number,
    now: number,
    snap: boolean,
  ) {
    // 1. 樹幹節與左右樹枝同步
    for (let k = 0; k < tower.slots.length; k++) {
      const idx = p.chopped + k
      const slot = tower.slots[k]
      const b = this.logic.branchAt(idx)
      slot.leftBranch.visible = b === 'L'
      slot.rightBranch.visible = b === 'R'
      // 交錯旋轉讓木節下落時更有節奏感
      slot.trunkMesh.rotation.y = (idx % 2) * 0.45
    }

    // 2. 平滑落下補位與砍擊震動
    tower.dropOffset = Math.max(0, tower.dropOffset - dt * 11.5)
    tower.trunkStack.position.y = STUMP_H + 0.1 + tower.dropOffset * SEG_H

    if (tower.shakeTimer > 0) {
      tower.shakeTimer = Math.max(0, tower.shakeTimer - dt)
      const amp = (tower.shakeTimer / 0.12) * 0.13
      tower.trunkStack.position.x = Math.sin(tower.shakeTimer * 85) * amp
    } else {
      tower.trunkStack.position.x = 0
    }

    // 3. 3D 體力條
    const st = Math.max(0, Math.min(1, p.stamina))
    tower.staminaFill.visible = st > 0.005
    tower.staminaFill.scale.x = Math.max(0.01, st)
    tower.staminaFill.position.x = -(1 - st) * 1.03
    const stColor = st > 0.5 ? 0x3ddc84 : st > 0.25 ? 0xffc12e : 0xff4d4d
    tower.staminaMat.color.setHex(stColor)
    tower.staminaMat.emissive.setHex(stColor)

    // 4. 玩家站位與朝向
    const sideDir = p.side === 'L' ? -1 : 1
    const targetX = tower.x + sideDir * PLAYER_OFFSET_X
    if (snap || dt === 0) {
      ch.root.position.x = targetX
    } else {
      ch.root.position.x = THREE.MathUtils.lerp(ch.root.position.x, targetX, Math.min(1, dt * 26))
    }
    ch.root.position.y = 0.08
    ch.root.position.z = 0.15
    ch.setFacing(p.side === 'L' ? Math.PI / 2 : -Math.PI / 2)

    // 5. 角色動畫、斧頭揮動與暈眩演出
    const stunned = this.logic.isStunned(tower.playerId, now)
    if (tower.swingTimer > 0) {
      tower.swingTimer = Math.max(0, tower.swingTimer - dt)
    }

    if (p.outAt !== null) {
      ch.setAnimation('lose', 1)
    } else if (stunned) {
      ch.setAnimation('hit', 1.5)
    } else if (tower.swingTimer > 0) {
      ch.setAnimation('attack', 2.6)
    } else {
      ch.setAnimation('idle', 1.1)
    }

    // 3D 卡通斧頭位置與猛揮劈砍弧線
    tower.axePivot.visible = true
    tower.axePivot.position.set(ch.root.position.x - sideDir * 0.28, 1.02, 0.42)
    tower.axePivot.rotation.y = p.side === 'L' ? Math.PI / 2 : -Math.PI / 2
    if (p.outAt !== null) {
      tower.axePivot.rotation.x = 1.15
    } else if (tower.swingTimer > 0) {
      const progress = 1 - tower.swingTimer / 0.16
      // 先高舉再猛劈向樹幹
      tower.axePivot.rotation.x = progress < 0.25 ? -0.95 : -0.95 + ((progress - 0.25) / 0.75) * 2.35
    } else {
      tower.axePivot.rotation.x = -0.35 + Math.sin(now * 3.5 + tower.playerIndex) * 0.08
    }

    // 暈眩金星與底座紅光閃爍
    tower.stunStars.visible = stunned
    if (stunned) {
      tower.stunStars.position.set(ch.root.position.x, 2.32, 0.15)
      tower.stunStars.rotation.y = now * 5.6
      const pulse = 0.5 + 0.5 * Math.sin(now * 24)
      tower.ringMat.color.setHex(0xff3b3b)
      tower.ringMat.emissive.setHex(0xff2020)
      tower.ringMat.emissiveIntensity = 0.45 + pulse * 0.65
    } else if (p.outAt !== null) {
      tower.ringMat.color.setHex(0x475569)
      tower.ringMat.emissive.setHex(0x1e293b)
      tower.ringMat.emissiveIntensity = 0.08
    } else {
      tower.ringMat.color.set(playerHex)
      tower.ringMat.emissive.set(playerHex)
      tower.ringMat.emissiveIntensity = 0.22
    }
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.5)
    const ease = 1 - Math.pow(1 - p, 3)
    const startPos = new THREE.Vector3(
      this.scene3d.baseCamPos.x - 4.5,
      this.scene3d.baseCamPos.y + 6.5,
      this.scene3d.baseCamPos.z + 7.5,
    )
    const startLook = new THREE.Vector3(0, 3.6, -2)
    this.camPos.lerpVectors(startPos, this.scene3d.baseCamPos, ease)
    this.camLook.lerpVectors(startLook, this.scene3d.baseCamLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.2))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number, now: number) {
    // 極輕微自然呼吸感，確保樹枝位置極度穩定易讀
    const desiredPos = new THREE.Vector3(
      this.scene3d.baseCamPos.x + Math.sin(now * 0.45) * 0.22,
      this.scene3d.baseCamPos.y + Math.sin(now * 0.7) * 0.08,
      this.scene3d.baseCamPos.z,
    )
    const k = Math.min(1, dt * 6)
    this.camPos.lerp(desiredPos, k)
    this.camLook.lerp(this.scene3d.baseCamLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private projectToHud(worldX: number, worldY: number, worldZ: number, width: number, height: number) {
    this.projVec.set(worldX, worldY, worldZ).project(this.engine.camera)
    return {
      x: (this.projVec.x * 0.5 + 0.5) * width,
      y: (-this.projVec.y * 0.5 + 0.5) * height,
      inFront: this.projVec.z < 1,
    }
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.currentRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '伐木大賽頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 1. 頂部倒數時間條
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 2. 3D 空間投影狀態標記（暈眩倒數 / 體力耗盡）
    if (this.started) {
      this.ctx.players.forEach((pl) => {
        const p = this.logic.players.get(pl.id)
        const tower = this.scene3d.towers.get(pl.id)
        const ch = this.chars.get(pl.id)
        if (!p || !tower || !ch) return

        if (p.outAt !== null) {
          const pt = this.projectToHud(tower.x, 3.3, 0.5, width, height)
          if (pt.inFront && pt.y >= 92 && pt.y <= height - 115) {
            draw.roundRect(g, pt.x - 86, pt.y - 22, 172, 44, 22, 'rgba(15, 23, 42, 0.85)', '#94a3b8', 3)
            draw.text(g, '😵 體力耗盡', pt.x, pt.y + 1, 22, '#f8fafc')
          }
        } else if (this.logic.isStunned(pl.id, this.now)) {
          const left = Math.max(0, p.stunUntil - this.now)
          const pt = this.projectToHud(ch.root.position.x, 3.05, 0.2, width, height)
          if (pt.inFront && pt.y >= 92 && pt.y <= height - 115) {
            draw.roundRect(g, pt.x - 64, pt.y - 20, 128, 40, 20, 'rgba(127, 29, 29, 0.88)', '#fca5a5', 3)
            draw.text(g, `💫 ${left.toFixed(1)}s`, pt.x, pt.y + 1, 22, '#fef08a')
          }
        }
      })
    }

    // 3. 底部緊湊即時排名膠囊條（1～8 人不重疊）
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
    // 按鍵遊戲沒有連續狀態；斷線的人體力會自然耗盡
  }

  getResult() {
    if (this.podiumStartAt === null) return null
    if (this.now - this.podiumStartAt < PODIUM_SEC) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {
    this.destroyed = true
    this.ctx.audio.stopBgm()
    this.scene3d?.dispose()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '013-lumber-chop',
  thumbnail: '🪓',
  instructions: [
    '按「左砍」站到樹左邊砍一節，按「右砍」站到右邊砍一節',
    `樹往下掉時，若你那側有樹枝就會被打暈 ${STUN_SEC}（預設） 秒——看大螢幕換邊閃開`,
    '體力會一直下降，砍樹才能回復；歸零就出局，砍最多節的人獲勝',
  ],
  controller: {
    type: 'multi-button',
    columns: 2,
    buttons: [
      { id: 'L', label: '⬅️ 左砍', color: '#3a86ff' },
      { id: 'R', label: '右砍 ➡️', color: '#ff8c1a' },
    ],
  },
  scoring: { unit: '節' },
  create: (ctx) => new LumberChop(ctx),
})
