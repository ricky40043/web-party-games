import { championLabel } from '@/sdk/ranks'
import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import { ensurePartyStageStyles } from '@/sdk/party-stage'
import {
  escapePartyHtml,
  renderAvatarHtml,
  renderSpotlightCardHtml,
  type PartyAvatarPlayer,
} from '@/sdk/party-avatar'
import {
  BopomofoEngine,
  modeLabel,
  POINTS_CORRECT,
  type BopomofoPublicSnapshot,
  type BopomofoStanding,
} from './logic'

const TILE_PALETTES = [
  { bg: 'linear-gradient(155deg, rgba(6,182,212,0.42), rgba(37,99,235,0.48))', border: '#67e8f9', glow: 'rgba(34,211,238,0.42)', color: '#ecfeff' },
  { bg: 'linear-gradient(155deg, rgba(245,158,11,0.42), rgba(234,88,12,0.48))', border: '#fcd34d', glow: 'rgba(251,191,36,0.42)', color: '#fffbeb' },
  { bg: 'linear-gradient(155deg, rgba(236,72,153,0.42), rgba(168,85,247,0.48))', border: '#f9a8d4', glow: 'rgba(244,114,182,0.42)', color: '#fdf2f8' },
  { bg: 'linear-gradient(155deg, rgba(16,185,129,0.42), rgba(5,150,105,0.48))', border: '#6ee7b7', glow: 'rgba(52,211,153,0.42)', color: '#ecfdf5' },
  { bg: 'linear-gradient(155deg, rgba(139,92,246,0.44), rgba(99,102,241,0.48))', border: '#c4b5fd', glow: 'rgba(167,139,250,0.42)', color: '#f5f3ff' },
]

const STYLE_ID = 'bp-stage-styles'

