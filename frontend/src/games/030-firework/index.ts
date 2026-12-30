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
import { FireworkLogic, heightAt, makeShots, SHOTS } from './logic'
import {
  buildFireworkScene,
  CHAR_Z,
  FireworkBurstSystem,
  LAUNCH_Y,
  LAUNCH_Z,
  SKY_USABLE_Y,
  type FireworkSceneRefs,
} from './scene3d'

const PODIUM_SEC = 5.5
const PODIUM_ORIGIN = new THREE.Vector3(0, 0, 80)

interface CharReaction {
  anim: three.CharacterAnim
  until: number
}

class Firework implements MiniGame {
  private logic!: FireworkLogic
  private engine!: three.PartyThreeEngine
  private sceneRefs!: FireworkSceneRefs
  private particles!: three.ParticleSystem
  private fireworks!: FireworkBurstSystem
  private podium!: three.PodiumRig
  private chars = new Map<string, three.PartyCharacter>()
  private reactions = new Map<string, CharReaction>()
  private trailCooldown = new Map<string, number>()
  private missNotified = new Set<string>()
  private hud!: Canvas2D

  private now = 0
  private zeroMs = 0
  private launched = -1
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private podiumStartAt: number | null = null
  private podiumFireworkAcc = 0

  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    const shots = makeShots(this.ctx.random, this.ctx.options?.shots ?? SHOTS)
    this.logic = new FireworkLogic(
      this.ctx.players.map((p) => p.id),
      shots,
      this.ctx.duration,
    )

