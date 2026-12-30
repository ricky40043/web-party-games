import { tiedRanks } from '@/sdk/ranks'
import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import { ensurePartyStageStyles } from '@/sdk/party-stage'
import { escapePartyHtml, renderAvatarHtml, renderSpotlightCardHtml } from '@/sdk/party-avatar'
import { CANVAS_SIZE, DrawGuessEngine, wrapPromptSvg, type InkStroke } from './logic'

const STYLE_ID = 'wpg-305-draw-guess-css'

function ensureGameStyles(): void {
  if (typeof document === 'undefined' || !document.head) return
  if (document.getElementById(STYLE_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = `
.dg-stage {
  background: linear-gradient(135deg, rgba(15, 23, 42, 0.42) 0%, rgba(12, 32, 74, 0.36) 100%);
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.45);
}
.dg-header { padding-right: var(--ps-safe-top); }
.dg-title-badge { background: #38bdf8; color: #0f172a; font-size: 15px; padding: 5px 14px; text-shadow: none; }
.dg-round-badge { background: rgba(255, 255, 255, 0.14); color: #fff; font-size: 13px; padding: 5px 12px; }
.dg-desc-badge { background: rgba(251, 191, 36, 0.2); color: #fde68a; font-size: 13px; padding: 3px 10px 3px 5px; }
.dg-timer {
  font-size: 19px;
  font-weight: 900;
  padding: 4px 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.14);
  min-width: 58px;
  text-align: center;
  flex-shrink: 0;
  white-space: nowrap;
}
.dg-timer-urgent { background: #e11d48; }
.dg-btn {
  cursor: pointer;
  border: none;
  border-radius: 12px;
  padding: 7px 12px;
  font-size: 13px;
  font-weight: 900;
}
.dg-btn-purple { background: #8b5cf6; color: #fff; }
.dg-btn-amber { background: #f59e0b; color: #0f172a; }
.dg-btn-green { background: #10b981; color: #0f172a; }
.dg-btn-ghost {
  border: 1px solid rgba(255, 255, 255, 0.25);
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
}
.dg-center {
  width: 100%;
  max-width: 1360px;
  gap: 10px;
}
.dg-reveal-banner {
  width: 100%;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 16px;
  padding: 10px 18px;
  border-radius: 18px;
  background: rgba(251, 191, 36, 0.16);
  border: 2px solid rgba(251, 191, 36, 0.6);
}
.dg-reveal-svg {
  width: 82px;
  height: 82px;
  background: #fff;
  border-radius: 14px;
  padding: 6px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
}
.dg-reveal-svg svg {
  width: 100%;
  height: 100%;
  display: block;
}
.dg-split {
  grid-template-columns: minmax(0, 1fr) minmax(220px, 268px);
  align-items: start;
}
.dg-board-grid {
  display: grid;
  gap: 10px;
  min-width: 0;
}
.dg-tile {
  display: flex;
  flex-direction: column;
  gap: 6px;
  background: rgba(255, 255, 255, 0.08);
  border: 2px solid rgba(255, 255, 255, 0.16);
  border-radius: 16px;
  padding: 8px;
  min-width: 0;
}
.dg-tile-solved {
  border-color: #34d399;
  background: rgba(16, 185, 129, 0.14);
}
.dg-tile-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
}
.dg-tile-player {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  flex: 1 1 auto;
}
.dg-tile-name {
  font-weight: 900;
  font-size: 13px;
  line-height: 1.2;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: normal;
  word-break: break-word;
}
.dg-award-btn {
  cursor: pointer;
  border: none;
  border-radius: 9px;
  min-width: 48px;
  min-height: 28px;
  padding: 4px 10px;
  font-size: 12px;
  font-weight: 900;
  background: #10b981;
  color: #0f172a;
  flex-shrink: 0;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.dg-canvas-wrap {
  display: grid;
  place-items: center;
  overflow: hidden;
  background: #fff;
  border-radius: 10px;
  padding: 2px;
}
.dg-canvas {
  width: 100%;
  height: auto;
  max-width: 300px;
  max-height: 240px;
  aspect-ratio: 1 / 1;
  display: block;
  border-radius: 8px;
  background: #fff;
}
.dg-side {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.dg-panel-title {
  font-size: 13px;
  font-weight: 900;
  margin-bottom: 6px;
}
.dg-feed {
  max-height: 118px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.dg-rank-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.dg-rank-row {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 4px 8px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.08);
  min-width: 0;
}
.dg-footer-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px 14px;
  font-size: 13px;
  font-weight: 800;
  color: rgba(248, 250, 252, 0.85);
}
@container party-stage (max-height: 580px) {
  .dg-canvas { max-height: 156px; }
  .dg-reveal-svg { width: 66px; height: 66px; }
  .dg-feed { max-height: 68px; }
  .dg-side { gap: 6px; }
  .dg-side .ps-card { padding: 6px 8px; }
  .dg-side .pa-spotlight-hero { padding: 6px 8px; gap: 4px; }
  .dg-side .pa-spotlight-hero .pa-spotlight-portrait { height: 84px; max-width: 96px; }
  .dg-panel-title { margin-bottom: 4px; font-size: 12px; }
  .dg-rank-list { gap: 3px; }
  .dg-rank-row { padding: 3px 6px; }
}
@container party-stage (max-width: 560px) {
  .dg-header { padding-right: 52px; }
  .dg-title-badge, .dg-round-badge, .dg-desc-badge { font-size: 12px; padding: 3px 8px; }
  .dg-timer { font-size: 15px; min-width: 48px; padding: 3px 8px; }
  .dg-btn { font-size: 12px; padding: 6px 9px; }
  .dg-split { grid-template-columns: minmax(0, 1fr); }
  .dg-board-grid { grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)) !important; }
  .dg-canvas { max-height: 180px; }
}
`
  document.head.appendChild(style)
}

function paintCanvas(canvas: HTMLCanvasElement, strokes: InkStroke[]) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const scale = canvas.width / CANVAS_SIZE
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const s of strokes) {
    if (s.pts.length === 0) continue
    ctx.strokeStyle = s.c
    ctx.fillStyle = s.c
    ctx.lineWidth = Math.max(1, s.w * scale)
    if (s.pts.length === 2) {
      ctx.beginPath()
      ctx.arc(s.pts[0] * scale, s.pts[1] * scale, Math.max(1, (s.w * scale) / 2), 0, Math.PI * 2)
      ctx.fill()
      continue
    }
    ctx.beginPath()
    ctx.moveTo(s.pts[0] * scale, s.pts[1] * scale)
    for (let i = 2; i < s.pts.length; i += 2) {
      ctx.lineTo(s.pts[i] * scale, s.pts[i + 1] * scale)
    }
    ctx.stroke()
  }
}

