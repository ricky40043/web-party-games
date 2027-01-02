import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import { ensurePartyStageStyles } from '@/sdk/party-stage'
import { escapePartyHtml, renderAvatarHtml, renderSpotlightCardHtml } from '@/sdk/party-avatar'
import { BASE_POINTS, TwoTypesEngine, categoryLabel, type TwoTypesChoice } from './logic'

const STYLE_ID = 'wpg-303-two-types-css'

function ensureGameStyles(): void {
  if (typeof document === 'undefined' || !document.head) return
  if (document.getElementById(STYLE_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = `
.tt-stage {
  background: linear-gradient(135deg, rgba(30, 27, 75, 0.44) 0%, rgba(15, 23, 42, 0.38) 100%);
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.42);
}
.tt-header {
  padding-right: var(--ps-safe-top);
}
.tt-title-badge {
  background: #f59e0b;
  color: #111827;
  font-size: 15px;
  padding: 5px 14px;
}
.tt-round-badge {
  background: rgba(255, 255, 255, 0.15);
  color: #fff;
  font-size: 14px;
  padding: 5px 12px;
}
.tt-cat-badge {
  background: rgba(56, 189, 248, 0.22);
  color: #bae6fd;
  font-size: 14px;
  padding: 5px 12px;
}
.tt-timer {
  font-size: 20px;
  font-weight: 900;
  min-width: 64px;
  text-align: center;
  padding: 4px 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.14);
  flex-shrink: 0;
  white-space: nowrap;
}
.tt-timer-urgent {
  background: #e11d48;
}
.tt-btn {
  cursor: pointer;
  border: none;
  border-radius: 12px;
  padding: 7px 14px;
  font-size: 14px;
  font-weight: 900;
}
.tt-btn-autofill { background: #8b5cf6; color: #fff; }
.tt-btn-reveal { background: #f59e0b; color: #0f172a; }
.tt-btn-next { background: #10b981; color: #0f172a; }
.tt-center {
  max-width: 1120px;
  gap: 10px;
}
.tt-spotlight {
  width: min(100%, 460px);
}
.tt-question {
  font-size: clamp(20px, 3vw, 38px);
  font-weight: 900;
  text-align: center;
  line-height: 1.24;
  max-width: 980px;
  word-break: break-word;
}
.tt-options {
  max-width: 1060px;
  gap: 16px;
}
.tt-option {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border-radius: 22px;
  padding: 20px 18px;
  text-align: center;
  border: 3px solid rgba(255, 255, 255, 0.25);
  min-width: 0;
}
.tt-option-a {
  background: rgba(244, 63, 94, 0.28);
  border-color: rgba(253, 164, 175, 0.55);
}
.tt-option-a.tt-option-picked {
  background: linear-gradient(135deg, #f43f5e, #be123c);
  border-color: #fde047;
}
.tt-option-b {
  background: rgba(6, 182, 212, 0.28);
  border-color: rgba(103, 232, 249, 0.55);
}
.tt-option-b.tt-option-picked {
  background: linear-gradient(135deg, #06b6d4, #0e7490);
  border-color: #fde047;
}
.tt-pick-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: #fde047;
  color: #0f172a;
  font-weight: 900;
  padding: 2px 12px;
  border-radius: 999px;
  font-size: 13px;
  text-shadow: none;
}
.tt-opt-key {
  font-size: 15px;
  font-weight: 900;
  letter-spacing: 0.14em;
  opacity: 0.86;
}
.tt-opt-text {
  font-size: clamp(19px, 2.5vw, 34px);
  font-weight: 900;
  line-height: 1.24;
  word-break: break-word;
}
.tt-opt-stat {
  font-size: clamp(16px, 2vw, 24px);
  font-weight: 900;
}
.tt-reveal-bar-wrap {
  width: min(100%, 1060px);
}
.tt-reveal-bar {
  display: flex;
  height: 14px;
  border-radius: 999px;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.15);
}
.tt-reveal-summary {
  margin-top: 6px;
  text-align: center;
  font-size: clamp(14px, 1.8vw, 19px);
  font-weight: 900;
  color: #fde68a;
}
.tt-hint {
  font-size: clamp(14px, 1.8vw, 18px);
  font-weight: 800;
  color: #cbd5e1;
  text-align: center;
}
.tt-roster-strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  align-items: stretch;
  gap: 8px;
  width: 100%;
  overflow: visible;
  padding: 2px 0;
}
.tt-roster-card {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 5px 9px;
  border-radius: 14px;
  width: 100%;
  min-width: 0;
  max-width: none;
  flex-shrink: 1;
  background: rgba(255, 255, 255, 0.1);
  border: 1.5px solid rgba(255, 255, 255, 0.14);
}
.tt-roster-correct {
  border-color: #34d399;
  background: rgba(16, 185, 129, 0.22);
}
.tt-roster-subject {
  border-color: #fcd34d;
  background: rgba(245, 158, 11, 0.22);
}
.tt-roster-answered {
  border-color: #67e8f9;
  background: rgba(6, 182, 212, 0.22);
}
.tt-roster-meta {
  min-width: 0;
  flex: 1 1 auto;
}
.tt-roster-name {
  font-weight: 900;
  font-size: 13px;
  line-height: 1.22;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: normal;
  word-break: break-word;
}
.tt-roster-status {
  font-size: 11px;
  opacity: 0.85;
  white-space: nowrap;
}
.tt-roster-score {
  font-weight: 900;
  font-size: 16px;
  color: #fde68a;
  flex-shrink: 0;
}
@container party-stage (max-width: 1120px) {
  .tt-roster-strip {
    grid-template-columns: repeat(auto-fit, minmax(195px, 1fr));
    gap: 7px;
  }
}
@container party-stage (max-height: 580px) {
  .tt-center { gap: 7px; }
  .tt-question { font-size: clamp(19px, 2.5vw, 28px); }
  .tt-options { gap: 12px; }
  .tt-option { padding: 12px 14px; gap: 4px; border-radius: 18px; }
  .tt-opt-text { font-size: clamp(18px, 2.2vw, 26px); }
  .tt-opt-stat { font-size: 17px; }
  .tt-roster-strip { gap: 6px; }
  .tt-roster-card { padding: 4px 8px; }
}
@container party-stage (max-height: 420px) {
  .tt-header { padding: 4px 52px 4px 8px; gap: 4px; }
  .tt-title-badge, .tt-round-badge, .tt-cat-badge { font-size: 11px; padding: 2px 8px; }
  .tt-btn { font-size: 11px; padding: 4px 8px; }
  .tt-center { gap: 4px; }
  .tt-spotlight { width: min(100%, 340px); }
  .tt-spotlight .pa-spotlight-row { padding: 3px 8px; gap: 6px; }
  .tt-spotlight .pa-spotlight-portrait .pa-avatar { width: 32px !important; height: 32px !important; }
  .tt-spotlight .pa-spotlight-name { font-size: 12px; }
  .tt-spotlight .pa-spotlight-sub { font-size: 10px; }
  .tt-question { font-size: clamp(15px, 2.3vw, 20px); line-height: 1.15; }
  .tt-options { gap: 8px; }
  .tt-option { padding: 7px 10px; gap: 2px; border-radius: 14px; border-width: 2px; }
  .tt-opt-key { font-size: 11px; }
  .tt-opt-text { font-size: clamp(13px, 1.9vw, 17px); line-height: 1.18; }
  .tt-opt-stat { font-size: 13px; }
  .tt-hint { font-size: 11px; }
  .tt-roster-strip { gap: 5px; grid-template-columns: repeat(auto-fit, minmax(100px, 1fr)); }
  .tt-roster-card { padding: 3px 6px; gap: 5px; border-radius: 10px; }
  .tt-roster-card .pa-avatar { width: 30px !important; height: 30px !important; }
  .tt-roster-name { font-size: 11px; }
  .tt-roster-status { font-size: 10px; }
  .tt-roster-score { font-size: 13px; }
}
@container party-stage (max-width: 560px) {
  .tt-header { padding-right: 52px; }
  .tt-title-badge, .tt-round-badge, .tt-cat-badge { font-size: 12px; padding: 3px 9px; }
  .tt-timer { font-size: 16px; min-width: 50px; padding: 3px 9px; }
  .tt-btn { font-size: 13px; padding: 6px 10px; }
  .tt-option { padding: 14px 12px; }
  .tt-roster-strip {
    display: flex;
    flex-wrap: nowrap;
    overflow-x: auto;
    justify-content: flex-start;
  }
  .tt-roster-card {
    flex: 0 0 auto;
    width: auto;
    min-width: 148px;
    max-width: 210px;
  }
}
@container party-stage (min-width: 1180px) and (min-height: 680px) {
  .tt-stage .ps-header { padding: 12px 92px 12px 20px; }
  .tt-title-badge { font-size: clamp(18px, 1.35cqw, 22px); padding: 7px 18px; }
  .tt-round-badge, .tt-cat-badge { font-size: clamp(16px, 1.2cqw, 20px); padding: 6px 15px; }
  .tt-timer { font-size: clamp(24px, 1.8cqw, 30px); min-width: 82px; padding: 6px 16px; }
  .tt-btn { font-size: clamp(16px, 1.2cqw, 20px); padding: 9px 18px; }
  .tt-center { max-width: min(94%, 1520px); gap: 16px; }
  .tt-spotlight { width: min(100%, 620px); }
  .tt-spotlight .pa-spotlight-portrait .pa-avatar { width: 64px !important; height: 64px !important; }
  .tt-spotlight .pa-spotlight-label { font-size: 14px; }
  .tt-spotlight .pa-spotlight-name { font-size: clamp(20px, 1.5cqw, 26px); }
  .tt-spotlight .pa-spotlight-sub { font-size: clamp(15px, 1.1cqw, 18px); }
  .tt-spotlight .pa-spotlight-badge { font-size: 16px; padding: 5px 13px; }
  .tt-question { font-size: clamp(32px, 3cqw, 48px); max-width: 1380px; }
  .tt-options { max-width: 1460px; gap: 24px; }
  .tt-option { padding: 28px 26px; gap: 10px; }
  .tt-pick-badge { font-size: 17px; padding: 4px 15px; }
  .tt-opt-key { font-size: 20px; }
  .tt-opt-text { font-size: clamp(26px, 2.4cqw, 42px); }
  .tt-opt-stat { font-size: clamp(22px, 1.8cqw, 30px); }
  .tt-reveal-bar-wrap { width: min(100%, 1460px); }
  .tt-reveal-bar { height: 18px; }
  .tt-reveal-summary { font-size: clamp(20px, 1.5cqw, 26px); }
  .tt-hint { font-size: clamp(18px, 1.35cqw, 24px); }
  .tt-roster-strip { grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; }
  .tt-roster-card { padding: 8px 12px; gap: 10px; }
  .tt-roster-name { font-size: clamp(16px, 1.1cqw, 19px); }
  .tt-roster-status { font-size: clamp(13px, 0.9cqw, 16px); }
  .tt-roster-score { font-size: clamp(20px, 1.4cqw, 24px); }
}
/* 1180～1599 寬時 8 人原本要排兩列，會蓋住揭曉的得分說明：改成一列，名字在上、狀態與分數在下 */
@container party-stage (min-width: 1180px) and (max-width: 1599px) and (min-height: 680px) {
  .tt-roster-strip { grid-template-columns: none; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 7px; }
  .tt-roster-card { display: grid; grid-template-columns: 30px minmax(0, 1fr) auto; column-gap: 6px; row-gap: 1px; padding: 5px 7px; }
  .tt-roster-card .pa-avatar { width: 30px !important; height: 30px !important; }
  .tt-roster-meta { display: contents; }
  .tt-roster-card .pa-avatar { grid-column: 1; grid-row: 1; }
  .tt-roster-name { grid-column: 2 / 4; grid-row: 1; font-size: 13px; }
  .tt-roster-status { grid-column: 1 / 3; grid-row: 2; align-self: center; font-size: 12px; }
  .tt-roster-score { grid-column: 3; grid-row: 2; font-size: 16px; line-height: 1.2; }
}
`
  document.head.appendChild(style)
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
  let roundBadgeEl: HTMLElement | null = null
  let catBadgeEl: HTMLElement | null = null
  let timerEl: HTMLElement | null = null
  let btnAutofill: HTMLButtonElement | null = null
  let btnReveal: HTMLButtonElement | null = null
  let btnNext: HTMLButtonElement | null = null
  let spotlightHostEl: HTMLElement | null = null
  let questionEl: HTMLElement | null = null
  let optAEl: HTMLElement | null = null
  let optBEl: HTMLElement | null = null
  let revealBarWrapEl: HTMLElement | null = null
  let hintEl: HTMLElement | null = null
  let rosterStripEl: HTMLElement | null = null
  let lastSpotKey = ''
  let lastOptsKey = ''
  let lastBarKey = ''
  let lastRosterKey = ''

  function buildSkeleton() {
    if (!root) return
    root.innerHTML = `
      <header class="ps-header tt-header">
        <div class="ps-header-group">
          <span class="ps-badge tt-title-badge">2種人連線版</span>
          <span class="ps-badge tt-round-badge" data-tt-round></span>
          <span class="ps-badge tt-cat-badge" data-tt-cat></span>
        </div>
        <div class="ps-header-group">
          <div class="tt-timer" data-tt-timer></div>
          <div class="ps-actions" style="width:auto;">
            <button type="button" data-act="autofill" class="ps-btn tt-btn tt-btn-autofill" style="display:none;">🤖 電腦作答</button>
            <button type="button" data-act="reveal" class="ps-btn tt-btn tt-btn-reveal" style="display:none;">提早揭曉</button>
            <button type="button" data-act="next" class="ps-btn tt-btn tt-btn-next" style="display:none;"></button>
          </div>
        </div>
      </header>
      <main class="ps-main">
        <div class="ps-center tt-center">
          <div data-tt-spot style="display:contents;"></div>
          <div class="tt-question" data-tt-question></div>
          <div class="ps-two-col tt-options">
            <div class="tt-option tt-option-a" data-tt-opt-a></div>
            <div class="tt-option tt-option-b" data-tt-opt-b></div>
          </div>
          <div class="tt-reveal-bar-wrap" data-tt-reveal-bar style="display:none;"></div>
          <div class="tt-hint" data-tt-hint style="display:none;"></div>
        </div>
      </main>
      <footer class="ps-footer">
        <div class="ps-roster-strip tt-roster-strip" data-tt-roster></div>
      </footer>`
    roundBadgeEl = root.querySelector('[data-tt-round]')
    catBadgeEl = root.querySelector('[data-tt-cat]')
    timerEl = root.querySelector('[data-tt-timer]')
    btnAutofill = root.querySelector('[data-act="autofill"]')
    btnReveal = root.querySelector('[data-act="reveal"]')
    btnNext = root.querySelector('[data-act="next"]')
    spotlightHostEl = root.querySelector('[data-tt-spot]')
    questionEl = root.querySelector('[data-tt-question]')
    optAEl = root.querySelector('[data-tt-opt-a]')
    optBEl = root.querySelector('[data-tt-opt-b]')
    revealBarWrapEl = root.querySelector('[data-tt-reveal-bar]')
    hintEl = root.querySelector('[data-tt-hint]')
    rosterStripEl = root.querySelector('[data-tt-roster]')
  }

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

    if (roundBadgeEl) roundBadgeEl.textContent = `第 ${engine.round} / ${engine.totalRounds} 題`
    if (catBadgeEl) catBadgeEl.textContent = categoryLabel(q.category)
    if (timerEl) {
      timerEl.className = `tt-timer${engine.phase === 'answering' && engine.remainingSec <= 5 ? ' tt-timer-urgent' : ''}`
      timerEl.textContent = engine.phase === 'answering' ? `${Math.ceil(engine.remainingSec)}s` : '揭曉'
    }
    if (btnAutofill) btnAutofill.style.display = ctx.practice && engine.phase === 'answering' ? '' : 'none'
    if (btnReveal) btnReveal.style.display = engine.phase === 'answering' ? '' : 'none'
    if (btnNext) {
      btnNext.style.display = engine.phase === 'answering' ? 'none' : ''
      btnNext.textContent = engine.round >= engine.totalRounds ? '看最終成績' : '下一題 →'
    }

    const spotKey = `${engine.round}|${engine.subjectId}|${engine.rerollsLeft}|${isReveal ? rev?.subjectChoice ?? '' : ''}`
    if (spotlightHostEl && spotKey !== lastSpotKey) {
      lastSpotKey = spotKey
      spotlightHostEl.innerHTML = renderSpotlightCardHtml(
        subject ?? { id: engine.subjectId, name: '主角', hex: '#fbbf24', emoji: '👑' },
        {
          label: '本題主角',
          subtitle: `可換題 ${engine.rerollsLeft} 次`,
          badge: isReveal && rev?.subjectChoice ? `選 ${rev.subjectChoice}` : '👑',
          view: 'full',
          layout: 'row',
          size: 'md',
          accentColor: '#fbbf24',
          glow: true,
          className: 'tt-spotlight',
        },
      )
    }

    if (questionEl) questionEl.textContent = q.question

    const pctA = rev?.pctA ?? 50
    const pctB = rev?.pctB ?? 50
    const pickedA = isReveal && rev?.subjectChoice === 'A'
    const pickedB = isReveal && rev?.subjectChoice === 'B'
    const optsKey = `${engine.round}|${q.optionA}|${q.optionB}|${isReveal}|${pickedA}|${pickedB}|${rev?.countA ?? 0}|${rev?.countB ?? 0}|${pctA}|${pctB}`
    if (optAEl && optBEl && optsKey !== lastOptsKey) {
      lastOptsKey = optsKey
      optAEl.className = `tt-option tt-option-a${pickedA ? ' tt-option-picked' : ''}`
      optAEl.innerHTML = `${pickedA ? '<span class="tt-pick-badge">👑 主角選擇</span>' : ''}<div class="tt-opt-key">A</div><div class="tt-opt-text">${escapePartyHtml(q.optionA)}</div>${isReveal ? `<div class="tt-opt-stat" style="color:#ffe4e6;">${rev?.countA ?? 0} 人（${pctA}%）</div>` : ''}`
      optBEl.className = `tt-option tt-option-b${pickedB ? ' tt-option-picked' : ''}`
      optBEl.innerHTML = `${pickedB ? '<span class="tt-pick-badge">👑 主角選擇</span>' : ''}<div class="tt-opt-key">B</div><div class="tt-opt-text">${escapePartyHtml(q.optionB)}</div>${isReveal ? `<div class="tt-opt-stat" style="color:#cffafe;">${rev?.countB ?? 0} 人（${pctB}%）</div>` : ''}`
    }

    if (revealBarWrapEl && hintEl) {
      if (isReveal) {
        revealBarWrapEl.style.display = ''
        hintEl.style.display = 'none'
        const barKey = `${engine.round}|${pctA}|${pctB}|${rev?.subjectChoice ?? ''}|${rev?.correctIds.length ?? 0}|${rev?.subjectBonus ?? 0}|${rev?.guesserCount ?? 0}`
        if (barKey !== lastBarKey) {
          lastBarKey = barKey
          revealBarWrapEl.innerHTML = `
            <div class="tt-reveal-bar">
              <div style="width:${pctA}%;background:#f43f5e;transition:width .4s;"></div>
              <div style="width:${pctB}%;background:#06b6d4;transition:width .4s;"></div>
            </div>
            <div class="tt-reveal-summary">
              ${rev?.subjectChoice ? `本題 ${rev.correctIds.length} 人猜中・${rev.duel ? '兩人局：主角這題不得分' : rev.guesserCount ? `主角得 ${rev.guesserCount} 位猜題者的平均 +${rev.subjectBonus} 分` : '沒有人猜題，主角 0 分'}` : rev?.duel && rev.guesserCount ? `主角沒有選答案，猜題者直接得 ${BASE_POINTS} 分` : '主角未在時間內選擇，本題不計分'}
            </div>`
        }
      } else {
        revealBarWrapEl.style.display = 'none'
        hintEl.style.display = ''
        hintEl.textContent = `已作答 ${engine.answers.size} / ${ctx.players.length} 人 ・ 請在手機上秘密作答`
      }
    }

    if (rosterStripEl) {
      const sorted = [...ctx.players].sort((a, b) => (engine.stats.get(b.id)?.score ?? 0) - (engine.stats.get(a.id)?.score ?? 0))
      const rosterKey = sorted.map((p) => {
        const st = engine.stats.get(p.id)!
        return `${p.id}:${st.score}:${engine.answers.get(p.id) ?? ''}:${st.lastCorrect}:${st.lastEarned}`
      }).join('|') + `|${isReveal}|${engine.subjectId}`
      if (rosterKey !== lastRosterKey) {
        lastRosterKey = rosterKey
        rosterStripEl.innerHTML = sorted
          .map((p) => {
            const st = engine.stats.get(p.id)!
            const pick = engine.answers.get(p.id)
            const isSubj = p.id === engine.subjectId
            const statusText = isReveal ? (pick ? `選 ${pick}` : '未答') : (pick ? '✓ 已作答' : '思考中')
            const cardCls = [
              'tt-roster-card',
              isReveal ? (st.lastCorrect === true ? 'tt-roster-correct' : isSubj ? 'tt-roster-subject' : '') : (pick ? 'tt-roster-answered' : ''),
            ].filter(Boolean).join(' ')
            const ringColor = isReveal && st.lastCorrect === true ? '#34d399' : isSubj ? '#fbbf24' : p.hex
            const avatarHtml = renderAvatarHtml(p, { size: 42, view: 'head', ringColor, glow: isSubj || Boolean(pick) || (isReveal && st.lastCorrect === true) })
            return `
              <div class="${cardCls}">
                ${avatarHtml}
                <div class="tt-roster-meta">
                  <div class="tt-roster-name">${isSubj ? '👑 ' : ''}${escapePartyHtml(p.name)}</div>
                  <div class="tt-roster-status">${statusText}${isReveal && st.lastEarned > 0 ? ` ・ +${st.lastEarned}` : ''}</div>
                </div>
                <div class="tt-roster-score">${st.score}</div>
              </div>`
          })
          .join('')
      }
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
      ensurePartyStageStyles()
      ensureGameStyles()
      backdrop = mountPartyBackdrop(ctx, {
        bgA: [0.14, 0.06, 0.28],
        bgB: [0.06, 0.14, 0.32],
        accent: [0.96, 0.62, 0.14],
      })
      root = document.createElement('div')
      root.className = 'ps-root tt-stage'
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
      ctx.audio.startBgm?.(112, { mood: 'chill', volume: 0.44 })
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
      root?.remove()
      root = null
      roundBadgeEl = null
      catBadgeEl = null
      timerEl = null
      btnAutofill = null
      btnReveal = null
      btnNext = null
      spotlightHostEl = null
      questionEl = null
      optAEl = null
      optBEl = null
      revealBarWrapEl = null
      hintEl = null
      rosterStripEl = null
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
    '猜中主角選項加分（越快越高）；主角得到有作答猜題者的平均分，四捨五入，沒人作答就 0 分',
    '只有兩人時：主角該題不得分，只有猜題者得分；兩人輪流當主角，題數是奇數會多加一題，讓猜題次數相同',
    `兩人局的速度加分只看猜題者自己多快作答；主角時間內沒選，有作答的猜題者直接得 ${BASE_POINTS} 分`,
  ],
  thumbnail: '🎭',
  controller: { type: 'multi-button', twoTypesPad: true },
  scoring: { unit: '分' },
  create,
})
