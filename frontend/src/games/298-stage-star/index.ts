import {
  defineGame,
  draw,
  three,
  type Canvas2D,
  type GameContext,
  type GameResult,
  type MiniGame,
  type PlayerInput,
} from '@/sdk'
import { ACT_COUNT, ACT_SEC, BOMB_FUSE, BOSS_SEC, ITEM_R, StageStarLogic, roundTenth, type StarEvent } from './logic'
import {
  drawStageStarRankBar,
  layoutFloatingLabels,
  layoutRespawnCapsules,
  truncateTextToWidth,
  type RectBox,
} from './hud-layout'
import { ITEM_LOOK, StageStarScene, bombHeight } from './scene3d'
import { ARIA_STEP_SEC, ariaNoteAt, transposeTo, voicedFreq } from './aria'
import { VOCAL_TRACKS, type VocalGesture, type VocalMood, type VocalTrack } from './vocal-catalog'
import { assignMatchVocals } from './vocal-casting'
import { StageVocalPlayer, type VocalMode } from './vocal-player'

export interface SingingVisual {
  playerId: string
  mood: VocalMood
  gesture: VocalGesture
  spotColor: string
  level: number
}

const PODIUM_SEC = 5.5
const END_HOLD_SEC = 1.2

interface FloatText {
  lx: number
  ly: number
  /** HUD 上的水平漂移（px），音符用 */
  dx?: number
  text: string
  color: string
  age: number
  life: number
}

class StageStarGame implements MiniGame {
  private logic!: StageStarLogic
  private view!: StageStarScene
  private hud!: Canvas2D
  private started = false
  private paused = false
  private destroyed = false
  private now = 0
  private endedAt: number | null = null
  private podiumStartAt: number | null = null
  private endCalled = false
  private floats: FloatText[] = []
  private banner = ''
  private bannerSub = ''
  private bannerColor = '#ffe066'
  private bannerUntil = -1
  /** 每位玩家上次送到手機的提示，狀態變了才重送 */
  private phoneState = new Map<string, string>()
  private lastScoreSend = -1
  private lastLogicNow: number | null = null
  /** 詠嘆調已經唱到第幾個八分音符 */
  private ariaStep = -1
  private picks = 0
  private sung = 0
  private vocals!: StageVocalPlayer
  private assignments = new Map<string, VocalTrack>()
  private vocalMode: VocalMode = 'idle'

  constructor(private ctx: GameContext) {}

  initialize() {
    const spin = Number(this.ctx.options?.spinSpeed ?? 260) / 100
    const items = Number(this.ctx.options?.items ?? 1) !== 0
    const size = Number(this.ctx.options?.stageSize ?? 100) / 100
    this.logic = new StageStarLogic(this.ctx.players.map((p) => p.id), this.ctx.random, spin > 0 ? spin : 2.6, items, size > 0 ? size : undefined)
    this.assignments = assignMatchVocals(this.ctx.players, VOCAL_TRACKS)
    this.vocals = new StageVocalPlayer(this.ctx.audio, this.ctx.timeScale ?? 1)
    const uniqueTracks = [...new Map([...this.assignments.values()].map((t) => [t.id, t])).values()]
    this.vocals.preload(uniqueTracks)
    this.view = new StageStarScene(this.ctx, this.logic)
    this.hud = this.ctx.createCanvas()
    this.hud.canvas.style.pointerEvents = 'none'
    this.view.update(0, 0, this.logic, false)
    this.view.render()
    this.renderHud()

    // 倒數期間：角色原地轉圈、鏡頭就位
    let last = performance.now()
    let t = 0
    const pre = (ms: number) => {
      if (this.destroyed || this.started) return
      const dt = Math.min(0.05, Math.max(0.001, (ms - last) / 1000))
      last = ms
      t += dt
      for (const p of this.logic.players) p.facing += p.spinDir * this.logic.spinSpeed * dt
      this.view.update(dt, t, this.logic, false)
      this.view.render()
      this.renderHud()
      this.ctx.requestFrame(pre)
    }
    this.ctx.requestFrame(pre)
  }

