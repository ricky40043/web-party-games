import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import { MemoryFlashEngine, type MemoryFlashPhase } from './logic'
import type { HighlightRect } from './scenes'

const LABELS = ['A', 'B', 'C', 'D'] as const
const OPT_PALETTE = [
  { border: '#fb7185', solid: '#f43f5e', soft: 'rgba(244,63,94,0.22)' },
  { border: '#60a5fa', solid: '#3b82f6', soft: 'rgba(59,130,246,0.22)' },
  { border: '#34d399', solid: '#10b981', soft: 'rgba(16,185,129,0.22)' },
  { border: '#fbbf24', solid: '#f59e0b', soft: 'rgba(245,158,11,0.22)' },
] as const

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch))
}

/** 在原場景 SVG 結尾插入發光金色高亮框（僅於 reveal 階段呼叫） */
function decorateSvgWithHighlight(svg: string, rect: HighlightRect): string {
  const pad = 4
  const rx = Math.max(4, rect.x - pad)
  const ry = Math.max(4, rect.y - pad)
  const rw = Math.min(792 - rx, rect.w + pad * 2)
  const rh = Math.min(442 - ry, rect.h + pad * 2)
  const overlay = `
    <g>
      <rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" rx="12" fill="rgba(250,204,21,0.16)" stroke="#0f172a" stroke-width="10" opacity="0.55"/>
      <rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" rx="12" fill="none" stroke="#fde047" stroke-width="6" stroke-dasharray="14 8"/>
      <circle cx="${Math.min(778, rx + rw)}" cy="${Math.max(22, ry)}" r="18" fill="#fde047" stroke="#0f172a" stroke-width="3"/>
      <text x="${Math.min(778, rx + rw)}" y="${Math.max(22, ry) + 6}" text-anchor="middle" font-size="20" font-weight="900" fill="#0f172a">★</text>
    </g>
  </svg>`
  return svg.replace(/<\/svg>\s*$/, overlay)
}

function phaseBadgeText(phase: MemoryFlashPhase): string {
  if (phase === 'observing') return '記憶觀察'
  if (phase === 'answering') return '限時搶答'
  if (phase === 'reveal') return '正解揭曉'
  return '結算中'
}

