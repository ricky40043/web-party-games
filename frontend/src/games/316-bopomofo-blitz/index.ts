import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import {
  BopomofoEngine,
  modeLabel,
  POINTS_CORRECT,
  type BopomofoPublicSnapshot,
  type BopomofoStanding,
} from './logic'

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch] ?? ch))
}

const TILE_PALETTES = [
  { bg: 'linear-gradient(155deg, rgba(6,182,212,0.42), rgba(37,99,235,0.48))', border: '#67e8f9', glow: 'rgba(34,211,238,0.46)', color: '#ecfeff' },
  { bg: 'linear-gradient(155deg, rgba(245,158,11,0.42), rgba(234,88,12,0.48))', border: '#fcd34d', glow: 'rgba(251,191,36,0.46)', color: '#fffbeb' },
  { bg: 'linear-gradient(155deg, rgba(236,72,153,0.42), rgba(168,85,247,0.48))', border: '#f9a8d4', glow: 'rgba(244,114,182,0.46)', color: '#fdf2f8' },
  { bg: 'linear-gradient(155deg, rgba(16,185,129,0.42), rgba(5,150,105,0.48))', border: '#6ee7b7', glow: 'rgba(52,211,153,0.46)', color: '#ecfdf5' },
  { bg: 'linear-gradient(155deg, rgba(139,92,246,0.44), rgba(99,102,241,0.48))', border: '#c4b5fd', glow: 'rgba(167,139,250,0.46)', color: '#f5f3ff' },
]

const STYLE_ID = 'bp-stage-styles'

