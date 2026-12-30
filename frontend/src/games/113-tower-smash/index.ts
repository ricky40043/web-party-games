import { defineGame, draw, three, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { enableVisualShadows, ComposedGameplayFraming } from '@/sdk/expansion-visual'
import { buildComposedWorldLayer, worldSky } from '@/sdk/expansion-world'
import { worldForGame } from '@/sdk/expansion-world-designs'
import { SEGMENTS, TowerSmashLogic } from './logic'
import { buildTowerArena, updateTower } from './scene3d'

const PODIUM_SEC = 5.5
class TowerSmash implements MiniGame {
  private logic!: TowerSmashLogic
  private engine!: three.PartyThreeEngine
  private arena!: ReturnType<typeof buildTowerArena>
  private hud!: Canvas2D
  private particles!: three.ParticleSystem
  private started = false
  private destroyed = false
  private paused = false
  private now = 0
  private podiumAt: number | null = null
  private settleAt: number | null = null
  private introAt = 0
  private framing = new ComposedGameplayFraming()
  private backdrop!: ReturnType<typeof buildComposedWorldLayer>

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new TowerSmashLogic(this.ctx.players.map(p => p.id), this.ctx.duration, this.ctx.options?.hitsPerSegment)
    const world=worldForGame(this.ctx.gameId)!
    this.engine = new three.PartyThreeEngine(this.ctx.stage, { ...worldSky(world), fogNear: 80, fogFar: 180, fov: 43 })
    this.arena = buildTowerArena(this.ctx.players)
    enableVisualShadows(this.arena.root)
    this.backdrop = buildComposedWorldLayer(world,113,this.arena.root,this.arena.camera,this.arena.look)
    this.engine.canvas.dataset.environment=this.backdrop.habitat
    this.engine.canvas.dataset.environmentInstances=String(this.backdrop.instances)
    this.engine.setScenery(this.backdrop)
    this.engine.canvas.dataset.visualWorld=world.name
    this.engine.scene.add(this.arena.root, this.arena.podium.group)
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'
    this.engine.camera.position.copy(this.arena.camera)
    this.engine.camera.lookAt(this.arena.look)
    const start = performance.now()
    this.introAt = start
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0, (t - this.introAt) / 1000))
      this.introAt = t
      if (!this.paused) {
        const zoom = 1 + 0.10 * Math.max(0, 1 - (t - start) / 2400)
        this.engine.camera.position.copy(this.arena.camera).sub(this.arena.look).multiplyScalar(zoom).add(this.arena.look)
        this.engine.camera.lookAt(this.arena.look)
        this.arena.chars.forEach(ch => ch.update(dt))
        this.framing.update(this.engine.camera,this.arena.root,dt)
        this.backdrop.update((t-start)/1000)
        this.engine.render()
        this.drawHud()
      }
      this.ctx.requestFrame(preTick)
    }
    this.ctx.requestFrame(preTick)
  }

  start() {
    this.started = true
    this.engine.camera.position.copy(this.arena.camera)
    this.engine.camera.lookAt(this.arena.look)
    this.ctx.audio.go()
    this.ctx.audio.startBgm(144)
    this.ctx.sendToPlayers({ prompt: '連打粉碎積木塔！', locked: false, score: `0 / ${this.logic.totalHits} 擊` })
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.paused || this.settleAt !== null || input.inputType !== 'press') return
    const now = this.ctx.gameTime()
    const event = this.logic.hit(input.playerId, this.ctx.inputTime(input), now)
    if (!event) return
    const rig = this.arena.rigs.get(input.playerId)!
    rig.lastHit = now
    rig.char.setAnimation('attack', 2.2)
    this.ctx.audio.beep(280, 0.035, 'triangle', 0.035)
    if (event.broken !== null) {
      rig.brokenAt[event.broken] = now
      const { x, y, z } = rig.root.position
      this.particles.spawnSparks(x + 1.05, y + 0.65, z, 0xfbbf24, 12)
      this.particles.spawnDust(x + 1.05, y + 0.35, z, 5)
      this.ctx.audio.hit()
      this.ctx.sendToPlayers({ score: this.logic.scores()[input.playerId] + ' / ' + this.logic.totalHits + ' 擊', prompt: '剩 ' + this.logic.remaining(input.playerId) + ' 節！' }, [input.playerId])
    }
    if (event.won) {
      const { x, y, z } = rig.root.position
      this.particles.spawnConfetti(x + 1.05, y + 2.1, z, 24)
      this.beginSettle(now)
    }
  }

  private ranks() { return three.rankByScores(this.ctx.players, this.logic.scores(), this.logic.details()) }

  private beginSettle(now: number) {
    if (this.settleAt !== null) return
    this.settleAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.finish()
    this.ctx.sendToPlayers({ locked: true, prompt: this.logic.winnerId ? '有人率先擊破！' : '時間到！' })
    this.arena.chars.forEach((ch, id) => ch.setAnimation(id === this.logic.winnerId ? 'victory' : 'lose', 1))
  }

  update(dt: number, now: number) {
    this.now = now
    if (this.started && this.logic.isOver(now)) this.beginSettle(now)
    if (this.settleAt !== null && this.podiumAt === null && now - this.settleAt >= 0.65) {
      this.podiumAt = now
      this.arena.chars.forEach(ch => this.engine.scene.add(ch.root))
      this.arena.root.visible = false
      this.backdrop.root.visible = false
      this.framing.reset(this.engine.camera)
      this.arena.podium.placeCharacters(this.ranks(), this.arena.chars, this.particles)
      this.engine.sun.position.set(16, 36, 98)
      this.engine.sun.target.position.set(0, 0, 80)
      this.ctx.audio.victory()
    }
    if (this.podiumAt !== null) {
      this.arena.podium.updateCamera(this.engine.camera, dt, now - this.podiumAt, this.particles)
    } else {
      this.arena.rigs.forEach((rig, id) => {
        const t = this.logic.towers.get(id)!
        updateTower(rig, t.hits, now, dt, this.logic.hitsPerSegment)
        if (this.settleAt === null && now - rig.lastHit > 0.23) rig.char.setAnimation('idle', 1)
      })
    }
    this.arena.chars.forEach(ch => ch.update(dt))
    this.particles.update(dt)
    if(this.podiumAt===null){this.framing.update(this.engine.camera,this.arena.root,dt);this.backdrop.update(now)}
    this.engine.render()
    this.drawHud()
  }

  private drawHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)
    const ranks = this.ranks()
    if (this.podiumAt !== null) {
      three.drawPodiumHud(g, '積木塔粉碎賽', this.ctx.players, ranks, width, height)
      return
    }
    draw.timerBar(g, Math.max(0, this.ctx.duration - this.now), this.ctx.duration)
    draw.roundRect(g, 36, 100, 480, 50, 25, 'rgba(15,23,42,0.82)', '#fbbf24', 3)
    draw.text(g, '累計敲擊破壞一節｜最快清空獲勝', 276, 126, 24)
    if (this.settleAt !== null) {
      const winner = this.logic.winnerId ? this.ctx.player(this.logic.winnerId)?.name : null
      draw.roundRect(g, 640, 155, 640, 72, 30, 'rgba(15,23,42,0.9)', '#fbbf24', 4)
      draw.text(g, winner ? winner + ' 率先擊破！' : '時間到！', 960, 191, 36)
    }
    three.drawHudRankBar(g, this.ctx.players, ranks, width, height)
  }

  pause() { this.paused = true; this.ctx.audio.pauseBgm() }
  resume() { this.paused = false; if (this.started && this.settleAt === null) this.ctx.audio.resumeBgm() }
  onPlayerDisconnected() { /* 離散輸入；保留已取得的分數 */ }
  onPlayerReconnected(id: string) {
    this.ctx.sendToPlayers({ locked: this.settleAt !== null, score: (this.logic.scores()[id] ?? 0) + ' / ' + this.logic.totalHits + ' 擊', prompt: this.settleAt === null ? '繼續連打！' : '遊戲結束' }, [id])
  }
  getResult() {
    if (this.podiumAt === null || this.now - this.podiumAt < PODIUM_SEC) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }
  destroy() { this.destroyed = true; this.ctx.audio.stopBgm(); this.particles?.dispose(); this.engine?.dispose() }
}

export default defineGame({
  gameId: '113-tower-smash',
  thumbnail: '🔨',
  instructions: ({ hitsPerSegment }) => [
    '快速連按手機大按鈕，敲自己的積木塔。',
    hitsPerSegment ? `敲 ${hitsPerSegment} 下打掉一節，共 ${SEGMENTS} 節。` : `積木塔有 ${SEGMENTS} 節，連續敲就能一節節打掉。`,
    '先打光的人贏！時間到比誰敲得多，一樣多就平手。',
  ],
  controller: { type: 'single-button', label: '敲！' },
  scoring: { unit: '擊' },
  create: ctx => new TowerSmash(ctx),
})
