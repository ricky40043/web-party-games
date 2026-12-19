import * as THREE from 'three'
import { defineGame, draw, three, type Canvas2D, type GameContext, type MiniGame, type PlayerInput, type RosterPlayer } from '@/sdk'
import {
  BOT_PROFILES,
  BombermanLogic,
  CELL_CRUSH,
  CELL_HARD,
  CELL_SOFT,
  DEFAULT_BOMB_FUSE,
  type BomberPlayer,
  type BombermanEvent,
  type PowerUpType,
} from './logic'

const CELL_UNIT = 1.4

interface FloatingText {
  wx: number
  wy: number
  wz: number
  text: string
  color: string
  life: number
  maxLife: number
}

const ITEM_META: Record<PowerUpType, { icon: string; bg: string; hex: number; label: string }> = {
  bomb: { icon: '💣', bg: '#3b82f6', hex: 0x3b82f6, label: '炸彈+1' },
  flame: { icon: '🔥', bg: '#f97316', hex: 0xf97316, label: '火力+1' },
  speed: { icon: '⚡', bg: '#eab308', hex: 0xeab308, label: '速度+1' },
  kick: { icon: '🥾', bg: '#a855f7', hex: 0xa855f7, label: '踢炸彈' },
  shield: { icon: '🛡️', bg: '#06b6d4', hex: 0x06b6d4, label: '護盾' },
}

const BOT_CHARACTERS = ['bear', 'cat', 'fox'] as const

class BombermanGame implements MiniGame {
  private logic!: BombermanLogic
  private engine!: three.PartyThreeEngine
  private assets?: three.AssetManager
  private particles!: three.ParticleSystem
  private c!: Canvas2D

  private chars = new Map<string, three.PartyCharacter>()
  private rings = new Map<string, THREE.Mesh>()
  private shields = new Map<string, THREE.Mesh>()
  private softMeshes = new Map<string, THREE.Mesh>()
  private crushMeshes = new Map<string, THREE.Mesh>()
  private warningMeshes = new Map<string, THREE.Mesh>()
  private bombMeshes = new Map<number, THREE.Group>()
  private itemMeshes = new Map<number, THREE.Group>()
  private flameGroup = new THREE.Group()

