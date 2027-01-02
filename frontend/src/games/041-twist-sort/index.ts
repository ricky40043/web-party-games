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
import {
  BASKETS,
  basketFor,
  CATEGORY_LABEL,
  generateItems,
  TwistSortLogic,
  type Category,
  type Item,
} from './logic'
import {
  BASKET_CSS,
  BASKET_HEX,
  buildFactoryScene,
  CHUTE_PIVOT_Y,
  create3DItemMesh,
  FUNNEL_ENTRY_Y,
  SPOUT_TOP_Y,
  type FactorySceneRefs,
  type StationRig,
} from './scene3d'

/** 落地後再等一下才判定，讓「落地那一刻」的輸入有時間抵達 */
const GRACE = 0.12
/** 物品從導流口飛進籃子的動畫秒數 */
const FLY = 0.34
/** 賽後 3D 頒獎台展示秒數 */
const PODIUM_SEC = 5.5

interface Flight3D {
  playerId: string
  item: Item
  basket: number
  correct: boolean
  at: number
  settled: boolean
  startPos: THREE.Vector3
  endPos: THREE.Vector3
  mesh: THREE.Group
}

class TwistSort implements MiniGame {
  private logic!: TwistSortLogic
  private engine!: three.PartyThreeEngine
  private factory!: FactorySceneRefs
  private particles!: three.ParticleSystem
  private podium!: three.PodiumRig
  private chars = new Map<string, three.PartyCharacter>()
  private fallingMeshes = new Map<string, Record<Category, THREE.Group>>()
  private hud!: Canvas2D

  private now = 0
  private started = false
  private destroyed = false
  private preTime = 0
  private preLastMs = 0
  private anchorMs = 0
  private anchorSec = 0
  private podiumStartAt: number | null = null

  private flights: Flight3D[] = []
  private camPos = new THREE.Vector3()
  private camLook = new THREE.Vector3()

  constructor(private ctx: GameContext) {}

