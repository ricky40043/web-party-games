import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import { escapePartyHtml, renderAvatarHtml, renderSpotlightCardHtml } from '@/sdk/party-avatar'
import { ensurePartyStageStyles } from '@/sdk/party-stage'
import { MemoryFlashEngine, type MemoryFlashPhase } from './logic'
import type { HighlightRect } from './scenes'

const LABELS = ['A', 'B', 'C', 'D'] as const
const OPT_PALETTE = [
  { border: '#fb7185', solid: '#f43f5e', soft: 'rgba(244,63,94,0.22)' },
  { border: '#60a5fa', solid: '#3b82f6', soft: 'rgba(59,130,246,0.22)' },
  { border: '#34d399', solid: '#10b981', soft: 'rgba(16,185,129,0.22)' },
  { border: '#fbbf24', solid: '#f59e0b', soft: 'rgba(245,158,11,0.22)' },
] as const

const MEMORY_FLASH_CSS = `
.mf-stage-bg {
  background: radial-gradient(circle at 20% 15%, rgba(56, 189, 248, 0.16) 0%, rgba(15, 23, 42, 0.48) 56%, rgba(15, 23, 42, 0.64) 100%);
}
.mf-header {
  padding-right: var(--ps-safe-top);
}
.mf-title-badge {
  background: linear-gradient(135deg, #38bdf8, #6366f1);
  color: #fff;
  font-size: 15px;
  padding: 5px 13px;
  box-shadow: 0 4px 14px rgba(56, 189, 248, 0.32);
}
.mf-timer {
  font-size: 20px;
  font-weight: 900;
  min-width: 66px;
  text-align: center;
  padding: 3px 12px;
  border-radius: 12px;
  border: 1.5px solid rgba(255, 255, 255, 0.22);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.mf-action-btn {
  cursor: pointer;
  border: none;
  border-radius: 11px;
  padding: 6px 12px;
  font-size: 13px;
  font-weight: 900;
}
.mf-hint-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 6px;
  max-width: 100%;
  padding: 6px 14px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.64);
  border: 1.5px solid rgba(250, 204, 21, 0.55);
  font-size: clamp(13px, 1.5vw, 17px);
  font-weight: 900;
  color: #fef08a;
  text-align: center;
}
.mf-scene-frame {
  width: 100%;
  max-width: 780px;
  aspect-ratio: 16 / 9;
  flex: 0 0 auto;
  background: #ffffff;
  border-radius: 20px;
  padding: 8px;
  box-shadow: 0 18px 46px rgba(0, 0, 0, 0.45), inset 0 0 0 2px rgba(255, 255, 255, 0.85);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}
/* 觀察圖也依舞台高度縮放：扣掉頂欄、提示、進度條與底部名單，圖的底邊才不會被名單裁掉 */
.mf-scene-frame.mf-observe-scene { max-width: min(780px, calc((100cqh - 280px) * 16 / 9)); }
.mf-scene-frame.mf-observe-scene.mf-has-solo { max-width: min(780px, calc((100cqh - 410px) * 16 / 9)); }
.mf-scene-inner {
  width: 100%;
  height: 100%;
  border-radius: 12px;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}
.mf-progress-row {
  width: 100%;
  max-width: 780px;
  display: flex;
  align-items: center;
  gap: 10px;
}
.mf-progress-track {
  flex: 1 1 auto;
  min-width: 0;
  height: 11px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.18);
  overflow: hidden;
}
.mf-question-box {
  width: 100%;
  max-width: 960px;
  padding: 16px 22px;
  border-radius: 20px;
  background: rgba(15, 23, 42, 0.84);
  border: 2px solid rgba(56, 189, 248, 0.48);
  text-align: center;
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.34);
}
.mf-question-text {
  font-size: clamp(19px, 2.5vw, 32px);
  font-weight: 900;
  line-height: 1.28;
  color: #ffffff;
  word-break: break-word;
}
.mf-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  width: 100%;
  max-width: 960px;
}
.mf-option-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  border-radius: 16px;
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.24);
  min-width: 0;
}
.mf-option-letter {
  width: 36px;
  height: 36px;
  border-radius: 11px;
  display: grid;
  place-items: center;
  font-size: 18px;
  font-weight: 900;
  flex-shrink: 0;
}
.mf-option-text {
  font-size: clamp(15px, 1.8vw, 23px);
  font-weight: 900;
  line-height: 1.25;
  word-break: break-word;
  min-width: 0;
}
.mf-reveal-grid {
  width: 100%;
  max-width: 1040px;
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(260px, 1fr);
  gap: 14px;
  align-items: center;
}
.mf-reveal-side {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.mf-reveal-opts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}
.mf-reveal-opt {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 7px 10px;
  border-radius: 11px;
  min-width: 0;
}
.mf-solo-strip {
  width: 100%;
  max-width: 520px;
}
.mf-player-chip {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 11px 5px 6px;
  border-radius: 14px;
  min-width: 138px;
  max-width: 210px;
}
.mf-player-name {
  font-size: 13px;
  font-weight: 900;
  line-height: 1.2;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: normal;
  word-break: break-word;
}
.mf-player-status {
  font-size: 11px;
  opacity: 0.88;
  font-weight: 700;
  white-space: nowrap;
}
.mf-player-score {
  font-size: 17px;
  font-weight: 900;
  color: #fde68a;
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

@container party-stage (max-height: 580px) {
  .mf-title-badge { font-size: 14px; padding: 4px 11px; }
  .mf-timer { font-size: 17px; padding: 2px 10px; }
  .mf-hint-pill { padding: 4px 12px; font-size: 13px; }
  .mf-scene-frame.mf-observe-scene {
    max-width: 520px;
    padding: 6px;
    border-radius: 16px;
  }
  .mf-scene-frame.mf-observe-scene.mf-has-solo {
    max-width: 430px;
  }
  .mf-progress-row { max-width: 520px; }
  .mf-question-box { padding: 12px 18px; }
  .mf-question-text { font-size: clamp(18px, 2.2vw, 26px); }
  .mf-option-card { padding: 9px 12px; }
  .mf-reveal-grid { gap: 10px; grid-template-columns: minmax(0, 1.2fr) minmax(260px, 1fr); }
  .mf-reveal-side .pa-spotlight-sm.pa-spotlight-hero .pa-spotlight-portrait {
    height: 80px;
    max-width: 96px;
  }
}

@container party-stage (max-width: 560px) {
  .mf-header { padding-right: 64px; }
  .mf-title-badge { font-size: 13px; padding: 4px 10px; }
  .mf-scene-frame {
    max-width: 100% !important;
    padding: 5px;
    border-radius: 14px;
  }
  .mf-progress-row { max-width: 100%; }
  .mf-options {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }
  .mf-option-card { padding: 10px 12px; }
  .mf-option-letter { width: 32px; height: 32px; font-size: 16px; }
  .mf-option-text { font-size: 15px; }
  .mf-reveal-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }
  .mf-reveal-opts {
    grid-template-columns: minmax(0, 1fr);
  }
  .mf-player-chip {
    min-width: 124px;
    padding: 4px 9px 4px 5px;
  }
}

@container party-stage (min-width: 1180px) and (min-height: 680px) {
  .mf-header { padding-top: 12px; padding-bottom: 12px; padding-left: 20px; }
  .mf-title-badge { font-size: clamp(18px, 1.35cqw, 22px); padding: 7px 17px; }
  .mf-timer { font-size: clamp(24px, 1.75cqw, 30px); min-width: 80px; padding: 5px 15px; }
  .mf-action-btn { font-size: clamp(15px, 1.15cqw, 18px); padding: 8px 16px; }
  .mf-hint-pill { font-size: clamp(17px, 1.35cqw, 22px); padding: 8px 18px; }
  .mf-scene-frame { max-width: min(88%, 980px); }
  .mf-scene-frame.mf-observe-scene { max-width: min(88%, 980px, calc((100cqh - 280px) * 16 / 9)); }
  .mf-scene-frame.mf-observe-scene.mf-has-solo { max-width: min(88%, 980px, calc((100cqh - 410px) * 16 / 9)); }
  .mf-question-text { font-size: clamp(28px, 2.7cqw, 42px); }
  .mf-option-text { font-size: clamp(20px, 1.85cqw, 28px); }
  .mf-player-chip { min-width: 0; max-width: clamp(144px, 11.5cqw, 220px); flex: 0 1 auto; }
  .mf-player-name { font-size: 15px; }
  .mf-player-score { font-size: 20px; }
}
/* 1180～1599 寬時一格只有 136～184px：名字獨佔第一行，狀態與分數放第二行，數字不會被擠掉 */
@container party-stage (min-width: 1180px) and (max-width: 1599px) and (min-height: 680px) {
  .mf-player-chip { display: grid; grid-template-columns: 28px minmax(0, 1fr) auto; column-gap: 5px; row-gap: 1px; padding: 4px 6px 4px 4px; }
  .mf-player-chip .pa-avatar { width: 28px !important; height: 28px !important; grid-row: 1 / 3; }
  .mf-player-body { display: contents !important; }
  .mf-player-head { grid-column: 2 / 4; }
  .mf-player-name { font-size: 13px; }
  .mf-player-status { grid-column: 2; align-self: center; }
  .mf-player-score { grid-column: 3; grid-row: 2; font-size: 16px; }
}
`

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

