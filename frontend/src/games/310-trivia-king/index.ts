import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import { escapePartyHtml, renderAvatarHtml, renderSpotlightCardHtml } from '@/sdk/party-avatar'
import { ensurePartyStageStyles } from '@/sdk/party-stage'
import { REVEAL_SECONDS, TriviaKingEngine } from './logic'

const OPTION_LETTERS = ['A', 'B', 'C', 'D']
const OPTION_COLORS = [
  { solid: '#f43f5e', soft: 'rgba(244,63,94,0.22)', border: 'rgba(251,113,133,0.65)' },
  { solid: '#0ea5e9', soft: 'rgba(14,165,233,0.22)', border: 'rgba(56,189,248,0.65)' },
  { solid: '#eab308', soft: 'rgba(234,179,8,0.22)', border: 'rgba(250,204,21,0.65)' },
  { solid: '#a855f7', soft: 'rgba(168,85,247,0.22)', border: 'rgba(192,132,252,0.65)' },
]

const TRIVIA_KING_CSS = `
.tk-stage-bg {
  background: radial-gradient(circle at 18% 12%, rgba(56, 189, 248, 0.12) 0%, rgba(15, 23, 42, 0.52) 55%, rgba(9, 13, 30, 0.62) 100%);
}
.tk-header {
  padding-right: var(--ps-safe-top);
}
.tk-title-badge {
  background: linear-gradient(135deg, #38bdf8, #818cf8);
  color: #0f172a;
  font-size: 15px;
  padding: 5px 13px;
}
.tk-timer {
  font-size: 17px;
  font-weight: 900;
  min-width: 64px;
  text-align: center;
  padding: 4px 11px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.22);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.tk-action-btn {
  cursor: pointer;
  border: none;
  border-radius: 11px;
  padding: 6px 12px;
  font-size: 13px;
  font-weight: 900;
}
.tk-progress-track {
  width: 100%;
  max-width: 1020px;
  height: 8px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.58);
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.12);
  flex-shrink: 0;
}
.tk-question-card {
  width: 100%;
  max-width: 1020px;
  border-radius: 20px;
  padding: 18px 24px;
  background: rgba(15, 23, 42, 0.82);
  border: 1px solid rgba(255, 255, 255, 0.22);
  box-shadow: 0 10px 26px rgba(2, 6, 23, 0.34);
  text-align: center;
}
.tk-question-card.is-reveal {
  padding: 12px 20px;
}
.tk-question-text {
  font-size: clamp(18px, 2.5vw, 34px);
  font-weight: 900;
  line-height: 1.28;
  color: #f8fafc;
  word-break: break-word;
}
.tk-question-card.is-reveal .tk-question-text {
  font-size: clamp(16px, 2vw, 24px);
}
.tk-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  width: 100%;
  max-width: 1020px;
}
.tk-option-card {
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  border-radius: 16px;
  min-width: 0;
}
.tk-option-letter {
  position: relative;
  z-index: 1;
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: 11px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  font-weight: 900;
  color: #fff;
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.25);
}
.tk-option-text {
  position: relative;
  z-index: 1;
  flex: 1 1 auto;
  min-width: 0;
  font-size: clamp(15px, 1.8vw, 22px);
  font-weight: 900;
  line-height: 1.25;
  color: #f8fafc;
  word-break: break-word;
}
.tk-option-stats {
  position: relative;
  z-index: 1;
  flex: none;
  text-align: right;
  line-height: 1.15;
}
.tk-reveal-panel {
  width: 100%;
  max-width: 1020px;
  align-items: stretch;
}
.tk-explain-card {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 5px;
  padding: 12px 16px;
  border-color: rgba(52, 211, 153, 0.45);
}
.tk-player-chip {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 11px 5px 6px;
  border-radius: 14px;
  min-width: 150px;
  max-width: 225px;
}
.tk-player-name {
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
.tk-player-status {
  font-size: 11px;
  color: rgba(226, 232, 240, 0.86);
  font-weight: 700;
  white-space: nowrap;
}
.tk-player-score {
  flex: none;
  font-size: 17px;
  font-weight: 900;
  color: #fde68a;
  font-variant-numeric: tabular-nums;
}

@container party-stage (max-height: 580px) {
  .tk-title-badge { font-size: 14px; padding: 4px 11px; }
  .tk-timer { font-size: 15px; padding: 3px 9px; }
  .tk-question-card { padding: 13px 18px; }
  .tk-question-card.is-reveal { padding: 9px 16px; }
  .tk-option-card { padding: 9px 13px; gap: 10px; }
  .tk-option-letter { width: 32px; height: 32px; font-size: 16px; }
  .tk-option-text { font-size: clamp(14px, 1.65vw, 19px); }
  .tk-reveal-panel .pa-spotlight-sm.pa-spotlight-hero .pa-spotlight-portrait {
    height: 86px;
    max-width: 102px;
  }
}

@container party-stage (max-width: 560px) {
  .tk-header { padding-right: 64px; }
  .tk-title-badge { font-size: 13px; padding: 4px 10px; }
  .tk-question-card { padding: 12px 14px; border-radius: 16px; }
  .tk-question-text { font-size: 17px; }
  .tk-options {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }
  .tk-option-card {
    padding: 10px 12px;
    border-radius: 14px;
    gap: 10px;
  }
  .tk-option-letter { width: 30px; height: 30px; font-size: 15px; }
  .tk-option-text { font-size: 15px; }
  .tk-player-chip {
    min-width: 132px;
    padding: 4px 9px 4px 5px;
  }
}

@container party-stage (min-width: 1180px) and (min-height: 680px) {
  .tk-header { padding-top: 12px; padding-bottom: 12px; padding-left: 20px; }
  .tk-title-badge { font-size: clamp(18px, 1.35cqw, 22px); padding: 7px 17px; }
  .tk-timer { font-size: clamp(22px, 1.65cqw, 28px); min-width: 82px; padding: 5px 14px; }
  .tk-action-btn { font-size: clamp(15px, 1.15cqw, 18px); padding: 8px 16px; }
  .tk-progress-track, .tk-question-card, .tk-options, .tk-reveal-panel { max-width: min(94%, 1380px); }
  .tk-question-text { font-size: clamp(28px, 2.7cqw, 44px); }
  .tk-option-text { font-size: clamp(20px, 1.85cqw, 28px); }
  .tk-player-chip { min-width: 0; max-width: clamp(144px, 11.5cqw, 220px); flex: 0 1 auto; }
  .tk-player-name { font-size: 15px; }
  .tk-player-score { font-size: 20px; }
}
/* 1180～1599 寬時一格只有 136～184px：名字獨佔第一行，狀態與分數放第二行，數字不會被擠掉 */
@container party-stage (min-width: 1180px) and (max-width: 1599px) and (min-height: 680px) {
  .tk-player-chip { display: grid; grid-template-columns: 28px minmax(0, 1fr) auto; column-gap: 5px; row-gap: 1px; padding: 4px 6px 4px 4px; }
  .tk-player-chip .pa-avatar { width: 28px !important; height: 28px !important; grid-row: 1 / 3; }
  .tk-player-body { display: contents !important; }
  .tk-player-head { grid-column: 2 / 4; }
  .tk-player-name { font-size: 13px; }
  .tk-player-status { grid-column: 2; align-self: center; }
  .tk-player-score { grid-column: 3; grid-row: 2; font-size: 16px; }
}
`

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
  let styleEl: HTMLStyleElement | null = null
  let root: HTMLElement | null = null
  let lastBroadcastSec = -1
  let lastRevealSec = -1
  let revealTimer = 0
  let finished = false
  let roundBadgeEl: HTMLElement | null = null
  let catBadgeEl: HTMLElement | null = null
  let comboBadgeEl: HTMLElement | null = null
  let timerEl: HTMLElement | null = null
  let btnAutofill: HTMLButtonElement | null = null
  let btnReveal: HTMLButtonElement | null = null
  let btnNext: HTMLButtonElement | null = null
  let progressBarEl: HTMLElement | null = null
  let questionCardEl: HTMLElement | null = null
  let questionTextEl: HTMLElement | null = null
  let answeredHintEl: HTMLElement | null = null
  let optionsEl: HTMLElement | null = null
  let revealPanelEl: HTMLElement | null = null
  let rosterStripEl: HTMLElement | null = null
  let lastOptsKey = ''
  let lastRevealKey = ''
  let lastRosterKey = ''

  function buildSkeleton() {
    if (!root) return
    root.innerHTML = `
      <div class="ps-root tk-stage-bg">
        <header class="ps-header tk-header">
          <div class="ps-header-group">
            <span class="ps-badge tk-title-badge">🧠 冷知識</span>
            <span class="ps-badge" data-tk-round style="background:rgba(15,23,42,0.56);border:1px solid rgba(255,255,255,0.18);color:#fff;"></span>
            <span class="ps-badge" data-tk-cat style="background:rgba(56,189,248,0.2);border:1px solid rgba(56,189,248,0.45);color:#bae6fd;"></span>
            <span class="ps-badge" data-tk-combo style="background:rgba(251,191,36,0.18);border:1px solid rgba(251,191,36,0.4);color:#fde68a;"></span>
          </div>
          <div class="ps-header-group">
            <div class="tk-timer" data-tk-timer></div>
            <button type="button" class="ps-btn tk-action-btn" data-act="autofill" data-testid="tk-autofill" style="display:none;background:#8b5cf6;color:#fff;">🤖 電腦作答</button>
            <button type="button" class="ps-btn tk-action-btn" data-act="reveal" data-testid="tk-reveal" style="display:none;background:#f59e0b;color:#0f172a;">提早揭曉</button>
            <button type="button" class="ps-btn tk-action-btn" data-act="next" data-testid="tk-next" style="display:none;background:#10b981;color:#0f172a;"></button>
          </div>
        </header>
        <main class="ps-main">
          <div class="ps-center">
            <div class="tk-progress-track">
              <div data-tk-progress style="height:100%;border-radius:999px;transition:width .25s linear;"></div>
            </div>
            <div class="tk-question-card" data-tk-qcard>
              <div class="tk-question-text" data-tk-qtext></div>
              <div data-tk-ans-hint style="margin-top:6px;font-size:13px;font-weight:800;color:#bae6fd;"></div>
            </div>
            <div class="tk-options" data-tk-options></div>
            <div class="ps-split-stage tk-reveal-panel" data-tk-reveal-panel style="display:none;"></div>
          </div>
        </main>
        <footer class="ps-footer">
          <div class="ps-roster-strip" data-tk-roster></div>
        </footer>
      </div>`
    roundBadgeEl = root.querySelector('[data-tk-round]')
    catBadgeEl = root.querySelector('[data-tk-cat]')
    comboBadgeEl = root.querySelector('[data-tk-combo]')
    timerEl = root.querySelector('[data-tk-timer]')
    btnAutofill = root.querySelector('[data-act="autofill"]')
    btnReveal = root.querySelector('[data-act="reveal"]')
    btnNext = root.querySelector('[data-act="next"]')
    progressBarEl = root.querySelector('[data-tk-progress]')
    questionCardEl = root.querySelector('[data-tk-qcard]')
    questionTextEl = root.querySelector('[data-tk-qtext]')
    answeredHintEl = root.querySelector('[data-tk-ans-hint]')
    optionsEl = root.querySelector('[data-tk-options]')
    revealPanelEl = root.querySelector('[data-tk-reveal-panel]')
    rosterStripEl = root.querySelector('[data-tk-roster]')
  }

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
    const isSolo = sorted.length === 1
    const topScore = sorted.length > 0 ? (engine.stats.get(sorted[0].id)?.score ?? 0) : 0
    const leaderNames = (rev?.comboLeaderIds ?? []).map((id) => ctx.player(id)?.name ?? '').filter((name) => name.length > 0)

    if (roundBadgeEl) roundBadgeEl.textContent = `第 ${engine.round}/${engine.opts.questionCount} 題`
    if (catBadgeEl) catBadgeEl.textContent = q.category
    if (comboBadgeEl) comboBadgeEl.textContent = comboEnabled ? '🔥 連擊加分' : '無連擊'
    if (timerEl) {
      timerEl.style.background = !isReveal && engine.remainingSec <= 5 ? 'rgba(225,29,72,0.88)' : 'rgba(15,23,42,0.6)'
      timerEl.textContent = isReveal ? `${Math.max(1, Math.ceil(revealTimer))}s 後下一題` : `${Math.ceil(engine.remainingSec)}s`
    }
    if (btnAutofill) btnAutofill.style.display = ctx.practice && !isReveal ? '' : 'none'
    if (btnReveal) btnReveal.style.display = !isReveal ? '' : 'none'
    if (btnNext) {
      btnNext.style.display = isReveal ? '' : 'none'
      btnNext.textContent = engine.round >= engine.opts.questionCount ? '看最終成績' : '下一題 →'
    }
    if (progressBarEl) {
      progressBarEl.style.width = `${progressPct}%`
      progressBarEl.style.background = isReveal ? 'linear-gradient(90deg,#10b981,#34d399)' : engine.remainingSec <= 5 ? 'linear-gradient(90deg,#f43f5e,#fb7185)' : 'linear-gradient(90deg,#38bdf8,#a855f7)'
    }
    if (questionCardEl) questionCardEl.className = `tk-question-card${isReveal ? ' is-reveal' : ''}`
    if (questionTextEl) questionTextEl.textContent = q.question
    if (answeredHintEl) {
      answeredHintEl.style.display = isReveal ? 'none' : ''
      answeredHintEl.textContent = `已作答 ${engine.answers.size}/${ctx.players.length} 人 ・ 請在手機選擇 A / B / C / D`
    }

    const optsKey = `${engine.round}|${isReveal}|${rev ? rev.voteCounts.join(',') : ''}|${rev?.correctIndex ?? -1}`
    if (optionsEl && optsKey !== lastOptsKey) {
      lastOptsKey = optsKey
      optionsEl.innerHTML = q.options.map((opt, idx) => {
        const pal = OPTION_COLORS[idx % 4]
        const isCorrect = isReveal && rev.correctIndex === idx
        const pct = isReveal ? rev.votePercents[idx] : 0
        const count = isReveal ? rev.voteCounts[idx] : 0
        const cardBg = isReveal ? (isCorrect ? 'linear-gradient(135deg,rgba(16,185,129,0.56),rgba(5,150,105,0.42))' : 'rgba(15,23,42,0.5)') : pal.soft
        const cardBorder = isReveal ? (isCorrect ? '2px solid #34d399' : '2px solid rgba(148,163,184,0.28)') : `2px solid ${pal.border}`
        const cardShadow = isCorrect ? '0 0 22px rgba(52,211,153,0.38)' : '0 6px 18px rgba(2,6,23,0.28)'
        const barFill = isCorrect ? 'rgba(52,211,153,0.42)' : pal.soft
        return `<div class="tk-option-card" style="background:${cardBg};border:${cardBorder};box-shadow:${cardShadow};opacity:${isReveal && !isCorrect ? '0.8' : '1'};">${isReveal ? `<div style="position:absolute;left:0;top:0;bottom:0;width:${pct}%;background:${barFill};pointer-events:none;transition:width .35s ease;"></div>` : ''}<span class="tk-option-letter" style="background:${isCorrect ? '#10b981' : pal.solid};">${OPTION_LETTERS[idx]}</span><span class="tk-option-text">${escapePartyHtml(opt)}</span>${isReveal ? `<div class="tk-option-stats"><div style="font-size:17px;font-weight:900;color:${isCorrect ? '#a7f3d0' : '#e2e8f0'};">${pct}%</div><div style="font-size:11px;font-weight:700;color:rgba(226,232,240,0.82);">${count} 人${isCorrect ? ' ✓' : ''}</div></div>` : ''}</div>`
      }).join('')
    }

    if (revealPanelEl) {
      revealPanelEl.style.display = isReveal ? '' : 'none'
      const rKey = isReveal ? `${engine.round}|${rev.correctIndex}|${rev.correctIds.join(',')}|${rev.comboLeaderIds.join(',')}` : 'none'
      if (isReveal && rKey !== lastRevealKey) {
        lastRevealKey = rKey
        const comboLeaderId = rev.comboLeaderIds[0]
        const spotPlayer = (isSolo ? sorted[0] : (comboLeaderId ? ctx.player(comboLeaderId) : undefined) ?? sorted[0]) ?? null
        let spotlightHtml = ''
        if (spotPlayer) {
          const st = engine.stats.get(spotPlayer.id)
          const hasComboKing = leaderNames.length > 0 && leaderSet.has(spotPlayer.id)
          spotlightHtml = renderSpotlightCardHtml(spotPlayer, {
            label: isSolo ? (hasComboKing ? `連擊王・${rev.comboLeaderMax}連` : st?.lastCorrect ? '答對了！' : '本題揭曉') : (hasComboKing ? '連擊王登場' : '目前榜首'),
            subtitle: hasComboKing ? `${leaderNames.join('、')}（${rev.comboLeaderMax} 連擊）` : st ? (st.lastCorrect ? `本題 +${st.lastEarned} 分` : '下題繼續搶分！') : '',
            badge: `${st?.score ?? 0} 分`,
            view: 'full',
            layout: 'hero',
            size: 'sm',
            accentColor: hasComboKing ? '#fbbf24' : '#34d399',
            glow: true,
          })
        }
        revealPanelEl.innerHTML = `<div class="ps-card tk-explain-card"><div style="font-size:13px;font-weight:900;color:#6ee7b7;">💡 正解：${OPTION_LETTERS[rev.correctIndex]}. ${escapePartyHtml(q.options[rev.correctIndex] ?? '')}</div><div style="font-size:14px;font-weight:700;line-height:1.4;color:#f1f5f9;word-break:break-word;">${escapePartyHtml(rev.explanation || '答對獲得基礎 100 分與速度加成！')}</div><div style="font-size:12px;font-weight:800;color:#fde68a;margin-top:2px;">本題答對 ${rev.correctIds.length}/${ctx.players.length} 人${leaderNames.length > 0 ? ` ・ 👑 ${escapePartyHtml(leaderNames.join('、'))}（${rev.comboLeaderMax}連）` : ''}</div></div>${spotlightHtml}`
      }
    }

    if (rosterStripEl) {
      const rosterKey = `${isReveal}|${sorted.map((p) => { const st = engine.stats.get(p.id)!; return `${p.id}:${st.score}:${engine.answers.has(p.id)}:${st.lastCorrect}:${st.lastEarned}:${st.combo}:${leaderSet.has(p.id)}` }).join('|')}`
      if (rosterKey !== lastRosterKey) {
        lastRosterKey = rosterKey
        rosterStripEl.innerHTML = sorted.map((p) => {
          const st = engine.stats.get(p.id)!
          const answered = engine.answers.has(p.id)
          const isComboLeader = isReveal && leaderSet.has(p.id)
          const isTopScorer = topScore > 0 && st.score === topScore
          const isLeader = isComboLeader || (isReveal && isTopScorer) || isSolo
          const bg = isReveal ? (st.lastCorrect ? 'rgba(16,185,129,0.24)' : 'rgba(15,23,42,0.54)') : answered ? 'rgba(56,189,248,0.22)' : 'rgba(15,23,42,0.48)'
          const border = isComboLeader ? '2px solid #fbbf24' : isReveal ? (st.lastCorrect ? '2px solid rgba(52,211,153,0.75)' : '1px solid rgba(255,255,255,0.16)') : answered ? '2px solid rgba(103,232,249,0.68)' : '1px solid rgba(255,255,255,0.14)'
          const statusText = isReveal ? (st.lastCorrect ? `✓ +${st.lastEarned}` : st.lastChoice === null ? '未作答' : '答錯') : answered ? '✓ 已作答' : '思考中…'
          const avatarHtml = renderAvatarHtml(p, { size: 38, view: 'head', ringColor: isComboLeader ? '#fbbf24' : answered ? '#38bdf8' : p.hex, glow: isLeader || answered, badge: isComboLeader ? '👑' : undefined })
          return `<div class="tk-player-chip" style="background:${bg};border:${border};">${avatarHtml}<div class="tk-player-body" style="min-width:0;flex:1;"><div class="tk-player-head" style="display:flex;align-items:center;gap:4px;min-width:0;"><span class="tk-player-name" style="min-width:0;">${escapePartyHtml(p.name)}</span>${isComboLeader ? '<span style="flex:none;background:#fbbf24;color:#0f172a;font-size:10px;font-weight:900;padding:1px 5px;border-radius:999px;">👑</span>' : st.combo >= 2 ? `<span style="flex:none;background:rgba(251,146,60,0.28);color:#fed7aa;font-size:10px;font-weight:900;padding:1px 5px;border-radius:999px;">🔥${st.combo}</span>` : ''}</div><div class="tk-player-status">${statusText}</div></div><div class="tk-player-score">${st.score}</div></div>`
        }).join('')
      }
    }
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
    ctx.audio.stopBgm?.()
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
      ensurePartyStageStyles()
      backdrop = mountPartyBackdrop(ctx, {
        bgA: [0.06, 0.09, 0.22],
        bgB: [0.16, 0.08, 0.32],
        accent: [0.22, 0.78, 0.94],
      })
      backdrop.canvas.style.zIndex = '0'
      styleEl = document.createElement('style')
      styleEl.textContent = TRIVIA_KING_CSS
      ctx.stage.appendChild(styleEl)
      root = document.createElement('div')
      root.style.cssText = 'position:absolute;inset:0;z-index:2;'
      buildSkeleton()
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
      ctx.audio.startBgm?.(128, { mood: 'party', volume: 0.44 })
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
    pause() { ctx.audio.pauseBgm?.() },
    resume() { ctx.audio.resumeBgm?.() },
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
      ctx.audio.stopBgm?.()
      root?.remove()
      root = null
      roundBadgeEl = null
      catBadgeEl = null
      comboBadgeEl = null
      timerEl = null
      btnAutofill = null
      btnReveal = null
      btnNext = null
      progressBarEl = null
      questionCardEl = null
      questionTextEl = null
      answeredHintEl = null
      optionsEl = null
      revealPanelEl = null
      rosterStripEl = null
      styleEl?.remove()
      styleEl = null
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
