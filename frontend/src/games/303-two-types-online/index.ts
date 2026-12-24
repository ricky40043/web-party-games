import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import { TwoTypesEngine, categoryLabel, type TwoTypesChoice } from './logic'

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch))
}

function create(ctx: GameContext): MiniGame {
  const engine = new TwoTypesEngine(
    ctx.players,
    {
      questionCount: ctx.options?.questionCount ?? 5,
      answerSeconds: ctx.options?.answerSeconds ?? 30,
      maxRerolls: ctx.options?.maxRerolls ?? 3,
    },
    ctx.random,
  )

  let root: HTMLElement | null = null
  let backdrop: ReturnType<typeof mountPartyBackdrop> | null = null
  let lastBroadcastSec = -1
  let revealTimer = 0
  let finished = false

  function syncPlayers() {
    for (const p of ctx.players) {
      ctx.sendToPlayers({ twoTypesView: engine.playerView(p.id) }, [p.id])
    }
  }

  function render() {
    if (!root) return
    const q = engine.currentQuestion
    const subject = ctx.player(engine.subjectId)
    const rev = engine.lastReveal
    const isReveal = engine.phase !== 'answering'
    const sorted = [...ctx.players].sort((a, b) => (engine.stats.get(b.id)?.score ?? 0) - (engine.stats.get(a.id)?.score ?? 0))

    const playerChips = sorted
      .map((p) => {
        const st = engine.stats.get(p.id)!
        const pick = engine.answers.get(p.id)
        const isSubj = p.id === engine.subjectId
        const badge = isReveal
          ? pick
            ? `選 ${pick}`
            : '未答'
          : pick
            ? '✓ 已作答'
            : '思考中'
        const borderStyle = isReveal
          ? st.lastCorrect === true
            ? 'box-shadow:inset 0 0 0 2px #34d399;background:rgba(16,185,129,.22);'
            : isSubj
              ? 'box-shadow:inset 0 0 0 2px #fcd34d;background:rgba(245,158,11,.22);'
              : 'background:rgba(255,255,255,.10);'
          : pick
            ? 'box-shadow:inset 0 0 0 2px #67e8f9;background:rgba(6,182,212,.22);'
            : 'background:rgba(255,255,255,.10);'
        return `
          <div style="display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:16px;${borderStyle}">
            <span style="width:14px;height:14px;border-radius:999px;background:${p.hex};flex:none;"></span>
            <div style="min-width:0;flex:1;">
              <div style="font-weight:900;font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${isSubj ? '👑 ' : ''}${escapeHtml(p.name)}</div>
              <div style="font-size:12px;opacity:.8;">${badge}${isReveal && st.lastEarned > 0 ? ` ・ +${st.lastEarned}` : ''}</div>
            </div>
            <div style="font-weight:900;font-size:18px;color:#fde68a;">${st.score}</div>
          </div>`
      })
      .join('')

    const pctA = rev?.pctA ?? 50
    const pctB = rev?.pctB ?? 50

    root.innerHTML = `
      <div style="position:absolute;inset:0;display:flex;flex-direction:column;gap:20px;padding:28px 40px 28px 40px;background:linear-gradient(135deg,rgba(30,27,75,0.42) 0%,rgba(15,23,42,0.34) 100%);color:#fff;font-family:system-ui,-apple-system,sans-serif;box-sizing:border-box;overflow:hidden;text-shadow:0 2px 10px rgba(0,0,0,0.45);">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;padding-right:76px;">
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
            <span style="background:#f59e0b;color:#111827;font-weight:900;padding:8px 18px;border-radius:999px;font-size:20px;">2種人連線版</span>
            <span style="background:rgba(255,255,255,.15);padding:8px 16px;border-radius:999px;font-weight:800;font-size:18px;">第 ${engine.round} / ${engine.opts.questionCount} 題</span>
            <span style="background:rgba(56,189,248,.22);color:#bae6fd;padding:8px 16px;border-radius:999px;font-weight:800;font-size:18px;">${escapeHtml(categoryLabel(q.category))}</span>
          </div>
          <div style="display:flex;align-items:center;gap:12px;">
            <div style="font-size:32px;font-weight:900;min-width:86px;text-align:center;padding:6px 16px;border-radius:18px;background:${engine.phase === 'answering' && engine.remainingSec <= 5 ? '#e11d48' : 'rgba(255,255,255,.14)'};">
              ${engine.phase === 'answering' ? `${Math.ceil(engine.remainingSec)}s` : '揭曉'}
            </div>
            ${ctx.practice && engine.phase === 'answering' ? '<button data-act="autofill" style="cursor:pointer;border:none;border-radius:14px;padding:12px 18px;font-size:16px;font-weight:900;background:#8b5cf6;color:#fff;">🤖 電腦作答</button>' : ''}
            ${engine.phase === 'answering'
              ? '<button data-act="reveal" style="cursor:pointer;border:none;border-radius:14px;padding:12px 20px;font-size:16px;font-weight:900;background:#f59e0b;color:#0f172a;">提早揭曉</button>'
              : `<button data-act="next" style="cursor:pointer;border:none;border-radius:14px;padding:12px 22px;font-size:16px;font-weight:900;background:#10b981;color:#0f172a;">${engine.round >= engine.opts.questionCount ? '看最終成績' : '下一題 →'}</button>`}
          </div>
        </div>

        <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;flex:1;min-height:0;">
          <div style="display:flex;align-items:center;gap:14px;background:rgba(251,191,36,.18);border:2px solid rgba(251,191,36,.6);padding:10px 26px;border-radius:999px;font-size:24px;font-weight:900;">
            <span>👑 本題主角：</span>
            <span style="width:18px;height:18px;border-radius:999px;background:${subject?.hex ?? '#fbbf24'};"></span>
            <span style="color:#fde68a;">${escapeHtml(subject?.name ?? '')}</span>
            <span style="font-size:16px;opacity:.85;">（可換題 ${engine.rerollsLeft} 次）</span>
          </div>

          <div style="font-size:clamp(30px,3.6vw,54px);font-weight:900;text-align:center;line-height:1.2;">${escapeHtml(q.question)}</div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:28px;width:100%;max-width:1400px;">
            <div style="position:relative;border-radius:28px;padding:34px 28px;text-align:center;background:${isReveal && rev?.subjectChoice === 'A' ? 'linear-gradient(135deg,#f43f5e,#be123c)' : 'rgba(244,63,94,.26)'};border:4px solid ${isReveal && rev?.subjectChoice === 'A' ? '#fde047' : 'rgba(253,164,175,.55)'};">
              ${isReveal && rev?.subjectChoice === 'A' ? '<div style="position:absolute;top:-18px;left:50%;transform:translateX(-50%);background:#fde047;color:#0f172a;font-weight:900;padding:4px 18px;border-radius:999px;font-size:18px;">👑 主角選擇</div>' : ''}
              <div style="font-size:20px;font-weight:800;letter-spacing:.15em;opacity:.85;">A</div>
              <div style="margin-top:10px;font-size:clamp(26px,3vw,44px);font-weight:900;line-height:1.25;">${escapeHtml(q.optionA)}</div>
              ${isReveal ? `<div style="margin-top:16px;font-size:32px;font-weight:900;color:#ffe4e6;">${rev?.countA ?? 0} 人（${pctA}%）</div>` : ''}
            </div>

            <div style="position:relative;border-radius:28px;padding:34px 28px;text-align:center;background:${isReveal && rev?.subjectChoice === 'B' ? 'linear-gradient(135deg,#06b6d4,#0e7490)' : 'rgba(6,182,212,.26)'};border:4px solid ${isReveal && rev?.subjectChoice === 'B' ? '#fde047' : 'rgba(103,232,249,.55)'};">
              ${isReveal && rev?.subjectChoice === 'B' ? '<div style="position:absolute;top:-18px;left:50%;transform:translateX(-50%);background:#fde047;color:#0f172a;font-weight:900;padding:4px 18px;border-radius:999px;font-size:18px;">👑 主角選擇</div>' : ''}
              <div style="font-size:20px;font-weight:800;letter-spacing:.15em;opacity:.85;">B</div>
              <div style="margin-top:10px;font-size:clamp(26px,3vw,44px);font-weight:900;line-height:1.25;">${escapeHtml(q.optionB)}</div>
              ${isReveal ? `<div style="margin-top:16px;font-size:32px;font-weight:900;color:#cffafe;">${rev?.countB ?? 0} 人（${pctB}%）</div>` : ''}
            </div>
          </div>

          ${isReveal ? `
            <div style="width:100%;max-width:1400px;">
              <div style="display:flex;height:20px;border-radius:999px;overflow:hidden;background:rgba(255,255,255,.15);">
                <div style="width:${pctA}%;background:#f43f5e;transition:width .4s;"></div>
                <div style="width:${pctB}%;background:#06b6d4;transition:width .4s;"></div>
              </div>
              <div style="margin-top:10px;text-align:center;font-size:22px;font-weight:900;color:#fde68a;">
                ${rev?.subjectChoice ? `本題 ${rev.correctIds.length} 人猜中・主角獲得「${escapeHtml(rev.subjectBonusLabel)}」+${rev.subjectBonus} 分` : '主角未在時間內選擇，本題不計分'}
              </div>
            </div>` : `
            <div style="font-size:22px;font-weight:800;color:#cbd5e1;">
              已作答 ${engine.answers.size} / ${ctx.players.length} 人 ・ 請在手機上秘密作答
            </div>`}
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;">
          ${playerChips}
        </div>
      </div>
    `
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
      engine.reveal()
      revealTimer = 8
      ctx.audio.score()
      syncPlayers()
      render()
    } else if (act === 'autofill' && engine.phase === 'answering') {
      engine.autoFillUnanswered(ctx.players[0]?.id)
      ctx.audio.tick()
      syncPlayers()
      render()
    } else if (act === 'next' && engine.phase === 'reveal') {
      if (engine.nextRound()) {
        finishNow()
      } else {
        revealTimer = 0
        ctx.audio.go()
        syncPlayers()
        render()
      }
    }
  }

  return {
    initialize() {
      backdrop = mountPartyBackdrop(ctx, {
        bgA: [0.14, 0.06, 0.28],
        bgB: [0.06, 0.14, 0.32],
        accent: [0.96, 0.62, 0.14],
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
      ctx.audio.go()
      syncPlayers()
      render()
    },
    onPlayerInput(input: PlayerInput) {
      if (finished) return
      if (input.inputType === 'choose') {
        const choice = input.inputData?.choice as TwoTypesChoice
        const wasAnswering = engine.phase === 'answering'
        if (engine.choose(input.playerId, choice)) {
          if (wasAnswering && engine.phase === 'reveal') {
            revealTimer = 8
            ctx.audio.score()
          } else {
            ctx.audio.tick()
          }
          syncPlayers()
          render()
        }
      } else if (input.inputType === 'reroll') {
        if (engine.reroll(input.playerId)) {
          ctx.audio.whoosh()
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
          revealTimer = 8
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
        if (revealTimer <= 0) {
          if (engine.nextRound()) {
            finishNow()
          } else {
            revealTimer = 0
            ctx.audio.go()
            syncPlayers()
            render()
          }
        }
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
      root?.remove()
      root = null
      backdrop?.destroy()
      backdrop = null
    },
  }
}

export default defineGame({
  gameId: '303-two-types-online',
  instructions: [
    '每題公平輪流指定一位玩家當「👑 主角」，只有主角可以換題（最多依設定次數）',
    '所有人在手機上選擇 A 或 B：主角選真實想法，其他人猜主角會選哪一個',
    '猜中主角選項加分（越快越高）；主角獲多數猜中或全場猜錯皆有額外獎勵',
  ],
  thumbnail: '🎭',
  controller: { type: 'multi-button', twoTypesPad: true },
  scoring: { unit: '分' },
  create,
})