function prepareSvgHtml(svg: string): string {
  return svg.replace(
    '<svg ',
    '<svg preserveAspectRatio="xMidYMid meet" style="width:100%;height:100%;display:block;" ',
  )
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
  let styleEl: HTMLStyleElement | null = null
  let root: HTMLElement | null = null
  let lastBroadcastSec = -1
  let finished = false
  let stageRootEl: HTMLElement | null = null
  let roundBadgeEl: HTMLElement | null = null
  let phaseBadgeEl: HTMLElement | null = null
  let btnSkipObserve: HTMLButtonElement | null = null
  let btnRevealNow: HTMLButtonElement | null = null
  let timerEl: HTMLElement | null = null
  let observeWrapEl: HTMLElement | null = null
  let observeSoloEl: HTMLElement | null = null
  let observeHintEl: HTMLElement | null = null
  let observeSceneFrameEl: HTMLElement | null = null
  let observeSceneInnerEl: HTMLElement | null = null
  let observeBarEl: HTMLElement | null = null
  let observeSecEl: HTMLElement | null = null
  let answeringWrapEl: HTMLElement | null = null
  let answeringContentEl: HTMLElement | null = null
  let answeringBarEl: HTMLElement | null = null
  let answeringCountEl: HTMLElement | null = null
  let answeringSpeedEl: HTMLElement | null = null
  let revealWrapEl: HTMLElement | null = null
  let rosterStripEl: HTMLElement | null = null
  let lastObsSceneRound = -1
  let lastAnsweringKey = ''
  let lastRevealKey = ''
  let lastRosterKey = ''

  function buildSkeleton() {
    if (!root) return
    root.innerHTML = `
      <div class="ps-root mf-stage-bg" data-mf-root>
        <header class="ps-header mf-header">
          <div class="ps-header-group">
            <span class="ps-badge mf-title-badge">🧠 限時記憶</span>
            <span class="ps-badge" data-mf-round style="background:rgba(15,23,42,0.56);border:1px solid rgba(255,255,255,0.2);color:#fff;"></span>
            <span class="ps-badge" data-mf-phase-badge style="color:#f8fafc;"></span>
          </div>
          <div class="ps-header-group">
            <button type="button" class="ps-btn mf-action-btn" data-act="skip-observe" style="display:none;background:#38bdf8;color:#0f172a;">立刻作答</button>
            <button type="button" class="ps-btn mf-action-btn" data-act="reveal-now" style="display:none;background:#f59e0b;color:#0f172a;">揭曉答案</button>
            <div class="mf-timer" data-mf-timer></div>
          </div>
        </header>
        <main class="ps-main">
          <div class="ps-center">
            <div data-mf-observe style="display:none;flex-direction:column;align-items:center;gap:10px;width:100%;">
              <div data-mf-obs-solo style="display:contents;"></div>
              <div class="mf-hint-pill" data-mf-obs-hint></div>
              <div class="mf-scene-frame mf-observe-scene" data-mf-obs-frame>
                <div class="mf-scene-inner" data-mf-obs-svg></div>
              </div>
              <div class="mf-progress-row">
                <div class="mf-progress-track">
                  <div data-mf-obs-bar style="height:100%;border-radius:999px;background:linear-gradient(90deg,#38bdf8,#facc15);transition:width 0.25s linear;"></div>
                </div>
                <div data-mf-obs-sec style="font-size:15px;font-weight:900;color:#fde68a;min-width:72px;text-align:right;font-variant-numeric:tabular-nums;flex-shrink:0;"></div>
              </div>
            </div>
            <div data-mf-answering style="display:none;flex-direction:column;align-items:center;gap:10px;width:100%;">
              <div data-mf-ans-body style="display:contents;"></div>
              <div class="mf-progress-row" style="max-width:960px;">
                <div class="mf-progress-track">
                  <div data-mf-ans-bar style="height:100%;border-radius:999px;transition:width 0.25s linear;"></div>
                </div>
                <div data-mf-ans-speed style="font-size:13px;font-weight:900;white-space:nowrap;flex-shrink:0;">越快答對越高分</div>
              </div>
            </div>
            <div data-mf-reveal style="display:none;width:100%;"></div>
          </div>
        </main>
        <footer class="ps-footer">
          <div class="ps-roster-strip" data-mf-roster></div>
        </footer>
      </div>`
    stageRootEl = root.querySelector('[data-mf-root]')
    roundBadgeEl = root.querySelector('[data-mf-round]')
    phaseBadgeEl = root.querySelector('[data-mf-phase-badge]')
    btnSkipObserve = root.querySelector('[data-act="skip-observe"]')
    btnRevealNow = root.querySelector('[data-act="reveal-now"]')
    timerEl = root.querySelector('[data-mf-timer]')
    observeWrapEl = root.querySelector('[data-mf-observe]')
    observeSoloEl = root.querySelector('[data-mf-obs-solo]')
    observeHintEl = root.querySelector('[data-mf-obs-hint]')
    observeSceneFrameEl = root.querySelector('[data-mf-obs-frame]')
    observeSceneInnerEl = root.querySelector('[data-mf-obs-svg]')
    observeBarEl = root.querySelector('[data-mf-obs-bar]')
    observeSecEl = root.querySelector('[data-mf-obs-sec]')
    answeringWrapEl = root.querySelector('[data-mf-answering]')
    answeringContentEl = root.querySelector('[data-mf-ans-body]')
    answeringBarEl = root.querySelector('[data-mf-ans-bar]')
    answeringSpeedEl = root.querySelector('[data-mf-ans-speed]')
    revealWrapEl = root.querySelector('[data-mf-reveal]')
    rosterStripEl = root.querySelector('[data-mf-roster]')
  }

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
    ctx.audio.stopBgm?.()
    ctx.audio.finish()
    ctx.end()
  }

  function getSortedPlayers() {
    return [...ctx.players].sort(
      (a, b) => (engine.stats.get(b.id)?.score ?? 0) - (engine.stats.get(a.id)?.score ?? 0),
    )
  }

  function renderPlayerRow(): string {
    const sorted = getSortedPlayers()
    const isSolo = sorted.length === 1
    const topScore = sorted.length > 0 ? (engine.stats.get(sorted[0].id)?.score ?? 0) : 0
    return sorted
      .map((p) => {
        const st = engine.stats.get(p.id)!
        const answered = engine.answers.has(p.id)
        const isReveal = engine.phase === 'reveal' || engine.phase === 'finished'
        const isLeader = isSolo || (topScore > 0 && st.score === topScore)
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
            ? 'rgba(16,185,129,0.32)'
            : 'rgba(225,29,72,0.2)'
          : answered && engine.phase === 'answering'
            ? 'rgba(56,189,248,0.28)'
            : 'rgba(15,23,42,0.52)'
        const border = isLeader && topScore > 0
          ? '1.5px solid #fbbf24'
          : isReveal
            ? st.lastCorrect
              ? '1.5px solid #34d399'
              : '1.5px solid rgba(251,113,133,0.45)'
            : answered && engine.phase === 'answering'
              ? '1.5px solid #38bdf8'
              : '1.5px solid rgba(255,255,255,0.16)'
        const avatarHtml = renderAvatarHtml(p, {
          size: 38,
          view: 'head',
          ringColor: isLeader ? '#fbbf24' : p.hex,
          glow: isLeader,
          badge: isLeader && topScore > 0 ? '👑' : undefined,
        })
        return `
          <div class="mf-player-chip" style="background:${chipBg};border:${border};">
            ${avatarHtml}
            <div class="mf-player-body" style="min-width:0;flex:1;">
              <div class="mf-player-head" style="display:flex;align-items:center;gap:4px;min-width:0;"><span class="mf-player-name" style="min-width:0;">${escapePartyHtml(p.name)}</span>${st.streak >= 2 ? `<span style="flex:none;font-size:11px;font-weight:900;">🔥${st.streak}</span>` : ''}</div>
              <div class="mf-player-status">${statusText}</div>
            </div>
            <div class="mf-player-score">${st.score}</div>
          </div>`
      })
      .join('')
  }

  function renderMainContent(): string {
    const scene = engine.currentScene
    const q = engine.currentQuestion
    const secCeil = Math.ceil(engine.remainingSec)
    const sorted = getSortedPlayers()
    const isSolo = sorted.length === 1
    const leader = sorted[0] ?? null
    const leaderStat = leader ? engine.stats.get(leader.id) : null

    if (engine.phase === 'observing') {
      const pct = Math.max(0, Math.min(100, (engine.remainingSec / Math.max(1, engine.opts.observeSeconds)) * 100))
      const soloCard = isSolo && leader && leaderStat
        ? `<div class="mf-solo-strip">${renderSpotlightCardHtml(leader, {
            label: '記憶主角',
            subtitle: `專注記住「${scene.title}」的細節！`,
            badge: `${leaderStat.score} 分`,
            view: 'head',
            layout: 'row',
            size: 'sm',
            accentColor: '#38bdf8',
            glow: true,
          })}</div>`
        : ''
      return `
        ${soloCard}
        <div class="mf-hint-pill">
          <span>👀</span>
          <span>快記住「${escapePartyHtml(scene.title)}」的顏色、數量、位置與時間！</span>
        </div>
        <div class="mf-scene-frame mf-observe-scene${isSolo ? ' mf-has-solo' : ''}">
          <div class="mf-scene-inner">
            ${prepareSvgHtml(scene.svg)}
          </div>
        </div>
        <div class="mf-progress-row">
          <div class="mf-progress-track">
            <div style="height:100%;width:${pct.toFixed(1)}%;border-radius:999px;background:linear-gradient(90deg,#38bdf8,#facc15);transition:width 0.25s linear;"></div>
          </div>
          <div style="font-size:15px;font-weight:900;color:#fde68a;min-width:72px;text-align:right;font-variant-numeric:tabular-nums;flex-shrink:0;">倒數 ${secCeil}s</div>
        </div>`
    }

    if (engine.phase === 'answering') {
      const pct = Math.max(0, Math.min(100, (engine.remainingSec / Math.max(1, engine.opts.answerSeconds)) * 100))
      const soloCard = isSolo && leader && leaderStat
        ? `<div class="mf-solo-strip">${renderSpotlightCardHtml(leader, {
            label: '搶答中',
            subtitle: leaderStat.streak >= 2 ? `連勝 🔥${leaderStat.streak} 題，趁勝追擊！` : '快在手機選出正確答案',
            badge: `${leaderStat.score} 分`,
            view: 'head',
            layout: 'row',
            size: 'sm',
            accentColor: '#f59e0b',
            glow: true,
          })}</div>`
        : ''
      const optionCards = q.options
        .map((opt, idx) => {
          const pal = OPT_PALETTE[idx] ?? OPT_PALETTE[0]
          return `
            <div class="mf-option-card" style="background:${pal.soft};border:2.5px solid ${pal.border};">
              <span class="mf-option-letter" style="background:${pal.solid};">${LABELS[idx]}</span>
              <span class="mf-option-text">${escapePartyHtml(opt)}</span>
            </div>`
        })
        .join('')

      return `
        ${soloCard}
        <div class="mf-hint-pill" style="border-color:rgba(148,163,184,0.45);color:#bae6fd;">
          <span>🙈 場景已隱藏</span>
          <span>・</span>
          <span>${escapePartyHtml(scene.title)} 第 ${engine.questionIndex + 1}/${engine.currentRound.questions.length} 題</span>
          <span>・</span>
          <span>已作答 ${engine.answeredCount}/${engine.onlineCount}</span>
        </div>
        <div class="mf-question-box">
          <div class="mf-question-text">${escapePartyHtml(q.prompt)}</div>
        </div>
        <div class="mf-options">
          ${optionCards}
        </div>
        <div class="mf-progress-row" style="max-width:960px;">
          <div class="mf-progress-track">
            <div style="height:100%;width:${pct.toFixed(1)}%;border-radius:999px;background:${secCeil <= 4 ? 'linear-gradient(90deg,#f43f5e,#fb923c)' : 'linear-gradient(90deg,#34d399,#38bdf8)'};transition:width 0.25s linear;"></div>
          </div>
          <div style="font-size:13px;font-weight:900;color:${secCeil <= 4 ? '#fda4af' : '#bae6fd'};white-space:nowrap;flex-shrink:0;">越快答對越高分</div>
        </div>`
    }

    // reveal / finished
    const markedSvg = prepareSvgHtml(decorateSvgWithHighlight(scene.svg, q.highlight))
    const optionSummary = q.options
      .map((opt, idx) => {
        const isCorrect = idx === q.correctIndex
        return `
          <div class="mf-reveal-opt" style="background:${isCorrect ? 'rgba(16,185,129,0.82)' : 'rgba(15,23,42,0.52)'};border:${isCorrect ? '2px solid #fde047' : '1px solid rgba(255,255,255,0.16)'};opacity:${isCorrect ? '1' : '0.68'};">
            <span style="width:24px;height:24px;border-radius:7px;background:${isCorrect ? '#fde047' : 'rgba(255,255,255,0.18)'};color:${isCorrect ? '#0f172a' : '#fff'};display:grid;place-items:center;font-size:12px;font-weight:900;flex-shrink:0;">${LABELS[idx]}</span>
            <span style="font-size:13px;font-weight:900;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapePartyHtml(opt)}</span>
            ${isCorrect ? '<span style="font-size:12px;font-weight:900;color:#fef08a;flex-shrink:0;">✓</span>' : ''}
          </div>`
      })
      .join('')

    const spotlightHtml = leader && leaderStat
      ? renderSpotlightCardHtml(leader, {
          label: isSolo
            ? leaderStat.lastCorrect
              ? '答對了！'
              : '主角登場'
            : leaderStat.score > 0
              ? '目前領先'
              : '本題揭曉',
          subtitle: leaderStat.lastCorrect
            ? `本題 +${leaderStat.lastEarned} 分${leaderStat.streak >= 2 ? `・🔥${leaderStat.streak} 連勝` : ''}`
            : leaderStat.lastChoice === null
              ? '本題未作答'
              : '下次一定記更牢！',
          badge: `${leaderStat.score} 分`,
          view: 'full',
          layout: 'hero',
          size: 'sm',
          accentColor: leaderStat.lastCorrect ? '#34d399' : '#fbbf24',
          glow: true,
        })
      : ''

    return `
      <div class="mf-reveal-grid">
        <div class="mf-scene-frame">
          <div class="mf-scene-inner">
            ${markedSvg}
          </div>
        </div>
        <div class="mf-reveal-side">
          ${spotlightHtml}
          <div class="ps-card" style="padding:10px 12px;border-color:rgba(250,204,21,0.5);">
            <div style="font-size:12px;font-weight:900;color:#fde047;">★ 正解揭曉 ・ ${escapePartyHtml(scene.title)}</div>
            <div style="margin-top:3px;font-size:15px;font-weight:900;line-height:1.25;word-break:break-word;">${escapePartyHtml(q.prompt)}</div>
            <div style="margin-top:4px;font-size:12px;font-weight:700;color:#bbf7d0;line-height:1.35;">${escapePartyHtml(q.explanation)}</div>
          </div>
          <div class="mf-reveal-opts">
            ${optionSummary}
          </div>
        </div>
      </div>`
  }

  function render() {
    if (!root) return
    const scene = engine.currentScene
    const q = engine.currentQuestion
    const secCeil = Math.ceil(engine.remainingSec)
    const sorted = getSortedPlayers()
    const isSolo = sorted.length === 1
    const leader = sorted[0] ?? null
    const leaderStat = leader ? engine.stats.get(leader.id) : null
    const badgeColor = engine.phase === 'observing' ? '#38bdf8' : engine.phase === 'answering' ? '#f59e0b' : '#10b981'

    if (stageRootEl) {
      stageRootEl.dataset.mfPhase = engine.phase
      stageRootEl.dataset.mfRound = String(engine.roundIndex + 1)
      stageRootEl.dataset.mfQuestion = String(engine.questionIndex + 1)
    }
    if (roundBadgeEl) roundBadgeEl.textContent = `場景 ${engine.roundIndex + 1}/${engine.plan.length}`
    if (phaseBadgeEl) {
      phaseBadgeEl.style.background = `${badgeColor}33`
      phaseBadgeEl.style.border = `1.5px solid ${badgeColor}`
      phaseBadgeEl.textContent = phaseBadgeText(engine.phase)
    }
    if (btnSkipObserve) btnSkipObserve.style.display = ctx.practice && engine.phase === 'observing' ? '' : 'none'
    if (btnRevealNow) btnRevealNow.style.display = ctx.practice && engine.phase === 'answering' ? '' : 'none'
    if (timerEl) {
      timerEl.style.background = secCeil <= 4 && engine.phase !== 'reveal' ? 'rgba(225,29,72,0.9)' : 'rgba(15,23,42,0.62)'
      timerEl.textContent = engine.phase === 'reveal' ? '揭曉' : `${secCeil}s`
    }

    if (observeWrapEl) observeWrapEl.style.display = engine.phase === 'observing' ? 'flex' : 'none'
    if (answeringWrapEl) answeringWrapEl.style.display = engine.phase === 'answering' ? 'flex' : 'none'
    if (revealWrapEl) revealWrapEl.style.display = engine.phase === 'reveal' || engine.phase === 'finished' ? 'block' : 'none'

    if (engine.phase === 'observing') {
      const pct = Math.max(0, Math.min(100, (engine.remainingSec / Math.max(1, engine.opts.observeSeconds)) * 100))
      if (observeSceneFrameEl) observeSceneFrameEl.className = `mf-scene-frame mf-observe-scene${isSolo ? ' mf-has-solo' : ''}`
      if (observeSceneInnerEl && lastObsSceneRound !== engine.roundIndex) {
        lastObsSceneRound = engine.roundIndex
        observeSceneInnerEl.innerHTML = prepareSvgHtml(scene.svg)
        if (observeHintEl) {
          observeHintEl.innerHTML = `<span>👀</span><span>快記住「${escapePartyHtml(scene.title)}」的顏色、數量、位置與時間！</span>`
        }
        if (observeSoloEl) {
          observeSoloEl.innerHTML = isSolo && leader && leaderStat
            ? `<div class="mf-solo-strip">${renderSpotlightCardHtml(leader, { label: '記憶主角', subtitle: `專注記住「${scene.title}」的細節！`, badge: `${leaderStat.score} 分`, view: 'head', layout: 'row', size: 'sm', accentColor: '#38bdf8', glow: true })}</div>`
            : ''
        }
      }
      if (observeBarEl) observeBarEl.style.width = `${pct.toFixed(1)}%`
      if (observeSecEl) observeSecEl.textContent = `倒數 ${secCeil}s`
    } else if (engine.phase === 'answering') {
      const pct = Math.max(0, Math.min(100, (engine.remainingSec / Math.max(1, engine.opts.answerSeconds)) * 100))
      const aKey = `${engine.roundIndex}|${engine.questionIndex}|${leaderStat?.score ?? 0}|${leaderStat?.streak ?? 0}`
      if (answeringContentEl && aKey !== lastAnsweringKey) {
        lastAnsweringKey = aKey
        const soloCard = isSolo && leader && leaderStat
          ? `<div class="mf-solo-strip">${renderSpotlightCardHtml(leader, { label: '搶答中', subtitle: leaderStat.streak >= 2 ? `連勝 🔥${leaderStat.streak} 題，趁勝追擊！` : '快在手機選出正確答案', badge: `${leaderStat.score} 分`, view: 'head', layout: 'row', size: 'sm', accentColor: '#f59e0b', glow: true })}</div>`
          : ''
        const optionCards = q.options.map((opt, idx) => {
          const pal = OPT_PALETTE[idx] ?? OPT_PALETTE[0]
          return `<div class="mf-option-card" style="background:${pal.soft};border:2.5px solid ${pal.border};"><span class="mf-option-letter" style="background:${pal.solid};">${LABELS[idx]}</span><span class="mf-option-text">${escapePartyHtml(opt)}</span></div>`
        }).join('')
        answeringContentEl.innerHTML = `${soloCard}<div class="mf-hint-pill" style="border-color:rgba(148,163,184,0.45);color:#bae6fd;"><span>🙈 場景已隱藏</span><span>・</span><span>${escapePartyHtml(scene.title)} 第 ${engine.questionIndex + 1}/${engine.currentRound.questions.length} 題</span><span>・</span><span data-mf-ans-count></span></div><div class="mf-question-box"><div class="mf-question-text">${escapePartyHtml(q.prompt)}</div></div><div class="mf-options">${optionCards}</div>`
        answeringCountEl = answeringContentEl.querySelector('[data-mf-ans-count]')
      }
      if (answeringCountEl) answeringCountEl.textContent = `已作答 ${engine.answeredCount}/${engine.onlineCount}`
      if (answeringBarEl) {
        answeringBarEl.style.width = `${pct.toFixed(1)}%`
        answeringBarEl.style.background = secCeil <= 4 ? 'linear-gradient(90deg,#f43f5e,#fb923c)' : 'linear-gradient(90deg,#34d399,#38bdf8)'
      }
      if (answeringSpeedEl) answeringSpeedEl.style.color = secCeil <= 4 ? '#fda4af' : '#bae6fd'
    } else if (revealWrapEl) {
      const rKey = `${engine.phase}|${engine.roundIndex}|${engine.questionIndex}|${leader?.id ?? ''}|${leaderStat?.score ?? 0}`
      if (rKey !== lastRevealKey) {
        lastRevealKey = rKey
        revealWrapEl.innerHTML = renderMainContent()
      }
    }

    if (rosterStripEl) {
      const rosterKey = `${engine.phase}|${sorted.map((p) => { const st = engine.stats.get(p.id)!; return `${p.id}:${st.score}:${engine.answers.has(p.id)}:${st.lastCorrect}:${st.lastEarned}:${st.streak}` }).join('|')}`
      if (rosterKey !== lastRosterKey) {
        lastRosterKey = rosterKey
        rosterStripEl.innerHTML = renderPlayerRow()
      }
    }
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
      ensurePartyStageStyles()
      backdrop = mountPartyBackdrop(ctx, {
        bgA: [0.06, 0.09, 0.24],
        bgB: [0.16, 0.08, 0.34],
        accent: [0.18, 0.72, 0.96],
      })
      backdrop.canvas.style.zIndex = '0'
      styleEl = document.createElement('style')
      styleEl.textContent = MEMORY_FLASH_CSS
      ctx.stage.appendChild(styleEl)
      root = document.createElement('div')
      root.style.cssText = 'position:absolute;inset:0;z-index:2;'
      buildSkeleton()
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
      ctx.audio.startBgm?.(112, { mood: 'chill', volume: 0.44 })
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
    pause() { ctx.audio.pauseBgm?.() },
    resume() { ctx.audio.resumeBgm?.() },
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
      ctx.audio.stopBgm?.()
      root?.remove()
      root = null
      stageRootEl = null
      roundBadgeEl = null
      phaseBadgeEl = null
      btnSkipObserve = null
      btnRevealNow = null
      timerEl = null
      observeWrapEl = null
      observeSoloEl = null
      observeHintEl = null
      observeSceneFrameEl = null
      observeSceneInnerEl = null
      observeBarEl = null
      observeSecEl = null
      answeringWrapEl = null
      answeringContentEl = null
      answeringBarEl = null
      answeringCountEl = null
      answeringSpeedEl = null
      revealWrapEl = null
      rosterStripEl = null
      styleEl?.remove()
      styleEl = null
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
