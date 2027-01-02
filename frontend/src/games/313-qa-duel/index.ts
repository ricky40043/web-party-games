import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import { ensurePartyStageStyles } from '@/sdk/party-stage'
import { escapePartyHtml, renderAvatarHtml, renderSpotlightCardHtml } from '@/sdk/party-avatar'
import {
  QADuelEngine,
  REVEAL_SECONDS,
  categoryLabel,
  difficultyLabel,
  teamLabel,
} from './logic'

const LETTERS = ['A', 'B', 'C', 'D'] as const

const OPT_COLORS = [
  { border: 'rgba(251,113,133,.58)', bg: 'rgba(244,63,94,.20)', badge: '#f43f5e' },
  { border: 'rgba(56,189,248,.58)', bg: 'rgba(14,165,233,.20)', badge: '#0ea5e9' },
  { border: 'rgba(251,191,36,.58)', bg: 'rgba(245,158,11,.20)', badge: '#f59e0b' },
  { border: 'rgba(192,132,252,.58)', bg: 'rgba(168,85,247,.20)', badge: '#a855f7' },
] as const

const STYLE_ID = 'qa-duel-stage-styles'

function ensureStyles() {
  if (typeof document === 'undefined' || !document.head) return
  if (document.getElementById(STYLE_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = `
    .qa-stage-root {
      background:
        radial-gradient(circle at 20% 10%, rgba(244,63,94,.20), transparent 42%),
        radial-gradient(circle at 80% 10%, rgba(14,165,233,.22), transparent 42%),
        rgba(10,15,30,.38);
    }
    .qa-stage-root .ps-header {
      padding-right: var(--ps-safe-top);
    }
    .qa-timer-pill {
      font-size: 20px;
      font-weight: 900;
      min-width: 64px;
      text-align: center;
      padding: 4px 12px;
      border-radius: 14px;
      border: 1px solid rgba(255,255,255,.18);
      font-variant-numeric: tabular-nums;
      line-height: 1.2;
      flex-shrink: 0;
    }
    .qa-topbar {
      width: 100%;
      padding: 8px 14px;
      border-radius: 16px;
      background: rgba(15,23,42,.80);
      border: 1px solid rgba(255,255,255,.16);
    }
    .qa-team-bar {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(84px, 180px) minmax(0, 1fr);
      align-items: center;
      gap: 10px;
    }
    .qa-team-side {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-width: 0;
    }
    .qa-team-score {
      font-size: 24px;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
      line-height: 1;
      flex-shrink: 0;
    }
    .qa-team-avatars {
      display: flex;
      align-items: center;
      gap: 3px;
      min-width: 0;
      overflow: hidden;
    }
    .qa-leader-strip {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
    }
    .qa-leader-items {
      flex: 1 1 auto;
      min-width: 0;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
      gap: 8px 12px;
    }
    .qa-leader-item {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    .qa-question-card {
      position: relative;
      width: 100%;
      padding: 16px 18px 14px;
      border-radius: 20px;
      background: rgba(15,23,42,.58);
      border: 1px solid rgba(255,255,255,.18);
      overflow: hidden;
      display: flex;
      flex-direction: column;
      gap: 12px;
      box-shadow: 0 14px 36px rgba(0,0,0,.32);
    }
    .qa-question-text {
      text-align: center;
      font-size: clamp(19px, 2.8cqw, 34px);
      font-weight: 900;
      line-height: 1.28;
      text-shadow: 0 3px 14px rgba(0,0,0,.42);
      padding-top: 4px;
    }
    .qa-opt-card {
      position: relative;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 11px 14px;
      border-radius: 16px;
      min-height: 54px;
      min-width: 0;
    }
    .qa-opt-letter {
      width: 34px;
      height: 34px;
      border-radius: 10px;
      display: grid;
      place-items: center;
      font-size: 17px;
      font-weight: 900;
      color: #fff;
      flex-shrink: 0;
      box-shadow: 0 4px 10px rgba(0,0,0,.28);
    }
    .qa-opt-text {
      flex: 1 1 auto;
      min-width: 0;
      font-size: clamp(15px, 1.9cqw, 24px);
      font-weight: 900;
      line-height: 1.22;
      color: #fff;
      word-break: break-word;
    }
    .qa-spotlight-slot {
      width: 100%;
      display: flex;
      justify-content: center;
    }
    .qa-spotlight-slot > .pa-spotlight {
      width: min(100%, 680px);
    }
    .qa-roster-strip {
      justify-content: safe center;
    }
    .qa-player-chip {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 4px 8px 4px 5px;
      border-radius: 14px;
      border: 1px solid rgba(255,255,255,.15);
      min-width: 0;
      max-width: clamp(136px, 11.2cqw, 214px);
    }
    .qa-chip-meta {
      flex: 1 1 auto;
      min-width: 0;
      line-height: 1.2;
    }
    .qa-chip-name {
      font-size: 12px;
      font-weight: 900;
      line-height: 1.2;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      white-space: normal;
      word-break: break-word;
      color: #fff;
    }
    .qa-chip-status {
      font-size: 11px;
      font-weight: 800;
      color: rgba(255,255,255,.82);
      white-space: nowrap;
    }
    .qa-chip-score {
      font-size: 15px;
      font-weight: 900;
      color: #fde68a;
      font-variant-numeric: tabular-nums;
      flex-shrink: 0;
    }

    @container party-stage (max-height: 580px) {
      .qa-topbar { padding: 6px 12px; }
      .qa-question-card { padding: 12px 14px 10px; gap: 8px; }
      .qa-question-text { font-size: clamp(17px, 2.5cqw, 28px); }
      .qa-opt-card { padding: 8px 12px; min-height: 46px; }
      .qa-opt-text { font-size: clamp(14px, 1.75cqw, 21px); }
    }

    @container party-stage (max-width: 560px) {
      .qa-stage-root .ps-header {
        padding-right: 10px;
      }
      .qa-team-bar {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        gap: 6px 10px;
      }
      .qa-team-middle {
        grid-column: 1 / -1;
        order: 3;
      }
      .qa-team-avatars {
        display: none;
      }
      .qa-team-score {
        font-size: 20px;
      }
      .qa-leader-strip {
        flex-direction: column;
        align-items: stretch;
        gap: 6px;
      }
      .qa-leader-items {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 6px;
      }
      .qa-question-card {
        padding: 12px 12px 10px;
        gap: 8px;
      }
      .qa-question-text {
        font-size: 17px;
      }
      .qa-opt-card {
        min-height: 40px;
        padding: 7px 10px;
        gap: 8px;
      }
      .qa-opt-letter {
        width: 28px;
        height: 28px;
        font-size: 14px;
      }
      .qa-opt-text {
        font-size: 14px;
      }
      .qa-timer-pill {
        font-size: 16px;
        min-width: 52px;
        padding: 3px 9px;
      }
      .qa-roster-strip {
        justify-content: flex-start;
      }
      .qa-player-chip {
        min-width: 118px;
        max-width: 176px;
        flex: 0 0 auto;
      }
    }
    @container party-stage (min-width: 1180px) and (min-height: 680px) {
      .qa-stage-root .ps-header { padding-top: 12px; padding-bottom: 12px; padding-left: 20px; }
      .qa-stage-root .ps-header .ps-badge { font-size: clamp(15px, 1.15cqw, 19px); padding: 6px 14px; }
      .qa-stage-root .ps-header .ps-btn { font-size: clamp(15px, 1.15cqw, 18px) !important; padding: 8px 16px !important; }
      .qa-timer-pill { font-size: clamp(23px, 1.8cqw, 28px); min-width: 78px; padding: 5px 14px; }
      .qa-stage-root .ps-center { max-width: min(95%, 1600px); }
      .qa-topbar { padding: 12px 18px; }
      .qa-team-score { font-size: clamp(28px, 2.2cqw, 36px); }
      .qa-question-card { padding: 24px 28px 20px; gap: 16px; }
      .qa-question-text { font-size: clamp(28px, 2.8cqw, 42px); }
      .qa-opt-card { padding: 15px 18px; min-height: 66px; gap: 14px; }
      .qa-opt-letter { width: 42px; height: 42px; font-size: 21px; }
      .qa-opt-text { font-size: clamp(20px, 1.9cqw, 28px); }
      .qa-spotlight-slot > .pa-spotlight { width: min(100%, 820px); }
      .qa-player-chip { padding: 6px 10px 6px 7px; min-width: 0; max-width: clamp(136px, 11.2cqw, 214px); flex: 0 1 auto; }
      .qa-chip-name { font-size: clamp(14px, 1.0cqw, 17px); }
      .qa-chip-status { font-size: clamp(12px, 0.9cqw, 14px); }
      .qa-chip-score { font-size: clamp(17px, 1.25cqw, 21px); }
    }
    /* 1280×720 也符合上方大螢幕規則，緊湊規則必須放在它之後才會生效 */
    @container party-stage (min-width: 1180px) and (min-height: 680px) and (max-height: 760px) {
      .qa-stage-root .ps-header { padding: 6px var(--ps-safe-top) 6px 14px; }
      .qa-stage-root .ps-footer { padding: 5px 12px; }
      .qa-topbar { padding: 6px 12px; }
      .qa-question-card { padding: 14px 18px 12px; gap: 10px; }
      .qa-question-text { font-size: clamp(24px, 2.3cqw, 32px); }
      .qa-opt-card { padding: 10px 14px; min-height: 48px; gap: 10px; }
      .qa-opt-letter { width: 34px; height: 34px; font-size: 17px; }
      .qa-opt-text { font-size: clamp(18px, 1.65cqw, 22px); }
      .qa-player-chip { padding: 4px 7px 4px 5px; gap: 5px; min-width: 0; max-width: 144px; flex: 0 1 auto; }
      .qa-player-chip .pa-avatar { width: 28px !important; height: 28px !important; }
      .qa-chip-name { font-size: 13px; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .qa-chip-status { font-size: 11px; }
      .qa-chip-score { font-size: 15px; flex-shrink: 0; }
    }
    /* 1180～1599 寬時一格只有 136～180px：名字獨佔第一行，狀態與分數放第二行，數字不會被擠掉 */
    @container party-stage (min-width: 1180px) and (max-width: 1599px) and (min-height: 680px) {
      .qa-player-chip { display: grid; grid-template-columns: 28px minmax(0, 1fr) auto; column-gap: 5px; row-gap: 1px; padding: 4px 6px 4px 4px; }
      .qa-player-chip .pa-avatar { width: 28px !important; height: 28px !important; grid-row: 1 / 3; }
      .qa-chip-meta { display: contents; }
      .qa-chip-head { grid-column: 2 / 4; }
      .qa-chip-name { font-size: 13px; }
      .qa-chip-status { font-size: 11px; grid-column: 2; align-self: center; }
      .qa-chip-score { font-size: 15px; grid-column: 3; grid-row: 2; }
    }
  `
  document.head.appendChild(style)
}

function timerBarColor(ratio: number, isReveal: boolean): string {
  if (isReveal) return 'linear-gradient(90deg,#10b981,#34d399)'
  if (ratio <= 0.3) return 'linear-gradient(90deg,#e11d48,#fb7185)'
  if (ratio <= 0.6) return 'linear-gradient(90deg,#f59e0b,#fde047)'
  return 'linear-gradient(90deg,#06b6d4,#67e8f9,#fde047)'
}

function create(ctx: GameContext): MiniGame {
  const engine = new QADuelEngine(
    ctx.players,
    {
      questionCount: ctx.options?.questionCount ?? 10,
      answerSeconds: ctx.options?.answerSeconds ?? 15,
      teamMode: ctx.options?.teamMode ?? 0,
    },
    ctx.random,
  )

  let backdrop: { canvas: HTMLCanvasElement; destroy: () => void } | null = null
  let root: HTMLElement | null = null
  let skeletonBuilt = false
  let elRoundBadge: HTMLElement | null = null
  let elCatBadge: HTMLElement | null = null
  let elAutofillBtn: HTMLButtonElement | null = null
  let elRevealBtn: HTMLButtonElement | null = null
  let elNextBtn: HTMLButtonElement | null = null
  let elTopBarSlot: HTMLElement | null = null
  let elQuestionText: HTMLElement | null = null
  let elOptionsGrid: HTMLElement | null = null
  let elSpotlightSlot: HTMLElement | null = null
  let elRosterStrip: HTMLElement | null = null
  let lastTopBarKey = ''
  let lastQuestionKey = ''
  let lastOptionsKey = ''
  let lastSpotlightKey = ''
  const chipRefs = new Map<string, {
    chip: HTMLElement
    avatarSlot: HTMLElement
    nameEl: HTMLElement
    teamTag: HTMLElement | null
    streakEl: HTMLElement
    statusEl: HTMLElement
    scoreEl: HTMLElement
    avatarKey: string
  }>()
  let lastWholeSec = -1
  let finished = false

  function syncPlayers() {
    for (const p of ctx.players) {
      ctx.sendToPlayers({ qaDuelView: engine.playerView(p.id) }, [p.id])
    }
  }

  function updateTimerVisuals() {
    if (!root) return
    const isReveal = engine.phase === 'reveal'
    const isFinished = engine.phase === 'finished'
    const bar = root.querySelector('[data-el="timer-bar"]') as HTMLElement | null
    const text = root.querySelector('[data-el="timer-text"]') as HTMLElement | null
    const total = isReveal ? REVEAL_SECONDS : engine.opts.answerSeconds
    const remain = isReveal ? engine.revealRemainingSec : engine.remainingSec
    const ratio = isFinished || total <= 0 ? 0 : Math.max(0, Math.min(1, remain / total))
    if (bar) {
      bar.style.width = `${(ratio * 100).toFixed(2)}%`
      bar.style.background = timerBarColor(ratio, isReveal)
    }
    if (text) {
      const whole = Math.ceil(remain)
      text.textContent = isFinished ? '完成' : `${whole}s`
      text.style.background = !isReveal && !isFinished && whole <= 5
        ? 'rgba(225,29,72,.88)'
        : isReveal
          ? 'rgba(16,185,129,.42)'
          : 'rgba(15,23,42,.58)'
    }
  }

  function getSortedPlayers() {
    return [...ctx.players].sort(
      (a, b) => (engine.stats.get(b.id)?.score ?? 0) - (engine.stats.get(a.id)?.score ?? 0),
    )
  }

  function buildTopBar(sorted: typeof ctx.players): string {
    const ts = engine.teamSummary()
    const isReveal = engine.phase !== 'answering'
    if (engine.isTeamMode) {
      const total = ts.redScore + ts.blueScore
      const redPct = total === 0 ? 50 : Math.max(12, Math.min(88, Math.round((ts.redScore / total) * 100)))
      const bluePct = 100 - redPct
      const redAvatars = ctx.players
        .filter((p) => engine.teamOf(p.id) === 'red')
        .slice(0, 4)
        .map((p) => {
          const st = engine.stats.get(p.id)!
          const isBuzzer = (isReveal && st.lastIsFirst) || (!isReveal && engine.answers.has(p.id))
          return renderAvatarHtml(p, { size: 28, view: 'head', glow: isBuzzer, ringColor: '#fb7185' })
        }).join('')
      const blueAvatars = ctx.players
        .filter((p) => engine.teamOf(p.id) === 'blue')
        .slice(0, 4)
        .map((p) => {
          const st = engine.stats.get(p.id)!
          const isBuzzer = (isReveal && st.lastIsFirst) || (!isReveal && engine.answers.has(p.id))
          return renderAvatarHtml(p, { size: 28, view: 'head', glow: isBuzzer, ringColor: '#38bdf8' })
        }).join('')

      return `
        <div class="qa-topbar qa-team-bar">
          <div class="qa-team-side">
            <div style="display:flex;align-items:center;gap:6px;min-width:0;">
              <span style="font-size:15px;font-weight:900;color:#fecdd3;white-space:nowrap;">紅隊</span>
              <span style="font-size:11px;font-weight:800;color:rgba(255,255,255,.72);white-space:nowrap;">${ts.redCount}人</span>
              <div class="qa-team-avatars">${redAvatars}</div>
            </div>
            <div class="qa-team-score" style="color:#fda4af;">${ts.redScore}</div>
          </div>

          <div class="qa-team-middle" style="display:flex;flex-direction:column;align-items:center;gap:3px;min-width:0;">
            <div style="display:flex;width:100%;height:11px;border-radius:999px;overflow:hidden;background:rgba(255,255,255,.12);">
              <div style="width:${redPct}%;background:linear-gradient(90deg,#e11d48,#fb7185);transition:width .4s ease;"></div>
              <div style="width:${bluePct}%;background:linear-gradient(90deg,#38bdf8,#0284c7);transition:width .4s ease;"></div>
            </div>
            <div style="font-size:10px;font-weight:900;letter-spacing:.1em;color:#fde68a;">⚡ TEAM DUEL ⚡</div>
          </div>

          <div class="qa-team-side">
            <div class="qa-team-score" style="color:#7dd3fc;">${ts.blueScore}</div>
            <div style="display:flex;align-items:center;gap:6px;min-width:0;">
              <div class="qa-team-avatars">${blueAvatars}</div>
              <span style="font-size:11px;font-weight:800;color:rgba(255,255,255,.72);white-space:nowrap;">${ts.blueCount}人</span>
              <span style="font-size:15px;font-weight:900;color:#bae6fd;white-space:nowrap;">藍隊</span>
            </div>
          </div>
        </div>
      `
    }

    const maxScore = Math.max(100, ...sorted.map((p) => engine.stats.get(p.id)?.score ?? 0))
    const leaders = sorted.slice(0, Math.min(4, sorted.length)).map((p, idx) => {
      const st = engine.stats.get(p.id)!
      const pct = Math.max(6, Math.round((st.score / maxScore) * 100))
      const isLead = idx === 0 && st.score > 0
      return `
        <div class="qa-leader-item">
          ${renderAvatarHtml(p, {
            size: 32,
            view: 'head',
            glow: isLead,
            ringColor: isLead ? '#fbbf24' : p.hex,
            badge: isLead ? '👑' : undefined,
          })}
          <div style="flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:3px;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:4px;font-size:12px;font-weight:900;">
              <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapePartyHtml(p.name)}</span>
              <span style="color:#fde68a;font-variant-numeric:tabular-nums;">${st.score}</span>
            </div>
            <div style="height:6px;border-radius:999px;overflow:hidden;background:rgba(255,255,255,.12);">
              <div style="width:${pct}%;height:100%;border-radius:999px;background:${p.hex};transition:width .4s ease;"></div>
            </div>
          </div>
        </div>
      `
    }).join('')

    return `
      <div class="qa-topbar qa-leader-strip">
        <span class="ps-badge" style="color:#fde68a;background:rgba(251,191,36,.16);width:fit-content;">🏆 領先榜</span>
        <div class="qa-leader-items">
          ${leaders}
        </div>
      </div>
    `
  }

  function buildSkeleton() {
    if (!root || skeletonBuilt) return
    skeletonBuilt = true
    root.innerHTML = `
      <header class="ps-header">
        <div class="ps-header-group">
          <span class="ps-badge" style="background:linear-gradient(90deg,#f59e0b,#f43f5e);color:#fff;box-shadow:0 4px 12px rgba(244,63,94,.3);">⚡ 你問我答對決</span>
          <span class="ps-badge" data-qa-round="1" style="background:rgba(15,23,42,.62);border:1px solid rgba(255,255,255,.16);color:#fff;"></span>
          <span class="ps-badge" data-qa-cat="1" style="background:rgba(56,189,248,.22);color:#bae6fd;border:1px solid rgba(56,189,248,.35);"></span>
        </div>
        <div class="ps-header-group">
          <div data-el="timer-text" class="qa-timer-pill"></div>
          <button type="button" class="ps-btn" data-act="autofill" style="cursor:pointer;border:none;border-radius:12px;padding:6px 12px;font-size:12px;font-weight:900;background:#8b5cf6;color:#fff;display:none;">🤖 電腦作答</button>
          <button type="button" class="ps-btn" data-act="reveal" style="cursor:pointer;border:none;border-radius:12px;padding:6px 12px;font-size:12px;font-weight:900;background:#f59e0b;color:#0f172a;display:none;">立即揭曉</button>
          <button type="button" class="ps-btn" data-act="next" style="cursor:pointer;border:none;border-radius:12px;padding:6px 12px;font-size:12px;font-weight:900;background:#10b981;color:#0f172a;display:none;">下一題 →</button>
        </div>
      </header>

      <main class="ps-main">
        <div class="ps-center">
          <div data-qa-topbar="1" style="width:100%;"></div>

          <section class="ps-card qa-question-card">
            <div style="position:absolute;top:0;left:0;right:0;height:7px;background:rgba(255,255,255,.1);">
              <div data-el="timer-bar" style="height:100%;box-shadow:0 0 14px rgba(253,224,71,.55);"></div>
            </div>

            <div class="qa-question-text" data-qa-question="1"></div>

            <div class="ps-two-col" data-qa-options="1"></div>
          </section>

          <div data-qa-spotlight-slot="1" style="width:100%;display:flex;justify-content:center;"></div>
        </div>
      </main>

      <footer class="ps-footer">
        <div class="ps-roster-strip qa-roster-strip"></div>
      </footer>`

    elRoundBadge = root.querySelector('[data-qa-round]')
    elCatBadge = root.querySelector('[data-qa-cat]')
    elAutofillBtn = root.querySelector<HTMLButtonElement>('[data-act="autofill"]')
    elRevealBtn = root.querySelector<HTMLButtonElement>('[data-act="reveal"]')
    elNextBtn = root.querySelector<HTMLButtonElement>('[data-act="next"]')
    elTopBarSlot = root.querySelector('[data-qa-topbar]')
    elQuestionText = root.querySelector('[data-qa-question]')
    elOptionsGrid = root.querySelector('[data-qa-options]')
    elSpotlightSlot = root.querySelector('[data-qa-spotlight-slot]')
    elRosterStrip = root.querySelector('.qa-roster-strip')
  }

  function render() {
    if (!root) return
    ensurePartyStageStyles()
    ensureStyles()
    if (!skeletonBuilt) buildSkeleton()

    const q = engine.currentQuestion
    const isReveal = engine.phase !== 'answering'
    const rev = engine.lastReveal
    const sorted = getSortedPlayers()
    const leader = sorted[0] ?? null
    const leaderScore = leader ? (engine.stats.get(leader.id)?.score ?? 0) : 0
    const leaderId = leaderScore > 0 ? leader?.id : null

    // 頂欄文字與按鈕顯示狀態（常駐按鈕不重建）
    if (elRoundBadge) elRoundBadge.textContent = `Q${engine.round}/${engine.totalRounds}`
    if (elCatBadge) elCatBadge.textContent = `${categoryLabel(q.category)}・${difficultyLabel(q.difficulty)}`
    if (elAutofillBtn) elAutofillBtn.style.display = ctx.practice && engine.phase === 'answering' ? '' : 'none'
    if (elRevealBtn) elRevealBtn.style.display = engine.phase === 'answering' ? '' : 'none'
    if (elNextBtn) {
      elNextBtn.style.display = engine.phase === 'reveal' ? '' : 'none'
      const nextLabel = engine.round >= engine.totalRounds ? '看最終成績' : '下一題 →'
      if (elNextBtn.textContent !== nextLabel) elNextBtn.textContent = nextLabel
    }

    updateTimerVisuals()

    // 頂部戰況列（內容沒變就不覆寫）
    const ts = engine.teamSummary()
    const topBarKey = engine.isTeamMode
      ? `team|${isReveal ? 1 : 0}|${ts.redScore}|${ts.blueScore}|${engine.answers.size}|${sorted.map((p) => `${p.id}:${engine.stats.get(p.id)?.lastIsFirst ? 1 : 0}`).join(',')}`
      : `solo|${sorted.slice(0, 4).map((p) => `${p.id}:${engine.stats.get(p.id)?.score ?? 0}`).join(',')}`
    if (elTopBarSlot && topBarKey !== lastTopBarKey) {
      lastTopBarKey = topBarKey
      elTopBarSlot.innerHTML = buildTopBar(sorted)
    }

    // 題目文字
    const questionKey = `${engine.round}|${q.question}`
    if (elQuestionText && questionKey !== lastQuestionKey) {
      lastQuestionKey = questionKey
      elQuestionText.textContent = q.question
    }

    // 選項卡片（答題期間與揭曉結果有變化時才重寫）
    const optionsKey = isReveal
      ? `rev|${engine.round}|${q.correctIndex}|${(rev?.optionCounts ?? []).join(',')}|${(rev?.optionPickers ?? []).map((arr) => arr.join('+')).join(';')}`
      : `ans|${engine.round}|${q.options.join('|')}`
    if (elOptionsGrid && optionsKey !== lastOptionsKey) {
      lastOptionsKey = optionsKey
      elOptionsGrid.innerHTML = q.options.map((opt, idx) => {
        const style = OPT_COLORS[idx]
        const isCorrect = isReveal && idx === q.correctIndex
        const count = rev?.optionCounts[idx] ?? 0
        const pickAvatars = isReveal
          ? (rev?.optionPickers[idx] ?? []).slice(0, 8).map((pid) => {
              const p = ctx.player(pid)
              if (!p) return ''
              const t = engine.teamOf(pid)
              const ringColor = t ? (t === 'red' ? '#fb7185' : '#38bdf8') : p.hex
              return renderAvatarHtml(p, { size: 22, view: 'head', ringColor })
            }).join('')
          : ''

        const cardStyle = isCorrect
          ? 'background:rgba(16,185,129,.42);border:2.5px solid #6ee7b7;box-shadow:0 0 24px rgba(16,185,129,.4);'
          : isReveal
            ? 'background:rgba(15,23,42,.38);border:1.5px solid rgba(255,255,255,.12);opacity:.66;'
            : `background:${style.bg};border:2px solid ${style.border};box-shadow:0 6px 18px rgba(0,0,0,.22);`

        return `
          <div class="qa-opt-card" style="${cardStyle}">
            <div class="qa-opt-letter" style="background:${isCorrect ? '#10b981' : style.badge};">
              ${LETTERS[idx]}
            </div>
            <div class="qa-opt-text">
              ${escapePartyHtml(opt)}
            </div>
            ${isReveal ? `
              <div style="display:flex;flex-direction:column;align-items:flex-end;gap:3px;flex-shrink:0;">
                ${isCorrect ? '<span class="ps-badge" style="font-size:11px;background:#fde047;color:#0f172a;padding:1px 7px;">✓ 正解</span>' : ''}
                <div style="display:flex;align-items:center;gap:2px;flex-wrap:wrap;justify-content:flex-end;max-width:110px;">
                  ${pickAvatars}
                  <span style="font-size:11px;font-weight:800;color:rgba(255,255,255,.9);margin-left:2px;">${count}人</span>
                </div>
              </div>
            ` : ''}
          </div>
        `
      }).join('')
    }

    // 流內揭曉／搶答首位／領先者聚光橫卡（僅變更內容時重建，每秒倒數局部改文字）
    if (elSpotlightSlot) {
      const countdownText = engine.phase === 'finished' ? '即將結算' : `${Math.ceil(engine.revealRemainingSec)}s 後下一題`
      let spKey = ''
      if (isReveal && rev) {
        if (rev.firstCorrectId && rev.firstCorrectName) {
          const earned = engine.stats.get(rev.firstCorrectId)?.lastEarned ?? 0
          const subPrefix = `${rev.firstCorrectTeam ? `${teamLabel(rev.firstCorrectTeam)} · ` : ''}+50 閃電獎｜`
          spKey = `rev-first|${engine.round}|${rev.firstCorrectId}|${earned}`
          if (spKey !== lastSpotlightKey) {
            lastSpotlightKey = spKey
            const firstPlayer = ctx.player(rev.firstCorrectId) ?? {
              id: rev.firstCorrectId,
              name: rev.firstCorrectName,
              hex: rev.firstCorrectTeam === 'red' ? '#fb7185' : rev.firstCorrectTeam === 'blue' ? '#38bdf8' : '#fbbf24',
            }
            elSpotlightSlot.innerHTML = `
              <div class="qa-spotlight-slot">
                ${renderSpotlightCardHtml(firstPlayer, {
                  label: '⚡ 閃電首答王',
                  subtitle: `${subPrefix}${countdownText}`,
                  badge: `+${earned} 分`,
                  view: 'full',
                  layout: 'row',
                  size: 'sm',
                  accentColor: '#fbbf24',
                  glow: true,
                })}
              </div>`
          } else {
            const subEl = elSpotlightSlot.querySelector<HTMLElement>('.pa-spotlight-sub')
            if (subEl) subEl.textContent = `${subPrefix}${countdownText}`
          }
        } else if (leader && leaderScore > 0) {
          const subPrefix = `正解「${LETTERS[rev.correctIndex]}：${rev.correctText}」｜`
          spKey = `rev-lead|${engine.round}|${leader.id}|${leaderScore}|${rev.correctIndex}`
          if (spKey !== lastSpotlightKey) {
            lastSpotlightKey = spKey
            elSpotlightSlot.innerHTML = `
              <div class="qa-spotlight-slot">
                ${renderSpotlightCardHtml(leader, {
                  label: '目前領先',
                  subtitle: `${subPrefix}${countdownText}`,
                  badge: `${leaderScore} 分`,
                  view: 'full',
                  layout: 'row',
                  size: 'sm',
                  accentColor: '#fb7185',
                  glow: true,
                })}
              </div>`
          } else {
            const subEl = elSpotlightSlot.querySelector<HTMLElement>('.pa-spotlight-sub')
            if (subEl) subEl.textContent = `${subPrefix}${countdownText}`
          }
        } else {
          spKey = `rev-none|${engine.round}|${rev.correctIndex}`
          if (spKey !== lastSpotlightKey) {
            lastSpotlightKey = spKey
            elSpotlightSlot.innerHTML = `
              <div class="ps-card" data-qa-empty-rev="1" style="width:100%;max-width:680px;text-align:center;padding:8px 14px;background:rgba(244,63,94,.24);border:1.5px solid rgba(251,113,133,.55);font-size:14px;font-weight:900;color:#fecdd3;"></div>`
          }
          const card = elSpotlightSlot.querySelector<HTMLElement>('[data-qa-empty-rev]')
          if (card) {
            card.textContent = `本題無人搶答成功・正解「${LETTERS[rev.correctIndex]}：${rev.correctText}」・ ${countdownText}`
          }
        }
      } else if (leader && leaderScore > 0) {
        const sub = `已鎖定 ${engine.answers.size}/${ctx.players.length} 人 · 首答額外 +50 閃電獎`
        spKey = `ans-lead|${leader.id}|${leaderScore}`
        if (spKey !== lastSpotlightKey) {
          lastSpotlightKey = spKey
          elSpotlightSlot.innerHTML = `
            <div class="qa-spotlight-slot">
              ${renderSpotlightCardHtml(leader, {
                label: '領先答題王',
                subtitle: sub,
                badge: `${leaderScore} 分`,
                view: 'full',
                layout: 'row',
                size: 'sm',
                accentColor: '#fbbf24',
                glow: true,
              })}
            </div>`
        } else {
          const subEl = elSpotlightSlot.querySelector<HTMLElement>('.pa-spotlight-sub')
          if (subEl) subEl.textContent = sub
        }
      } else {
        spKey = `ans-none|${engine.answers.size}`
        if (spKey !== lastSpotlightKey) {
          lastSpotlightKey = spKey
          elSpotlightSlot.innerHTML = `
            <div style="font-size:14px;font-weight:800;color:rgba(226,232,240,.92);text-align:center;">
              已鎖定 <span style="color:#67e8f9;font-weight:900;">${engine.answers.size}</span> / ${ctx.players.length} 人 ・ 首位答對額外 <span style="color:#fde047;font-weight:900;">+50 閃電獎</span>
            </div>`
        }
      }
    }

    // 底部玩家狀態列（複用節點與頭像）
    if (elRosterStrip) {
      for (const p of ctx.players) {
        const st = engine.stats.get(p.id)!
        const team = engine.teamOf(p.id)
        const hasAnswered = engine.answers.has(p.id)
        const isLeader = p.id === leaderId
        const isBuzzer = (isReveal && st.lastIsFirst) || (!isReveal && hasAnswered)
        const teamStripe = team === 'red'
          ? '#f43f5e'
          : team === 'blue'
            ? '#0ea5e9'
            : p.hex

        let statusText = '思考中'
        let cardBg = 'rgba(15,23,42,.56)'
        let ringColor = team === 'red' ? '#fb7185' : team === 'blue' ? '#38bdf8' : p.hex

        if (isReveal) {
          if (st.lastIsFirst) {
            statusText = `⚡ +${st.lastEarned}`
            cardBg = 'rgba(245,158,11,.28)'
            ringColor = '#facc15'
          } else if (st.lastCorrect === true) {
            statusText = `✓ +${st.lastEarned}`
            cardBg = 'rgba(16,185,129,.25)'
            ringColor = '#34d399'
          } else if (st.lastChoice !== null) {
            statusText = `✗ ${LETTERS[st.lastChoice]}`
            cardBg = 'rgba(244,63,94,.20)'
            ringColor = '#fb7185'
          } else {
            statusText = '— 未答'
            ringColor = '#94a3b8'
          }
        } else if (hasAnswered) {
          statusText = '已鎖定'
          cardBg = 'rgba(6,182,212,.25)'
          ringColor = '#22d3ee'
        } else if (isLeader) {
          ringColor = '#fbbf24'
        }

        let ref = chipRefs.get(p.id)
        if (!ref) {
          const chip = document.createElement('div')
          chip.className = 'qa-player-chip'
          const avatarSlot = document.createElement('span')
          avatarSlot.style.display = 'contents'
          const meta = document.createElement('div')
          meta.className = 'qa-chip-meta'
          const nameRow = document.createElement('div')
          nameRow.className = 'qa-chip-head'
          nameRow.style.cssText = 'display:flex;align-items:center;gap:4px;min-width:0;'
          const nameEl = document.createElement('span')
          nameEl.className = 'qa-chip-name'
          nameRow.appendChild(nameEl)
          let teamTag: HTMLElement | null = null
          if (team) {
            teamTag = document.createElement('span')
            teamTag.style.cssText = `font-size:10px;font-weight:900;padding:0 5px;border-radius:999px;background:${team === 'red' ? 'rgba(244,63,94,.42)' : 'rgba(14,165,233,.42)'};color:${team === 'red' ? '#fecdd3' : '#bae6fd'};flex-shrink:0;`
            teamTag.textContent = teamLabel(team)
            nameRow.appendChild(teamTag)
          }
          const streakEl = document.createElement('span')
          streakEl.style.cssText = 'font-size:11px;font-weight:900;color:#fdba74;flex-shrink:0;'
          nameRow.appendChild(streakEl)
          const statusEl = document.createElement('div')
          statusEl.className = 'qa-chip-status'
          meta.appendChild(nameRow)
          meta.appendChild(statusEl)
          const scoreEl = document.createElement('div')
          scoreEl.className = 'qa-chip-score'
          chip.appendChild(avatarSlot)
          chip.appendChild(meta)
          chip.appendChild(scoreEl)
          elRosterStrip.appendChild(chip)
          ref = { chip, avatarSlot, nameEl, teamTag, streakEl, statusEl, scoreEl, avatarKey: '' }
          chipRefs.set(p.id, ref)
        }

        ref.chip.style.background = cardBg
        ref.chip.style.borderTop = `3px solid ${teamStripe}`
        const badge = isReveal && st.lastIsFirst ? '⚡' : isLeader ? '👑' : undefined
        const glow = isBuzzer || isLeader
        const avatarKey = `${glow ? 1 : 0}|${ringColor}|${badge ?? ''}`
        if (ref.avatarKey !== avatarKey) {
          ref.avatarKey = avatarKey
          ref.avatarSlot.innerHTML = renderAvatarHtml(p, {
            size: 36,
            view: 'head',
            glow,
            ringColor,
            badge,
          })
        }
        if (ref.nameEl.textContent !== p.name) ref.nameEl.textContent = p.name
        const streakText = st.streak >= 2 ? `🔥${st.streak}` : ''
        if (ref.streakEl.textContent !== streakText) ref.streakEl.textContent = streakText
        if (ref.statusEl.textContent !== statusText) ref.statusEl.textContent = statusText
        const scoreTxt = String(st.score)
        if (ref.scoreEl.textContent !== scoreTxt) ref.scoreEl.textContent = scoreTxt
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

  function playRevealAudio() {
    if (engine.lastReveal?.firstCorrectId) ctx.audio.score()
    else ctx.audio.fail()
  }

  function handleAction(act: string) {
    if (finished) return
    if (act === 'reveal' && engine.phase === 'answering') {
      engine.reveal()
      playRevealAudio()
      lastWholeSec = -1
      syncPlayers()
      render()
    } else if (act === 'autofill' && engine.phase === 'answering') {
      engine.autoFillUnanswered(ctx.players[0]?.id)
      if (engine.lastReveal) {
        playRevealAudio()
        lastWholeSec = -1
      } else {
        ctx.audio.tick()
      }
      syncPlayers()
      render()
    } else if (act === 'next' && engine.phase === 'reveal') {
      if (engine.nextRound()) {
        finishNow()
      } else {
        lastWholeSec = -1
        ctx.audio.go()
        syncPlayers()
        render()
      }
    }
  }

  return {
    initialize() {
      ensurePartyStageStyles()
      ensureStyles()
      backdrop = mountPartyBackdrop(ctx, {
        bgA: [0.06, 0.08, 0.22],
        bgB: [0.22, 0.06, 0.24],
        accent: [0.98, 0.65, 0.14],
      })
      root = document.createElement('div')
      root.className = 'ps-root qa-stage-root'
      ctx.stage.appendChild(root)
      ctx.addListener(root, 'click', (e: MouseEvent) => {
        const target = (e.target as HTMLElement | null)?.closest('[data-act]') as HTMLElement | null
        const act = target?.dataset.act
        if (act) handleAction(act)
      })
      render()
    },
    start() {
      ctx.audio.startBgm?.(128, { mood: 'party', volume: 0.44 })
      ctx.audio.go()
      syncPlayers()
      render()
    },
    onPlayerInput(input: PlayerInput) {
      if (finished) return
      if (input.inputType === 'answer') {
        const rawChoice = input.inputData?.choiceIndex
        const choiceIndex = typeof rawChoice === 'number' ? rawChoice : Number(rawChoice)
        const wasAnswering = engine.phase === 'answering'
        if (engine.answer(input.playerId, choiceIndex)) {
          if (wasAnswering && engine.phase === 'reveal') {
            playRevealAudio()
            lastWholeSec = -1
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
      const event = engine.tick(dt)
      if (event === 'finished') {
        finishNow()
        return
      }
      if (event === 'reveal') {
        playRevealAudio()
        lastWholeSec = -1
        syncPlayers()
        render()
        return
      }
      if (event === 'next') {
        ctx.audio.go()
        lastWholeSec = -1
        syncPlayers()
        render()
        return
      }
      updateTimerVisuals()
      const wholeSec = engine.phase === 'reveal'
        ? Math.ceil(engine.revealRemainingSec)
        : Math.ceil(engine.remainingSec)
      if (wholeSec !== lastWholeSec) {
        lastWholeSec = wholeSec
        if (engine.phase === 'answering' && wholeSec > 0 && wholeSec <= 3) {
          ctx.audio.tick()
        }
        syncPlayers()
        if (engine.phase === 'reveal') render()
      }
    },
    pause() { ctx.audio.pauseBgm?.() },
    resume() { ctx.audio.resumeBgm?.() },
    onPlayerDisconnected(playerId: string) {
      const wasAnswering = engine.phase === 'answering'
      engine.setOnline(playerId, false)
      if (wasAnswering && engine.phase === 'reveal') {
        playRevealAudio()
        lastWholeSec = -1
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
      skeletonBuilt = false
      elRoundBadge = null
      elCatBadge = null
      elAutofillBtn = null
      elRevealBtn = null
      elNextBtn = null
      elTopBarSlot = null
      elQuestionText = null
      elOptionsGrid = null
      elSpotlightSlot = null
      elRosterStrip = null
      chipRefs.clear()
      lastTopBarKey = ''
      lastQuestionKey = ''
      lastOptionsKey = ''
      lastSpotlightKey = ''
      backdrop?.destroy()
      backdrop = null
    },
  }
}

export default defineGame({
  gameId: '313-qa-duel',
  instructions: [
    '每題全場同步搶答（A～D 四選一），可選個人對決或紅藍分隊模式',
    '首位答對者獲得額外 +50 閃電獎，一般答對依剩餘時間獲得 100～140 分',
    '答題期間不會提前揭曉對錯，全員作答或倒數結束後統一揭曉，4 秒自動下一題',
  ],
  thumbnail: '⚡',
  controller: { type: 'multi-button', qaDuelPad: true },
  scoring: { unit: '分' },
  create,
})