  initialize() {
    this.logic = new TwistSortLogic(
      this.ctx.players.map((p) => p.id),
      generateItems(this.ctx.random, this.ctx.duration, (this.ctx.options?.dropGapMs ?? 250) / 1000),
      this.ctx.duration,
    )

    // 1. 建立 Three.js 派對 3D 引擎（明亮玩具工廠天空與柔和霧效）
    this.engine = new three.PartyThreeEngine(this.ctx.stage, {
      skyTop: 0x1d4ed8,
      skyBottom: 0xbae6fd,
      fogColor: 0xdbeafe,
      fogNear: 48,
      fogFar: 150,
      fov: 44,
    })

    // 2. 建立派對玩具分揀工廠與 1～8 座 3D 分揀機台
    this.factory = buildFactoryScene(this.ctx.players, this.ctx.random)
    this.engine.scene.add(this.factory.root)

    // 3. 為每座機台預先掛載三種分類的掉落 3D 物品（零執行期 GC）
    this.factory.stations.forEach((rig, id) => {
      this.chars.set(id, rig.char)
      const map: Record<Category, THREE.Group> = {
        fruit: create3DItemMesh('fruit'),
        can: create3DItemMesh('can'),
        paper: create3DItemMesh('paper'),
      }
      for (const cat of BASKETS) {
        map[cat].visible = false
        rig.fallingContainer.add(map[cat])
      }
      this.fallingMeshes.set(id, map)
    })

    // 4. 3D 粒子系統與賽後 3D 頒獎台
    this.particles = new three.ParticleSystem(this.ctx.random)
    this.engine.scene.add(this.particles.group)

    this.podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))
    this.engine.scene.add(this.podium.group)

    // 5. 透明 2D HUD 疊加層
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'

    // 6. 初始開場運鏡位置
    this.camPos.copy(this.factory.camIntroPos)
    this.camLook.copy(this.factory.camIntroLook)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)

    // 賽前預覽動畫（倒數期間展現運轉中的工廠與呼吸中的 3D 動物）
    this.preLastMs = performance.now()
    const preTick = (t: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (t - this.preLastMs) / 1000))
      this.preLastMs = t
      this.preTime += dt
      this.updateAmbient(dt, this.preTime)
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
    this.anchorMs = this.ctx.now()
    this.anchorSec = 0
    this.ctx.audio.go()
    this.ctx.audio.startBgm(144)
    const first = this.logic.items[0]
    this.ctx.sendToPlayers({
      prompt: `左右傾斜轉動漏斗出口！${first ? `第一個：${first.emoji}` : ''}`,
      score: '0 分',
      locked: false,
    })
  }

  onPlayerInput(input: PlayerInput) {
    if (input.inputType !== 'tilt') return
    if (this.podiumStartAt !== null) return
    const x = Number(input.inputData?.x)
    this.logic.setTilt(input.playerId, x, this.ctx.inputTime(input))
  }

  update(dt: number, now: number) {
    this.now = now
    const safeDt = Math.min(0.05, Math.max(0, dt))

    if (this.podiumStartAt !== null) {
      // ── 賽後 3D 頒獎台演出階段 ──
      const elapsed = now - this.podiumStartAt
      this.podium.updateCamera(this.engine.camera, safeDt, elapsed, this.particles)
      this.chars.forEach((ch) => ch.update(safeDt))
      this.particles.update(safeDt)
      if (elapsed >= PODIUM_SEC) {
        this.ctx.end()
      }
      this.engine.render()
      this.renderHud()
      return
    }

    if (this.started) {
      this.anchorMs = this.ctx.now()
      this.anchorSec = now
      const byTime = now >= this.ctx.duration
      const landings = this.logic.step(
        byTime ? this.ctx.duration : now - GRACE,
        (t) => this.anchorMs - (this.anchorSec - t) * 1000,
      )

      for (const l of landings) {
        const nextItem = this.logic.items[this.logic.next]
        let anyCorrect = false
        for (const r of l.results) {
          anyCorrect ||= r.correct
          const s = this.logic.sorters.get(r.playerId)!
          this.spawnFlight(r.playerId, l.item, r.basket, r.correct, now)
          this.ctx.sendToPlayers(
            {
              prompt: `${r.correct ? '✅ 放對了 +1' : `❌ 放錯了 −1（${CATEGORY_LABEL[l.item.cat]}）`}${nextItem ? `　下一個：${nextItem.emoji}` : ''}`,
              score: `${s.score} 分`,
            },
            [r.playerId],
          )
        }
        if (anyCorrect) {
          this.ctx.audio.score()
        } else {
          this.ctx.audio.fail()
        }
      }

      // 檢查遊戲是否結束 → 進入 3.0 秒 3D 頒獎台
      if (this.logic.isOver(now)) {
        this.enterPodium(now)
        this.engine.render()
        this.renderHud()
        return
      }
    }

    // 更新 3D 工廠環境、所有機台、掉落中物品、飛進籃子動畫與粒子
    this.updateAmbient(safeDt, now)
    this.updateStations(safeDt, now)
    this.updateFlights(safeDt, now)
    this.particles.update(safeDt)
    if (this.started) {
      this.updatePlayCamera(safeDt, now)
    }

    this.engine.render()
    this.renderHud()
  }

  /** 產生從導流板飛向目標籃子的立體 3D 物品 */
  private spawnFlight(playerId: string, item: Item, basket: number, correct: boolean, at: number) {
    const rig = this.factory.stations.get(playerId)
    if (!rig) return
    const startPos = rig.chuteTipWorldPos(new THREE.Vector3())
    const endPos = rig.basketWorldPos(basket, new THREE.Vector3())
    const mesh = create3DItemMesh(item.cat)
    mesh.position.copy(startPos)
    this.engine.scene.add(mesh)
    this.flights.push({
      playerId,
      item,
      basket,
      correct,
      at,
      settled: false,
      startPos,
      endPos,
      mesh,
    })
  }

  /** 更新所有飛行中物品，並在抵達籃口瞬間觸發發光、震動、粒子與動物動畫 */
  private updateFlights(dt: number, now: number) {
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i]
      const t = (now - f.at) / FLY
      if (t < 1) {
        const p = Math.max(0, t)
        f.mesh.position.lerpVectors(f.startPos, f.endPos, p)
        f.mesh.position.y += Math.sin(p * Math.PI) * 0.75
        f.mesh.rotation.x += dt * 9
        f.mesh.rotation.y += dt * 7
        const sc = 1 - p * 0.18
        f.mesh.scale.setScalar(sc)
      } else {
        if (!f.settled) {
          f.settled = true
          this.onFlightLanded(f)
        }
        this.disposeMeshGroup(f.mesh)
        this.engine.scene.remove(f.mesh)
        this.flights.splice(i, 1)
      }
    }
  }

  private onFlightLanded(f: Flight3D) {
    const rig = this.factory.stations.get(f.playerId)
    if (!rig) return
    const b = rig.baskets[f.basket]
    if (b) {
      b.flashTimer = 0.52
      b.flashKind = f.correct ? 'good' : 'bad'
    }
    if (f.correct) {
      this.particles.spawnSparks(f.endPos.x, f.endPos.y + 0.2, f.endPos.z, BASKET_HEX[f.basket], 10)
      this.particles.spawnConfetti(f.endPos.x, f.endPos.y + 0.5, f.endPos.z, 10)
      rig.charAnimState = 'victory'
      rig.charAnimTimer = 0.75
      rig.char.setAnimation('victory', 1.25)
    } else {
      rig.shakeTimer = 0.42
      this.particles.spawnSparks(f.endPos.x, f.endPos.y + 0.2, f.endPos.z, 0xef4444, 8)
      rig.charAnimState = 'hit'
      rig.charAnimTimer = 0.65
      rig.char.setAnimation('hit', 1.2)
    }
  }

  private updateStations(dt: number, now: number) {
    const curItem = this.started ? this.logic.current(now) : undefined
    const fallPr = curItem ? Math.max(0, Math.min(1, (now - curItem.spawn) / (curItem.land - curItem.spawn))) : 0

    this.factory.stations.forEach((rig, id) => {
      const s = this.logic.sorters.get(id)
      const tiltX = s?.tiltX ?? 0

      // 1. 旋轉 3D 導流板（左傾 tiltX < 0 → 繞 +Z 負角 → 指向 -X 左籃水果）
      rig.currentVisualTilt = THREE.MathUtils.lerp(rig.currentVisualTilt, tiltX, Math.min(1, dt * 16))
      rig.chutePivot.rotation.z = rig.currentVisualTilt * 0.72

      const targetBasket = basketFor(tiltX)
      rig.guideMat.color.setHex(BASKET_HEX[targetBasket])
      rig.guideMat.opacity = 0.36 + 0.16 * Math.sin(now * 8)

      // 輸送口齒輪環持續轉動
      rig.gearRing.rotation.z += dt * 1.8

      // 2. 更新三個分類籃的高亮與對錯回饋
      rig.baskets.forEach((b, bIdx) => {
        const isTarget = bIdx === targetBasket
        let scaleTarget = isTarget ? 1.09 : 0.98
        let yOffset = 0

        if (b.flashTimer > 0) {
          b.flashTimer = Math.max(0, b.flashTimer - dt)
          const k = b.flashTimer / 0.52
          if (b.flashKind === 'good') {
            yOffset = Math.sin(k * Math.PI) * 0.32
            scaleTarget = 1.16
            b.bodyMat.emissive.setHex(0x22c55e)
            b.bodyMat.emissiveIntensity = k * 0.95
            b.rimMat.emissive.setHex(0xfef08a)
            b.rimMat.emissiveIntensity = 0.5 + k * 0.8
          } else {
            b.bodyMat.emissive.setHex(0xef4444)
            b.bodyMat.emissiveIntensity = k * 1.1
            b.rimMat.emissive.setHex(0xef4444)
            b.rimMat.emissiveIntensity = k * 1.1
          }
        } else {
          b.bodyMat.emissive.setHex(BASKET_HEX[bIdx])
          b.bodyMat.emissiveIntensity = isTarget ? 0.22 : 0.04
          b.rimMat.emissive.setHex(isTarget ? 0xffffff : BASKET_HEX[bIdx])
          b.rimMat.emissiveIntensity = isTarget ? 0.55 : 0.1
        }

        const curS = b.group.scale.x
        const nextS = THREE.MathUtils.lerp(curS, scaleTarget, Math.min(1, dt * 14))
        b.group.scale.setScalar(nextS)
        b.group.position.y = b.baseY + yOffset
      })

      // 3. 分錯時整個機台震動
      if (rig.shakeTimer > 0) {
        rig.shakeTimer = Math.max(0, rig.shakeTimer - dt)
        const amp = (rig.shakeTimer / 0.42) * 0.24
        rig.shakeGroup.position.x = Math.sin(now * 65) * amp
        rig.shakeGroup.position.z = Math.cos(now * 55) * amp * 0.5
      } else {
        rig.shakeGroup.position.set(0, 0, 0)
      }

      // 4. 更新正在掉落中的 3D 幾何物品
      this.updateFallingItem(rig, id, curItem, fallPr, dt)

      // 5. 更新一旁動物操作員的動畫（結束歡呼/受擊後回到 idle）
      if (rig.charAnimTimer > 0) {
        rig.charAnimTimer = Math.max(0, rig.charAnimTimer - dt)
        if (rig.charAnimTimer === 0 && rig.charAnimState !== 'idle') {
          rig.charAnimState = 'idle'
          rig.char.setAnimation('idle', 1)
        }
      }
      rig.char.update(dt)
    })
  }

  private updateFallingItem(
    _rig: StationRig,
    playerId: string,
    item: Item | undefined,
    pr: number,
    dt: number,
  ) {
    const map = this.fallingMeshes.get(playerId)
    if (!map) return
    for (const cat of BASKETS) {
      const m = map[cat]
      if (!item || item.cat !== cat) {
        m.visible = false
        continue
      }
      m.visible = true
      // 從輸送口加速落進漏斗再到導流口
      const eased = pr * pr
      const y = SPOUT_TOP_Y - (SPOUT_TOP_Y - (CHUTE_PIVOT_Y + 0.35)) * eased
      m.position.set(0, y, 0.15)
      m.rotation.y += dt * 3.6
      m.rotation.x += dt * 2.2
      // 接近漏斗底部時微微縮小進入管內
      const sc = y < FUNNEL_ENTRY_Y ? Math.max(0.55, 1 - ((FUNNEL_ENTRY_Y - y) / 1.4) * 0.45) : 1
      m.scale.setScalar(sc)
    }
  }

  private updateAmbient(dt: number, t: number) {
    for (const g of this.factory.gears) {
      g.mesh.rotation.z += g.speed * dt
    }
    for (const f of this.factory.flags) {
      f.mesh.rotation.z = Math.sin(t * 4.2 + f.phase) * 0.22
    }
  }

  private updateIntroCamera(dt: number) {
    const p = Math.min(1, this.preTime / 2.4)
    const ease = 1 - Math.pow(1 - p, 3)
    this.camPos.lerpVectors(this.factory.camIntroPos, this.factory.camHomePos, ease)
    this.camLook.lerpVectors(this.factory.camIntroLook, this.factory.camHomeLook, ease)
    this.engine.camera.position.lerp(this.camPos, Math.min(1, dt * 8 + 0.2))
    this.engine.camera.lookAt(this.camLook)
  }

  private updatePlayCamera(dt: number, now: number) {
    const swayX = Math.sin(now * 0.45) * 0.35
    const swayY = Math.cos(now * 0.6) * 0.12
    const targetPos = this.factory.camHomePos.clone().add(new THREE.Vector3(swayX, swayY, 0))
    const k = Math.min(1, dt * 5)
    this.camPos.lerp(targetPos, k)
    this.camLook.lerp(this.factory.camHomeLook, k)
    this.engine.camera.position.copy(this.camPos)
    this.engine.camera.lookAt(this.camLook)
  }

  private enterPodium(now: number) {
    this.podiumStartAt = now
    this.ctx.audio.stopBgm()
    this.ctx.audio.victory()
    this.ctx.sendToPlayers({ prompt: '🏆 分揀結束！頒獎典禮！', locked: true })

    // 清理尚未飛完的物品
    for (const f of this.flights) {
      this.disposeMeshGroup(f.mesh)
      this.engine.scene.remove(f.mesh)
    }
    this.flights = []

    // 把所有 3D 動物角色移到 scene 根節點並放上 3D 頒獎台
    const ranks = this.currentRanks()
    this.chars.forEach((ch) => {
      ch.root.scale.setScalar(1)
      this.engine.scene.add(ch.root)
    })
    this.podium.placeCharacters(ranks, this.chars, this.particles)

    // 讓陽光與陰影跟到頒獎台區域
    this.engine.sun.position.set(18, 36, 98)
    this.engine.sun.target.position.set(0, 0, 80)

    // 立即對準頒獎台初始鏡頭
    this.engine.camera.position.set(0, 4.4, 90.8)
    this.engine.camera.lookAt(0, 2.3, 80)
  }

  private currentRanks(): three.RankItem[] {
    const scores = this.logic.scores()
    const details: Record<string, string> = {}
    this.logic.sorters.forEach((s, id) => {
      details[id] = `${s.score} 分`
    })
    return three.rankByScores(this.ctx.players, scores, details, false)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)

    const ranks = this.currentRanks()

    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '旋轉分類頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }

    // 1. 頂部倒數條
    const remaining = Math.max(0, this.ctx.duration - this.now)
    draw.timerBar(g, remaining, this.ctx.duration)

    // 2. 左上分類對照膠囊（清晰不遮 3D 機台）
    draw.roundRect(g, 36, 18, 590, 56, 28, 'rgba(15, 23, 42, 0.78)', 'rgba(255,255,255,0.28)', 3)
    draw.text(g, '左傾 🍎水果 ｜ 放平 🥫罐頭 ｜ 右傾 📄紙類', 331, 47, 25, '#ffffff')

    // 3. 右上目前掉落物品預覽膠囊
    const cur = this.logic.current(this.now)
    if (cur) {
      const catIdx = BASKETS.indexOf(cur.cat)
      const borderColor = BASKET_CSS[catIdx] ?? '#ffffff'
      const right = draw.safeRight(18, 82)
      draw.roundRect(g, right - 320, 18, 320, 64, 32, 'rgba(15, 23, 42, 0.84)', borderColor, 4)
      draw.text(g, `第 ${cur.index + 1} 個`, right - 239, 51, 26, '#e2e8f0')
      draw.text(g, `${cur.emoji} ${CATEGORY_LABEL[cur.cat]}`, right - 99, 51, 30, borderColor)
    }

    // 4. 賽前提示橫幅
    if (!this.started) {
      draw.roundRect(g, 410, 102, 1100, 74, 37, 'rgba(15, 23, 42, 0.82)', '#facc15', 4)
      draw.text(g, '左右傾斜手機，轉動 3D 導流板送進正確分類籃！', 960, 140, 36, '#fef08a')
    }

    // 5. 底部即時排名條
    three.drawHudRankBar(g, this.ctx.players, ranks, width, height)
  }

  private disposeMeshGroup(group: THREE.Object3D) {
    group.traverse((obj) => {
      const m = obj as THREE.Mesh
      if (m.geometry) m.geometry.dispose()
      if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose())
      else if (m.material) m.material.dispose()
    })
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
    this.logic.setTilt(playerId, 0, this.ctx.now())
  }

  getResult() {
    if (this.podiumStartAt === null) return null
    if (this.now - this.podiumStartAt < PODIUM_SEC) return null
    return { scores: this.logic.scores(), details: this.logic.details() }
  }

  destroy() {
    this.destroyed = true
    this.ctx.audio.stopBgm()
    for (const f of this.flights) {
      this.disposeMeshGroup(f.mesh)
      this.engine?.scene.remove(f.mesh)
    }
    this.flights = []
    this.particles?.dispose()
    this.engine?.dispose()
  }
}

export default defineGame({
  gameId: '041-twist-sort',
  thumbnail: '🗑️',
  instructions: [
    '每人一座 3D 分揀機台，上方輸送口會掉下 🍎水果、🥫罐頭、📄紙類',
    '左右傾斜手機轉動中央 3D 導流板：左傾＝水果、放平＝罐頭、右傾＝紙類',
    '落下瞬間送進正確分類籃 +1、放錯 −1，速度會越來越快！',
  ],
  controller: { type: 'tilt' },
  scoring: { unit: '分' },
  create: (ctx) => new TwistSort(ctx),
})
