import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import { REVEAL_SECONDS, TriviaKingEngine } from './logic'

const OPTION_LETTERS = ['A', 'B', 'C', 'D']
const OPTION_COLORS = [
  { solid: '#f43f5e', soft: 'rgba(244,63,94,0.22)', border: 'rgba(251,113,133,0.65)' },
  { solid: '#0ea5e9', soft: 'rgba(14,165,233,0.22)', border: 'rgba(56,189,248,0.65)' },
  { solid: '#eab308', soft: 'rgba(234,179,8,0.22)', border: 'rgba(250,204,21,0.65)' },
  { solid: '#a855f7', soft: 'rgba(168,85,247,0.22)', border: 'rgba(192,132,252,0.65)' },
]

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch))
}

function create(ctx: GameContext): MiniGame {
  const engine = new TriviaKingEngine(
    ctx.players,
    {
      questionCount: ctx.options?.questionCount ?? 10,
      answerSeconds: ctx.options?.answerSeconds ?? 15,
      comboBonus: ctx.options?.comboBonus ?? 1,
    },
    ctx.random,
  )

  let backdrop: { canvas: HTMLCanvasElement; destroy: () => void } | null = null
  let root: HTMLElement | null = null
  let lastBroadcastSec = -1
  let lastRevealSec = -1
  let revealTimer = 0
  let finished = false

  function syncPlayers() {
    for (const p of ctx.players) {
      ctx.sendToPlayers({ triviaKingView: engine.playerView(p.id) }, [p.id])
    }
  }

  function render() {
    if (!root) return
    const q = engine.currentQuestion
    const rev = engine.phase !== 'answering' ? engine.lastReveal : null
    const isReveal = engine.phase !== 'answering' && rev !== null
    const leaderSet = new Set(rev?.comboLeaderIds ?? [])
    const comboEnabled = engine.opts.comboBonus > 0
    const progressPct = isReveal
      ? Math.max(0, Math.min(100, (revealTimer / REVEAL_SECONDS) * 100))
      : Math.max(0, Math.min(100, (engine.remainingSec / Math.max(1, engine.opts.answerSeconds)) * 100))

    const sorted = [...ctx.players].sort((a, b) => (engine.stats.get(b.id)?.score ?? 0) - (engine.stats.get(a.id)?.score ?? 0))

    const leaderNames = (rev?.comboLeaderIds ?? [])
      .map((id) => ctx.player(id)?.name ?? '')
      .filter((name) => name.length > 0)

    const optionCards = q.options
      .map((opt, idx) => {
        const pal = OPTION_COLORS[idx % 4]
        const isCorrect = isReveal && rev.correctIndex === idx
        const pct = isReveal ? rev.votePercents[idx] : 0
        const count = isReveal ? rev.voteCounts[idx] : 0

        const cardBg = isReveal
          ? isCorrect
            ? 'linear-gradient(135deg,rgba(16,185,129,0.56),rgba(5,150,105,0.42))'
            : 'rgba(15,23,42,0.48)'
          : pal.soft
        const cardBorder = isReveal
          ? isCorrect
            ? '2px solid #34d399'
            : '2px solid rgba(148,163,184,0.28)'
          : `2px solid ${pal.border}`
        const cardShadow = isCorrect ? '0 0 28px rgba(52,211,153,0.38)' : '0 8px 24px rgba(2,6,23,0.28)'
        const barFill = isCorrect ? 'rgba(52,211,153,0.42)' : pal.soft

        return `
          <div style="position:relative;overflow:hidden;display:flex;align-items:center;gap:16px;padding:18px 22px;border-radius:22px;background:${cardBg};border:${cardBorder};box-shadow:${cardShadow};backdrop-filter:blur(10px);opacity:${isReveal && !isCorrect ? '0.78' : '1'};">
            ${isReveal ? `<div style="position:absolute;left:0;top:0;bottom:0;width:${pct}%;background:${barFill};pointer-events:none;transition:width .35s ease;"></div>` : ''}
            <span style="position:relative;z-index:1;flex:none;width:44px;height:44px;border-radius:14px;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:900;color:#fff;background:${isCorrect ? '#10b981' : pal.solid};box-shadow:0 4px 12px rgba(0,0,0,0.25);">
              ${OPTION_LETTERS[idx]}
            </span>
            <span style="position:relative;z-index:1;flex:1;min-width:0;font-size:clamp(20px,2.1vw,30px);font-weight:900;line-height:1.2;color:#f8fafc;">
              ${escapeHtml(opt)}
            </span>
            ${isReveal ? `
              <div style="position:relative;z-index:1;flex:none;text-align:right;">
                <div style="font-size:24px;font-weight:900;color:${isCorrect ? '#a7f3d0' : '#e2e8f0'};">${pct}%</div>
                <div style="font-size:13px;font-weight:700;color:rgba(226,232,240,0.8);">${count} 人${isCorrect ? ' ✓ 正解' : ''}</div>
              </div>` : ''}
          </div>`
      })
      .join('')

    const playerChips = sorted
      .map((p, rank) => {
        const st = engine.stats.get(p.id)!
        const answered = engine.answers.has(p.id)
        const isLeader = isReveal && leaderSet.has(p.id)
        const bg = isReveal
          ? st.lastCorrect
            ? 'rgba(16,185,129,0.24)'
            : 'rgba(15,23,42,0.52)'
          : answered
            ? 'rgba(56,189,248,0.22)'
            : 'rgba(15,23,42,0.46)'
        const border = isLeader
          ? '2px solid #fbbf24'
          : isReveal
            ? st.lastCorrect
              ? '2px solid rgba(52,211,153,0.75)'
              : '1px solid rgba(255,255,255,0.16)'
            : answered
              ? '2px solid rgba(103,232,249,0.68)'
              : '1px solid rgba(255,255,255,0.14)'
        const statusText = isReveal
          ? st.lastCorrect
            ? `✓ +${st.lastEarned}`
            : st.lastChoice === null
              ? '未作答'
              : '答錯'
          : answered
            ? '✓ 已作答'
            : '思考中…'

        return `
          <div style="display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:16px;background:${bg};border:${border};backdrop-filter:blur(8px);">
            <span style="flex:none;width:24px;height:24px;border-radius:999px;background:rgba(255,255,255,0.14);display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:900;color:#fde68a;">${rank + 1}</span>
            <span style="flex:none;width:12px;height:12px;border-radius:999px;background:${p.hex};"></span>
            <div style="min-width:0;flex:1;">
              <div style="display:flex;align-items:center;gap:6px;min-width:0;">
                <span style="font-weight:900;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(p.name)}</span>
                ${isLeader ? `<span style="flex:none;background:#fbbf24;color:#0f172a;font-size:11px;font-weight:900;padding:1px 7px;border-radius:999px;">👑 連擊王</span>` : st.combo >= 2 ? `<span style="flex:none;background:rgba(251,146,60,0.28);color:#fed7aa;font-size:11px;font-weight:900;padding:1px 6px;border-radius:999px;">🔥${st.combo}</span>` : ''}
              </div>
              <div style="font-size:12px;color:rgba(226,232,240,0.85);font-weight:700;">${statusText}</div>
            </div>
            <div style="flex:none;font-size:20px;font-weight:900;color:#fde68a;">${st.score}</div>
          </div>`
      })
      .join('')

    const topCountdownText = isReveal
      ? `${Math.max(1, Math.ceil(revealTimer))}s 後下一題`
      : `${Math.ceil(engine.remainingSec)}s`

    root.innerHTML = `
      <div style="position:absolute;inset:0;display:flex;flex-direction:column;gap:16px;padding:24px 36px 24px 36px;background:radial-gradient(circle at 18% 12%,rgba(56,189,248,0.12) 0%,rgba(15,23,42,0.52) 55%,rgba(9,13,30,0.62) 100%);color:#fff;font-family:system-ui,-apple-system,sans-serif;box-sizing:border-box;overflow:hidden;">
        <!-- 頂部控制列（右側預留 76px 避開系統齒輪按鈕） -->
        <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;padding-right:76px;flex:none;">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <span style="background:linear-gradient(135deg,#38bdf8,#818cf8);color:#0f172a;font-weight:900;padding:7px 16px;border-radius:999px;font-size:18px;">🧠 冷知識大挑戰</span>
            <span style="background:rgba(15,23,42,0.56);border:1px solid rgba(255,255,255,0.18);padding:7px 15px;border-radius:999px;font-weight:800;font-size:16px;">第 ${engine.round} / ${engine.opts.questionCount} 題</span>
            <span style="background:rgba(56,189,248,0.2);border:1px solid rgba(56,189,248,0.45);color:#bae6fd;padding:7px 15px;border-radius:999px;font-weight:800;font-size:16px;">${escapeHtml(q.category)}</span>
            <span style="background:rgba(251,191,36,0.18);border:1px solid rgba(251,191,36,0.4);color:#fde68a;padding:7px 14px;border-radius:999px;font-weight:800;font-size:14px;">${comboEnabled ? '🔥 連擊加分 ON' : '連擊加分 OFF'}</span>
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex:none;">
            <div style="font-size:${isReveal ? '18px' : '26px'};font-weight:900;min-width:92px;text-align:center;padding:6px 16px;border-radius:16px;background:${!isReveal && engine.remainingSec <= 5 ? 'rgba(225,29,72,0.88)' : 'rgba(15,23,42,0.6)'};border:1px solid rgba(255,255,255,0.22);">
              ${topCountdownText}
            </div>
            ${ctx.practice && !isReveal ? '<button data-act="autofill" data-testid="tk-autofill" style="cursor:pointer;border:none;border-radius:14px;padding:10px 16px;font-size:15px;font-weight:900;background:#8b5cf6;color:#fff;">🤖 電腦作答</button>' : ''}
            ${!isReveal
              ? '<button data-act="reveal" data-testid="tk-reveal" style="cursor:pointer;border:none;border-radius:14px;padding:10px 18px;font-size:15px;font-weight:900;background:#f59e0b;color:#0f172a;">提早揭曉</button>'
              : `<button data-act="next" data-testid="tk-next" style="cursor:pointer;border:none;border-radius:14px;padding:10px 20px;font-size:15px;font-weight:900;background:#10b981;color:#0f172a;">${engine.round >= engine.opts.questionCount ? '看最終成績' : '下一題 →'}</button>`}
          </div>
        </div>

        <!-- 倒數進度條 -->
        <div style="height:10px;border-radius:999px;background:rgba(15,23,42,0.58);overflow:hidden;border:1px solid rgba(255,255,255,0.12);flex:none;">
          <div style="height:100%;width:${progressPct}%;border-radius:999px;background:${isReveal ? 'linear-gradient(90deg,#10b981,#34d399)' : engine.remainingSec <= 5 ? 'linear-gradient(90deg,#f43f5e,#fb7185)' : 'linear-gradient(90deg,#38bdf8,#a855f7)'};transition:width .25s linear;"></div>
        </div>

        <!-- 中央題目與選項 -->
        <div style="display:flex;flex-direction:column;justify-content:center;gap:16px;flex:1;min-height:0;">
          <div style="border-radius:26px;padding:24px 32px;background:rgba(15,23,42,0.54);border:1px solid rgba(255,255,255,0.22);box-shadow:0 12px 32px rgba(2,6,23,0.34);backdrop-filter:blur(12px);text-align:center;">
            <div style="font-size:clamp(26px,3.1vw,46px);font-weight:900;line-height:1.28;color:#f8fafc;">
              ${escapeHtml(q.question)}
            </div>
            ${!isReveal ? `
              <div style="margin-top:10px;font-size:18px;font-weight:800;color:#bae6fd;">
                已作答 ${engine.answers.size} / ${ctx.players.length} 人 ・ 請在手機選擇 A / B / C / D
              </div>` : ''}
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;width:100%;">
            ${optionCards}
          </div>

          ${isReveal ? `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;border-radius:22px;padding:16px 24px;background:rgba(15,23,42,0.62);border:1px solid rgba(52,211,153,0.45);backdrop-filter:blur(10px);">
              <div style="min-width:0;flex:1;">
                <div style="font-size:15px;font-weight:900;color:#6ee7b7;">💡 正解：${OPTION_LETTERS[rev.correctIndex]}. ${escapeHtml(q.options[rev.correctIndex] ?? '')}</div>
                <div style="margin-top:4px;font-size:18px;font-weight:700;line-height:1.4;color:#f1f5f9;">${escapeHtml(rev.explanation || '答對獲得基礎 100 分與速度加成！')}</div>
              </div>
              <div style="flex:none;text-align:right;padding:10px 16px;border-radius:16px;background:rgba(251,191,36,0.16);border:1px solid rgba(251,191,36,0.45);">
                <div style="font-size:12px;font-weight:800;color:#fde68a;">本題答對 ${rev.correctIds.length} / ${ctx.players.length} 人</div>
                <div style="margin-top:3px;font-size:16px;font-weight:900;color:#fbbf24;">
                  ${leaderNames.length > 0 ? `👑 連擊王：${escapeHtml(leaderNames.join('、'))}（${rev.comboLeaderMax}連）` : '尚未產生 2 連擊王'}
                </div>
              </div>
            </div>` : ''}
        </div>

        <!-- 底部即時排行榜 -->
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;flex:none;">
          ${playerChips}
        </div>
      </div>
    `
  }

  function enterReveal() {
    if (finished || engine.phase !== 'answering') return
    engine.reveal()
    revealTimer = REVEAL_SECONDS
    lastRevealSec = Math.ceil(revealTimer)
    ctx.audio.score()
    syncPlayers()
    render()
  }

  function advanceRound() {
    if (finished) return
    if (engine.nextRound()) {
      finishNow()
    } else {
      revealTimer = 0
      lastBroadcastSec = Math.ceil(engine.remainingSec)
      lastRevealSec = -1
      ctx.audio.go()
      syncPlayers()
      render()
    }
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
    if (act === 'reveal' && engine.phase === 'answering') {
      enterReveal()
    } else if (act === 'autofill' && engine.phase === 'answering') {
      engine.autoFillUnanswered(ctx.players[0]?.id)
      if (engine.lastReveal !== null) {
        revealTimer = REVEAL_SECONDS
        lastRevealSec = Math.ceil(revealTimer)
        ctx.audio.score()
      } else {
        ctx.audio.tick()
      }
      syncPlayers()
      render()
    } else if (act === 'next' && engine.phase === 'reveal') {
      advanceRound()
    }
  }

  return {
    initialize() {
      backdrop = mountPartyBackdrop(ctx, {
        bgA: [0.06, 0.09, 0.22],
        bgB: [0.16, 0.08, 0.32],
        accent: [0.22, 0.78, 0.94],
      })
      root = document.createElement('div')
      root.style.cssText = 'position:absolute;inset:0;z-index:10;'
      ctx.stage.appendChild(root)
      ctx.addListener(root, 'click', (e: MouseEvent) => {
        const target = (e.target as HTMLElement | null)?.closest('[data-act]') as HTMLElement | null
        if (!target) return
        const act = target.dataset.act
        if (act) handleAction(act)
      })
      render()
    },
    start() {
      lastBroadcastSec = Math.ceil(engine.remainingSec)
      ctx.audio.go()
      syncPlayers()
      render()
    },
    onPlayerInput(input: PlayerInput) {
      if (finished) return
      if (input.inputType === 'answer') {
        const rawIndex = input.inputData?.optionIndex
        const optionIndex = typeof rawIndex === 'number' ? rawIndex : Number.NaN
        const wasAnswering = engine.phase === 'answering'
        if (engine.submitAnswer(input.playerId, optionIndex)) {
          if (wasAnswering && engine.phase === 'reveal') {
            revealTimer = REVEAL_SECONDS
            lastRevealSec = Math.ceil(revealTimer)
            ctx.audio.score()
          } else {
            ctx.audio.tick()
          }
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
      if (engine.phase === 'answering') {
        if (engine.tick(dt)) {
          revealTimer = REVEAL_SECONDS
          lastRevealSec = Math.ceil(revealTimer)
          ctx.audio.score()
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
      } else if (engine.phase === 'reveal') {
        revealTimer -= dt
        const sec = Math.max(0, Math.ceil(revealTimer))
        if (revealTimer <= 0) {
          advanceRound()
        } else if (sec !== lastRevealSec) {
          lastRevealSec = sec
          render()
        }
      }
    },
    pause() {},
    resume() {},
    onPlayerDisconnected(playerId: string) {
      const wasAnswering = engine.phase === 'answering'
      engine.setOnline(playerId, false)
      if (wasAnswering && engine.phase === 'reveal') {
        revealTimer = REVEAL_SECONDS
        lastRevealSec = Math.ceil(revealTimer)
        ctx.audio.score()
      }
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
  gameId: '310-trivia-king',
  instructions: [
    '全員手機同步限時四選一搶答冷知識，越快答對速度加成越高（0～50 分）',
    '開啟連擊加分時，連續答對第 2 題起每題額外 +連擊數 × 20 分（最高 +100）',
    '每題揭曉後展示各選項投票比例、冷知識詳解與連擊王徽章，4 秒後自動進入下一題',
  ],
  thumbnail: '🧠',
  controller: { type: 'multi-button', triviaKingPad: true },
  scoring: { unit: '分' },
  create,
})