function create(ctx: GameContext): MiniGame {
  const engine = new DrawGuessEngine(
    ctx.players,
    {
      teamMode: ctx.options?.teamMode ?? 0,
      rounds: ctx.options?.rounds ?? 4,
      turnSeconds: ctx.options?.turnSeconds ?? 90,
    },
    ctx.random,
  )

  let root: HTMLElement | null = null
  let backdrop: ReturnType<typeof mountPartyBackdrop> | null = null
  let lastSec = -1
  let finished = false
  let boardCanvases = new Map<string, HTMLCanvasElement>()

  function syncPlayers() {
    for (const p of ctx.players) {
      ctx.sendToPlayers({ drawGuessView: engine.playerView(p.id) }, [p.id])
    }
  }

  function redrawSingleCanvas(playerId: string) {
    const canvas = boardCanvases.get(playerId)
    if (!canvas) return
    paintCanvas(canvas, engine.strokesOf(playerId))
  }

  function render() {
    if (!root) return
    const describer = ctx.player(engine.describerId)
    const describerInfo = describer ?? { id: engine.describerId, name: '描述者', hex: '#38bdf8', emoji: '📣' }
    const drawers = ctx.players.filter((p) => p.id !== engine.describerId)
    const isReveal = engine.phase !== 'drawing'
    const sorted = [...ctx.players].sort((a, b) => engine.scoreOf(b.id) - engine.scoreOf(a.id))
    const ranks = tiedRanks(sorted.map((p) => engine.scoreOf(p.id)))
    const cols = drawers.length <= 2 ? drawers.length || 1 : drawers.length <= 4 ? 2 : 3

    const describerSpotlight = renderSpotlightCardHtml(describerInfo, {
      label: isReveal ? '本回出題' : '正在作畫',
      subtitle: isReveal ? '看大家畫得像不像' : '口頭描述題目線索',
      view: 'full',
      layout: 'hero',
      size: 'sm',
      accentColor: '#38bdf8',
      glow: true,
    })

    const feedHtml = engine.guesses
      .slice(-10)
      .reverse()
      .map((g) =>
        g.correct
          ? `<div style="background:rgba(16,185,129,.25);border:1px solid rgba(52,211,153,.5);padding:5px 9px;border-radius:10px;font-weight:900;font-size:12px;color:#a7f3d0;">🎉 ${escapePartyHtml(g.name)} 答對！+${g.points ?? 1}</div>`
          : `<div style="background:rgba(255,255,255,.08);padding:5px 9px;border-radius:10px;font-size:12px;word-break:break-word;"><b>${escapePartyHtml(g.name)}：</b>${escapePartyHtml(g.text ?? '')}</div>`,
      )
      .join('') || '<div style="opacity:.6;text-align:center;padding:8px;font-size:12px;">等待大家猜題…</div>'

    const rankHtml = sorted
      .map((p, i) => {
        const g = engine.groupOf(p.id)
        const avatarHtml = renderAvatarHtml(p, {
          size: 28,
          view: 'head',
          ringColor: i === 0 ? '#fbbf24' : p.hex,
          glow: i === 0,
        })
        return `<div class="dg-rank-row">
          <span style="width:20px;font-weight:900;font-size:12px;color:#fde68a;flex-shrink:0;">#${ranks[i]}</span>
          ${avatarHtml}
          <span style="flex:1;min-width:0;font-weight:800;font-size:13px;line-height:1.2;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word;">${escapePartyHtml(p.name)}${g ? ` (${g})` : ''}</span>
          <span style="font-weight:900;font-size:14px;color:#fde68a;flex-shrink:0;">${engine.scoreOf(p.id)}</span>
        </div>`
      })
      .join('')

    const tilesHtml = drawers
      .map((p) => {
        const solved = engine.correctIds.includes(p.id)
        const g = engine.groupOf(p.id)
        const avatarHtml = renderAvatarHtml(p, {
          size: 28,
          view: 'head',
          ringColor: solved ? '#34d399' : p.hex,
          glow: solved,
        })
        return `<div class="dg-tile${solved ? ' dg-tile-solved' : ''}">
          <div class="dg-tile-head">
            <div class="dg-tile-player">
              ${avatarHtml}
              <span class="dg-tile-name">${solved ? '✅ ' : ''}${escapePartyHtml(p.name)}${g ? `・${g}` : ''}</span>
            </div>
            ${!isReveal && !solved
              ? `<button data-award="${escapePartyHtml(p.id)}" class="dg-award-btn">判對</button>`
              : ''}
          </div>
          <div class="dg-canvas-wrap">
            <canvas data-canvas-id="${escapePartyHtml(p.id)}" width="360" height="360" class="dg-canvas"></canvas>
          </div>
        </div>`
      })
      .join('')

    root.innerHTML = `
      <header class="ps-header dg-header">
        <div class="ps-header-group">
          <span class="ps-badge dg-title-badge">🎨 你畫我猜</span>
          <span class="ps-badge dg-round-badge">第 ${engine.turnNumber}/${engine.opts.rounds} 回合・${engine.opts.teamMode ? '分組賽' : '個人賽'}</span>
          <span class="ps-badge dg-desc-badge">${renderAvatarHtml(describerInfo, { size: 22, view: 'head', ringColor: '#fbbf24' })} 描述者：${escapePartyHtml(describerInfo.name)}</span>
        </div>
        <div class="ps-header-group">
          <div class="dg-timer${!isReveal && engine.remainingSec <= 10 ? ' dg-timer-urgent' : ''}">
            ${isReveal ? '揭曉' : `${Math.ceil(engine.remainingSec)}s`}
          </div>
          <div class="ps-actions" style="width:auto;">
            ${!isReveal && engine.correctIds.length === 0 ? '<button data-act="skip" class="ps-btn dg-btn dg-btn-purple">換一題</button>' : ''}
            ${!isReveal
              ? '<button data-act="reveal" class="ps-btn dg-btn dg-btn-amber">提早揭曉</button>'
              : `<button data-act="next" class="ps-btn dg-btn dg-btn-green">${engine.turnNumber >= engine.opts.rounds ? '看最終成績' : '下一回合 →'}</button>`}
            ${!finished ? '<button data-act="finish" class="ps-btn dg-btn dg-btn-ghost">結束</button>' : ''}
          </div>
        </div>
      </header>

      <main class="ps-main">
        <div class="ps-center dg-center">
          ${isReveal ? `
            <div class="dg-reveal-banner">
              <div class="dg-reveal-svg">${wrapPromptSvg(engine.currentPrompt.svg)}</div>
              <div>
                <div style="font-size:13px;font-weight:800;color:#fde68a;">本回合正確答案</div>
                <div style="font-size:clamp(26px,3.6vw,40px);font-weight:900;line-height:1.15;">${escapePartyHtml(engine.currentPrompt.name)}</div>
                <div style="font-size:13px;opacity:.88;">共 ${engine.correctIds.length} 人答對・${Math.ceil(engine.revealTimer)} 秒後自動切換</div>
              </div>
            </div>` : ''}

          <div class="ps-split-stage dg-split">
            <div class="dg-board-grid" style="grid-template-columns:repeat(${cols},minmax(0,1fr));">
              ${tilesHtml || '<div class="ps-card" style="text-align:center;opacity:.75;">等待其他玩家加入畫布…</div>'}
            </div>
            <div class="dg-side">
              ${describerSpotlight}
              <div class="ps-card">
                <div class="dg-panel-title" style="color:#bae6fd;">💬 即時猜題動態</div>
                <div class="dg-feed">${feedHtml}</div>
              </div>
              <div class="ps-card">
                <div class="dg-panel-title" style="color:#fde68a;">🏆 即時排行榜</div>
                <div class="dg-rank-list">${rankHtml}</div>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer class="ps-footer">
        <div class="dg-footer-bar">
          <span>已答對 ${engine.correctIds.length} / ${drawers.length} 人</span>
          <span>・</span>
          <span>${isReveal ? '答案已揭曉，準備進入下一回合' : '畫布即時同步中・輸入答案猜中即得分'}</span>
        </div>
      </footer>
    `

    boardCanvases = new Map()
    root.querySelectorAll('canvas[data-canvas-id]').forEach((el) => {
      const c = el as HTMLCanvasElement
      const id = c.dataset.canvasId!
      boardCanvases.set(id, c)
      paintCanvas(c, engine.strokesOf(id))
    })
  }

  function finishNow() {
    if (finished) return
    finished = true
    engine.finish()
    syncPlayers()
    render()
    ctx.audio.stopBgm?.()
    ctx.audio.finish()
    ctx.end()
  }

  function handleAction(act: string) {
    if (finished) return
    if (act === 'skip' && engine.skipPrompt()) {
      ctx.audio.whoosh()
      syncPlayers()
      render()
    } else if (act === 'reveal') {
      engine.reveal()
      ctx.audio.score()
      syncPlayers()
      render()
    } else if (act === 'next') {
      if (engine.advance()) finishNow()
      else {
        ctx.audio.go()
        syncPlayers()
        render()
      }
    } else if (act === 'finish') {
      finishNow()
    }
  }

  return {
    initialize() {
      ensurePartyStageStyles()
      ensureGameStyles()
      backdrop = mountPartyBackdrop(ctx, {
        bgA: [0.05, 0.10, 0.28],
        bgB: [0.07, 0.18, 0.34],
        accent: [0.22, 0.74, 0.97],
      })
      root = document.createElement('div')
      root.className = 'ps-root dg-stage'
      ctx.stage.appendChild(root)
      ctx.addListener(root, 'click', (e: MouseEvent) => {
        const awardBtn = (e.target as HTMLElement | null)?.closest('[data-award]') as HTMLElement | null
        if (awardBtn?.dataset.award) {
          if (engine.awardCorrect(awardBtn.dataset.award)) {
            ctx.audio.score()
            syncPlayers()
            render()
          }
          return
        }
        const actBtn = (e.target as HTMLElement | null)?.closest('[data-act]') as HTMLElement | null
        if (actBtn?.dataset.act) handleAction(actBtn.dataset.act)
      })
      render()
    },
    start() {
      ctx.audio.startBgm?.(112, { mood: 'chill', volume: 0.44 })
      ctx.audio.go()
      syncPlayers()
      render()
    },
    onPlayerInput(input: PlayerInput) {
      if (finished) return
      const d = input.inputData ?? {}
      if (input.inputType === 'ink') {
        if (engine.addInk(input.playerId, Number(d.seq), Number(d.id), String(d.c ?? ''), Number(d.w ?? 10), d.pts ?? [])) {
          redrawSingleCanvas(input.playerId)
        }
      } else if (input.inputType === 'ink_edit') {
        const op = d.op === 'clear' ? 'clear' : 'undo'
        if (engine.editInk(input.playerId, Number(d.seq), op)) {
          redrawSingleCanvas(input.playerId)
        }
      } else if (input.inputType === 'guess') {
        const res = engine.submitGuess(input.playerId, String(d.text ?? ''), ctx.now())
        if (res.accepted) {
          if (res.correct) ctx.audio.score()
          else ctx.audio.tick()
          syncPlayers()
          render()
        }
      } else if (input.inputType === 'skip' && input.playerId === engine.describerId) {
        if (engine.skipPrompt()) {
          ctx.audio.whoosh()
          syncPlayers()
          render()
        }
      } else if (input.inputType === 'reveal' && input.playerId === engine.describerId) {
        engine.reveal()
        ctx.audio.score()
        syncPlayers()
        render()
      } else if (input.inputType === 'award' && input.playerId === engine.describerId) {
        if (engine.awardCorrect(String(d.playerId ?? ''))) {
          ctx.audio.score()
          syncPlayers()
          render()
        }
      }
    },
    update(dt: number) {
      if (finished) return
      if (ctx.gameTime() >= ctx.duration - 2) {
        finishNow()
        return
      }
      const changed = engine.tick(dt)
      if (changed) {
        if (engine.phase === 'finished') {
          finishNow()
          return
        }
        syncPlayers()
        render()
        return
      }
      const sec = engine.phase === 'drawing' ? Math.ceil(engine.remainingSec) : Math.ceil(engine.revealTimer)
      if (sec !== lastSec) {
        lastSec = sec
        syncPlayers()
        render()
      }
    },
    pause() { ctx.audio.pauseBgm?.() },
    resume() { ctx.audio.resumeBgm?.() },
    onPlayerDisconnected(playerId: string) {
      engine.setOnline(playerId, false)
      syncPlayers()
      render()
    },
    onPlayerReconnected(playerId: string) {
      engine.setOnline(playerId, true)
      syncPlayers()
      render()
    },
    getResult(): GameResult | null {
      if (!finished) return null
      return engine.getResult()
    },
    destroy() {
      ctx.audio.stopBgm?.()
      boardCanvases.clear()
      root?.remove()
      root = null
      backdrop?.destroy()
      backdrop = null
    },
  }
}

export default defineGame({
  gameId: '305-draw-and-guess',
  instructions: [
    '每回合由一位玩家擔任「描述者」看手機上的題目與簡筆畫提示，用嘴巴形容線索',
    '其他人在手機畫布即時作畫並輸入文字猜題，大螢幕會同步轉播所有人的畫布',
    '個人賽依答對順位給 3/2/1 分（有人答對描述者 +1）；分組賽首位答對即結束並加分',
  ],
  thumbnail: '🎨',
  controller: { type: 'touchpad', drawGuessPad: true },
  scoring: { unit: '分' },
  create,
})