  start() {
    this.started = true
    this.ctx.audio.go()
    this.ctx.audio.startBgm(116, { needKey: true })
    this.showBanner('第 1 幕 開演！', '搶到聚光燈，別被撞下舞台', '#ffe066', 2.2)
    this.syncPhones(true)
  }

  pause() {
    this.paused = true
    this.vocals?.sync({ playerId: null, track: null, big: false, small: false, paused: true, active: false, now: this.now })
    this.ctx.audio.pauseBgm()
  }

  resume() {
    this.paused = false
    if (this.started && this.podiumStartAt === null) this.ctx.audio.resumeBgm()
  }

  onPlayerInput(input: PlayerInput) {
    if (!this.started || this.paused || this.logic.ended) return
    if (input.inputType === 'press') {
      // 玩家是看著當下的畫面按的：把訊號在路上的時間補回去，方向才會是他看到的那個方向
      const lag = (this.ctx.now() - this.ctx.inputTime(input)) / 1000
      this.logic.setHolding(input.playerId, true, Number.isFinite(lag) ? lag : 0)
    } else if (input.inputType === 'release') this.logic.setHolding(input.playerId, false)
  }

  onPlayerDisconnected(playerId: string) {
    this.logic.disconnect(playerId)
  }

  update(dt: number, now: number) {
    this.now = now
    const fxDt = Math.min(0.05, Math.max(0, dt))

    // SDK 的 dt 每格最多 0.1 秒（畫面用），now 才會跟著真實時鐘；邏輯用 now 的差值推進，
    // 慢機器上整局長度才不會被拉長而超過伺服器時限
    const logicDt = this.lastLogicNow === null ? dt : Math.max(0, now - this.lastLogicNow)
    this.lastLogicNow = now
    if (this.started && !this.paused && !this.logic.ended) {
      for (const ev of this.logic.step(logicDt)) this.handleEvent(ev)
      this.syncPhones(false)
      this.tickBombs()
      this.sing(now)
    }
    if (this.started && this.logic.ended && this.endedAt === null) this.endedAt = now
    if (this.endedAt !== null && this.podiumStartAt === null && now - this.endedAt >= END_HOLD_SEC) {
      this.podiumStartAt = now
      this.vocals?.sync({ playerId: null, track: null, big: false, small: false, paused: false, active: false, now })
      this.ctx.audio.stopBgm()
      this.ctx.audio.victory()
      this.ctx.sendToPlayers({ prompt: '🏆 謝幕！頒獎典禮', locked: true })
      this.view.enterPodium(this.ranks())
    }

    if (this.podiumStartAt !== null) {
      const elapsed = now - this.podiumStartAt
      this.view.updatePodium(fxDt, elapsed)
      if (elapsed >= PODIUM_SEC && !this.endCalled) {
        this.endCalled = true
        this.ctx.end()
      }
    } else {
      const singing = this.started && !this.paused && !this.logic.ended ? this.currentSingingVisual() : null
      this.view.update(fxDt, now, this.logic, this.started && this.logic.phase === 'act', singing)
      for (const f of this.floats) f.age += fxDt
      this.floats = this.floats.filter((f) => f.age < f.life)
    }
    this.exposeState()
    this.view.render()
    this.renderHud()
  }

  private currentSingingVisual(): SingingVisual | null {
    const L = this.logic
    if (L.phase !== 'act' || !L.holder) return null
    const h = L.getPlayer(L.holder)
    if (!h || !h.onStage) return null
    const track = this.assignments.get(h.id) ?? null
    if (!track) return null
    return {
      playerId: h.id,
      mood: track.mood,
      gesture: track.gesture,
      spotColor: track.spotColor,
      level: this.vocals?.getLevel() ?? 0.5,
    }
  }