function create(ctx: GameContext): MiniGame {
  const engine = new MemoryFlashEngine(
    ctx.players,
    {
      rounds: ctx.options?.rounds ?? 3,
      observeSeconds: ctx.options?.observeSeconds ?? 10,
      answerSeconds: ctx.options?.answerSeconds ?? 15,
    },
    ctx.random,
  )

  let backdrop: { canvas: HTMLCanvasElement; destroy: () => void } | null = null
  let root: HTMLElement | null = null
  let lastBroadcastSec = -1
  let finished = false

  function syncPlayers() {
    for (const p of ctx.players) {
      const view = engine.playerView(p.id)
      ctx.sendToPlayers({ memoryFlashView: view }, [p.id])
    }
  }

  function finishNow() {
    if (finished) return
    finished = true
    engine.finishNow()
    syncPlayers()
    render()
    ctx.audio.finish()
    ctx.end()
  }

  function renderPlayerRow(): string {
    const sorted = [...ctx.players].sort(
      (a, b) => (engine.stats.get(b.id)?.score ?? 0) - (engine.stats.get(a.id)?.score ?? 0),
    )
    return sorted
      .map((p) => {
        const st = engine.stats.get(p.id)!
        const answered = engine.answers.has(p.id)
        const isReveal = engine.phase === 'reveal' || engine.phase === 'finished'
        const statusText =
          engine.phase === 'observing'
            ? '觀察中'
            : isReveal
              ? st.lastCorrect
                ? `+${st.lastEarned} 答對`
                : st.lastChoice === null
                  ? '未作答'
                  : '答錯'
              : answered
                ? '✓ 已鎖定'
                : '思考中'
        const chipBg = isReveal
          ? st.lastCorrect
            ? 'rgba(16,185,129,0.34)'
            : 'rgba(225,29,72,0.22)'
          : answered && engine.phase === 'answering'
            ? 'rgba(56,189,248,0.30)'
            : 'rgba(15,23,42,0.46)'
        const border = isReveal
          ? st.lastCorrect
            ? '1.5px solid #34d399'
            : '1.5px solid rgba(251,113,133,0.45)'
          : answered && engine.phase === 'answering'
            ? '1.5px solid #38bdf8'
            : '1.5px solid rgba(255,255,255,0.16)'
        return `
          <div style="display:flex;align-items:center;gap:10px;padding:8px 14px;border-radius:16px;background:${chipBg};border:${border};backdrop-filter:blur(8px);min-width:155px;max-width:220px;">
            <span style="width:12px;height:12px;border-radius:999px;background:${p.hex};flex:none;box-shadow:0 0 8px ${p.hex};"></span>
            <div style="min-width:0;flex:1;">
              <div style="font-size:15px;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(p.name)}</div>
              <div style="font-size:12px;opacity:0.86;font-weight:700;">${statusText}${st.streak >= 2 ? `・🔥${st.streak}` : ''}</div>
            </div>
            <div style="font-size:20px;font-weight:900;color:#fde68a;font-variant-numeric:tabular-nums;">${st.score}</div>
          </div>`
      })
      .join('')
  }

  function renderMainContent(): string {
    const scene = engine.currentScene
    const q = engine.currentQuestion
    const secCeil = Math.ceil(engine.remainingSec)

    if (engine.phase === 'observing') {
      const pct = Math.max(0, Math.min(100, (engine.remainingSec / Math.max(1, engine.opts.observeSeconds)) * 100))
      return `
        <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;flex:1;min-height:0;width:100%;">
          <div style="display:flex;align-items:center;gap:12px;padding:8px 22px;border-radius:999px;background:rgba(15,23,42,0.62);border:1.5px solid rgba(250,204,21,0.55);font-size:22px;font-weight:900;color:#fef08a;backdrop-filter:blur(10px);">
            <span>👀</span>
            <span>快記住「${escapeHtml(scene.title)}」的顏色、數量、位置與時間！</span>
          </div>
          <div style="position:relative;width:min(960px,78vw);aspect-ratio:16/9;max-height:56vh;background:#ffffff;border-radius:26px;padding:12px;box-shadow:0 24px 64px rgba(0,0,0,0.48),inset 0 0 0 2px rgba(255,255,255,0.85);display:flex;align-items:center;justify-content:center;overflow:hidden;box-sizing:border-box;">
            <div style="width:100%;height:100%;border-radius:16px;overflow:hidden;display:flex;align-items:center;justify-content:center;">
              ${scene.svg.replace('<svg ', '<svg style="width:100%;height:100%;display:block;" ')}
            </div>
          </div>
          <div style="width:min(960px,78vw);display:flex;align-items:center;gap:16px;">
            <div style="flex:1;height:14px;border-radius:999px;background:rgba(255,255,255,0.18);overflow:hidden;box-shadow:inset 0 2px 4px rgba(0,0,0,0.35);">
              <div style="height:100%;width:${pct.toFixed(1)}%;border-radius:999px;background:linear-gradient(90deg,#38bdf8,#facc15);transition:width 0.25s linear;"></div>
            </div>
            <div style="font-size:20px;font-weight:900;color:#fde68a;min-width:96px;text-align:right;font-variant-numeric:tabular-nums;">倒數 ${secCeil}s</div>
          </div>
        </div>`
    }

    if (engine.phase === 'answering') {
      const pct = Math.max(0, Math.min(100, (engine.remainingSec / Math.max(1, engine.opts.answerSeconds)) * 100))
      const optionCards = q.options
        .map((opt, idx) => {
          const pal = OPT_PALETTE[idx] ?? OPT_PALETTE[0]
          return `
            <div style="display:flex;align-items:center;gap:16px;padding:18px 24px;border-radius:22px;background:${pal.soft};border:3px solid ${pal.border};backdrop-filter:blur(10px);box-shadow:0 10px 26px rgba(0,0,0,0.28);">
              <span style="width:46px;height:46px;border-radius:14px;background:${pal.solid};display:grid;place-items:center;font-size:24px;font-weight:900;flex:none;">${LABELS[idx]}</span>
              <span style="font-size:clamp(22px,2.2vw,32px);font-weight:900;line-height:1.2;">${escapeHtml(opt)}</span>
            </div>`
        })
        .join('')

      return `
        <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;flex:1;min-height:0;width:100%;max-width:1240px;margin:0 auto;">
          <div style="display:flex;align-items:center;gap:12px;background:rgba(15,23,42,0.58);border:1.5px solid rgba(148,163,184,0.35);padding:8px 22px;border-radius:999px;font-size:18px;font-weight:800;color:#bae6fd;">
            <span>🙈 場景已隱藏</span>
            <span>・</span>
            <span>${escapeHtml(scene.title)} 第 ${engine.questionIndex + 1} / ${engine.currentRound.questions.length} 題</span>
            <span>・</span>
            <span>已作答 ${engine.answeredCount}/${engine.onlineCount}</span>
          </div>
          <div style="width:100%;padding:26px 34px;border-radius:28px;background:rgba(15,23,42,0.68);border:2px solid rgba(56,189,248,0.48);backdrop-filter:blur(14px);text-align:center;box-shadow:0 20px 50px rgba(0,0,0,0.36);box-sizing:border-box;">
            <div style="font-size:clamp(28px,3.2vw,44px);font-weight:900;line-height:1.25;color:#ffffff;">${escapeHtml(q.prompt)}</div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:18px;width:100%;">
            ${optionCards}
          </div>
          <div style="width:100%;display:flex;align-items:center;gap:14px;">
            <div style="flex:1;height:12px;border-radius:999px;background:rgba(255,255,255,0.16);overflow:hidden;">
              <div style="height:100%;width:${pct.toFixed(1)}%;border-radius:999px;background:${secCeil <= 4 ? 'linear-gradient(90deg,#f43f5e,#fb923c)' : 'linear-gradient(90deg,#34d399,#38bdf8)'};transition:width 0.25s linear;"></div>
            </div>
            <div style="font-size:18px;font-weight:900;color:${secCeil <= 4 ? '#fda4af' : '#bae6fd'};min-width:130px;text-align:right;">越快答對越高分</div>
          </div>
        </div>`
    }

    // reveal / finished
    const markedSvg = decorateSvgWithHighlight(scene.svg, q.highlight).replace(
      '<svg ',
      '<svg style="width:100%;height:100%;display:block;" ',
    )
    const optionSummary = q.options
      .map((opt, idx) => {
        const isCorrect = idx === q.correctIndex
        return `
          <div style="display:flex;align-items:center;gap:12px;padding:12px 16px;border-radius:16px;background:${isCorrect ? 'rgba(16,185,129,0.85)' : 'rgba(15,23,42,0.52)'};border:${isCorrect ? '3px solid #fde047' : '1.5px solid rgba(255,255,255,0.15)'};opacity:${isCorrect ? '1' : '0.62'};">
            <span style="width:34px;height:34px;border-radius:10px;background:${isCorrect ? '#fde047' : 'rgba(255,255,255,0.18)'};color:${isCorrect ? '#0f172a' : '#fff'};display:grid;place-items:center;font-size:18px;font-weight:900;flex:none;">${LABELS[idx]}</span>
            <span style="font-size:20px;font-weight:900;flex:1;">${escapeHtml(opt)}</span>
            ${isCorrect ? '<span style="font-size:16px;font-weight:900;color:#fef08a;">✓ 正解</span>' : ''}
          </div>`
      })
      .join('')

    return `
      <div style="display:grid;grid-template-columns:1.35fr 1fr;gap:24px;align-items:center;flex:1;min-height:0;width:100%;max-width:1380px;margin:0 auto;">
        <div style="aspect-ratio:16/9;max-height:54vh;background:#ffffff;border-radius:24px;padding:10px;box-shadow:0 22px 54px rgba(0,0,0,0.48);overflow:hidden;box-sizing:border-box;display:flex;align-items:center;justify-content:center;">
          <div style="width:100%;height:100%;border-radius:14px;overflow:hidden;">
            ${markedSvg}
          </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:12px;">
          <div style="background:rgba(15,23,42,0.68);border:1.5px solid rgba(250,204,21,0.5);border-radius:20px;padding:16px 20px;backdrop-filter:blur(10px);">
            <div style="font-size:14px;font-weight:900;color:#fde047;">★ 正解揭曉 ・ ${escapeHtml(scene.title)}</div>
            <div style="margin-top:6px;font-size:22px;font-weight:900;line-height:1.25;">${escapeHtml(q.prompt)}</div>
            <div style="margin-top:8px;font-size:16px;font-weight:700;color:#bbf7d0;">${escapeHtml(q.explanation)}</div>
          </div>
          <div style="display:flex;flex-direction:column;gap:10px;">
            ${optionSummary}
          </div>
        </div>
      </div>`
  }

  function render() {
    if (!root) return
    const secCeil = Math.ceil(engine.remainingSec)
    const badgeColor =
      engine.phase === 'observing'
        ? '#38bdf8'
        : engine.phase === 'answering'
          ? '#f59e0b'
          : '#10b981'

    root.innerHTML = `
      <div
        data-mf-phase="${engine.phase}"
        data-mf-round="${engine.roundIndex + 1}"
        data-mf-question="${engine.questionIndex + 1}"
        style="position:absolute;inset:0;z-index:10;display:flex;flex-direction:column;gap:16px;padding:24px 36px 22px 36px;background:radial-gradient(circle at 20% 15%,rgba(56,189,248,0.16) 0%,rgba(15,23,42,0.48) 56%,rgba(15,23,42,0.64) 100%);color:#ffffff;font-family:system-ui,-apple-system,sans-serif;box-sizing:border-box;overflow:hidden;"
      >
        <!-- 頂部列（右側預留 76px 避開系統齒輪按鈕） -->
        <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;padding-right:76px;flex:none;">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <span style="background:linear-gradient(135deg,#38bdf8,#6366f1);color:#fff;font-weight:900;padding:8px 18px;border-radius:999px;font-size:19px;box-shadow:0 6px 18px rgba(56,189,248,0.35);">🧠 限時記憶大挑戰</span>
            <span style="background:rgba(15,23,42,0.56);border:1.5px solid rgba(255,255,255,0.2);padding:7px 16px;border-radius:999px;font-weight:800;font-size:17px;">場景 ${engine.roundIndex + 1} / ${engine.plan.length}</span>
            <span style="background:${badgeColor}33;border:1.5px solid ${badgeColor};color:#f8fafc;padding:7px 16px;border-radius:999px;font-weight:900;font-size:17px;">${phaseBadgeText(engine.phase)}</span>
          </div>
          <div style="display:flex;align-items:center;gap:10px;">
            ${ctx.practice && engine.phase === 'observing'
              ? '<button data-act="skip-observe" style="cursor:pointer;border:none;border-radius:14px;padding:10px 16px;font-size:15px;font-weight:900;background:#38bdf8;color:#0f172a;">立刻作答</button>'
              : ''}
            ${ctx.practice && engine.phase === 'answering'
              ? '<button data-act="reveal-now" style="cursor:pointer;border:none;border-radius:14px;padding:10px 16px;font-size:15px;font-weight:900;background:#f59e0b;color:#0f172a;">揭曉答案</button>'
              : ''}
            <div style="font-size:30px;font-weight:900;min-width:84px;text-align:center;padding:5px 16px;border-radius:18px;background:${secCeil <= 4 && engine.phase !== 'reveal' ? 'rgba(225,29,72,0.9)' : 'rgba(15,23,42,0.62)'};border:1.5px solid rgba(255,255,255,0.22);font-variant-numeric:tabular-nums;">
              ${engine.phase === 'reveal' ? '揭曉' : `${secCeil}s`}
            </div>
          </div>
        </div>

        <!-- 主內容 -->
        ${renderMainContent()}

        <!-- 底部玩家積分列 -->
        <div style="display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;flex:none;">
          ${renderPlayerRow()}
        </div>
      </div>`
  }

  function handleAction(act: string) {
    if (finished) return
    if (act === 'skip-observe' && engine.startAnsweringNow()) {
      ctx.audio.whoosh()
      lastBroadcastSec = -1
      syncPlayers()
      render()
    } else if (act === 'reveal-now' && engine.revealNow()) {
      ctx.audio.score()
      lastBroadcastSec = -1
      syncPlayers()
      render()
    }
  }

  function parseChoiceIndex(input: PlayerInput): number {
    if (input.inputType === 'answer') {
      const idx = Number(input.inputData?.index)
      return Number.isInteger(idx) ? idx : -1
    }
    if (input.inputType === 'press') {
      const idNum = Number(input.inputData?.id)
      return Number.isInteger(idNum) ? idNum : -1
    }
    return -1
  }

  return {
    initialize() {
      backdrop = mountPartyBackdrop(ctx, {
        bgA: [0.06, 0.09, 0.24],
        bgB: [0.16, 0.08, 0.34],
        accent: [0.18, 0.72, 0.96],
      })
      root = document.createElement('div')
      root.style.cssText = 'position:absolute;inset:0;z-index:10;'
      ctx.stage.appendChild(root)
      ctx.addListener(root, 'click', (e: MouseEvent) => {
        const target = (e.target as HTMLElement | null)?.closest('[data-act]') as HTMLElement | null
        const act = target?.dataset.act
        if (act) handleAction(act)
      })
      syncPlayers()
      render()
    },
    start() {
      ctx.audio.go()
      syncPlayers()
      render()
    },
    onPlayerInput(input: PlayerInput) {
      if (finished) return
      const choiceIdx = parseChoiceIndex(input)
      if (choiceIdx < 0 || choiceIdx > 3) return
      const res = engine.submitAnswer(input.playerId, choiceIdx)
      if (res.accepted) {
        if (res.revealed) {
          ctx.audio.score()
          lastBroadcastSec = -1
        } else {
          ctx.audio.tick()
        }
        syncPlayers()
        render()
      }
    },
    update(dt: number) {
      if (finished) return
      if (ctx.gameTime() >= ctx.duration - 2) {
        finishNow()
        return
      }
      const tickRes = engine.tick(dt)
      if (tickRes.finished) {
        finishNow()
        return
      }
      if (tickRes.changed) {
        if (tickRes.phase === 'answering') ctx.audio.whoosh()
        else if (tickRes.phase === 'reveal') ctx.audio.score()
        else if (tickRes.phase === 'observing') ctx.audio.go()
        lastBroadcastSec = -1
        syncPlayers()
        render()
        return
      }
      const sec = Math.ceil(engine.remainingSec)
      if (sec !== lastBroadcastSec) {
        lastBroadcastSec = sec
        syncPlayers()
        render()
      }
    },
    pause() {},
    resume() {},
    onPlayerDisconnected(playerId: string) {
      const revealed = engine.setOnline(playerId, false)
      if (revealed) ctx.audio.score()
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
      root?.remove()
      root = null
      backdrop?.destroy()
      backdrop = null
    },
  }
}

export default defineGame({
  gameId: '309-memory-flash',
  instructions: [
    '大螢幕會展示一幅高細節場景圖，請把握時間記住顏色、數量、位置與時鐘時間！',
    '倒數結束後場景立刻隱藏，所有人在手機上同步搶答 3 題四選一細節題',
    '越快答對分數越高（100–150 分）；揭曉時原圖將以金色框標出正解位置！',
  ],
  thumbnail: '🧠',
  controller: {
    type: 'multi-button',
    memoryFlashPad: true,
    columns: 2,
    buttons: [
      { id: '0', label: 'A', color: '#f43f5e' },
      { id: '1', label: 'B', color: '#3b82f6' },
      { id: '2', label: 'C', color: '#10b981' },
      { id: '3', label: 'D', color: '#f59e0b' },
    ],
  },
  scoring: { unit: '分' },
  create,
})