    // 1. 建立 Three.js Low Poly 仲夏夜空 3D 引擎
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x05081e,
      skyBottom: 0x1e1b4b,
      fogColor: 0x16143d,
      fogNear: 70,
      fogFar: 205,
      fov: 46,
    })
    // 將預設日光轉為柔和銀藍月光，突顯祭典暖燈與絢麗煙火
    this.engine.sun.color.setHex(0xa5b4fc)
    this.engine.sun.intensity = 0.72
    this.engine.sun.position.set(18, 28, 16)

    // 2. 建立 3D 湖畔祭典場景
    this.sceneRefs = buildFireworkScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.sceneRefs.root)

    // 3. 建立共用粒子系統（發射火星/煙塵與頒獎彩紙）＋ 專屬 3D 球形煙火系統
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    this.fireworks = new FireworkBurstSystem(this.ctx.random)
    this.engine.scene.add(this.fireworks.group)

    // 4. 建立 3D 頒獎台（置於偏遠夜空舞台）
    this.podium = new three.PodiumRig(PODIUM_ORIGIN)
    this.engine.scene.add(this.podium.group)

    // 5. 建立 1～8 隻 Low Poly 3D 動物選手，站於木棧道發射台旁
    this.ctx.players.forEach((p, i) => {
      const ch = new three.PartyCharacter(p, i)
      const x = this.sceneRefs.slotX[i] ?? 0
      ch.root.position.set(x, 0, CHAR_Z)
      ch.setFacing(0) // 面向 +Z 鏡頭展現可愛正臉與歡呼動作
      ch.setAnimation('idle', 1)
      this.engine.scene.add(ch.root)
      this.chars.set(p.id, ch)
      this.trailCooldown.set(p.id, 0)
    })

    // 6. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 設定開場運鏡起點
    const cam = this.computeStageCamera()
    this.camPos.set(cam.pos.x, cam.pos.y + 4.5, cam.pos.z + 7.5)
    this.camLook.set(cam.look.x, cam.look.y + 1.8, cam.look.z)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 賽前倒數預覽運鏡與角色呼吸動畫
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.sceneRefs.updateAmbient(dt, this.preTime)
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
    this.ctx.audio.startBgm(136)
    this.ctx.sendToPlayers({ prompt: '煙火升到最高點的瞬間按下引爆！', locked: false, score: '0 分' })
  }

  private gameTimeOf(input: PlayerInput) {
    return (this.ctx.inputTime(input) - this.zeroMs) / 1000
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'press') return
    if (this.podiumStartAt !== null) return
    const id = input.playerId
    const res = this.logic.press(id, this.gameTimeOf(input), this.now)
    if (!res) return

    const pts = res.hit.points
    const shot = this.logic.shots[res.shot]
    const rig = this.sceneRefs.launchers.get(id)

    // 音效回饋
    if (pts >= 80) {
      this.ctx.audio.success()
      this.ctx.audio.score()
    } else if (pts >= 40) {
      this.ctx.audio.score()
    } else if (pts > 0) {
      this.ctx.audio.hit()
    } else {
      this.ctx.audio.fail()
    }

    // 3D 立體球形煙火爆發與湖面倒影
    if (rig && shot) {
      const burstY = LAUNCH_Y + heightAt(shot, res.hit.t) * SKY_USABLE_Y
      this.fireworks.spawnBurst(rig.x, burstY, LAUNCH_Z, rig.colorHex, pts, true)
      rig.rocket.visible = false
      rig.targetGroup.visible = false
      if (pts > 0) {
        rig.reflectionPower = pts >= 80 ? 1.0 : pts >= 40 ? 0.72 : 0.35
        rig.reflectionColor.setHex(pts >= 85 ? 0xfde047 : rig.colorHex)
      }
    }

    // 角色歡呼／失落動畫反應
    if (pts >= 80) {
      this.reactions.set(id, { anim: 'victory', until: this.now + 1.35 })
    } else if (pts >= 40) {
      this.reactions.set(id, { anim: 'jump', until: this.now + 1.0 })
    } else if (pts > 0) {
      this.reactions.set(id, { anim: 'swing', until: this.now + 0.8 })
    } else {
      this.reactions.set(id, { anim: 'hit', until: this.now + 0.85 })
    }

    // 每人每發最多一次（每發至少 2 秒）
    this.ctx.sendToPlayers(
      { score: `第 ${res.shot + 1} 發 +${pts}（共 ${this.logic.total(id)} 分）` },
      [id],
    )
  }

  update(dt: number, now: number) {
    this.now = now
    this.zeroMs = this.ctx.now() - now * 1000
    const safeDt = Math.min(0.05, Math.max(0, dt))

    // 判斷是否進入 3.0 秒 3D 頒獎台階段
    if (this.started && this.podiumStartAt === null && this.logic.isOver(now)) {
      this.enterPodium(now)
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.sceneRefs.updateAmbient(safeDt, now)
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)

      // 頒獎台背景夜空慶祝煙火
      this.podiumFireworkAcc += safeDt
      if (this.podiumFireworkAcc >= 0.65) {
        this.podiumFireworkAcc = 0
        const fx = (this.ctx.random() - 0.5) * 16
        const fy = 7.5 + this.ctx.random() * 5.5
        const fz = PODIUM_ORIGIN.z - 14 - this.ctx.random() * 6
        const palette = [0xff4d6d, 0xfacc15, 0x38bdf8, 0x4ade80, 0xc084fc]
        const col = palette[Math.floor(this.ctx.random() * palette.length)]
        this.fireworks.spawnBurst(fx, fy, fz, col, 95, false)
      }

      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      this.fireworks.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
    } else if (this.started) {
      // 檢查下一發是否發射升空
      const next = this.launched + 1
      if (next < this.logic.shots.length && now >= this.logic.shots[next].launch) {
        this.launched = next
        this.ctx.audio.whoosh()
        this.ctx.sendToPlayers({ prompt: `🎆 第 ${next + 1} / ${this.logic.shots.length} 發升空！最高點按下` })
        // 所有發射筒點火閃光與噴火星
        this.sceneRefs.launchers.forEach((rig) => {
          rig.muzzleFlashAge = 0
          this.particles.spawnSparks(rig.x, LAUNCH_Y + 0.1, LAUNCH_Z, 0xfbbf24, 6)
          this.particles.spawnDust(rig.x, LAUNCH_Y, LAUNCH_Z, 2)
        })
      }

      this.updateActiveShots(safeDt, now)
      this.updateCharacters(safeDt, now)
      this.sceneRefs.updateAmbient(safeDt, now)
      this.updateStageCamera(safeDt, now)
      this.particles.update(safeDt)
      this.fireworks.update(safeDt)
    } else {
      // 尚未 start（例如 runtime.init() 初始繪製）
      this.sceneRefs.updateAmbient(0, 0)
      this.chars.forEach((ch) => ch.update(0))
    }

    this.engine.render()
    this.renderHud()
  }

  private updateActiveShots(dt: number, now: number) {
    const curShotIdx = this.logic.shotAt(now)

    this.ctx.players.forEach((p) => {
      const rig = this.sceneRefs.launchers.get(p.id)
      const row = this.logic.hits.get(p.id)
      if (!rig || !row) return

      // 若前幾發剛落地且沒按，給選手短暫失落動畫
      for (let k = 0; k < this.logic.shots.length; k++) {
        const s = this.logic.shots[k]
        const key = `${p.id}:${k}`
        if (!row[k] && now > s.end && !this.missNotified.has(key)) {
          this.missNotified.add(key)
          this.reactions.set(p.id, { anim: 'lose', until: now + 0.85 })
        }
      }

      if (curShotIdx < 0 || row[curShotIdx]) {
        rig.rocket.visible = false
        rig.targetGroup.visible = false
        return
      }

      const shot = this.logic.shots[curShotIdx]
      const h = heightAt(shot, now)
      const rocketY = LAUNCH_Y + h * SKY_USABLE_Y
      const apexY = LAUNCH_Y + shot.height * SKY_USABLE_Y
      const rising = now < shot.apex

      // 更新升空煙火彈位置與尾焰
      rig.rocket.visible = true
      rig.rocket.position.set(rig.x, rocketY, LAUNCH_Z)
      rig.rocket.rotation.y += dt * 7
      rig.rocketFlame.scale.set(
        rising ? 1.05 : 0.55,
        rising ? 0.9 + Math.sin(now * 38) * 0.25 : 0.35,
        rising ? 1.05 : 0.55,
      )
      rig.rocketFlame.visible = rocketY > LAUNCH_Y + 0.15

      // 飛行中拖尾金色火星粒子
      const cd = (this.trailCooldown.get(p.id) ?? 0) - dt
      if (cd <= 0) {
        this.trailCooldown.set(p.id, rising ? 0.065 : 0.14)
        this.particles.spawnSparks(rig.x, Math.max(LAUNCH_Y, rocketY - 0.55), LAUNCH_Z, 0xfde047, rising ? 2 : 1)
      } else {
        this.trailCooldown.set(p.id, cd)
      }

      // 🎯 更新夜空正上方「最佳引爆點（最高點）」發光目標環
      rig.targetGroup.visible = true
      rig.targetGroup.position.set(rig.x, apexY, LAUNCH_Z)
      rig.targetOuter.rotation.z += dt * 1.4
      rig.targetInner.rotation.z -= dt * 2.2

      const nearApex = Math.max(0, 1 - Math.abs(now - shot.apex) / 0.32)
      const pulse = 1 + Math.sin(now * 8) * 0.06 + nearApex * 0.18
      rig.targetGroup.scale.setScalar(pulse)
      rig.targetOuterMat.opacity = 0.52 + nearApex * 0.45
      rig.targetInnerMat.opacity = 0.35 + nearApex * 0.58
      rig.targetOuterMat.color.setHex(nearApex > 0.45 ? 0xfef08a : rig.colorHex)
    })
  }

  private updateCharacters(dt: number, now: number) {
    this.ctx.players.forEach((p) => {
      const ch = this.chars.get(p.id)
      if (!ch) return
      const react = this.reactions.get(p.id)
      if (react && now < react.until) {
        ch.setAnimation(react.anim, react.anim === 'victory' ? 1.2 : 1.05)
      } else {
        ch.setAnimation('idle', 1)
      }
      ch.update(dt)
    })
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.podiumFireworkAcc = 0.35
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 煙火大會頒獎典禮！', locked: true })

    // 隱藏進行中的目標環與火箭彈
    this.sceneRefs.launchers.forEach((rig) => {
      rig.rocket.visible = false
      rig.targetGroup.visible = false
    })

    const ranks = this.getRanks()
    this.podium.placeCharacters(ranks, this.chars, this.particles)
    // 開場慶祝雙層煙火
    this.fireworks.spawnBurst(-4.5, 9.5, PODIUM_ORIGIN.z - 15, 0xfacc15, 100, false)
    this.fireworks.spawnBurst(4.5, 10.5, PODIUM_ORIGIN.z - 15, 0x38bdf8, 100, false)
  }

  private computeStageCamera() {
    const span = this.sceneRefs.span
    const distZ = Math.max(19.5, 18.8 + span * 0.32)
    return {
      pos: new THREE.Vector3(0, 6.2, distZ),
      look: new THREE.Vector3(0, 7.1, LAUNCH_Z),
    }
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.6)
    const ease = 1 - Math.pow(1 - p, 3)
    const target = this.computeStageCamera()
    const startPos = new THREE.Vector3(0, target.pos.y + 4.5, target.pos.z + 7.5)
    const startLook = new THREE.Vector3(0, target.look.y + 1.8, target.look.z)
    this.camPos.lerpVectors(startPos, target.pos, ease)
    this.camLook.lerpVectors(startLook, target.look, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 7 + 0.15))
    this.engine.camera.lookAt(this.camLook)
  }

  private updateStageCamera(dt: number, now: number) {
    const target = this.computeStageCamera()
    // 輕微漂浮呼吸運鏡，增添仲夏夜現場氛圍
    const swayX = Math.sin(now * 0.45) * 0.45
    const swayY = Math.cos(now * 0.6) * 0.18
    const desiredPos = new THREE.Vector3(target.pos.x + swayX, target.pos.y + swayY, target.pos.z)
    this.camPos.lerp(desiredPos, Math.min(1, dt * 4.5))
    this.camLook.lerp(target.look, Math.min(1, dt * 4.5))
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private getRanks() {
    const scores = this.logic.scores()
    const stats: Record<string, string> = {}
    this.ctx.players.forEach((p) => {
      stats[p.id] = `${scores[p.id] ?? 0} 分`
    })
    return three.rankByScores(this.ctx.players, scores, stats)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.getRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '仲夏夜煙火大會', this.ctx.players, ranks, width, height)
      return
    }

    // 1. 頂部倒數條
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 2. 左上發數狀態膠囊（y = 92 >= 86，絕不重疊主持人工具列）
    const cur = this.logic.shotAt(this.now)
    const statusText =
      cur >= 0
        ? `🎆 第 ${cur + 1} / ${this.logic.shots.length} 發升空中！`
        : this.launched + 1 >= this.logic.shots.length
          ? '✨ 煙火施放完畢'
          : `⏳ 準備第 ${this.launched + 2} / ${this.logic.shots.length} 發`
    draw.roundRect(g, 36, 92, 370, 56, 28, 'rgba(15, 23, 42, 0.78)', '#facc15', 3)
    draw.text(g, statusText, 221, 121, 25, '#fde047')

    // 3. 右上 5 發進度燈號膠囊（y = 92 >= 86）
    const pillW = 248
    const pillX = width - pillW - 36
    draw.roundRect(g, pillX, 92, pillW, 56, 28, 'rgba(15, 23, 42, 0.78)', 'rgba(255,255,255,0.28)', 2.5)
    for (let k = 0; k < this.logic.shots.length; k++) {
      const cx = pillX + 38 + k * 43
      const cy = 120
      const active = k === cur
      const done = this.now > this.logic.shots[k].end
      g.beginPath()
      g.arc(cx, cy, active ? 13 : 10, 0, Math.PI * 2)
      g.fillStyle = active ? '#fde047' : done ? '#38bdf8' : 'rgba(255,255,255,0.22)'
      g.fill()
      if (active) {
        g.strokeStyle = '#ffffff'
        g.lineWidth = 3
        g.stroke()
      }
    }

    // 4. 底部即時排名條（2～8 人自動縮放不重疊）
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
    // 單鍵遊戲沒有連續狀態；斷線期間沒按的發數就是 0 分
  }

  getResult() {
    if (this.podiumStartAt === null) return null
    if (this.now - this.podiumStartAt < PODIUM_SEC) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {
    this.destroyed = true
    this.ctx.audio.stopBgm()
    this.fireworks?.dispose()
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '030-firework',
  thumbnail: '🎆',
  instructions: ({ shots }) => [
    (shots ? `共 ${shots} 發煙火，` : '') + '每發高度和速度都不同',
    '煙火升到最高點的瞬間按下引爆，每發只能按一次',
    '越接近最高點分數越高（滿分 100，差 0.5 秒以上 0 分），比總分',
  ],
  controller: { type: 'single-button', label: '引爆！' },
  scoring: { unit: '分' },
  create: (ctx) => new Firework(ctx),
})
