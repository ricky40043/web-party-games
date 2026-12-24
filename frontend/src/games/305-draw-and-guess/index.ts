import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import { CANVAS_SIZE, DrawGuessEngine, wrapPromptSvg, type InkStroke } from './logic'

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch))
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
    const drawers = ctx.players.filter((p) => p.id !== engine.describerId)
    const isReveal = engine.phase !== 'drawing'
    const sorted = [...ctx.players].sort((a, b) => engine.scoreOf(b.id) - engine.scoreOf(a.id))
    const cols = drawers.length <= 2 ? drawers.length || 1 : drawers.length <= 4 ? 2 : 3

    const feedHtml = engine.guesses
      .slice(-10)
      .reverse()
      .map((g) =>
        g.correct
          ? `<div style="background:rgba(16,185,129,.25);border:1px solid rgba(52,211,153,.5);padding:8px 12px;border-radius:12px;font-weight:900;color:#a7f3d0;">🎉 ${escapeHtml(g.name)} 答對了！+${g.points ?? 1}</div>`
          : `<div style="background:rgba(255,255,255,.08);padding:7px 12px;border-radius:12px;font-size:15px;"><b>${escapeHtml(g.name)}：</b>${escapeHtml(g.text ?? '')}</div>`,
      )
      .join('') || '<div style="opacity:.6;text-align:center;padding:16px;">等待大家猜題…</div>'

    const rankHtml = sorted
      .map((p, i) => {
        const g = engine.groupOf(p.id)
        return `<div style="display:flex;align-items:center;gap:8px;padding:7px 10px;border-radius:12px;background:rgba(255,255,255,.08);">
          <span style="width:22px;font-weight:900;color:#fde68a;">#${i + 1}</span>
          <span style="width:12px;height:12px;border-radius:999px;background:${p.hex};flex:none;"></span>
          <span style="flex:1;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(p.name)}${g ? ` (${g})` : ''}</span>
          <span style="font-weight:900;color:#fde68a;">${engine.scoreOf(p.id)}</span>
        </div>`
      })
      .join('')

    const tilesHtml = drawers
      .map((p) => {
        const solved = engine.correctIds.includes(p.id)
        const g = engine.groupOf(p.id)
        return `<div style="display:flex;flex-direction:column;gap:6px;background:rgba(255,255,255,.08);border:2px solid ${solved ? '#34d399' : 'rgba(255,255,255,.16)'};border-radius:18px;padding:10px;min-height:0;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <div style="display:flex;align-items:center;gap:8px;min-width:0;">
              <span style="width:12px;height:12px;border-radius:999px;background:${p.hex};flex:none;"></span>
              <span style="font-weight:900;font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${solved ? '✅ ' : ''}${escapeHtml(p.name)}${g ? `・${g}` : ''}</span>
            </div>
            ${!isReveal && !solved
              ? `<button data-award="${escapeHtml(p.id)}" style="cursor:pointer;border:none;border-radius:10px;padding:4px 10px;font-size:13px;font-weight:900;background:#10b981;color:#0f172a;">判對</button>`
              : ''}
          </div>
          <div style="flex:1;min-height:0;display:grid;place-items:center;overflow:hidden;">
            <canvas data-canvas-id="${escapeHtml(p.id)}" width="360" height="360" style="width:100%;height:100%;max-width:360px;max-height:360px;aspect-ratio:1/1;object-fit:contain;border-radius:12px;background:#fff;"></canvas>
          </div>
        </div>`
      })
      .join('')

    root.innerHTML = `
      <div style="position:absolute;inset:0;display:flex;flex-direction:column;gap:16px;padding:24px 36px;background:linear-gradient(135deg,rgba(15,23,42,0.40) 0%,rgba(12,32,74,0.32) 100%);color:#fff;font-family:system-ui,-apple-system,sans-serif;box-sizing:border-box;overflow:hidden;text-shadow:0 2px 10px rgba(0,0,0,0.45);">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding-right:76px;">
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
            <span style="background:#38bdf8;color:#0f172a;font-weight:900;padding:8px 18px;border-radius:999px;font-size:20px;">🎨 你畫我猜</span>
            <span style="background:rgba(255,255,255,.14);padding:8px 16px;border-radius:999px;font-weight:800;font-size:17px;">第 ${engine.turnNumber}/${engine.opts.rounds} 回合・${engine.opts.teamMode ? '分組賽' : '個人賽'}</span>
            <span style="background:rgba(251,191,36,.2);color:#fde68a;padding:8px 16px;border-radius:999px;font-weight:800;font-size:17px;">📣 描述者：${escapeHtml(describer?.name ?? '')}</span>
          </div>
          <div style="display:flex;align-items:center;gap:10px;">
            <div style="font-size:28px;font-weight:900;padding:6px 16px;border-radius:14px;background:${!isReveal && engine.remainingSec <= 10 ? '#e11d48' : 'rgba(255,255,255,.14)'};min-width:74px;text-align:center;">
              ${isReveal ? '揭曉' : `${Math.ceil(engine.remainingSec)}s`}
            </div>
            ${!isReveal && engine.correctIds.length === 0 ? '<button data-act="skip" style="cursor:pointer;border:none;border-radius:12px;padding:10px 16px;font-size:15px;font-weight:900;background:#8b5cf6;color:#fff;">換一題</button>' : ''}
            ${!isReveal
              ? '<button data-act="reveal" style="cursor:pointer;border:none;border-radius:12px;padding:10px 16px;font-size:15px;font-weight:900;background:#f59e0b;color:#0f172a;">提早揭曉</button>'
              : `<button data-act="next" style="cursor:pointer;border:none;border-radius:12px;padding:10px 18px;font-size:15px;font-weight:900;background:#10b981;color:#0f172a;">${engine.turnNumber >= engine.opts.rounds ? '看最終成績' : '下一回合 →'}</button>`}
            ${!finished ? '<button data-act="finish" style="cursor:pointer;border:1px solid rgba(255,255,255,.25);border-radius:12px;padding:10px 14px;font-size:14px;font-weight:800;background:rgba(255,255,255,.1);color:#fff;">結束</button>' : ''}
          </div>
        </div>

        ${isReveal ? `
          <div style="display:flex;align-items:center;justify-content:center;gap:28px;padding:14px 24px;border-radius:20px;background:rgba(251,191,36,.16);border:2px solid rgba(251,191,36,.6);">
            <div style="width:120px;height:120px;background:#fff;border-radius:16px;padding:8px;flex:none;">${wrapPromptSvg(engine.currentPrompt.svg)}</div>
            <div>
              <div style="font-size:16px;font-weight:800;color:#fde68a;">本回合正確答案</div>
              <div style="font-size:48px;font-weight:900;line-height:1.1;">${escapeHtml(engine.currentPrompt.name)}</div>
              <div style="font-size:16px;opacity:.85;">共 ${engine.correctIds.length} 人答對・${Math.ceil(engine.revealTimer)} 秒後自動切換</div>
            </div>
          </div>` : ''}

        <div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr 340px;gap:18px;">
          <div style="display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));gap:14px;min-height:0;">
            ${tilesHtml}
          </div>
          <div style="display:flex;flex-direction:column;gap:12px;min-height:0;">
            <div style="flex:1;min-height:0;background:rgba(255,255,255,.07);border-radius:18px;padding:14px;display:flex;flex-direction:column;gap:8px;overflow:hidden;">
              <div style="font-size:17px;font-weight:900;color:#bae6fd;">💬 即時猜題動態</div>
              <div style="flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:8px;">${feedHtml}</div>
            </div>
            <div style="background:rgba(255,255,255,.07);border-radius:18px;padding:14px;display:flex;flex-direction:column;gap:6px;">
              <div style="font-size:17px;font-weight:900;color:#fde68a;">🏆 即時排行榜</div>
              ${rankHtml}
            </div>
          </div>
        </div>
      </div>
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
      backdrop = mountPartyBackdrop(ctx, {
        bgA: [0.05, 0.10, 0.28],
        bgB: [0.07, 0.18, 0.34],
        accent: [0.22, 0.74, 0.97],
      })
      root = document.createElement('div')
      root.style.cssText = 'position:absolute;inset:0;z-index:10;'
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
    pause() {},
    resume() {},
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