  /**
   * 拿著聚光燈就立刻接唱該角色的真人歌聲（背景音樂自動平滑閃避）；
   * 若音檔尚未載好或載入失敗，則柔和退回原創五聲音階備援，絕不靜音卡死，也不疊加兩首歌。
   */
  private sing(now: number) {
    const L = this.logic
    const h = L.phase === 'act' && L.holder ? L.getPlayer(L.holder) : undefined
    const active = Boolean(h && h.onStage)
    const track = active && h ? this.assignments.get(h.id) ?? null : null
    const big = Boolean(h && L.isBig(h.id))
    const small = Boolean(h && L.isShrunk(h.id))
    this.vocalMode = this.vocals.sync({
      playerId: active && h ? h.id : null,
      track,
      big,
      small,
      paused: this.paused,
      active,
      now,
    })

    const beat = this.ctx.audio.bgmBeat?.() ?? null
    const stepSec = this.vocalMode === 'real' && track ? 30 / track.bpm : beat ? 30 / beat.bpm : ARIA_STEP_SEC
    const step = this.vocalMode === 'real' && track ? Math.floor(now / stepSec) : beat ? Math.floor(beat.beat * 2) : Math.floor(now / ARIA_STEP_SEC)
    if (step === this.ariaStep) return
    this.ariaStep = step
    if (!active || !h) return

    const note = ariaNoteAt(step)
    if (!note) return
    this.sung++
    if (this.vocalMode === 'fallback') {
      const scale = this.ctx.timeScale ?? 1
      this.ctx.audio.sing?.(voicedFreq(transposeTo(note.freq, beat?.major ?? 0), big, small), note.len * stepSec * scale * 0.9, big ? 0.065 : 0.05, note.vowel)
    }
    const colors = track?.noteColors ?? ['#ffe066', '#ff9ecd', '#9be7ff']
    this.floats.push({
      lx: h.body.x,
      ly: h.body.y,
      dx: (this.ctx.random() - 0.5) * 70,
      text: note.len >= 4 ? '♫' : '♪',
      color: colors[step % colors.length],
      age: 0,
      life: 1.3,
    })
  }

  /** 定時炸彈滴答聲：每秒一聲，最後 3 秒每半秒一聲 */
  private bombTick = new Map<string, number>()
  private tickBombs() {
    for (const p of this.logic.players) {
      const left = p.bombLeft
      const beat = left <= 0 ? -1 : left <= 3 ? Math.ceil(left * 2) : Math.ceil(left) + 10
      if (this.bombTick.get(p.id) === beat) continue
      this.bombTick.set(p.id, beat)
      if (beat > 0) this.ctx.audio.beep(left <= 3 ? 1320 : 880, 0.06, 'square', 0.07)
    }
  }

  private lastExpose = -1
  /** 給 E2E 機器人與驗收用：每 0.2 秒把舞台狀態寫在 3D 畫布的 data 屬性上 */
  private exposeState() {
    if (this.now - this.lastExpose < 0.2) return
    this.lastExpose = this.now
    const L = this.logic
    const r = (v: number) => Math.round(v)
    this.view.engine.canvas.dataset.stageStar = JSON.stringify({
      phase: L.phase,
      act: L.act,
      holder: L.holder ? L.players.findIndex((p) => p.id === L.holder) : -1,
      boss: L.boss ? L.players.findIndex((p) => p.id === L.boss) : -1,
      spot: [r(L.spotX), r(L.spotY)],
      items: L.items.map((i) => ({ k: i.kind, x: r(i.x), y: r(i.y) })),
      picks: this.picks,
      sung: this.sung,
      vocalMode: this.vocalMode,
      vocalTrack: L.holder ? this.assignments.get(L.holder)?.id ?? null : null,
      radius: r(L.radius),
      spotRadius: r(L.spotR),
      itemRadius: ITEM_R,
      players: L.players.map((p) => ({
        x: r(p.body.x),
        r: r(p.body.r),
        y: r(p.body.y),
        f: Math.round(p.facing * 100) / 100,
        d: p.spinDir,
        on: p.onStage,
        s: roundTenth(p.score),
        b: Math.ceil(p.bombLeft),
        q: this.logic.isFlung(p) ? 1 : 0,
      })),
    })
  }