function ensureStyles() {
  ensurePartyStageStyles()
  if (typeof document === 'undefined' || !document.head) return
  if (document.getElementById(STYLE_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = `
    .bp-root {
      background: radial-gradient(circle at 30% 28%, rgba(34,211,238,0.14) 0%, rgba(15,23,42,0.46) 56%, rgba(8,10,24,0.62) 100%);
    }
    .bp-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.56fr) minmax(240px, 0.88fr);
      gap: 12px;
      width: 100%;
      align-items: stretch;
    }
    .bp-grid.bp-grid-solo {
      grid-template-columns: minmax(0, 1fr);
      max-width: 760px;
      margin: 0 auto;
    }
    .bp-stage-card {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 10px;
      min-width: 0;
      width: 100%;
    }
    .bp-timer-row {
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      flex: 0 0 auto;
    }
    .bp-timer-badge {
      display: inline-flex;
      align-items: baseline;
      justify-content: center;
      gap: 2px;
      min-width: 74px;
      padding: 4px 12px;
      border-radius: 999px;
      background: rgba(15,23,42,0.74);
      border: 2px solid rgba(103,232,249,0.52);
      flex: 0 0 auto;
      white-space: nowrap;
    }
    .bp-timer-num {
      font-family: ui-monospace, monospace;
      font-size: 22px;
      font-weight: 900;
      color: #fef08a;
      line-height: 1;
    }
    .bp-timer-track {
      flex: 1 1 auto;
      min-width: 60px;
      height: 12px;
      border-radius: 999px;
      background: rgba(255,255,255,0.14);
      overflow: hidden;
      box-shadow: inset 0 2px 6px rgba(0,0,0,0.45);
    }
    .bp-timer-bar {
      height: 100%;
      width: 100%;
      border-radius: 999px;
      transition: width 0.14s linear;
      background: linear-gradient(90deg, #22d3ee, #34d399, #facc15);
    }
    .bp-timer-label {
      font-size: 12px;
      font-weight: 800;
      color: rgba(226,232,240,0.82);
      flex: 0 0 auto;
      white-space: nowrap;
    }
    .bp-tiles-wrap {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      align-items: center;
      gap: 10px;
      width: 100%;
      padding: 6px 0;
      flex: 0 0 auto;
    }
    .bp-tile {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      flex: 0 0 auto;
      border-radius: 22px;
      border-width: 3px;
      border-style: solid;
      font-weight: 900;
      line-height: 1;
      text-shadow: 0 4px 14px rgba(0,0,0,0.45);
      padding-top: 8px;
    }
    .bp-tile-idx {
      position: absolute;
      top: 5px;
      left: 8px;
      font-size: 11px;
      font-weight: 900;
      color: rgba(255,255,255,0.74);
      text-shadow: none;
      line-height: 1;
    }
    /* 橫向／桌面預設響應式字卡尺寸 */
    .bp-tiles-2 .bp-tile {
      width: clamp(86px, 14vw, 152px);
      height: clamp(96px, 15.5vw, 166px);
      font-size: clamp(48px, 8.2vw, 94px);
    }
    .bp-tiles-3 .bp-tile {
      width: clamp(72px, 11.5vw, 132px);
      height: clamp(82px, 13vw, 146px);
      font-size: clamp(40px, 6.6vw, 80px);
    }
    .bp-tiles-4 .bp-tile {
      width: clamp(68px, 9.6vw, 114px);
      height: clamp(78px, 11vw, 126px);
      font-size: clamp(36px, 5.4vw, 68px);
    }
    .bp-tiles-5 .bp-tile {
      width: clamp(64px, 8.2vw, 98px);
      height: clamp(74px, 9.6vw, 112px);
      font-size: clamp(32px, 4.6vw, 58px);
    }
    .bp-prompt-text {
      width: 100%;
      text-align: center;
      font-size: 13px;
      font-weight: 900;
      letter-spacing: 0.14em;
      color: #a5f3fc;
      line-height: 1.4;
      flex: 0 0 auto;
    }
    .bp-last-banner {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 4px 10px;
      width: 100%;
      padding: 6px 12px;
      border-radius: 12px;
      background: rgba(15,23,42,0.62);
      border: 1px solid rgba(250,204,21,0.34);
      font-size: 12px;
      font-weight: 800;
      color: #fef08a;
      text-align: center;
      word-break: break-word;
    }
    .bp-side-card {
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-width: 0;
      min-height: 0;
    }
    .bp-standing-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
      overflow-y: auto;
      max-height: 290px;
    }
    .bp-player-card {
      transition: transform 0.14s ease, border-color 0.14s ease, box-shadow 0.14s ease;
    }
    .bp-player-card:hover {
      transform: translateY(-1px);
      border-color: rgba(103,232,249,0.78) !important;
      box-shadow: 0 6px 18px rgba(34,211,238,0.25);
    }
    .bp-player-card:active {
      transform: scale(0.98);
    }
    .bp-footer-inner {
      display: flex;
      flex-direction: column;
      gap: 6px;
      width: 100%;
    }
    .bp-action-btn {
      cursor: pointer;
      min-width: 104px;
      min-height: 40px;
      flex: 1 1 auto;
      border-radius: 12px;
      padding: 8px 14px;
      font-size: 14px;
      font-weight: 900;
      white-space: nowrap;
      line-height: 1.25;
      transition: transform 0.12s ease, filter 0.12s ease;
    }
    .bp-action-btn:hover:not(:disabled) {
      filter: brightness(1.08);
    }
    .bp-action-btn:active:not(:disabled) {
      transform: scale(0.97);
    }
    .bp-action-btn:disabled {
      cursor: not-allowed;
      opacity: 0.45;
    }
    .bp-roster-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 9px 3px 4px;
      border-radius: 999px;
      border: 1px solid rgba(255,255,255,0.14);
      background: rgba(15,23,42,0.62);
      font-size: 12px;
      font-weight: 800;
      color: #f8fafc;
      white-space: nowrap;
    }
    .bp-notice {
      position: absolute;
      top: 52px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 25;
      max-width: calc(100% - 28px);
      padding: 8px 16px;
      border-radius: 999px;
      background: rgba(234,88,12,0.95);
      border: 2px solid #fde68a;
      font-size: 13px;
      font-weight: 900;
      color: #fff;
      box-shadow: 0 8px 24px rgba(0,0,0,0.42);
      pointer-events: none;
      text-align: center;
    }
    .bp-spotlight-wrap {
      width: 100%;
      flex: 0 0 auto;
    }
    .bp-judge-row { display: flex; gap: 12px; width: 100%; }
    .bp-judge-row .bp-action-btn { flex: 1 1 0; min-height: 58px; font-size: 20px; }
    .bp-spotlight-wrap > .pa-spotlight {
      width: 100%;
    }
    @container party-stage (min-width: 720px) {
      .bp-root .ps-header { padding-right: var(--ps-safe-top); }
    }
    @container party-stage (max-height: 580px) {
      .bp-tiles-2 .bp-tile {
        width: clamp(86px, 21cqh, 128px);
        height: clamp(92px, 23cqh, 136px);
        font-size: clamp(46px, 12cqh, 76px);
      }
      .bp-tiles-3 .bp-tile {
        width: clamp(72px, 18cqh, 112px);
        height: clamp(78px, 20cqh, 122px);
        font-size: clamp(38px, 10cqh, 66px);
      }
      .bp-tiles-4 .bp-tile,
      .bp-tiles-5 .bp-tile {
        width: clamp(64px, 16cqh, 96px);
        height: clamp(72px, 18cqh, 106px);
        font-size: clamp(32px, 9cqh, 54px);
      }
      .bp-standing-list { max-height: 220px; }
    }
    @container party-stage (max-width: 560px) {
      .bp-grid {
        grid-template-columns: minmax(0, 1fr);
        gap: 8px;
      }
      .bp-timer-row {
        gap: 8px;
      }
      .bp-timer-badge {
        min-width: 66px;
        padding: 3px 10px;
      }
      .bp-timer-num {
        font-size: 20px;
      }
      .bp-tiles-wrap {
        gap: 10px;
      }
      .bp-tiles-2 .bp-tile {
        width: 86px;
        height: 98px;
        font-size: 48px;
        border-radius: 18px;
      }
      .bp-tiles-3 .bp-tile {
        width: 72px;
        height: 84px;
        font-size: 40px;
        border-radius: 16px;
      }
      .bp-tiles-4 .bp-tile {
        width: 68px;
        height: 78px;
        font-size: 36px;
        border-radius: 15px;
      }
      .bp-tiles-5 .bp-tile {
        width: 64px;
        height: 74px;
        font-size: 32px;
        border-radius: 14px;
      }
      .bp-action-btn {
        min-width: 104px;
        min-height: 40px;
        flex: 1 1 auto;
        font-size: 13px;
        padding: 8px 10px;
      }
      .bp-standing-list {
        max-height: 200px;
      }
    }
    @keyframes bp-tile-in {
      0% { transform: translateY(10px) scale(0.84); opacity: 0; }
      100% { transform: translateY(0) scale(1); opacity: 1; }
    }
    @keyframes bp-float {
      0%, 100% { transform: translateY(0px); }
      50% { transform: translateY(-3px); }
    }
    @keyframes bp-pulse-danger {
      0%, 100% { transform: scale(1); filter: drop-shadow(0 0 6px rgba(244,63,94,0.65)); }
      50% { transform: scale(1.06); filter: drop-shadow(0 0 14px rgba(244,63,94,0.95)); }
    }
    @keyframes bp-buzz-glow {
      0%, 100% { box-shadow: 0 0 16px rgba(250,204,21,0.36), inset 0 0 14px rgba(250,204,21,0.14); }
      50% { box-shadow: 0 0 28px rgba(250,204,21,0.68), inset 0 0 20px rgba(250,204,21,0.24); }
    }
    @keyframes bp-toast-pop {
      0% { transform: scale(0.94) translateY(6px); opacity: 0; }
      100% { transform: scale(1) translateY(0); opacity: 1; }
    }
    @keyframes bp-word-pop {
      0% { transform: scale(0.82); opacity: 0; }
      100% { transform: scale(1); opacity: 1; }
    }
  `
  document.head.appendChild(style)
}

function renderTiles(symbols: string[], animateKey: number, isReveal: boolean): string {
  return symbols.map((sym, idx) => {
    const pal = TILE_PALETTES[idx % TILE_PALETTES.length]
    const delay = idx * 60
    const floatDelay = idx * 0.2
    const dim = isReveal ? 'opacity:0.9;' : ''
    return `
      <div
        class="bp-tile"
        data-bp-tile="${animateKey}-${idx}"
        style="
          background:${pal.bg};
          border-color:${pal.border};
          box-shadow:0 10px 26px rgba(0,0,0,0.38), 0 0 20px ${pal.glow}, inset 0 2px 0 rgba(255,255,255,0.32);
          color:${pal.color};
          animation:bp-tile-in 0.3s cubic-bezier(0.2,1.2,0.35,1) ${delay}ms both, bp-float 3.2s ease-in-out ${floatDelay}s infinite;
          ${dim}
        "
      >
        <span class="bp-tile-idx">${idx + 1}</span>
        <span>${escapePartyHtml(sym)}</span>
      </div>`
  }).join('')
}

function create(ctx: GameContext): MiniGame {
  const engine = new BopomofoEngine(
    ctx.players,
    {
      inputMode: ctx.options?.inputMode ?? 0,
      letterCount: ctx.options?.letterCount ?? 2,
      roundSeconds: ctx.options?.roundSeconds ?? 15,
      rounds: ctx.options?.rounds ?? 8,
    },
    ctx.random,
  )

  let backdrop: ReturnType<typeof mountPartyBackdrop> | null = null
  let root: HTMLElement | null = null
  let noticeEl: HTMLElement | null = null
  let headerEl: HTMLElement | null = null
  let centerEl: HTMLElement | null = null
  let footerEl: HTMLElement | null = null
  let finished = false
  let lastRenderVersion = -1
  let lastRenderedSec = -1
  let noticeMsg = ''
  let noticeClearSeq = 0
  let roundAnimKey = 1
  let lastRoundNumber = engine.round

  function avatarPlayer(id: string | undefined, fallback: { name: string; emoji?: string; hex?: string }): PartyAvatarPlayer {
    const matched = id ? ctx.players.find((p) => p.id === id) : undefined
    if (matched) return matched
    return {
      id,
      name: fallback.name,
      emoji: fallback.emoji,
      hex: fallback.hex,
    }
  }

  function renderPlayerCard(row: BopomofoStanding, selectable: boolean): string {
    const rankBadge = row.rank === 1 ? '🥇' : row.rank === 2 ? '🥈' : row.rank === 3 ? '🥉' : `${row.rank}`
    const isTopBuzz = row.isBuzzer
    const borderColor = isTopBuzz
      ? '#facc15'
      : row.buzzOrder !== null
        ? '#38bdf8'
        : row.rank === 1 && row.score > 0
          ? 'rgba(250,204,21,0.58)'
          : 'rgba(255,255,255,0.16)'
    const bg = isTopBuzz
      ? 'linear-gradient(135deg, rgba(250,204,21,0.28), rgba(249,115,22,0.22))'
      : row.buzzOrder !== null
        ? 'rgba(14,165,233,0.2)'
        : 'rgba(15,23,42,0.52)'
    const anim = isTopBuzz ? 'animation:bp-buzz-glow 1.1s ease-in-out infinite;' : ''
    const cursor = selectable ? 'cursor:pointer;' : ''
    const buzzTag = row.buzzOrder === 1
      ? '<span style="padding:1px 6px;border-radius:999px;background:#facc15;color:#0f172a;font-size:10px;font-weight:900;flex:none;">✋ #1</span>'
      : row.buzzOrder !== null
        ? `<span style="padding:1px 6px;border-radius:999px;background:#0ea5e9;color:#fff;font-size:10px;font-weight:900;flex:none;">#${row.buzzOrder}</span>`
        : ''
    const pObj = avatarPlayer(row.id, { name: row.name, emoji: row.emoji, hex: row.hex })

    return `
      <div
        class="${selectable ? 'bp-player-card' : ''}"
        data-award-id="${selectable ? escapePartyHtml(row.id) : ''}"
        data-player-card="${escapePartyHtml(row.id)}"
        title="${selectable ? `點選直接判給 ${escapePartyHtml(row.name)} +${POINTS_CORRECT} 分` : ''}"
        style="
          display:flex;
          align-items:center;
          gap:8px;
          padding:6px 10px;
          border-radius:14px;
          border:${isTopBuzz ? '2px' : '1px'} solid ${borderColor};
          background:${bg};
          ${anim}
          ${cursor}
          ${row.online ? '' : 'opacity:0.55;'}
        "
      >
        <span style="width:20px;text-align:center;font-size:13px;font-weight:900;color:#fde68a;flex:none;">${rankBadge}</span>
        ${renderAvatarHtml(pObj, { size: 36, glow: isTopBuzz, grayscale: !row.online })}
        <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:1px;">
          <div style="display:flex;align-items:center;gap:5px;min-width:0;">
            <span style="font-size:14px;font-weight:900;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapePartyHtml(row.name)}</span>
            ${buzzTag}
            ${!row.online ? '<span style="font-size:10px;font-weight:800;padding:1px 5px;border-radius:999px;background:rgba(148,163,184,0.3);color:#e2e8f0;flex:none;">離線</span>' : ''}
          </div>
          <div style="font-size:11px;font-weight:700;color:rgba(226,232,240,0.74);">
            答對 ${row.correctCount} 題${selectable ? '・點卡片 +100' : ''}
          </div>
        </div>
        <span style="font-family:ui-monospace,monospace;font-size:18px;font-weight:900;color:#fef08a;line-height:1;flex:none;">${row.score}</span>
      </div>`
  }

  function syncPlayers() {
    for (const p of ctx.players) {
      ctx.sendToPlayers({ bopomofoView: engine.playerView(p.id) }, [p.id])
    }
  }

  function flashNotice(msg: string, sec = 2.0) {
    noticeMsg = msg
    const seq = ++noticeClearSeq
    ctx.after(sec, () => {
      if (seq === noticeClearSeq && !finished) {
        noticeMsg = ''
        lastRenderVersion = -1
        render(true)
      }
    })
  }

  function updateCountdownDom() {
    if (!root) return
    const isPlaying = engine.phase === 'playing'
    const remaining = isPlaying ? engine.remainingSec : engine.revealRemainingSec
    const total = isPlaying ? engine.roundSeconds : 2.4
    const pct = total > 0 ? Math.max(0, Math.min(100, (remaining / total) * 100)) : 0
    const secCeil = Math.ceil(remaining)
    const danger = isPlaying && secCeil <= 4

    const numEl = root.querySelector('[data-bp-timer-num]') as HTMLElement | null
    if (numEl) {
      numEl.textContent = `${secCeil}`
      numEl.style.color = danger ? '#fda4af' : '#fef08a'
    }
    const barEl = root.querySelector('[data-bp-timer-bar]') as HTMLElement | null
    if (barEl) {
      barEl.style.width = `${pct.toFixed(1)}%`
      barEl.style.background = danger
        ? 'linear-gradient(90deg, #f43f5e, #fb923c)'
        : 'linear-gradient(90deg, #22d3ee, #34d399, #facc15)'
    }
    const badgeEl = root.querySelector('[data-bp-timer-badge]') as HTMLElement | null
    if (badgeEl) {
      badgeEl.style.animation = danger ? 'bp-pulse-danger 0.58s ease-in-out infinite' : 'none'
      badgeEl.style.borderColor = danger ? 'rgba(251,113,133,0.9)' : 'rgba(103,232,249,0.52)'
    }
  }

  function renderSpotlightSection(snap: BopomofoPublicSnapshot): string {
    if (snap.phase === 'reveal' && snap.currentReveal) {
      const rev = snap.currentReveal
      if (rev.winnerId) {
        const winner = avatarPlayer(rev.winnerId, {
          name: rev.winnerName,
          emoji: rev.winnerEmoji,
        })
        return `
          <div class="bp-spotlight-wrap" style="animation:bp-toast-pop 0.24s ease-out;">
            ${renderSpotlightCardHtml(winner, {
              label: `🎉 答對 +${rev.points} 分`,
              subtitle: `${rev.winningWord ? `「${rev.winningWord}」｜` : ''}參考：${rev.hint || '自由發揮'}`,
              badge: `+${rev.points}`,
              view: 'full',
              layout: 'row',
              size: 'sm',
              accentColor: '#34d399',
              glow: true,
            })}
          </div>`
      }
      return `
        <div style="width:100%;padding:10px 14px;border-radius:14px;background:rgba(127,29,29,0.68);border:1.5px solid #fb7185;text-align:center;animation:bp-toast-pop 0.24s ease-out;">
          <div style="font-size:15px;font-weight:900;color:#fecdd3;">⏰ 時間到！本題無人得分${rev.expiredCount ? `（${rev.expiredCount} 個答案來不及確認，不計分）` : ''}</div>
          <div style="margin-top:3px;font-size:12px;font-weight:800;color:#fef08a;">💡 參考詞彙：${escapePartyHtml(rev.hint || '自由發揮')}</div>
        </div>`
    }

    if (snap.phase === 'finished') {
      const champRow = snap.standings[0]
      const champ = avatarPlayer(champRow?.id, {
        name: champRow?.name ?? '遊戲結束',
        emoji: champRow?.emoji ?? '🏆',
        hex: champRow?.hex ?? '#facc15',
      })
      return `
        <div class="bp-spotlight-wrap">
          ${renderSpotlightCardHtml(champ, {
            label: championLabel(snap.standings, '🏁 注音挑戰冠軍'),
            subtitle: champRow ? `答對 ${champRow.correctCount} 題｜總分 ${champRow.score} 分` : '全部題目已完成',
            badge: champRow ? `${champRow.score} 分` : '完成',
            view: 'full',
            layout: 'row',
            size: 'sm',
            accentColor: '#facc15',
            glow: true,
          })}
        </div>`
    }

    const judging = snap.pendingAnswers[0]
    if (judging) {
      const waiting = snap.pendingAnswers.slice(1).map((w, idx) => `
        <span style="display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:999px;background:rgba(15,23,42,0.72);border:1px solid ${escapePartyHtml(w.hex)};font-size:13px;font-weight:800;color:#e2e8f0;">
          #${idx + 2} ${escapePartyHtml(w.emoji)} ${escapePartyHtml(w.playerName)}「${escapePartyHtml(w.text)}」
        </span>`).join('')
      return `
        <div class="bp-spotlight-wrap" data-testid="bp-judge" data-entry="${judging.id}" style="display:flex;flex-direction:column;gap:8px;">
          ${renderSpotlightCardHtml(avatarPlayer(judging.playerId, { name: judging.playerName, emoji: judging.emoji, hex: judging.hex }), {
            label: `「${judging.text}」`,
            subtitle: '主持人請確認：開頭聲母都符合嗎？時間到沒確認就不計分',
            badge: `待確認 ${snap.pendingAnswers.length}`,
            view: 'full',
            layout: 'row',
            size: 'sm',
            accentColor: '#facc15',
            glow: true,
          })}
          <div class="bp-judge-row">
            <button type="button" data-act="pass" data-entry="${judging.id}" data-testid="bp-judge-pass" class="ps-btn bp-action-btn"
              style="border:2px solid rgba(167,243,208,0.85);color:#052e16;background:linear-gradient(135deg,#4ade80,#10b981);">✅ 通過 +${POINTS_CORRECT}</button>
            <button type="button" data-act="reject" data-entry="${judging.id}" data-testid="bp-judge-reject" class="ps-btn bp-action-btn"
              style="border:2px solid rgba(251,113,133,0.85);color:#fff;background:linear-gradient(135deg,#e11d48,#9f1239);">❌ 不通過</button>
          </div>
          ${waiting ? `<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:6px;">${waiting}</div>` : ''}
        </div>`
    }

    if (snap.isSolo) {
      const soloRow = snap.standings[0]
      const soloPlayer = avatarPlayer(soloRow?.id, {
        name: soloRow?.name ?? '單機挑戰者',
        emoji: soloRow?.emoji ?? '🎙️',
        hex: soloRow?.hex ?? '#22d3ee',
      })
      return `
        <div class="bp-spotlight-wrap">
          ${renderSpotlightCardHtml(soloPlayer, {
            label: '🎙️ 單機主角挑戰',
            subtitle: `答對 ${soloRow?.correctCount ?? 0} 題・${snap.inputMode === 1 ? '在手機輸入相符詞彙' : '說出相符詞彙按「答對加分」'}`,
            badge: `${soloRow?.score ?? 0} 分`,
            view: 'full',
            layout: 'row',
            size: 'sm',
            accentColor: '#22d3ee',
            glow: true,
          })}
        </div>`
    }

    if (snap.inputMode === 0 && snap.buzzQueue[0]) {
      const active = snap.buzzQueue[0]
      const activePlayer = avatarPlayer(active.playerId, {
        name: active.playerName,
        emoji: active.emoji,
        hex: active.hex,
      })
      const backupChips = snap.buzzQueue.slice(1, 5).map((b, idx) => `
        <span style="display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:999px;background:rgba(15,23,42,0.72);border:1px solid ${escapePartyHtml(b.hex)};font-size:12px;font-weight:800;color:#e2e8f0;">
          #${idx + 2} ${escapePartyHtml(b.emoji)} ${escapePartyHtml(b.playerName)}
        </span>`).join('')
      return `
        <div class="bp-spotlight-wrap" style="display:flex;flex-direction:column;gap:6px;">
          ${renderSpotlightCardHtml(activePlayer, {
            label: '✋ 第一順位搶答',
            subtitle: '大聲念出符合聲母的詞彙！',
            badge: '#1',
            view: 'full',
            layout: 'row',
            size: 'sm',
            accentColor: '#facc15',
            glow: true,
          })}
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:6px;">
            ${backupChips}
            <button
              type="button"
              data-act="wrong"
              data-testid="bp-host-wrong"
              class="ps-btn bp-action-btn"
              style="flex:0 0 auto;min-width:116px;min-height:36px;border:1.5px solid rgba(251,113,133,0.75);color:#fecdd3;background:rgba(159,18,57,0.72);font-size:12px;"
            >❌ 沒對・換下一位</button>
          </div>
        </div>`
    }

    return ''
  }

  function renderHintStrip(snap: BopomofoPublicSnapshot): string {
    if (snap.phase !== 'playing') return ''
    if (snap.inputMode === 1) {
      const look = {
        pending: { bg: 'rgba(133,77,14,0.78)', border: '#facc15', ink: '#fef08a', mark: '⏳ 待確認' },
        accepted: { bg: 'rgba(6,95,70,0.78)', border: '#34d399', ink: '#a7f3d0', mark: `✓ +${POINTS_CORRECT}` },
        rejected: { bg: 'rgba(136,19,55,0.56)', border: '#fb7185', ink: '#fecdd3', mark: '✕' },
        expired: { bg: 'rgba(51,65,85,0.7)', border: '#94a3b8', ink: '#cbd5e1', mark: '未確認' },
      }
      const tags = snap.wordWall.slice(-16).reverse().map((entry) => {
        const c = look[entry.status]
        return `
        <span style="display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:999px;background:${c.bg};border:1.5px solid ${c.border};font-size:13px;font-weight:800;color:#fff;animation:bp-word-pop 0.22s ease-out;">
          <span>${escapePartyHtml(entry.emoji)}</span>
          <span>${escapePartyHtml(entry.text)}</span>
          <span style="font-size:10px;color:${c.ink};">${c.mark}</span>
        </span>`
      }).join('')
      return `
        <div style="width:100%;padding:8px 12px;border-radius:14px;background:rgba(15,23,42,0.56);border:1px solid rgba(103,232,249,0.34);display:flex;flex-direction:column;gap:6px;max-height:98px;overflow:hidden;">
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px;font-size:11px;font-weight:900;color:#bae6fd;">
            <span>⌨️ 即時投稿詞牆（剛好 ${snap.letterCount} 字）</span>
            <span>參考詞自動 +${POINTS_CORRECT}・其他由主持人確認</span>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;overflow-y:auto;">
            ${tags || '<span style="font-size:12px;font-weight:700;color:rgba(255,255,255,0.52);">等待首位玩家送出詞彙…</span>'}
          </div>
        </div>`
    }

    if (snap.isSolo) {
      return `
        <div style="width:100%;padding:8px 12px;border-radius:12px;background:rgba(15,23,42,0.52);border:1px solid rgba(103,232,249,0.36);text-align:center;font-size:13px;font-weight:800;color:#e0f2fe;line-height:1.45;">
          大聲說出用這 ${snap.letterCount} 個聲母開頭的詞彙，答對就按「✅ 答對加分」！
        </div>`
    }

    if (!snap.buzzQueue[0]) {
      return `
        <div style="width:100%;padding:8px 12px;border-radius:12px;background:rgba(15,23,42,0.52);border:1px solid rgba(255,255,255,0.18);text-align:center;font-size:13px;font-weight:800;color:#e0f2fe;line-height:1.45;">
          ✋ 想到符合開頭聲母的 ${snap.letterCount} 字詞彙，快按手機搶答！（或點右側玩家卡片直接 +${POINTS_CORRECT}）
        </div>`
    }
    return ''
  }

  function render(force = false) {
    if (!root || !noticeEl || !headerEl || !centerEl || !footerEl) return
    const snap = engine.publicSnapshot()
    const secCeil = Math.ceil(snap.phase === 'playing' ? snap.remainingSec : engine.revealRemainingSec)
    if (!force && snap.renderVersion === lastRenderVersion && secCeil === lastRenderedSec) {
      updateCountdownDom()
      return
    }
    if (!force && snap.renderVersion === lastRenderVersion && secCeil !== lastRenderedSec) {
      lastRenderedSec = secCeil
      updateCountdownDom()
      return
    }

    lastRenderVersion = snap.renderVersion
    lastRenderedSec = secCeil
    if (snap.round !== lastRoundNumber) {
      lastRoundNumber = snap.round
      roundAnimKey += 1
    }

    root.dataset.phase = snap.phase
    root.dataset.round = String(snap.round)
    root.dataset.mode = String(snap.inputMode)
    root.dataset.buzzCount = String(snap.buzzQueue.length)

    const isFinished = snap.phase === 'finished'
    const isReveal = snap.phase === 'reveal'
    const activeBuzzer = snap.buzzQueue[0] ?? null
    const selectedPlayer = engine.selectedPlayerId
      ? snap.standings.find((r) => r.id === engine.selectedPlayerId)
      : null
    const correctTarget = activeBuzzer
      ? activeBuzzer.playerName
      : selectedPlayer
        ? selectedPlayer.name
        : null
    const correctLabel = snap.isSolo
      ? `✅ 答對加分 (+${POINTS_CORRECT})`
      : correctTarget
        ? `✅ 判「${escapePartyHtml(correctTarget)}」對`
        : '✅ 答對加分'
    const playerCardsHtml = snap.standings
      .map((row) => renderPlayerCard(row, !isFinished && !snap.isSolo && snap.inputMode === 0))
      .join('')
    const lastBanner = snap.phase === 'playing' && snap.lastSummary
      ? `
        <div class="bp-last-banner">
          <span>上一題「${escapePartyHtml(snap.lastSummary.symbols.join(' '))}」</span>
          ${snap.lastSummary.winnerName
            ? `<span style="color:#86efac;">${escapePartyHtml(snap.lastSummary.winnerEmoji)} ${escapePartyHtml(snap.lastSummary.winnerName)} +${snap.lastSummary.points}</span>`
            : `<span style="color:#cbd5e1;">已跳過／逾時${snap.lastSummary.expiredCount ? `・${snap.lastSummary.expiredCount} 個答案未確認，不計分` : ''}</span>`}
          <span style="color:rgba(255,255,255,0.82);">參考：${escapePartyHtml(snap.lastSummary.hint)}</span>
        </div>`
      : ''

    noticeEl.innerHTML = noticeMsg
      ? `<div class="bp-notice">${escapePartyHtml(noticeMsg)}</div>`
      : ''

    const soloScore = snap.standings[0]?.score ?? 0
    const soloCorrect = snap.standings[0]?.correctCount ?? 0

    // 頂部狀態列（獨立 flex row，絕不重疊）
    headerEl.innerHTML = `
      <div class="ps-header-group">
        <span class="ps-badge" style="background:linear-gradient(135deg,#06b6d4,#6366f1);color:#fff;font-size:14px;padding:4px 12px;box-shadow:0 4px 14px rgba(6,182,212,0.38);">ㄅㄆㄇ 注音挑戰</span>
        <span class="ps-badge" data-testid="bp-round-badge" style="background:rgba(15,23,42,0.68);border:1px solid rgba(255,255,255,0.2);">第 ${snap.round} / ${snap.totalRounds} 題</span>
        <span class="ps-badge" style="background:rgba(15,23,42,0.68);border:1px solid rgba(103,232,249,0.42);color:#67e8f9;">${snap.letterCount} 字聲母</span>
        <span class="ps-badge" style="background:rgba(15,23,42,0.68);border:1px solid rgba(250,204,21,0.4);color:#fde68a;">${escapePartyHtml(modeLabel(snap.inputMode, snap.isSolo))}</span>
      </div>
      <div class="ps-header-group">
        ${snap.isSolo
          ? `<span class="ps-badge" style="background:rgba(15,23,42,0.72);border:1.5px solid rgba(250,204,21,0.5);color:#fef08a;">答對 ${soloCorrect} 題｜${soloScore} 分</span>`
          : `<span class="ps-badge" style="background:rgba(15,23,42,0.68);border:1px solid rgba(255,255,255,0.18);color:#cbd5e1;">${snap.standings.length} 人參戰</span>`}
      </div>`

    const tilesCountClass = `bp-tiles-${Math.min(5, Math.max(2, snap.symbols.length))}`
    const spotlightHtml = renderSpotlightSection(snap)
    const hintStripHtml = renderHintStrip(snap)

    // 中央主舞台（嚴格垂直正常 flow，倒數列 -> 聚光卡 -> 提示文字 -> 字卡 -> 結果/提示列）
    centerEl.innerHTML = `
      <div class="bp-grid ${snap.isSolo ? 'bp-grid-solo' : ''}">
        <div class="ps-card bp-stage-card">
          <div class="bp-timer-row">
            <div class="bp-timer-badge" data-bp-timer-badge>
              <span class="bp-timer-num" data-bp-timer-num>${secCeil}</span>
              <span style="font-size:12px;font-weight:800;color:#e2e8f0;">秒</span>
            </div>
            <div class="bp-timer-track">
              <div class="bp-timer-bar" data-bp-timer-bar></div>
            </div>
            <div class="bp-timer-label">${isReveal ? '揭曉中' : isFinished ? '已結束' : '每題限時'}</div>
          </div>

          ${spotlightHtml}

          <div data-testid="bp-combo-tiles" class="bp-tiles-wrap ${tilesCountClass}">
            ${renderTiles(snap.symbols, roundAnimKey, isReveal)}
          </div>

          <div class="bp-prompt-text">請用這 ${snap.symbols.length} 個聲母開頭造詞</div>

          ${hintStripHtml}
          ${lastBanner}
        </div>

        ${snap.isSolo ? '' : `
          <div class="ps-card bp-side-card">
            <div style="display:flex;align-items:center;justify-content:flex-start;gap:10px;">
              <span style="font-size:14px;font-weight:900;color:#fde68a;">🏆 玩家計分板</span>
              <span style="font-size:11px;font-weight:800;color:#6ee7b7;">答對 +${POINTS_CORRECT}</span>
            </div>
            <div class="bp-standing-list">${playerCardsHtml}</div>
            <div style="padding:7px 10px;border-radius:10px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);font-size:11px;font-weight:700;color:rgba(226,232,240,0.82);line-height:1.4;">
              ${snap.inputMode === 0
                ? '💡 搶答者自動置頂高亮，房主也可直接點選玩家卡片判 +100 分！'
                : '💡 命中參考詞自動 +100；其他答案由主持人依序按「通過／不通過」，時間到沒確認就不計分。'}
            </div>
          </div>`}
      </div>`

    // 底部列：3 顆操作按鈕（絕不壓扁）+ 玩家頭像列
    const rosterHtml = snap.standings.map((row) => {
      const pObj = avatarPlayer(row.id, { name: row.name, emoji: row.emoji, hex: row.hex })
      return `
        <div class="bp-roster-chip" style="${row.isBuzzer ? 'border-color:#facc15;background:rgba(250,204,21,0.22);' : ''}">
          ${renderAvatarHtml(pObj, { size: 36, glow: row.isBuzzer, grayscale: !row.online })}
          <span>${escapePartyHtml(row.name)}</span>
          <span style="color:#fde68a;font-family:ui-monospace,monospace;">${row.score}</span>
        </div>`
    }).join('')

    footerEl.innerHTML = `
      <div class="bp-footer-inner">
        <div class="ps-actions">
          ${snap.inputMode === 1 ? '' : `<button
            type="button"
            data-act="correct"
            data-testid="bp-host-correct"
            class="ps-btn bp-action-btn"
            ${isFinished ? 'disabled' : ''}
            style="border:2px solid rgba(167,243,208,0.85);color:#052e16;background:linear-gradient(135deg,#4ade80,#22c55e,#10b981);box-shadow:0 6px 18px rgba(16,185,129,0.36);"
          >${correctLabel}</button>`}
          <button
            type="button"
            data-act="next"
            data-testid="bp-host-next"
            class="ps-btn bp-action-btn"
            ${isFinished ? 'disabled' : ''}
            style="border:2px solid rgba(125,211,252,0.75);color:#082f49;background:linear-gradient(135deg,#67e8f9,#38bdf8);box-shadow:0 6px 16px rgba(56,189,248,0.3);"
          >🎲 下一組注音</button>
          <button
            type="button"
            data-act="finish"
            data-testid="bp-host-finish"
            class="ps-btn bp-action-btn"
            style="border:2px solid rgba(253,224,71,0.75);color:#fff;background:linear-gradient(135deg,rgba(245,158,11,0.86),rgba(217,70,239,0.78));box-shadow:0 6px 16px rgba(217,70,239,0.28);"
          >🏁 結算</button>
        </div>
        ${rosterHtml ? `<div class="ps-roster-strip">${rosterHtml}</div>` : ''}
      </div>`

    updateCountdownDom()
  }

  function finishNow() {
    if (finished) return
    finished = true
    engine.forceFinish()
    syncPlayers()
    render(true)
    ctx.audio.victory()
    ctx.audio.stopBgm?.()
    ctx.audio.finish()
    ctx.end()
  }

  function handleCorrect(targetPlayerId?: string) {
    if (finished) return
    const res = engine.hostCorrect(targetPlayerId)
    if (!res.ok) {
      if (res.message) flashNotice(res.message, 2.2)
      ctx.audio.beep(220, 0.09, 'triangle', 0.09)
      render(true)
      return
    }
    ctx.audio.success()
    ctx.audio.score()
    if (res.finished) {
      finishNow()
      return
    }
    syncPlayers()
    render(true)
  }

  function handleNext() {
    if (finished) return
    const res = engine.hostNext()
    if (!res.ok) return
    ctx.audio.whoosh()
    if (res.finished) {
      finishNow()
      return
    }
    syncPlayers()
    render(true)
  }

  /** 連點兩下時，第二下不能誤判剛補上來的下一個人 */
  let judgedAt = -1
  function handleJudge(entryId: number, pass: boolean) {
    if (finished || ctx.gameTime() - judgedAt < 0.3) return
    const res = engine.hostJudge(entryId, pass)
    if (!res.ok) return
    judgedAt = ctx.gameTime()
    if (res.points) {
      ctx.audio.success()
      ctx.audio.score()
    } else ctx.audio.fail()
    syncPlayers()
    render(true)
  }

  function handleWrongBuzzer() {
    if (finished) return
    const res = engine.dismissActiveBuzzer()
    if (res.ok) {
      ctx.audio.fail()
      syncPlayers()
      render(true)
    }
  }

  return {
    initialize() {
      backdrop = mountPartyBackdrop(ctx, {
        bgA: [0.06, 0.11, 0.28],
        bgB: [0.22, 0.08, 0.34],
        accent: [0.16, 0.84, 0.96],
      })
      ensureStyles()

      root = document.createElement('div')
      root.className = 'ps-root bp-root'
      root.dataset.testid = 'bp-stage'
      root.style.cssText = 'position:absolute;inset:0;z-index:2;'

      noticeEl = document.createElement('div')

      headerEl = document.createElement('header')
      headerEl.className = 'ps-header'

      const mainEl = document.createElement('main')
      mainEl.className = 'ps-main'

      centerEl = document.createElement('div')
      centerEl.className = 'ps-center'
      mainEl.appendChild(centerEl)

      footerEl = document.createElement('footer')
      footerEl.className = 'ps-footer'

      root.appendChild(noticeEl)
      root.appendChild(headerEl)
      root.appendChild(mainEl)
      root.appendChild(footerEl)
      ctx.stage.appendChild(root)

      ctx.addListener(root, 'click', (e: MouseEvent) => {
        const target = e.target as HTMLElement | null
        const actEl = target?.closest('[data-act]') as HTMLElement | null
        if (actEl?.dataset.act) {
          const act = actEl.dataset.act
          if (act === 'correct') handleCorrect()
          else if (act === 'next') handleNext()
          else if (act === 'finish') finishNow()
          else if (act === 'wrong') handleWrongBuzzer()
          else if (act === 'pass' || act === 'reject') handleJudge(Number(actEl.dataset.entry), act === 'pass')
          return
        }
        const cardEl = target?.closest('[data-award-id]') as HTMLElement | null
        const awardId = cardEl?.dataset.awardId
        if (awardId && engine.phase === 'playing') {
          handleCorrect(awardId)
        }
      })

      ctx.addListener(window, 'keydown', (e: KeyboardEvent) => {
        if (finished || e.repeat) return
        const tag = (document.activeElement?.tagName ?? '').toUpperCase()
        if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(tag)) return
        if (e.code === 'Space') {
          e.preventDefault()
          handleNext()
        }
      })

      render(true)
    },
    start() {
      ctx.audio.startBgm?.(128, { mood: 'party', volume: 0.44 })
      ctx.audio.go()
      syncPlayers()
      render(true)
    },
    onPlayerInput(input: PlayerInput) {
      if (finished) return
      if (
        input.inputType === 'buzz' ||
        (input.inputType === 'press' && engine.inputMode === 0 && (input.inputData?.id === 'buzz' || !input.inputData?.id))
      ) {
        const res = engine.submitBuzz(input.playerId)
        if (res.ok) {
          ctx.audio.beep(engine.buzzQueue.length === 1 ? 880 : 620, 0.11, 'triangle', 0.15)
          syncPlayers()
          render(true)
        }
        return
      }
      if (input.inputType === 'answer') {
        const res = engine.submitWord(input.playerId, input.inputData?.text)
        if (res.pending) {
          ctx.audio.beep(700, 0.1, 'triangle', 0.12)
          syncPlayers()
          render(true)
        } else if (res.ok) {
          ctx.audio.success()
          ctx.audio.score()
          syncPlayers()
          render(true)
        } else {
          ctx.audio.beep(200, 0.08, 'triangle', 0.08)
          syncPlayers()
          render(true)
        }
      }
    },
    update(dt: number) {
      if (finished) return
      if (ctx.gameTime() >= ctx.duration - 2) {
        finishNow()
        return
      }
      const prevSec = Math.ceil(engine.phase === 'playing' ? engine.remainingSec : engine.revealRemainingSec)
      const ev = engine.tick(dt)
      if (ev === 'finished') {
        finishNow()
        return
      }
      if (ev === 'typed') {
        ctx.audio.success()
        ctx.audio.score()
        syncPlayers()
        render(true)
        return
      }
      if (ev === 'timeout') {
        ctx.audio.fail()
        syncPlayers()
        render(true)
        return
      }
      if (ev === 'next-round') {
        ctx.audio.go()
        syncPlayers()
        render(true)
        return
      }
      const nextSec = Math.ceil(engine.phase === 'playing' ? engine.remainingSec : engine.revealRemainingSec)
      if (nextSec !== prevSec) {
        if (engine.phase === 'playing' && nextSec <= 3 && nextSec > 0) {
          ctx.audio.tick()
        }
        syncPlayers()
        render(false)
      } else {
        updateCountdownDom()
      }
    },
    pause() { ctx.audio.pauseBgm?.() },
    resume() { ctx.audio.resumeBgm?.() },
    onPlayerDisconnected(playerId: string) {
      engine.setOnline(playerId, false)
      syncPlayers()
      render(true)
    },
    onPlayerReconnected(playerId: string) {
      engine.setOnline(playerId, true)
      syncPlayers()
      render(true)
    },
    getResult(): GameResult | null {
      if (!finished) return null
      return engine.getResult()
    },
    destroy() {
      ctx.audio.stopBgm?.()
      root?.remove()
      root = null
      noticeEl = null
      headerEl = null
      centerEl = null
      footerEl = null
      backdrop?.destroy()
      backdrop = null
    },
  }
}

export default defineGame({
  gameId: '316-bopomofo-blitz',
  instructions: [
    '每題隨機抽出一組 2～5 個注音聲母，限時內快速聯想並說出（或輸入）開頭相符的詞彙！',
    '口頭搶答模式：按下手機「✋ 我想到了！搶答！」由房主判分，或直接在單機大螢幕點擊「✅ 答對加分」',
    '手機打字模式：命中參考詞自動 +100；其他答案由主持人在大螢幕依送出順序按「通過／不通過」，通過才給分',
    '時間到還沒確認的答案不計分，遊戲會自動進下一題',
  ],
  thumbnail: 'ㄅ',
  controller: {
    type: 'multi-button',
    bopomofoPad: true,
    buttons: [{ id: 'buzz', label: '✋ 我想到了！搶答！', color: '#f59e0b' }],
  },
  scoring: { unit: '分' },
  create,
})