  private bombTemplate: THREE.Object3D | null = null
  private softGeo = new THREE.BoxGeometry(CELL_UNIT * 0.9, CELL_UNIT * 0.82, CELL_UNIT * 0.9)
  private softMat = new THREE.MeshStandardMaterial({ color: 0xc26d3a, roughness: 0.82, metalness: 0.05 })
  private crushGeo = new THREE.BoxGeometry(CELL_UNIT * 0.96, CELL_UNIT * 1.15, CELL_UNIT * 0.96)
  private crushMat = new THREE.MeshStandardMaterial({ color: 0x3f3f46, emissive: 0x7f1d1d, emissiveIntensity: 0.35, roughness: 0.6 })
  private warnGeo = new THREE.PlaneGeometry(CELL_UNIT * 0.92, CELL_UNIT * 0.92)
  private flameBoxGeo = new THREE.BoxGeometry(CELL_UNIT * 0.72, CELL_UNIT * 0.9, CELL_UNIT * 0.72)
  private flameOuterMat = new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.82 })
  private flameInnerMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.95 })

  private now = 0
  private started = false
  private destroyed = false
  private floats: FloatingText[] = []
  private hurryBannerAt = -9
  private dirty = new Set<string>()
  private lastSent = new Map<string, number>()

  constructor(private ctx: GameContext) {}

  private cellToWorld(gx: number, gy: number): { x: number; z: number } {
    return {
      x: (gx - (this.logic.cols - 1) / 2) * CELL_UNIT,
      z: (gy - (this.logic.rows - 1) / 2) * CELL_UNIT,
    }
  }

  private posToWorld(gxFloat: number, gyFloat: number): { x: number; z: number } {
    return {
      x: (gxFloat - this.logic.cols / 2) * CELL_UNIT,
      z: (gyFloat - this.logic.rows / 2) * CELL_UNIT,
    }
  }

  initialize() {
    const fuseMs = this.ctx.options?.bombFuseMs
    const bombFuse = fuseMs ? fuseMs / 1000 : DEFAULT_BOMB_FUSE
    const softPct = this.ctx.options?.softDensityPct
    const softDensity = softPct ? softPct / 100 : 0.65
    const mapSize = typeof this.ctx.options?.mapSize === 'number' ? this.ctx.options.mapSize : 0

    this.logic = new BombermanLogic(
      this.ctx.players.map((p) => p.id),
      this.ctx.duration,
      this.ctx.random,
      { bombFuse, softDensity, mapSize },
    )

    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x1e293b,
      skyBottom: 0x0f172a,
      fogColor: 0x131c31,
      fogNear: 48,
      fogFar: 130,
      fov: 40,
    })

    // 依棋盤大小動態設定經典 3D 俯斜視角（既有滿滿立體感、又保證整張棋盤置中不擋左右 HUD！）
    const spanX = this.logic.cols * CELL_UNIT
    const spanZ = this.logic.rows * CELL_UNIT
    const camScale = Math.max(spanX / 21, spanZ / 16)
    this.engine.camera.position.set(0, 24.5 * camScale, 15.2 * camScale)
    this.engine.camera.lookAt(0, 0, 0.8)

    this.assets = new three.AssetManager('detailed')
    this.engine.scene.add(this.assets.root)
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)
    this.engine.scene.add(this.flameGroup)

    this.buildArena3D()
    this.buildPlayers3D()

    this.c = this.ctx.createCanvas()
    this.sync3D(0)
    this.engine.render()
    this.renderHud()
  }

  async loadAssets() {
    if (!this.assets || !this.engine.renderer) return
    await Promise.allSettled([
      this.assets.loadGltf('prop.bomb.01').then((gltf) => {
        if (!this.destroyed) this.bombTemplate = gltf.scene
      }),
      this.assets.applyHdri(this.engine.scene, 'hdri.day.01', { asBackground: false }),
    ])
    if (!this.destroyed) this.engine.render()
  }

  private buildArena3D() {
    const cols = this.logic.cols
    const rows = this.logic.rows
    const boardW = cols * CELL_UNIT
    const boardD = rows * CELL_UNIT

    // 外圍底座平台
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(boardW + 1.6, 1.0, boardD + 1.6),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, metalness: 0.15 }),
    )
    base.position.y = -0.55
    base.receiveShadow = true
    this.engine.scene.add(base)

    // 棋盤雙色草地地板方格
    const floorGeo = new THREE.PlaneGeometry(CELL_UNIT, CELL_UNIT)
    const floorA = new THREE.MeshStandardMaterial({ color: 0x2f7d57, roughness: 0.9 })
    const floorB = new THREE.MeshStandardMaterial({ color: 0x266b49, roughness: 0.9 })

    // 3D 立體鋼鐵硬牆與頂蓋
    const hardBodyGeo = new THREE.BoxGeometry(CELL_UNIT * 0.96, CELL_UNIT * 0.92, CELL_UNIT * 0.96)
    const hardCapGeo = new THREE.BoxGeometry(CELL_UNIT * 0.82, CELL_UNIT * 0.16, CELL_UNIT * 0.82)
    const hardMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.35 })
    const hardCapMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.38, metalness: 0.45 })

    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const w = this.cellToWorld(x, y)
        const tile = new THREE.Mesh(floorGeo, (x + y) % 2 === 0 ? floorA : floorB)
        tile.rotation.x = -Math.PI / 2
        tile.position.set(w.x, 0.01, w.z)
        tile.receiveShadow = true
        this.engine.scene.add(tile)

        const cell = this.logic.grid[y]![x]!
        if (cell === CELL_HARD) {
          const wall = new THREE.Mesh(hardBodyGeo, hardMat)
          wall.position.set(w.x, CELL_UNIT * 0.46, w.z)
          wall.castShadow = true
          wall.receiveShadow = true
          const cap = new THREE.Mesh(hardCapGeo, hardCapMat)
          cap.position.set(w.x, CELL_UNIT * 0.96, w.z)
          this.engine.scene.add(wall, cap)
        } else if (cell === CELL_SOFT) {
          const brick = new THREE.Mesh(this.softGeo, this.softMat)
          brick.position.set(w.x, CELL_UNIT * 0.41, w.z)
          brick.castShadow = true
          brick.receiveShadow = true
          this.engine.scene.add(brick)
          this.softMeshes.set(`${x},${y}`, brick)
        }
      }
    }
  }

  /** 每位真人玩家都使用大廳選好的真實 PartyCharacter 本尊角色！ */
  private buildPlayers3D() {
    this.logic.players.forEach((bp, i) => {
      const human = this.ctx.player(bp.id)
      const botProf = BOT_PROFILES.find((b) => b.id === bp.id)
      const roster: RosterPlayer = human ?? {
        id: bp.id,
        name: botProf?.name ?? '電腦',
        avatar: '',
        color: 'blue',
        hex: botProf?.hex ?? '#38bdf8',
        character: BOT_CHARACTERS[i % BOT_CHARACTERS.length]!,
        emoji: botProf?.emoji ?? '🤖',
      }

      const ch = new three.PartyCharacter(roster, i)
      ch.root.scale.setScalar(0.86)
      this.engine.scene.add(ch.root)
      this.chars.set(bp.id, ch)

      // 腳下玩家辨識色光環
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.45, 0.62, 24),
        new THREE.MeshBasicMaterial({ color: roster.hex, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
      )
      ring.rotation.x = -Math.PI / 2
      ring.position.y = 0.04
      this.engine.scene.add(ring)
      this.rings.set(bp.id, ring)

      // 3D 護盾光球
      const shield = new THREE.Mesh(
        new THREE.SphereGeometry(0.92, 16, 12),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.3, side: THREE.DoubleSide }),
      )
      shield.visible = false
      this.engine.scene.add(shield)
      this.shields.set(bp.id, shield)
    })
  }

  start() {
    this.started = true
    this.ctx.audio.go()
    this.ctx.audio.startBgm(130)
    for (const p of this.ctx.players) this.dirty.add(p.id)
    this.syncPhones(true)
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.logic.over) return
    const d = input.inputData ?? {}
    if (input.inputType === 'axis') {
      this.logic.setStick(input.playerId, Number(d.x) || 0, Number(d.y) || 0)
    } else if (input.inputType === 'press' && d.id === 'a') {
      const ev = this.logic.placeBomb(input.playerId)
      if (ev) this.handleEvents([ev])
    }
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))
    if (this.started && !this.logic.over) {
      const events = this.logic.step(safeDt, now)
      if (events.length > 0) this.handleEvents(events)
      this.syncPhones(false)
    }
    this.updateFloats(safeDt)
    this.sync3D(safeDt)
    this.particles.update(safeDt)
    this.engine.render()
    this.renderHud()
  }

  pause() {
    this.ctx.audio.pauseBgm()
  }

  resume() {
    this.ctx.audio.resumeBgm()
  }

  onPlayerDisconnected(playerId: string) {
    this.logic.setStick(playerId, 0, 0)
  }

  getResult() {
    if (!this.logic.over) return null
    return {
      scores: this.logic.scores(),
      details: this.logic.details(),
    }
  }

  destroy() {
    this.destroyed = true
    this.ctx.audio.stopBgm()
    for (const ch of this.chars.values()) ch.root.removeFromParent()
    this.chars.clear()
    this.particles.dispose()
    this.assets?.dispose()
    this.softGeo.dispose()
    this.softMat.dispose()
    this.crushGeo.dispose()
    this.crushMat.dispose()
    this.warnGeo.dispose()
    this.flameBoxGeo.dispose()
    this.flameOuterMat.dispose()
    this.flameInnerMat.dispose()
    this.engine?.dispose()
  }

  private profileOf(id: string): { name: string; hex: string; emoji: string; isBot: boolean } {
    const human: RosterPlayer | undefined = this.ctx.player(id)
    if (human) return { name: human.name, hex: human.hex, emoji: human.emoji, isBot: false }
    const bot = BOT_PROFILES.find((b) => b.id === id)
    if (bot) return { name: bot.name, hex: bot.hex, emoji: bot.emoji, isBot: true }
    return { name: '?', hex: '#94a3b8', emoji: '🙂', isBot: false }
  }

  private handleEvents(events: BombermanEvent[]) {
    for (const e of events) {
      if (e.type === 'bombPlace') {
        this.ctx.audio.beep(260, 0.08, 'triangle', 0.22)
      } else if (e.type === 'bombKick') {
        this.ctx.audio.whoosh()
      } else if (e.type === 'explode') {
        this.ctx.audio.hit()
        this.ctx.audio.beep(e.chain ? 130 : 92, 0.2, 'sawtooth', 0.28)
        for (const c of e.cells) {
          const w = this.cellToWorld(c.gx, c.gy)
          this.particles.spawnSparks(w.x, 0.6, w.z, e.chain ? 0xfef08a : 0xf97316, 4)
        }
      } else if (e.type === 'pickup') {
        this.ctx.audio.score()
        const meta = ITEM_META[e.item]
        const w = this.cellToWorld(e.gx, e.gy)
        this.floats.push({ wx: w.x, wy: 1.8, wz: w.z, text: `${meta.icon} ${meta.label}`, color: '#fef08a', life: 0.95, maxLife: 0.95 })
        this.dirty.add(e.playerId)
      } else if (e.type === 'shieldBreak') {
        this.ctx.audio.beep(520, 0.14, 'sine', 0.25)
        const w = this.cellToWorld(e.gx, e.gy)
        this.floats.push({ wx: w.x, wy: 2.0, wz: w.z, text: '🛡️ 護盾抵擋!', color: '#38bdf8', life: 1.0, maxLife: 1.0 })
        this.dirty.add(e.playerId)
      } else if (e.type === 'eliminate') {
        this.ctx.audio.fail()
        const w = this.cellToWorld(e.gx, e.gy)
        const prof = this.profileOf(e.playerId)
        this.particles.spawnSparks(w.x, 1.0, w.z, new THREE.Color(prof.hex).getHex(), 16)
        this.floats.push({ wx: w.x, wy: 2.1, wz: w.z, text: `${prof.name} 淘汰!`, color: '#fca5a5', life: 1.25, maxLife: 1.25 })
        this.dirty.add(e.playerId)
        if (e.killerId) this.dirty.add(e.killerId)
      } else if (e.type === 'hurryUp') {
        this.hurryBannerAt = this.now
        this.ctx.audio.beep(660, 0.12, 'sawtooth', 0.26)
        this.ctx.audio.beep(440, 0.22, 'sawtooth', 0.26)
      } else if (e.type === 'crushDrop') {
        this.ctx.audio.beep(110, 0.08, 'square', 0.14)
      }
    }
  }

  private syncPhones(force: boolean) {
    for (const p of this.ctx.players) {
      const bp = this.logic.player(p.id)
      if (!bp) continue
      const last = this.lastSent.get(p.id) ?? -9
      if (!force && !this.dirty.has(p.id) && this.now - last < 0.8) continue
      this.dirty.delete(p.id)
      this.lastSent.set(p.id, this.now)

      if (!bp.alive) {
        this.ctx.sendToPlayers({ prompt: `💀 已淘汰（擊殺 ${bp.kills}｜拆磚 ${bp.bricksBroken}）觀戰中`, locked: true }, [p.id])
      } else {
        const extras = [bp.canKick ? '🥾踢彈' : '', bp.shield ? '🛡️護盾' : ''].filter(Boolean).join(' ')
        this.ctx.sendToPlayers(
          {
            prompt: `💣${bp.maxBombs} 🔥${bp.flameRange} ⚡+${bp.speedLevel}${extras ? ' ' + extras : ''}｜擊殺 ${bp.kills}`,
            locked: false,
          },
          [p.id],
        )
      }
    }
  }

  private updateFloats(dt: number) {
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i]!
      f.wy += dt * 1.4
      f.life -= dt
      if (f.life <= 0) this.floats.splice(i, 1)
    }
  }

  private sync3D(dt: number) {
    // 1. 軟磚破壞與落石塊更新
    for (const [key, mesh] of this.softMeshes) {
      const [xs, ys] = key.split(',')
      if (this.logic.grid[Number(ys)]?.[Number(xs)] !== CELL_SOFT) {
        mesh.removeFromParent()
        this.softMeshes.delete(key)
      }
    }
    for (let y = 0; y < this.logic.rows; y++) {
      for (let x = 0; x < this.logic.cols; x++) {
        if (this.logic.grid[y]![x] === CELL_CRUSH) {
          const key = `${x},${y}`
          if (!this.crushMeshes.has(key)) {
            const w = this.cellToWorld(x, y)
            const m = new THREE.Mesh(this.crushGeo, this.crushMat)
            m.position.set(w.x, CELL_UNIT * 0.58, w.z)
            m.castShadow = true
            this.engine.scene.add(m)
            this.crushMeshes.set(key, m)
          }
        }
      }
    }

    // 2. 落石警戒框
    const warnKeys = new Set(this.logic.crushWarnings.map((w) => `${w.gx},${w.gy}`))
    for (const [k, m] of this.warningMeshes) {
      if (!warnKeys.has(k)) {
        m.removeFromParent()
        this.warningMeshes.delete(k)
      }
    }
    for (const w of this.logic.crushWarnings) {
      const key = `${w.gx},${w.gy}`
      let m = this.warningMeshes.get(key)
      if (!m) {
        m = new THREE.Mesh(this.warnGeo, new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.65, side: THREE.DoubleSide }))
        m.rotation.x = -Math.PI / 2
        const pos = this.cellToWorld(w.gx, w.gy)
        m.position.set(pos.x, 0.05, pos.z)
        this.engine.scene.add(m)
        this.warningMeshes.set(key, m)
      }
      ;(m.material as THREE.MeshBasicMaterial).opacity = Math.floor(this.now * 16) % 2 === 0 ? 0.72 : 0.28
    }

    // 3. 3D 炸彈
    const bombIds = new Set(this.logic.bombs.map((b) => b.id))
    for (const [id, g] of this.bombMeshes) {
      if (!bombIds.has(id)) {
        g.removeFromParent()
        this.bombMeshes.delete(id)
      }
    }
    for (const b of this.logic.bombs) {
      let g = this.bombMeshes.get(b.id)
      if (!g) {
        g = new THREE.Group()
        if (this.bombTemplate) {
          g.add(three.fitStaticProp(this.bombTemplate.clone(true), CELL_UNIT * 0.88))
        } else {
          const body = new THREE.Mesh(
            new THREE.SphereGeometry(CELL_UNIT * 0.38, 16, 12),
            new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.35, metalness: 0.4 }),
          )
          body.position.y = CELL_UNIT * 0.38
          body.castShadow = true
          const spark = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), new THREE.MeshBasicMaterial({ color: 0xfef08a }))
          spark.position.set(0.18, CELL_UNIT * 0.82, 0)
          g.add(body, spark)
        }
        this.engine.scene.add(g)
        this.bombMeshes.set(b.id, g)
      }
      const w = this.posToWorld(b.x, b.y)
      g.position.set(w.x, 0.02, w.z)
      const urgency = 1 - Math.max(0, b.fuse / b.maxFuse)
      const pulse = 1 + Math.sin(this.now * (6 + urgency * 18) * Math.PI) * (0.08 + urgency * 0.12)
      g.scale.setScalar(pulse)
    }

    // 4. 3D 火焰光柱
    while (this.flameGroup.children.length > 0) {
      this.flameGroup.remove(this.flameGroup.children[0]!)
    }
    for (const f of this.logic.flames) {
      const w = this.cellToWorld(f.gx, f.gy)
      const ratio = Math.max(0.1, f.remaining / f.maxDuration)
      const outer = new THREE.Mesh(this.flameBoxGeo, this.flameOuterMat)
      outer.position.set(w.x, CELL_UNIT * 0.45, w.z)
      outer.scale.set(0.75 + ratio * 0.4, 0.6 + ratio * 0.7, 0.75 + ratio * 0.4)
      const inner = new THREE.Mesh(this.flameBoxGeo, this.flameInnerMat)
      inner.position.set(w.x, CELL_UNIT * 0.45, w.z)
      inner.scale.set(0.45 + ratio * 0.25, 0.8 + ratio * 0.5, 0.45 + ratio * 0.25)
      this.flameGroup.add(outer, inner)
    }

    // 5. 3D 懸浮自轉道具
    const itemIds = new Set(this.logic.powerUps.map((u) => u.id))
    for (const [id, g] of this.itemMeshes) {
      if (!itemIds.has(id)) {
        g.removeFromParent()
        this.itemMeshes.delete(id)
      }
    }
    for (const u of this.logic.powerUps) {
      let g = this.itemMeshes.get(u.id)
      if (!g) {
        g = new THREE.Group()
        const meta = ITEM_META[u.type]
        const gem = new THREE.Mesh(
          new THREE.OctahedronGeometry(CELL_UNIT * 0.32, 0),
          new THREE.MeshStandardMaterial({ color: meta.hex, emissive: meta.hex, emissiveIntensity: 0.45, roughness: 0.25 }),
        )
        gem.position.y = CELL_UNIT * 0.45
        g.add(gem)
        this.engine.scene.add(g)
        this.itemMeshes.set(u.id, g)
      }
      const w = this.cellToWorld(u.gx, u.gy)
      g.position.set(w.x, Math.sin(this.now * 5 + u.id) * 0.18, w.z)
      g.rotation.y = this.now * 2.4 + u.id
    }

    // 6. 所有玩家本尊 PartyCharacter 3D 角色同步
    for (const bp of this.logic.players) {
      const ch = this.chars.get(bp.id)
      const ring = this.rings.get(bp.id)
      const shield = this.shields.get(bp.id)
      if (!ch || !ring || !shield) continue

      const isInvuln = this.now < bp.invulnUntil
      const blinkHide = isInvuln && Math.floor(this.now * 18) % 2 === 0
      const visible = bp.alive && !blinkHide
      ch.root.visible = visible
      ring.visible = bp.alive
      shield.visible = bp.alive && bp.shield

      if (!bp.alive) continue
      const w = this.posToWorld(bp.x, bp.y)
      ch.root.position.set(w.x, 0.02, w.z)
      ring.position.set(w.x, 0.04, w.z)
      shield.position.set(w.x, 0.9, w.z)

      const moving = Math.hypot(bp.stickX, bp.stickY) > 0.18 || (bp.isBot && Math.hypot(bp.botDirX, bp.botDirY) > 0.1)
      ch.setFacing(Math.atan2(bp.faceX, bp.faceY))
      ch.setAnimation(moving ? 'run' : 'idle', 1.2)
      ch.update(dt)
    }
  }

  private project2D(wx: number, wy: number, wz: number): { x: number; y: number } | null {
    const v = new THREE.Vector3(wx, wy, wz)
    v.project(this.engine.camera)
    if (v.z < -1 || v.z > 1) return null
    return {
      x: (v.x * 0.5 + 0.5) * draw.W,
      y: (-v.y * 0.5 + 0.5) * draw.H,
    }
  }

  private renderHud() {
    const { g } = this.c
    g.clearRect(0, 0, draw.W, draw.H)

    if (this.logic.hurryUpActive) {
      const hurryPulse = 0.5 + 0.5 * Math.sin(this.now * 8)
      g.strokeStyle = `rgba(239, 68, 68, ${0.4 + hurryPulse * 0.5})`
      g.lineWidth = 14
      g.strokeRect(7, 7, draw.W - 14, draw.H - 14)
    }

    // 3D 道具浮動圖示（讓玩家一眼認出地上道具種類）
    for (const u of this.logic.powerUps) {
      const w = this.cellToWorld(u.gx, u.gy)
      const pt = this.project2D(w.x, 1.35, w.z)
      if (!pt) continue
      const meta = ITEM_META[u.type]
      draw.roundRect(g, pt.x - 18, pt.y - 18, 36, 36, 10, meta.bg, '#ffffff', 2)
      draw.text(g, meta.icon, pt.x, pt.y + 1, 20)
    }

    // 3D 角色頭頂名字標籤
    for (const bp of this.logic.players) {
      if (!bp.alive) continue
      const w = this.posToWorld(bp.x, bp.y)
      const pt = this.project2D(w.x, 2.25, w.z)
      if (!pt) continue
      const prof = this.profileOf(bp.id)
      draw.roundRect(g, pt.x - 46, pt.y - 13, 92, 24, 12, 'rgba(15, 23, 42, 0.85)', prof.hex, 2)
      draw.text(g, prof.name.slice(0, 6), pt.x, pt.y - 1, 14, '#ffffff', 'center', 800)
    }

    // 浮動文字
    for (const f of this.floats) {
      const pt = this.project2D(f.wx, f.wy, f.wz)
      if (!pt) continue
      g.save()
      g.globalAlpha = Math.min(1, (f.life / f.maxLife) * 1.6)
      draw.text(g, f.text, pt.x, pt.y, 24, f.color, 'center', 900)
      g.restore()
    }

    // 頂部時間條、標題與道具圖例
    const left = Math.max(0, this.logic.duration - this.now)
    draw.timerBar(g, left, this.logic.duration)

    const aliveCount = this.logic.players.filter((p) => p.alive).length
    draw.roundRect(g, 24, 24, 340, 72, 18, 'rgba(15,23,42,0.84)', '#475569', 2)
    draw.text(g, `💣 3D 炸彈超人｜存活 ${aliveCount}/${this.logic.players.length}`, 194, 48, 22, '#ffffff', 'center', 900)
    draw.text(g, `棋盤 ${this.logic.mapLabel}`, 194, 76, 15, '#93c5fd', 'center', 700)

    draw.roundRect(g, draw.W - 344, 24, 320, 72, 18, 'rgba(15,23,42,0.84)', '#475569', 2)
    draw.text(g, '💣彈 🔥火 ⚡速 🥾踢 🛡️盾', draw.W - 184, 60, 21, '#e2e8f0', 'center', 800)

    // 左右各 4 張玩家狀態卡片
    const leftPlayers = this.logic.players.slice(0, 4)
    const rightPlayers = this.logic.players.slice(4, 8)
    this.renderPlayerCards(g, leftPlayers, 24)
    this.renderPlayerCards(g, rightPlayers, draw.W - 314)

    if (this.now - this.hurryBannerAt >= 0 && this.now - this.hurryBannerAt < 2.6) {
      draw.roundRect(g, draw.W / 2 - 280, 128, 560, 76, 22, 'rgba(185,28,28,0.92)', '#fef08a', 4)
      draw.text(g, '⚠️ HURRY UP！落石縮圈開始！', draw.W / 2, 166, 32, '#fef08a', 'center', 900)
    }

    if (this.logic.over) {
      const survivors = this.logic.players.filter((p) => p.alive)
      const headline =
        survivors.length === 1
          ? `🏆 ${this.profileOf(survivors[0]!.id).name} 獲勝！`
          : survivors.length > 1
            ? '⏱️ 時間到！依生存與擊殺計分'
            : '💥 全員同歸於盡！'
      draw.roundRect(g, draw.W / 2 - 340, draw.H / 2 - 70, 680, 140, 28, 'rgba(15,23,42,0.94)', '#fde047', 4)
      draw.text(g, headline, draw.W / 2, draw.H / 2, 42, '#fde047', 'center', 900)
    }
  }

  private renderPlayerCards(g: CanvasRenderingContext2D, list: BomberPlayer[], x: number) {
    const cardW = 290
    const cardH = 212
    const gap = 18
    const startY = 122

    list.forEach((bp, i) => {
      const y = startY + i * (cardH + gap)
      const prof = this.profileOf(bp.id)
      const bg = bp.alive ? 'rgba(15,23,42,0.82)' : 'rgba(15,23,42,0.45)'
      const border = bp.alive ? prof.hex : '#475569'
      draw.roundRect(g, x, y, cardW, cardH, 18, bg, border, bp.alive ? 3 : 2)

      g.save()
      if (!bp.alive) g.globalAlpha = 0.5

      g.beginPath()
      g.arc(x + 42, y + 44, 24, 0, Math.PI * 2)
      g.fillStyle = prof.hex
      g.fill()
      g.lineWidth = 3
      g.strokeStyle = '#ffffff'
      g.stroke()
      draw.text(g, prof.emoji, x + 42, y + 46, 26)

      draw.text(g, prof.name.slice(0, 8), x + 80, y + 36, 22, '#ffffff', 'left', 800)
      draw.text(g, bp.alive ? '● 存活中' : '✖ 已淘汰', x + 80, y + 64, 16, bp.alive ? '#4ade80' : '#f87171', 'left', 700)

      draw.roundRect(g, x + 16, y + 92, cardW - 32, 46, 12, 'rgba(30,41,59,0.9)')
      draw.text(g, `💣 ${bp.maxBombs}   🔥 ${bp.flameRange}   ⚡ +${bp.speedLevel}`, x + cardW / 2, y + 115, 22, '#f8fafc', 'center', 800)

      const badges = [bp.canKick ? '🥾 踢炸彈' : '', bp.shield ? '🛡️ 護盾' : ''].filter(Boolean).join('  ')
      draw.text(g, badges || '無特殊道具', x + 20, y + 164, 17, badges ? '#38bdf8' : '#64748b', 'left', 700)
      draw.text(g, `💀 ${bp.kills} 殺｜🧱 ${bp.bricksBroken}`, x + cardW - 18, y + 190, 17, '#fde047', 'right', 800)
      g.restore()
    })
  }
}

export default defineGame({
  gameId: '301-bomberman',
  thumbnail: '💣',
  instructions: [
    '左手搖桿控制你的 3D 角色在立體棋盤中移動，右手大按鈕放炸彈！',
    '十字火焰可炸毀軟磚並連鎖引爆其他炸彈，搶撿炸彈+1、火力+1、速度+1、踢炸彈與護盾道具。',
    '最後 25 秒啟動 Hurry Up 螺旋落石縮圈，活到最後或拿下最高生存擊殺分即可獲勝！',
  ],
  controller: {
    type: 'joystick',
    actionButton: '💣\n放炸彈',
  },
  scoring: {
    lowerIsBetter: false,
    unit: '生存分',
  },
  create: (ctx) => new BombermanGame(ctx),
})