  private showBanner(text: string, sub: string, color: string, sec: number) {
    this.banner = text
    this.bannerSub = sub
    this.bannerColor = color
    this.bannerUntil = this.now + sec
  }

  private name(id: string) {
    return this.ctx.player(id)?.name ?? '玩家'
  }

  private handleEvent(ev: StarEvent) {
    const a = this.ctx.audio
    switch (ev.type) {
      case 'grab': {
        a.success()
        const p = this.logic.getPlayer(ev.playerId)
        if (p) this.floats.push({ lx: p.body.x, ly: p.body.y, text: '🎤 搶到聚光燈！', color: '#ffe066', age: 0, life: 1.2 })
        break
      }
      case 'steal': {
        a.score()
        const p = this.logic.getPlayer(ev.playerId)
        if (p) this.floats.push({ lx: p.body.x, ly: p.body.y, text: '✨ 搶鏡成功！', color: '#ffe066', age: 0, life: 1.2 })
        this.showBanner(`${this.name(ev.playerId)} 搶走聚光燈！`, `${this.name(ev.from)} 被撞下舞台`, '#ffe066', 1.6)
        break
      }
      case 'drop':
        a.beep(330, 0.18, 'triangle', 0.12)
        this.showBanner('聚光燈掉在舞台上！', '快去搶', '#70e0ff', 1.4)
        break
      case 'bump':
        if (ev.impact > 120) {
          a.hit()
          this.view.particles.spawnSparks(
            (ev.x - 960) * 0.02,
            0.9,
            (ev.y - 540) * 0.02,
            0xffd166,
            Math.min(14, 4 + Math.round(ev.impact / 60)),
          )
          if (ev.impact > 380) this.view.shake(this.now, 0.18)
        } else a.beep(220, 0.05, 'square', 0.05)
        break
      case 'fall': {
        a.fail()
        const p = this.logic.getPlayer(ev.playerId)
        if (p) this.view.startFall(p, ev.bombed)
        this.view.shake(this.now, 0.25)
        this.floats.push({ lx: ev.x, ly: ev.y, text: ev.bombed ? '💥 被炸飛了！' : '💥 掉下舞台！', color: '#ff6b6b', age: 0, life: 1.1 })
        break
      }
      case 'respawn':
        a.whoosh()
        break
      case 'boss':
        a.beep(110, 0.45, 'sawtooth', 0.18)
        this.view.shake(this.now, 0.35)
        this.showBanner(
          `👹 ${this.name(ev.playerId)} 變成魔王！`,
          '最低分者體型 2 倍、撞人 2 倍力、被撞只退一半',
          '#ff5d7a',
          2.4,
        )
        break
      case 'break':
        a.finish()
        this.showBanner(`第 ${ev.act} 幕落幕`, '中場休息，看看目前排名', '#ffe066', 3)
        break
      case 'act-start':
        a.go()
        this.showBanner(
          `第 ${ev.act} 幕 開演！`,
          ev.act === ACT_COUNT ? `最後 ${BOSS_SEC} 秒：最低分的人變魔王！` : '聚光燈重新落在舞台上，碰到就能搶',
          ev.act === ACT_COUNT ? '#ff5d7a' : '#ffe066',
          2.2,
        )
        break
      case 'item-pick': {
        this.picks++
        const look = ITEM_LOOK[ev.kind]
        const p = this.logic.getPlayer(ev.playerId)
        a.success()
        if (p) {
          this.floats.push({ lx: p.body.x, ly: p.body.y, text: `${look.icon} ${look.label}！`, color: look.color, age: 0, life: 1.2 })
          if (ev.kind === 'grow') {
            this.view.sizeBurst(p.body.x, p.body.y, 0xff4d4d)
            a.beep(330, 0.12, 'triangle', 0.12)
            a.beep(660, 0.2, 'triangle', 0.1)
          } else if (ev.kind === 'shrink') {
            this.view.sizeBurst(p.body.x, p.body.y, 0x4d9dff)
            a.beep(990, 0.12, 'sine', 0.1)
            a.beep(1480, 0.18, 'sine', 0.08)
          }
        }
        const what =
          ev.kind === 'bomb'
            ? `${BOMB_FUSE} 秒後爆炸，快撞別人傳出去！`
            : ev.kind === 'megaphone'
              ? '全場的人都被震飛出舞台！'
              : ev.kind === 'grow'
                ? '變大 6 秒，撞人 2 倍力！'
                : '自己變小 5 秒，小心被撞飛！'
        this.showBanner(`${this.name(ev.playerId)} 撿到 ${look.icon} ${look.label}`, what, look.color, 1.6)
        break
      }
      case 'bomb-pass': {
        a.whoosh()
        const p = this.logic.getPlayer(ev.to)
        if (p) this.floats.push({ lx: p.body.x, ly: p.body.y, text: '💣 炸彈傳給你！', color: '#ff5d5d', age: 0, life: 1.1 })
        break
      }
      case 'bomb':
        a.hit()
        a.beep(70, 0.5, 'sawtooth', 0.2)
        a.beep(120, 0.35, 'square', 0.12)
        this.view.explosion(ev.x, ev.y, this.now)
        break
      case 'megaphone':
        a.beep(520, 0.28, 'sawtooth', 0.12)
        a.beep(780, 0.22, 'square', 0.06)
        this.view.megaphone(ev.x, ev.y, this.now)
        break
      case 'effect-end':
        a.beep(ev.kind === 'grow' ? 260 : 520, 0.12, 'triangle', 0.08)
        break
      case 'end':
        this.vocals?.sync({ playerId: null, track: null, big: false, small: false, paused: false, active: false, now: this.now })
        this.ctx.audio.stopBgm()
        a.finish()
        break
    }
  }