function ensureStyles(container: HTMLElement) {
  if (container.querySelector(`#${STYLE_ID}`)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = `
    @keyframes bp-tile-in {
      0% { transform: translateY(22px) scale(0.76) rotate(-4deg); opacity: 0; }
      70% { transform: translateY(-4px) scale(1.04) rotate(1deg); opacity: 1; }
      100% { transform: translateY(0) scale(1) rotate(0deg); opacity: 1; }
    }
    @keyframes bp-float {
      0%, 100% { transform: translateY(0px); }
      50% { transform: translateY(-7px); }
    }
    @keyframes bp-pulse-danger {
      0%, 100% { transform: scale(1); filter: drop-shadow(0 0 8px rgba(244,63,94,0.65)); }
      50% { transform: scale(1.07); filter: drop-shadow(0 0 20px rgba(244,63,94,0.95)); }
    }
    @keyframes bp-buzz-glow {
      0%, 100% { box-shadow: 0 0 20px rgba(250,204,21,0.42), inset 0 0 18px rgba(250,204,21,0.16); }
      50% { box-shadow: 0 0 42px rgba(250,204,21,0.78), inset 0 0 26px rgba(250,204,21,0.28); }
    }
    @keyframes bp-toast-pop {
      0% { transform: scale(0.9) translateY(8px); opacity: 0; }
      100% { transform: scale(1) translateY(0); opacity: 1; }
    }
    @keyframes bp-word-pop {
      0% { transform: scale(0.78); opacity: 0; }
      100% { transform: scale(1); opacity: 1; }
    }
    .bp-host-btn {
      transition: transform 0.12s ease, filter 0.12s ease, box-shadow 0.12s ease;
    }
    .bp-host-btn:hover:not(:disabled) {
      filter: brightness(1.09);
      transform: translateY(-2px);
    }
    .bp-host-btn:active:not(:disabled) {
      transform: scale(0.96);
    }
    .bp-player-card {
      transition: transform 0.14s ease, border-color 0.14s ease, box-shadow 0.14s ease;
    }
    .bp-player-card:hover {
      transform: translateY(-2px);
      border-color: rgba(103,232,249,0.78) !important;
      box-shadow: 0 8px 24px rgba(34,211,238,0.28);
    }
    .bp-player-card:active {
      transform: scale(0.98);
    }
  `
  container.appendChild(style)
}

function renderTiles(symbols: string[], animateKey: number, isReveal: boolean): string {
  const count = symbols.length
  const tileSize = count <= 2
    ? 'width:clamp(150px,15vw,210px);height:clamp(165px,17vw,226px);font-size:clamp(84px,9.5vw,136px);'
    : count === 3
      ? 'width:clamp(128px,12.5vw,178px);height:clamp(144px,14.5vw,196px);font-size:clamp(70px,7.8vw,114px);'
      : count === 4
        ? 'width:clamp(108px,10.5vw,152px);height:clamp(126px,12.5vw,172px);font-size:clamp(58px,6.4vw,96px);'
        : 'width:clamp(92px,9vw,130px);height:clamp(112px,11vw,150px);font-size:clamp(50px,5.4vw,80px);'

  return symbols.map((sym, idx) => {
    const pal = TILE_PALETTES[idx % TILE_PALETTES.length]
    const delay = idx * 70
    const floatDelay = idx * 0.25
    const dim = isReveal ? 'opacity:0.92;transform:scale(0.96);' : ''
    return `
      <div
        data-bp-tile="${animateKey}-${idx}"
        style="
          position:relative;
          display:grid;
          place-items:center;
          border-radius:30px;
          background:${pal.bg};
          border:3.5px solid ${pal.border};
          box-shadow:0 16px 40px rgba(0,0,0,0.42), 0 0 32px ${pal.glow}, inset 0 2px 0 rgba(255,255,255,0.36);
          color:${pal.color};
          font-weight:900;
          line-height:1;
          text-shadow:0 6px 20px rgba(0,0,0,0.45), 0 0 24px ${pal.glow};
          backdrop-filter:blur(10px);
          animation:bp-tile-in 0.36s cubic-bezier(0.2,1.25,0.35,1) ${delay}ms both, bp-float 3.2s ease-in-out ${floatDelay}s infinite;
          ${tileSize}
          ${dim}
        "
      >
        <span style="position:absolute;top:10px;left:14px;font-size:13px;font-weight:900;letter-spacing:0.06em;color:rgba(255,255,255,0.72);text-shadow:none;">${idx + 1}</span>
        <span>${escapeHtml(sym)}</span>
      </div>`
  }).join('')
}

function renderPlayerCard(row: BopomofoStanding, compact: boolean, selectable: boolean): string {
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
    ? '<span style="padding:2px 8px;border-radius:999px;background:#facc15;color:#0f172a;font-size:11px;font-weight:900;flex:none;">✋ #1 搶答</span>'
    : row.buzzOrder !== null
      ? `<span style="padding:2px 7px;border-radius:999px;background:#0ea5e9;color:#fff;font-size:11px;font-weight:900;flex:none;">#${row.buzzOrder}</span>`
      : ''

  return `
    <div
      class="${selectable ? 'bp-player-card' : ''}"
      data-award-id="${selectable ? escapeHtml(row.id) : ''}"
      data-player-card="${escapeHtml(row.id)}"
      title="${selectable ? `點選直接判給 ${escapeHtml(row.name)} +${POINTS_CORRECT} 分` : ''}"
      style="
        display:flex;
        align-items:center;
        gap:${compact ? '8px' : '11px'};
        padding:${compact ? '8px 11px' : '11px 14px'};
        border-radius:18px;
        border:${isTopBuzz ? '2.5px' : '1.5px'} solid ${borderColor};
        background:${bg};
        backdrop-filter:blur(10px);
        box-sizing:border-box;
        ${anim}
        ${cursor}
        ${row.online ? '' : 'opacity:0.48;'}
      "
    >
      <span style="width:22px;text-align:center;font-size:${compact ? '13px' : '16px'};font-weight:900;color:#fde68a;flex:none;">${rankBadge}</span>
      <span style="width:${compact ? '32px' : '40px'};height:${compact ? '32px' : '40px'};border-radius:999px;background:${row.hex};display:grid;place-items:center;font-size:${compact ? '17px' : '21px'};flex:none;box-shadow:0 4px 12px rgba(0,0,0,0.35);">${escapeHtml(row.emoji)}</span>
      <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;">
        <div style="display:flex;align-items:center;gap:6px;min-width:0;">
          <span style="font-size:${compact ? '14px' : '17px'};font-weight:900;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(row.name)}</span>
          ${buzzTag}
          ${!row.online ? '<span style="font-size:10px;font-weight:800;padding:1px 6px;border-radius:999px;background:rgba(148,163,184,0.3);color:#e2e8f0;flex:none;">離線</span>' : ''}
        </div>
        <div style="font-size:11px;font-weight:700;color:rgba(226,232,240,0.74);">
          答對 ${row.correctCount} 題${selectable ? '・點卡片直接 +100' : ''}
        </div>
      </div>
      <div style="display:flex;flex-direction:column;align-items:flex-end;flex:none;">
        <span style="font-family:ui-monospace,monospace;font-size:${compact ? '18px' : '22px'};font-weight:900;color:#fef08a;line-height:1;">${row.score}</span>
        <span style="font-size:10px;font-weight:800;color:rgba(255,255,255,0.62);">分</span>
      </div>
    </div>`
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
  let contentEl: HTMLElement | null = null
  let finished = false
  let lastRenderVersion = -1
  let lastRenderedSec = -1
  let noticeMsg = ''
  let noticeClearSeq = 0
  let roundAnimKey = 1
  let lastRoundNumber = engine.round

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
    if (!contentEl) return
    const isPlaying = engine.phase === 'playing'
    const remaining = isPlaying ? engine.remainingSec : engine.revealRemainingSec
    const total = isPlaying ? engine.roundSeconds : 2.4
    const pct = total > 0 ? Math.max(0, Math.min(100, (remaining / total) * 100)) : 0
    const secCeil = Math.ceil(remaining)
    const danger = isPlaying && secCeil <= 4

    const numEl = contentEl.querySelector('[data-bp-timer-num]') as HTMLElement | null
    if (numEl) {
      numEl.textContent = isPlaying ? `${secCeil}` : `${secCeil}`
      numEl.style.color = danger ? '#fda4af' : '#fef08a'
    }
    const barEl = contentEl.querySelector('[data-bp-timer-bar]') as HTMLElement | null
    if (barEl) {
      barEl.style.width = `${pct.toFixed(1)}%`
      barEl.style.background = danger
        ? 'linear-gradient(90deg, #f43f5e, #fb923c)'
        : 'linear-gradient(90deg, #22d3ee, #34d399, #facc15)'
    }
    const badgeEl = contentEl.querySelector('[data-bp-timer-badge]') as HTMLElement | null
    if (badgeEl) {
      badgeEl.style.animation = danger ? 'bp-pulse-danger 0.58s ease-in-out infinite' : 'none'
      badgeEl.style.borderColor = danger ? 'rgba(251,113,133,0.9)' : 'rgba(103,232,249,0.5)'
    }
  }

  function renderInteractiveStrip(snap: BopomofoPublicSnapshot): string {
    if (snap.phase === 'reveal' && snap.currentReveal) {
      const rev = snap.currentReveal
      const isWin = rev.winnerId !== null
      return `
        <div
          style="
            width:100%;
            max-width:860px;
            padding:14px 22px;
            border-radius:22px;
            background:${isWin ? 'rgba(6,78,59,0.72)' : 'rgba(127,29,29,0.68)'};
            border:2px solid ${isWin ? '#34d399' : '#fb7185'};
            box-shadow:0 12px 30px rgba(0,0,0,0.34);
            text-align:center;
            animation:bp-toast-pop 0.25s ease-out;
            box-sizing:border-box;
          "
        >
          <div style="font-size:clamp(20px,2.4vw,30px);font-weight:900;color:${isWin ? '#a7f3d0' : '#fecdd3'};">
            ${isWin
              ? `🎉 ${escapeHtml(rev.winnerEmoji)} ${escapeHtml(rev.winnerName)} 答對 +${rev.points} 分！${rev.winningWord ? `「${escapeHtml(rev.winningWord)}」` : ''}`
              : '⏰ 時間到！本題無人得分'}
          </div>
          <div style="margin-top:6px;font-size:clamp(15px,1.7vw,21px);font-weight:800;color:#fef08a;">
            💡 參考詞彙：${escapeHtml(rev.hint || '自由發揮')}
          </div>
        </div>`
    }

    if (snap.phase === 'finished') {
      const champ = snap.standings[0]
      return `
        <div style="width:100%;max-width:780px;padding:18px 26px;border-radius:24px;background:rgba(15,23,42,0.76);border:2.5px solid #facc15;text-align:center;box-shadow:0 0 40px rgba(250,204,21,0.36);box-sizing:border-box;">
          <div style="font-size:15px;font-weight:900;letter-spacing:0.2em;color:#fde68a;">🏁 注音挑戰結算完成</div>
          <div style="margin-top:4px;font-size:clamp(26px,3.2vw,42px);font-weight:900;color:#fff;">
            ${champ ? `🏆 ${escapeHtml(champ.emoji)} ${escapeHtml(champ.name)}・${champ.score} 分` : '遊戲結束'}
          </div>
        </div>`
    }

    // 進行中：口頭搶答模式
    if (snap.inputMode === 0) {
      if (snap.isSolo) {
        const solo = snap.standings[0]
        return `
          <div style="width:100%;max-width:760px;padding:13px 22px;border-radius:20px;background:rgba(15,23,42,0.52);border:1.5px solid rgba(103,232,249,0.42);text-align:center;box-sizing:border-box;">
            <div style="font-size:clamp(17px,1.9vw,23px);font-weight:900;color:#e0f2fe;">
              🎙️ 大聲說出用這 ${snap.letterCount} 個聲母開頭的詞彙！
            </div>
            <div style="margin-top:4px;font-size:14px;font-weight:700;color:#fde68a;">
              ${solo ? `目前戰績：${solo.score} 分（答對 ${solo.correctCount} 題）｜` : ''}答對按下「✅ 答對加分」立即 +${POINTS_CORRECT}！
            </div>
          </div>`
      }

      const active = snap.buzzQueue[0]
      if (active) {
        const backupChips = snap.buzzQueue.slice(1, 5).map((b, idx) => `
          <span style="display:inline-flex;align-items:center;gap:4px;padding:4px 10px;border-radius:999px;background:rgba(15,23,42,0.68);border:1px solid ${b.hex};font-size:13px;font-weight:800;color:#e2e8f0;">
            #${idx + 2} ${escapeHtml(b.emoji)} ${escapeHtml(b.playerName)}
          </span>`).join('')

        return `
          <div style="width:100%;max-width:860px;display:flex;align-items:center;justify-content:space-between;gap:14px;padding:14px 20px;border-radius:22px;background:linear-gradient(135deg,rgba(250,204,21,0.28),rgba(249,115,22,0.22));border:2.5px solid #facc15;animation:bp-buzz-glow 1.1s ease-in-out infinite;box-sizing:border-box;flex-wrap:wrap;">
            <div style="display:flex;align-items:center;gap:12px;min-width:0;">
              <span style="width:52px;height:52px;border-radius:999px;background:${active.hex};display:grid;place-items:center;font-size:28px;flex:none;box-shadow:0 6px 18px rgba(0,0,0,0.35);">${escapeHtml(active.emoji)}</span>
              <div style="min-width:0;">
                <div style="font-size:12px;font-weight:900;letter-spacing:0.14em;color:#fde68a;">✋ 第一順位搶答中！</div>
                <div style="font-size:clamp(22px,2.4vw,30px);font-weight:900;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(active.playerName)}</div>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              ${backupChips}
              <button
                data-act="wrong"
                data-testid="bp-host-wrong"
                class="bp-host-btn"
                style="cursor:pointer;border:1.5px solid rgba(251,113,133,0.75);border-radius:14px;padding:9px 14px;font-size:14px;font-weight:900;color:#fecdd3;background:rgba(159,18,57,0.68);white-space:nowrap;"
              >❌ 沒對・換下一位</button>
            </div>
          </div>`
      }

      return `
        <div style="width:100%;max-width:780px;padding:13px 22px;border-radius:20px;background:rgba(15,23,42,0.52);border:1.5px solid rgba(255,255,255,0.18);text-align:center;box-sizing:border-box;">
          <div style="font-size:clamp(17px,1.9vw,22px);font-weight:900;color:#e0f2fe;">
            ✋ 想到符合開頭聲母的 ${snap.letterCount} 字詞彙，快按手機搶答！
          </div>
          <div style="margin-top:4px;font-size:13px;font-weight:700;color:rgba(255,255,255,0.72);">
            房主也可直接點選右側任一位玩家卡片判對 +${POINTS_CORRECT} 分
          </div>
        </div>`
    }

    // 進行中：手機打字詞牆模式
    const tags = snap.wordWall.slice(-16).reverse().map((entry) => `
      <span
        style="
          display:inline-flex;
          align-items:center;
          gap:6px;
          padding:6px 12px;
          border-radius:999px;
          background:${entry.accepted ? 'rgba(6,95,70,0.78)' : 'rgba(136,19,55,0.56)'};
          border:1.5px solid ${entry.accepted ? '#34d399' : '#fb7185'};
          font-size:15px;
          font-weight:800;
          color:#fff;
          animation:bp-word-pop 0.22s ease-out;
        "
      >
        <span>${escapeHtml(entry.emoji)}</span>
        <span>${escapeHtml(entry.text)}</span>
        <span style="font-size:11px;color:${entry.accepted ? '#a7f3d0' : '#fecdd3'};">${entry.accepted ? '✓ +100' : '✕'}</span>
      </span>`).join('')

    return `
      <div style="width:100%;max-width:860px;padding:12px 18px;border-radius:20px;background:rgba(15,23,42,0.54);border:1.5px solid rgba(103,232,249,0.34);display:flex;flex-direction:column;gap:8px;min-height:82px;max-height:132px;overflow:hidden;box-sizing:border-box;">
        <div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;font-weight:900;color:#bae6fd;letter-spacing:0.08em;">
          <span>⌨️ 即時投稿詞牆（需剛好 ${snap.letterCount} 個中文字・不重複）</span>
          <span>第一位合法提交者 +${POINTS_CORRECT} 分</span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:7px;overflow-y:auto;">
          ${tags || '<span style="font-size:14px;font-weight:700;color:rgba(255,255,255,0.52);">等待首位玩家在手機送出詞彙…</span>'}
        </div>
      </div>`
  }

  function render(force = false) {
    if (!contentEl) return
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
        ? `✅ 判「${escapeHtml(correctTarget)}」答對`
        : '✅ 答對加分'
    const compactCards = snap.standings.length >= 6
    const playerCardsHtml = snap.standings
      .map((row) => renderPlayerCard(row, compactCards, !isFinished && !snap.isSolo))
      .join('')
    const lastBanner = snap.phase === 'playing' && snap.lastSummary
      ? `
        <div style="display:flex;align-items:center;justify-content:center;gap:10px;padding:6px 16px;border-radius:999px;background:rgba(15,23,42,0.58);border:1px solid rgba(250,204,21,0.34);font-size:13px;font-weight:800;color:#fef08a;max-width:840px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
          <span>上一題「${escapeHtml(snap.lastSummary.symbols.join(' '))}」</span>
          ${snap.lastSummary.winnerName
            ? `<span style="color:#86efac;">${escapeHtml(snap.lastSummary.winnerEmoji)} ${escapeHtml(snap.lastSummary.winnerName)} +${snap.lastSummary.points}</span>`
            : '<span style="color:#cbd5e1;">已跳過／逾時</span>'}
          <span style="color:rgba(255,255,255,0.78);">參考：${escapeHtml(snap.lastSummary.hint)}</span>
        </div>`
      : ''

    const noticeHtml = noticeMsg
      ? `<div style="position:absolute;top:76px;left:50%;transform:translateX(-50%);z-index:25;padding:10px 22px;border-radius:999px;background:rgba(234,88,12,0.92);border:2px solid #fde68a;font-size:16px;font-weight:900;color:#fff;box-shadow:0 10px 28px rgba(0,0,0,0.4);pointer-events:none;">${escapeHtml(noticeMsg)}</div>`
      : ''

    const soloScore = snap.standings[0]?.score ?? 0
    const soloCorrect = snap.standings[0]?.correctCount ?? 0

    const mainGridStyle = snap.isSolo
      ? 'display:flex;flex-direction:column;min-height:0;flex:1;'
      : 'display:grid;grid-template-columns:minmax(0,1.62fr) minmax(300px,0.88fr);gap:18px;min-height:0;flex:1;align-items:stretch;'

    contentEl.innerHTML = `
      ${noticeHtml}
      <div
        data-testid="bp-stage"
        data-phase="${snap.phase}"
        data-round="${snap.round}"
        data-mode="${snap.inputMode}"
        data-buzz-count="${snap.buzzQueue.length}"
        style="
          position:relative;
          z-index:2;
          width:100%;
          height:100%;
          display:flex;
          flex-direction:column;
          gap:14px;
          padding:18px 26px 20px;
          box-sizing:border-box;
          color:#fff;
          font-family:system-ui,-apple-system,'PingFang TC','Noto Sans TC',sans-serif;
          background:radial-gradient(circle at 30% 28%, rgba(34,211,238,0.14) 0%, rgba(15,23,42,0.46) 56%, rgba(8,10,24,0.62) 100%);
          overflow:hidden;
        "
      >
        <!-- 頂部狀態列（右側預留 76px 避開系統齒輪） -->
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding-right:76px;flex:none;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:9px;flex-wrap:wrap;">
            <span style="background:linear-gradient(135deg,#06b6d4,#6366f1);color:#fff;font-weight:900;padding:7px 17px;border-radius:999px;font-size:19px;box-shadow:0 4px 18px rgba(6,182,212,0.42);">ㄅㄆㄇ 注音挑戰</span>
            <span data-testid="bp-round-badge" style="background:rgba(15,23,42,0.58);border:1px solid rgba(255,255,255,0.2);backdrop-filter:blur(8px);padding:7px 14px;border-radius:999px;font-weight:900;font-size:15px;">第 ${snap.round} / ${snap.totalRounds} 題</span>
            <span style="background:rgba(15,23,42,0.58);border:1px solid rgba(103,232,249,0.42);backdrop-filter:blur(8px);padding:7px 14px;border-radius:999px;font-weight:800;font-size:15px;color:#67e8f9;">${snap.letterCount} 字聲母</span>
            <span style="background:rgba(15,23,42,0.58);border:1px solid rgba(250,204,21,0.4);backdrop-filter:blur(8px);padding:7px 14px;border-radius:999px;font-weight:800;font-size:15px;color:#fde68a;">${escapeHtml(modeLabel(snap.inputMode, snap.isSolo))}</span>
          </div>
          ${snap.isSolo
            ? `<div style="display:flex;align-items:center;gap:10px;background:rgba(15,23,42,0.62);border:1.5px solid rgba(250,204,21,0.5);padding:6px 16px;border-radius:999px;backdrop-filter:blur(8px);">
                 <span style="font-size:14px;font-weight:800;color:#e2e8f0;">答對 ${soloCorrect} 題</span>
                 <span style="font-family:ui-monospace,monospace;font-size:20px;font-weight:900;color:#fef08a;">${soloScore} 分</span>
               </div>`
            : `<div style="background:rgba(15,23,42,0.58);border:1px solid rgba(255,255,255,0.18);padding:6px 14px;border-radius:999px;font-size:14px;font-weight:800;color:#cbd5e1;">${snap.standings.length} 人參戰</div>`}
        </div>

        <!-- 主舞台內容 -->
        <div style="${mainGridStyle}">
          <!-- 左側 / 單人中央大字卡舞台 -->
          <div style="
            display:flex;
            flex-direction:column;
            align-items:center;
            justify-content:space-between;
            gap:14px;
            padding:20px 26px 18px;
            border-radius:28px;
            background:rgba(15,23,42,0.44);
            border:1.5px solid rgba(255,255,255,0.16);
            backdrop-filter:blur(12px);
            min-height:0;
            flex:1;
            overflow:hidden;
            box-sizing:border-box;
          ">
            <!-- 倒數計時列 -->
            <div style="width:100%;max-width:860px;display:flex;align-items:center;gap:14px;flex:none;">
              <div
                data-bp-timer-badge
                style="
                  min-width:86px;
                  padding:6px 14px;
                  border-radius:999px;
                  background:rgba(15,23,42,0.7);
                  border:2px solid rgba(103,232,249,0.5);
                  text-align:center;
                  flex:none;
                "
              >
                <span data-bp-timer-num style="font-family:ui-monospace,monospace;font-size:28px;font-weight:900;color:#fef08a;line-height:1;">${secCeil}</span>
                <span style="font-size:13px;font-weight:800;color:#e2e8f0;margin-left:2px;">秒</span>
              </div>
              <div style="flex:1;height:14px;border-radius:999px;background:rgba(255,255,255,0.12);overflow:hidden;box-shadow:inset 0 2px 6px rgba(0,0,0,0.45);">
                <div data-bp-timer-bar style="height:100%;width:100%;border-radius:999px;transition:width 0.14s linear;background:linear-gradient(90deg,#22d3ee,#34d399,#facc15);"></div>
              </div>
              <div style="font-size:13px;font-weight:800;color:rgba(226,232,240,0.78);flex:none;">
                ${isReveal ? '揭曉中' : isFinished ? '已結束' : '每題限時'}
              </div>
            </div>

            <!-- 超大注音聲母字卡 -->
            <div style="flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;width:100%;">
              <div style="font-size:14px;font-weight:900;letter-spacing:0.24em;color:#a5f3fc;text-transform:uppercase;">
                請用這 ${snap.symbols.length} 個聲母造詞
              </div>
              <div data-testid="bp-combo-tiles" style="display:flex;align-items:center;justify-content:center;gap:clamp(12px,1.8vw,24px);flex-wrap:wrap;">
                ${renderTiles(snap.symbols, roundAnimKey, isReveal)}
              </div>
              ${lastBanner}
            </div>

            <!-- 互動狀態條（搶答高亮 / 詞牆 / 揭曉卡） -->
            ${renderInteractiveStrip(snap)}

            <!-- 大螢幕超大主持按鈕列 -->
            <div style="width:100%;max-width:860px;display:grid;grid-template-columns:1.35fr 1fr 0.72fr;gap:12px;flex:none;">
              <button
                data-act="correct"
                data-testid="bp-host-correct"
                class="bp-host-btn"
                ${isFinished ? 'disabled' : ''}
                style="
                  cursor:${isFinished ? 'not-allowed' : 'pointer'};
                  min-height:62px;
                  border:2.5px solid rgba(167,243,208,0.85);
                  border-radius:18px;
                  padding:12px 18px;
                  font-size:clamp(17px,1.8vw,22px);
                  font-weight:900;
                  color:#052e16;
                  background:linear-gradient(135deg,#4ade80,#22c55e,#10b981);
                  box-shadow:0 10px 26px rgba(16,185,129,0.42);
                  opacity:${isFinished ? '0.45' : '1'};
                  white-space:nowrap;
                  overflow:hidden;
                  text-overflow:ellipsis;
                "
              >${correctLabel}</button>

              <button
                data-act="next"
                data-testid="bp-host-next"
                class="bp-host-btn"
                ${isFinished ? 'disabled' : ''}
                style="
                  cursor:${isFinished ? 'not-allowed' : 'pointer'};
                  min-height:62px;
                  border:2px solid rgba(125,211,252,0.75);
                  border-radius:18px;
                  padding:12px 16px;
                  font-size:clamp(16px,1.65vw,21px);
                  font-weight:900;
                  color:#082f49;
                  background:linear-gradient(135deg,#67e8f9,#38bdf8);
                  box-shadow:0 10px 24px rgba(56,189,248,0.36);
                  opacity:${isFinished ? '0.45' : '1'};
                  white-space:nowrap;
                "
              >🎲 下一組注音</button>

              <button
                data-act="finish"
                data-testid="bp-host-finish"
                class="bp-host-btn"
                style="
                  cursor:pointer;
                  min-height:62px;
                  border:2px solid rgba(253,224,71,0.75);
                  border-radius:18px;
                  padding:12px 14px;
                  font-size:clamp(16px,1.6vw,20px);
                  font-weight:900;
                  color:#fff;
                  background:linear-gradient(135deg,rgba(245,158,11,0.82),rgba(217,70,239,0.72));
                  box-shadow:0 10px 22px rgba(217,70,239,0.3);
                  white-space:nowrap;
                "
              >🏁 結算</button>
            </div>
          </div>

          ${snap.isSolo ? '' : `
          <!-- 右側玩家分數卡（多人模式可直接點擊判分） -->
          <div style="
            display:flex;
            flex-direction:column;
            gap:10px;
            padding:16px 18px;
            border-radius:26px;
            background:rgba(15,23,42,0.48);
            border:1.5px solid rgba(255,255,255,0.16);
            backdrop-filter:blur(12px);
            min-height:0;
            overflow:hidden;
            box-sizing:border-box;
          ">
            <div style="display:flex;align-items:center;justify-content:space-between;flex:none;">
              <span style="font-size:17px;font-weight:900;color:#fde68a;">🏆 玩家計分板</span>
              <span style="font-size:12px;font-weight:800;color:#6ee7b7;">答對 +${POINTS_CORRECT} 分</span>
            </div>
            <div style="flex:1;min-height:0;display:flex;flex-direction:column;gap:${compactCards ? '6px' : '9px'};overflow-y:auto;padding-right:2px;">
              ${playerCardsHtml}
            </div>
            <div style="flex:none;padding:10px 12px;border-radius:14px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);font-size:12px;font-weight:700;color:rgba(226,232,240,0.82);line-height:1.45;">
              ${snap.inputMode === 0
                ? '💡 玩家按手機搶答後會自動置頂高亮，房主也可直接點選任何玩家卡片判 +100 分！'
                : '💡 打字模式自動檢查字數與防重複，第一位合法提交者 +100 分！'}
            </div>
          </div>`}
        </div>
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
    ctx.audio.finish()
    ctx.end()
  }

  function handleCorrect(targetPlayerId?: string) {
    if (finished) return
    const res = engine.hostCorrect(targetPlayerId)
    if (!res.ok) {
      if (res.message) flashNotice(res.message, 2.2)
      ctx.audio.beep(220, 0.09, 'sawtooth', 0.08)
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
      root = document.createElement('div')
      root.style.cssText = 'position:absolute;inset:0;z-index:10;'
      ensureStyles(root)
      contentEl = document.createElement('div')
      contentEl.style.cssText = 'position:absolute;inset:0;'
      root.appendChild(contentEl)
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
        if (res.ok) {
          ctx.audio.success()
          ctx.audio.score()
          syncPlayers()
          render(true)
        } else {
          ctx.audio.beep(200, 0.08, 'sawtooth', 0.07)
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
    pause() {},
    resume() {},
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
      root?.remove()
      root = null
      contentEl = null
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
    '手機打字模式：輸入符合字數且不重複的中文詞彙，第一位合法提交者直接 +100 分！',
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