  /** 手機：依每人狀態給提示（只在狀態改變時送），分數每 0.5 秒更新 */
  private syncPhones(force: boolean) {
    const L = this.logic
    for (const p of L.players) {
      let prompt: string
      if (L.phase === 'break') {
        prompt = '🎭 中場休息…'
      } else if (!p.onStage) {
        prompt = `💥 出局！${Math.ceil(p.respawnLeft)} 秒後回場，可以先按住`
      } else if (p.bombLeft > 0) {
        prompt = `💣 ${Math.ceil(p.bombLeft)} 秒後爆炸！快撞別人把炸彈傳出去`
      } else if (L.holder === p.id) {
        prompt = L.isBoss(p.id) ? '👹🎤 魔王正在唱歌！別被撞下去' : '🎤 你正在聚光燈下唱歌！別被撞下去'
      } else if (p.growLeft > 0) {
        prompt = '🍄 變大中！衝過去撞人'
      } else if (p.shrinkLeft > 0) {
        prompt = '🔵 你變小了，小心別被撞飛'
      } else if (L.isBoss(p.id)) {
        prompt = '👹 你是魔王！按住衝過去撞人'
      } else if (L.holder === null) {
        prompt = '轉到想去的方向就按住直走，搶聚光燈'
      } else {
        prompt = `按住衝刺，把 ${this.name(L.holder)} 撞下舞台搶燈！`
      }
      const key = prompt
      if (!force && this.phoneState.get(p.id) === key) continue
      this.phoneState.set(p.id, key)
      // 出局和中場也不鎖按鈕：解鎖訊息要再等一趟網路，先按住就能一回場馬上走
      this.ctx.sendToPlayers({ prompt, locked: false }, [p.id])
    }
    if (force || L.now - this.lastScoreSend >= 0.5) {
      this.lastScoreSend = L.now
      for (const p of L.players) this.ctx.sendToPlayers({ score: `🎤 ${roundTenth(p.score).toFixed(1)} 秒` }, [p.id])
    }
  }

  private ranks(): three.RankItem[] {
    const r = this.logic.getResult()
    return three.rankByScores(this.ctx.players, r.scores, r.details)
  }

  private renderHud() {
    const { g, width, height } = this.hud
    if (!g) return
    g.clearRect(0, 0, width, height)
    const L = this.logic
    const ranks = this.ranks()
    if (this.podiumStartAt !== null) {
      three.drawPodiumHud(g, '舞台搶鏡王頒獎典禮', this.ctx.players, ranks, width, height)
      return
    }
    const actLeft = L.phase === 'act' ? L.phaseLeft() : ACT_SEC
    draw.timerBar(g, actLeft, ACT_SEC)

    draw.roundRect(g, 24, 20, 516, 144, 24, 'rgba(30, 8, 20, 0.8)', 'rgba(255, 214, 120, 0.45)', 3)
    draw.text(g, '🎭 舞台搶鏡王', 44, 56, 32, '#ffe9b0', 'left', 900)
    const actText = L.phase === 'break' ? `第 ${L.act} 幕結束・休息` : `第 ${L.act} / ${ACT_COUNT} 幕`
    draw.text(g, actText, 330, 56, 26, '#ffd166', 'left', 800)
    const holder = L.holder ? this.name(L.holder) : null
    const holderTrack = L.holder ? this.assignments.get(L.holder) : null
    const spotLine = holder ? `🎤 聚光燈：${holder}${holderTrack ? `・${holderTrack.label}` : ''}` : '🎤 聚光燈在地上，快搶！'
    const spotFont = holderTrack ? 22 : 25
    g.save()
    g.font = `800 ${spotFont}px system-ui, "Noto Sans TC", "PingFang TC", sans-serif`
    const displaySpotLine = truncateTextToWidth(spotLine, 472, (s) => g.measureText(s).width)
    g.restore()
    draw.text(
      g,
      displaySpotLine,
      44,
      100,
      spotFont,
      holder ? (holderTrack?.spotColor ?? '#ffffff') : '#70e0ff',
      'left',
      800,
    )
    const bossLine = L.boss
      ? `👹 魔王：${this.name(L.boss)}`
      : L.act < ACT_COUNT
        ? `最後 ${BOSS_SEC} 秒最低分者變魔王`
        : ''
    g.save()
    g.font = '700 22px system-ui, "Noto Sans TC", "PingFang TC", sans-serif'
    const displayBossLine = truncateTextToWidth(bossLine, 472, (s) => g.measureText(s).width)
    g.restore()
    draw.text(g, displayBossLine, 44, 140, 22, L.boss ? '#ff7a90' : 'rgba(255,255,255,0.7)', 'left', 700)

    const hasBanner = Boolean(this.banner && this.now < this.bannerUntil)
    const bannerH = this.bannerSub ? 102 : 62
    const hudObstacles: RectBox[] = [{ x: 282, y: 92, w: 524, h: 152 }]
    if (hasBanner) hudObstacles.push({ x: 960, y: 82 + bannerH / 2, w: 748, h: bannerH + 8 })

    // 角色頭上：持燈者、魔王、掉落倒數（集中避讓與防重疊排版）
    const respawnItems: { id: string; x: number; y: number; left: number; hex: string }[] = []
    for (const p of L.players) {
      if (p.onStage) {
        // 圖示放在角色身體右側，不和頭上名牌、上方計時條重疊
        const k = L.scale(p.id)
        const namePos = this.view.project(p.body.x, p.body.y, 2.55 * k)
        if (namePos.ok) hudObstacles.push({ x: namePos.x, y: namePos.y, w: 224, h: 56 })
        const s = this.view.project(p.body.x, p.body.y, 1.5 * k)
        if (!s.ok) continue
        const dx = 54 * k
        if (L.holder === p.id) draw.text(g, '🎤', s.x + dx, s.y, 44, '#ffe066', 'center', 900)
        if (p.bombLeft > 0) {
          // 3D 炸彈在頭上，倒數數字畫在炸彈右邊
          const b = this.view.project(p.body.x, p.body.y, bombHeight(k) + 0.4)
          if (b.ok) draw.text(g, String(Math.ceil(p.bombLeft)), b.x + 52, b.y, 46, p.bombLeft <= 3 ? '#ff4d4d' : '#ffffff', 'center', 900)
        }
        if (L.isBoss(p.id)) {
          // 畫在魔王腳下紅圈的正前方（靠鏡頭那側），不會被誤認成旁邊的人
          const f = this.view.project(p.body.x, p.body.y + p.body.r * 1.15, 0)
          if (f.ok) draw.text(g, '👹', f.x, f.y, 40, '#ff5d7a', 'center', 900)
        }
      } else if (L.phase === 'act') {
        const s = this.view.project(p.fallX, p.fallY, 1.2)
        if (!s.ok) continue
        respawnItems.push({ id: p.id, x: s.x, y: s.y, left: p.respawnLeft, hex: this.ctx.player(p.id)?.hex ?? '#fff' })
      }
    }
    const floatObstacles: RectBox[] = [...hudObstacles]
    if (respawnItems.length > 0) {
      const placed = layoutRespawnCapsules(respawnItems, {
        width,
        height,
        topSafe: 200,
        bottomSafe: 142,
        obstacles: hudObstacles,
      })
      const byId = new Map(respawnItems.map((it) => [it.id, it]))
      for (const box of placed) {
        floatObstacles.push({ x: box.x, y: box.y, w: box.w, h: box.h })
        const meta = byId.get(box.id)!
        if (Math.hypot(box.x - box.anchorX, box.y - box.anchorY) > 24) {
          g.save()
          g.strokeStyle = meta.hex
          g.globalAlpha = 0.55
          g.lineWidth = 2
          g.setLineDash([5, 5])
          g.beginPath()
          g.moveTo(box.anchorX, box.anchorY)
          g.lineTo(box.x, box.y)
          g.stroke()
          g.restore()
        }
        draw.roundRect(g, box.x - box.w / 2, box.y - box.h / 2, box.w, box.h, 23, 'rgba(10,12,24,0.82)', meta.hex, 3)
        draw.text(g, `復活 ${Math.max(0, meta.left).toFixed(1)}`, box.x, box.y + 1, 25, '#ffffff', 'center', 800)
      }
    }

    const textFloats: { id: string; f: FloatText; x: number; y: number; w: number; h: number }[] = []
    g.save()
    g.font = '900 28px system-ui, "Noto Sans TC", "PingFang TC", sans-serif'
    this.floats.forEach((f, idx) => {
      const s = this.view.project(f.lx, f.ly, 2.6 + f.age * 1.2)
      if (!s.ok) return
      if (f.dx !== undefined) {
        // 音符自由飄散，維持律動視覺
        g.save()
        g.globalAlpha = Math.max(0, 1 - f.age / f.life)
        const sway = f.dx * f.age + Math.sin(f.age * 9) * 10
        draw.text(g, f.text, s.x + sway, s.y, 44, f.color, 'center', 900)
        g.restore()
      } else {
        const tw = g.measureText(f.text).width
        textFloats.push({ id: `f-${idx}`, f, x: s.x, y: s.y, w: Math.max(120, Math.ceil(tw + 30)), h: 42 })
      }
    })
    g.restore()

    if (textFloats.length > 0) {
      const placedFloats = layoutFloatingLabels(
        textFloats.map(({ id, x, y, w, h }) => ({ id, x, y, w, h })),
        { width, height, gap: 10, topSafe: 200, bottomSafe: 142, obstacles: floatObstacles },
      )
      const byFloatId = new Map(textFloats.map((it) => [it.id, it.f]))
      for (const pf of placedFloats) {
        const f = byFloatId.get(pf.id)
        if (!f) continue
        g.save()
        g.globalAlpha = Math.max(0, 1 - f.age / f.life)
        draw.roundRect(g, pf.x - pf.w / 2, pf.y - pf.h / 2, pf.w, pf.h, 14, 'rgba(12, 10, 22, 0.72)', f.color, 2)
        draw.text(g, f.text, pf.x, pf.y + 1, 28, f.color, 'center', 900)
        g.restore()
      }
    }

    if (hasBanner) {
      draw.roundRect(g, 590, 82, 740, bannerH, 26, 'rgba(30, 8, 20, 0.88)', this.bannerColor, 3)
      g.save()
      g.font = '900 34px system-ui, "Noto Sans TC", "PingFang TC", sans-serif'
      const bannerTitle = truncateTextToWidth(this.banner, 700, (s) => g.measureText(s).width)
      g.restore()
      draw.text(g, bannerTitle, 960, this.bannerSub ? 116 : 113, 34, this.bannerColor, 'center', 900)
      if (this.bannerSub) {
        g.save()
        g.font = '700 22px system-ui, "Noto Sans TC", "PingFang TC", sans-serif'
        const bannerSubText = truncateTextToWidth(this.bannerSub, 700, (s) => g.measureText(s).width)
        g.restore()
        draw.text(g, bannerSubText, 960, 158, 22, 'rgba(255,255,255,0.88)', 'center', 700)
      }
    }

    if (L.phase === 'break') {
      // 中場排名
      draw.roundRect(g, 660, 260, 600, 80 + ranks.length * 52, 28, 'rgba(30, 8, 20, 0.9)', '#ffd166', 4)
      draw.text(g, '中場排名', 960, 304, 34, '#ffe9b0', 'center', 900)
      ranks.forEach((r, i) => {
        const y = 360 + i * 52
        const p = this.ctx.player(r.id)
        g.save()
        g.font = '700 26px system-ui, "Noto Sans TC", "PingFang TC", sans-serif'
        const statW = g.measureText(r.stat).width
        g.font = '800 30px system-ui, "Noto Sans TC", "PingFang TC", sans-serif'
        const rowName = truncateTextToWidth(`${r.rank}. ${p?.name ?? ''}`, Math.max(120, 464 - statW), (s) => g.measureText(s).width)
        g.restore()
        draw.text(g, rowName, 720, y, 30, p?.hex ?? '#fff', 'left', 800)
        draw.text(g, r.stat, 1200, y, 26, '#ffffff', 'right', 700)
      })
    }

    drawStageStarRankBar(g, this.ctx.players, ranks, width, height)
  }

  getResult(): GameResult | null {
    if (this.podiumStartAt === null) return null
    if (this.now - this.podiumStartAt < PODIUM_SEC) return null
    return this.logic.getResult()
  }

  destroy() {
    this.destroyed = true
    this.floats = []
    this.vocals?.dispose()
    this.ctx.audio.stopBgm()
    this.view?.dispose()
  }
}

export default defineGame({
  gameId: '298-stage-star',
  instructions: [
    '角色會一直原地轉圈，按住手機按鈕就停止轉圈、朝面向的方向直線前進',
    '搶到舞台上的聚光燈後，燈會一直跟著你、每秒加分；只有把你撞下舞台的人才能搶走它',
    '共三幕；最後 30 秒分數最低的人變魔王：體型 2 倍、撞人 2 倍力、被撞只退一半',
    '舞台會出現道具，碰到就發動：💣定時炸彈（撞人就傳出去，10 秒後炸飛拿著的人）、📢大聲公（把全場震飛出去）、紅蘑菇（自己變大）、藍蘑菇（自己變小）',
  ],
  thumbnail: '🎭',
  controller: { type: 'hold-release', label: '按住前進' },
  scoring: { unit: '秒' },
  create: (ctx) => new StageStarGame(ctx),
})
