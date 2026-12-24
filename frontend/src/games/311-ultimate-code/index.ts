import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import { UltimateCodeEngine, type GuessDirection } from './logic'

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch))
}

function directionLabel(dir: GuessDirection): { text: string; color: string; bg: string } {
  if (dir === 'higher') return { text: '太小 ↑', color: '#bae6fd', bg: 'rgba(14,165,233,0.24)' }
  if (dir === 'lower') return { text: '太大 ↓', color: '#fde68a', bg: 'rgba(245,158,11,0.24)' }
  return { text: '中彈 💥', color: '#fecdd3', bg: 'rgba(244,63,94,0.38)' }
}

/** 依緊張度計算發熱炸彈色票 */
function heatColor(tension: number): { main: string; glow: string; fuse: string; ring: string } {
  if (tension >= 0.75) {
    return {
      main: '#ef4444',
      glow: 'rgba(239,68,68,0.68)',
      fuse: '#fef08a',
      ring: '#fb7185',
    }
  }
  if (tension >= 0.45) {
    return {
      main: '#f97316',
      glow: 'rgba(249,115,22,0.55)',
      fuse: '#fde047',
      ring: '#fb923c',
    }
  }
  return {
    main: '#fbbf24',
    glow: 'rgba(251,191,36,0.42)',
    fuse: '#fef9c3',
    ring: '#38bdf8',
  }
}

function bombSvg(tension: number, isBoom: boolean): string {
  const heat = heatColor(tension)
  const pulseDur = isBoom ? '0.28s' : `${Math.max(0.28, 1.35 - tension * 0.98).toFixed(2)}s`
  const shakeAnim = tension >= 0.55 && !isBoom
    ? `animation:uc-bomb-jitter ${pulseDur} ease-in-out infinite;`
    : !isBoom
      ? `animation:uc-bomb-breathe ${pulseDur} ease-in-out infinite;`
      : 'animation:uc-boom-burst 0.65s cubic-bezier(0.16,1,0.3,1) both;'

  if (isBoom) {
    return `
      <div style="position:relative;width:136px;height:136px;display:grid;place-items:center;${shakeAnim}">
        <div style="position:absolute;inset:-18px;border-radius:999px;background:radial-gradient(circle,rgba(254,240,138,0.92) 0%,rgba(249,115,22,0.72) 45%,rgba(239,68,68,0) 75%);"></div>
        <div style="position:relative;font-size:96px;line-height:1;filter:drop-shadow(0 0 28px rgba(249,115,22,0.9));">💥</div>
      </div>`
  }

  const coreOpacity = (0.18 + tension * 0.58).toFixed(2)
  const sparkRadius = (9 + tension * 6).toFixed(1)
  return `
    <div style="position:relative;width:136px;height:136px;display:grid;place-items:center;${shakeAnim}">
      <div style="position:absolute;inset:-10px;border-radius:999px;background:radial-gradient(circle,${heat.glow} 0%,rgba(0,0,0,0) 72%);"></div>
      <svg viewBox="0 0 140 140" width="128" height="128" style="position:relative;overflow:visible;filter:drop-shadow(0 12px 24px rgba(0,0,0,0.45));">
        <defs>
          <radialGradient id="uc-metal" cx="34%" cy="32%" r="68%">
            <stop offset="0%" stop-color="#64748b"/>
            <stop offset="48%" stop-color="#1e293b"/>
            <stop offset="100%" stop-color="#090d16"/>
          </radialGradient>
          <radialGradient id="uc-core" cx="50%" cy="55%" r="55%">
            <stop offset="0%" stop-color="${heat.fuse}" stop-opacity="${coreOpacity}"/>
            <stop offset="55%" stop-color="${heat.main}" stop-opacity="${(tension * 0.65).toFixed(2)}"/>
            <stop offset="100%" stop-color="${heat.main}" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <!-- 導火線 -->
        <path d="M78 36 C86 14, 108 16, 114 28" fill="none" stroke="#d6d3d1" stroke-width="5.5" stroke-linecap="round"/>
        <path d="M78 36 C86 14, 108 16, 114 28" fill="none" stroke="${heat.main}" stroke-width="2.5" stroke-dasharray="4 5" stroke-linecap="round"/>
        <!-- 火花 -->
        <circle cx="115" cy="28" r="${sparkRadius}" fill="${heat.main}" opacity="0.55" style="animation:uc-spark 0.35s ease-in-out infinite alternate;transform-origin:115px 28px;"/>
        <circle cx="115" cy="28" r="5" fill="#fef9c3"/>
        <!-- 炸彈頸環 -->
        <rect x="57" y="29" width="26" height="14" rx="5" fill="#475569" stroke="rgba(255,255,255,0.22)" stroke-width="2"/>
        <!-- 主球體 -->
        <circle cx="70" cy="80" r="46" fill="url(#uc-metal)" stroke="${heat.main}" stroke-width="${(2.5 + tension * 3.5).toFixed(1)}" stroke-opacity="${(0.38 + tension * 0.62).toFixed(2)}"/>
        <circle cx="70" cy="80" r="44" fill="url(#uc-core)"/>
        <!-- 高光 -->
        <ellipse cx="52" cy="60" rx="13" ry="8" transform="rotate(-28 52 60)" fill="rgba(255,255,255,0.28)"/>
        <!-- 中心溫度符號 -->
        <text x="70" y="90" text-anchor="middle" fill="#fff" font-size="28" font-weight="900" font-family="ui-monospace,SFMono-Regular,monospace" opacity="0.92">${Math.round(tension * 100)}%</text>
      </svg>
    </div>`
}

const STYLE_ID = 'uc-stage-styles'

function ensureStyles(container: HTMLElement) {
  if (container.querySelector(`#${STYLE_ID}`)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = `
    @keyframes uc-bomb-breathe {
      0%, 100% { transform: scale(1); }
      50% { transform: scale(1.06); }
    }
    @keyframes uc-bomb-jitter {
      0% { transform: scale(1.02) rotate(-3deg) translate(-1px, 1px); }
      25% { transform: scale(1.08) rotate(3deg) translate(2px, -1px); }
      50% { transform: scale(1.03) rotate(-2deg) translate(-2px, 0px); }
      75% { transform: scale(1.09) rotate(2deg) translate(1px, 1px); }
      100% { transform: scale(1.02) rotate(-3deg) translate(-1px, 1px); }
    }
    @keyframes uc-spark {
      from { transform: scale(0.75); opacity: 0.45; }
      to { transform: scale(1.3); opacity: 0.95; }
    }
    @keyframes uc-boom-burst {
      0% { transform: scale(0.4) rotate(-12deg); opacity: 0.4; }
      45% { transform: scale(1.28) rotate(6deg); opacity: 1; }
      100% { transform: scale(1) rotate(0deg); opacity: 1; }
    }
    @keyframes uc-screen-shake {
      0%, 100% { transform: translate(0, 0); }
      15% { transform: translate(-12px, 8px); }
      30% { transform: translate(11px, -7px); }
      45% { transform: translate(-9px, -6px); }
      60% { transform: translate(8px, 6px); }
      75% { transform: translate(-4px, 3px); }
      90% { transform: translate(3px, -2px); }
    }
    @keyframes uc-flash {
      0% { opacity: 0.78; }
      100% { opacity: 0; }
    }
    @keyframes uc-pop {
      0% { transform: scale(1.24); filter: brightness(1.45); }
      100% { transform: scale(1); filter: brightness(1); }
    }
  `
  container.appendChild(style)
}

function create(ctx: GameContext): MiniGame {
  const engine = new UltimateCodeEngine(
    ctx.players,
    {
      maxRange: ctx.options?.maxRange ?? 100,
      rounds: ctx.options?.rounds ?? 3,
      turnSeconds: ctx.options?.turnSeconds ?? 15,
    },
    ctx.random,
  )

  let backdrop: ReturnType<typeof mountPartyBackdrop> | null = null
  let root: HTMLElement | null = null
  let contentEl: HTMLElement | null = null
  let lastSec = -1
  let lastPulseRendered = -1
  let lastBoomSeq = 0
  let boomSeq = 0
  let boomAnimHoldSec = 0
  let finished = false
  let pendingRender = false

  function syncPlayers() {
    for (const p of ctx.players) {
      ctx.sendToPlayers({ ultimateCodeView: engine.playerView(p.id) }, [p.id])
    }
  }

  function playTensionSound(tension: number) {
    const base = 390 + tension * 340
    ctx.audio.beep(base, 0.08, 'triangle', 0.11)
    ctx.after(0.075, () => {
      if (!finished) ctx.audio.beep(base * (1.15 + tension * 0.15), 0.1, 'sine', 0.09)
    })
    if (tension >= 0.6) {
      ctx.after(0.14, () => {
        if (!finished) ctx.audio.beep(115, 0.12, 'sine', 0.12)
      })
    }
  }

  function playBoomSound() {
    ctx.audio.fail()
    ctx.audio.beep(108, 0.42, 'sawtooth', 0.18)
    ctx.audio.beep(64, 0.58, 'square', 0.13)
    ctx.after(0.08, () => {
      ctx.audio.beep(220, 0.24, 'triangle', 0.14)
    })
  }

  function render() {
    if (!contentEl) return
    const isBoom = engine.phase === 'boom' && engine.lastBoom !== null
    const isFinished = engine.phase === 'finished'
    const tension = engine.tension
    const heat = heatColor(tension)
    const cur = engine.currentPlayer()
    const standings = engine.getStandings()
    const secLeft = Math.max(0, Math.ceil(engine.turnRemainingSec))
    const timePct = Math.max(0, Math.min(100, (engine.turnRemainingSec / Math.max(1, engine.turnSeconds)) * 100))

    const span = Math.max(1, engine.initialMax - engine.initialMin)
    const safeStartPct = ((engine.min - engine.initialMin) / span) * 100
    const safeEndPct = ((engine.max - engine.initialMin) / span) * 100
    const safeWidthPct = Math.max(1.2, safeEndPct - safeStartPct)
    const lastEntry = engine.history.length > 0 ? engine.history[engine.history.length - 1] : null
    const markerPct = lastEntry ? ((lastEntry.guess - engine.initialMin) / span) * 100 : null

    const animateRange = lastPulseRendered !== engine.lastGuessPulse
    lastPulseRendered = engine.lastGuessPulse
    const minAnim = animateRange && engine.lastChangedSide === 'min' ? 'animation:uc-pop 0.42s cubic-bezier(0.22,1,0.36,1);' : ''
    const maxAnim = animateRange && engine.lastChangedSide === 'max' ? 'animation:uc-pop 0.42s cubic-bezier(0.22,1,0.36,1);' : ''

    const shouldShake = isBoom && lastBoomSeq !== boomSeq
    if (shouldShake) lastBoomSeq = boomSeq
    const stageShake = shouldShake ? 'animation:uc-screen-shake 0.56s ease-out;' : ''
    const flashOverlay = shouldShake
      ? '<div style="position:absolute;inset:0;pointer-events:none;z-index:30;background:radial-gradient(circle,rgba(254,240,138,0.85) 0%,rgba(239,68,68,0.65) 55%,rgba(127,29,29,0.25) 100%);animation:uc-flash 0.55s ease-out forwards;"></div>'
      : ''

    // 歷史縮圈紀錄（最多顯示最新 7 筆）
    const recentHistory = engine.history.slice(-7).reverse()
    const historyHtml = recentHistory.length === 0
      ? '<div style="padding:18px 8px;text-align:center;color:rgba(255,255,255,0.48);font-size:15px;font-weight:700;">等待第一位玩家出手…</div>'
      : recentHistory.map((item) => {
          const dir = directionLabel(item.direction)
          return `
            <div style="display:flex;align-items:center;gap:8px;padding:7px 10px;border-radius:12px;background:rgba(15,23,42,0.52);border:1px solid ${item.direction === 'boom' ? 'rgba(244,63,94,0.65)' : 'rgba(255,255,255,0.1)'};">
              <span style="font-size:11px;font-weight:800;color:rgba(255,255,255,0.45);min-width:22px;">#${item.step}</span>
              <span style="width:24px;height:24px;border-radius:999px;background:${item.hex};display:grid;place-items:center;font-size:13px;flex-shrink:0;">${escapeHtml(item.emoji)}</span>
              <span style="font-size:13px;font-weight:800;color:rgba(255,255,255,0.88);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0;">${escapeHtml(item.playerName)}${item.auto ? '<span style="margin-left:4px;font-size:10px;color:#cbd5e1;opacity:0.8;">(自動)</span>' : ''}</span>
              <span style="font-family:ui-monospace,SFMono-Regular,monospace;font-size:17px;font-weight:900;color:#fff;">${item.guess}</span>
              <span style="font-size:11px;font-weight:900;padding:3px 7px;border-radius:999px;background:${dir.bg};color:${dir.color};white-space:nowrap;">${dir.text}</span>
              <span style="font-family:ui-monospace,SFMono-Regular,monospace;font-size:11px;color:rgba(255,255,255,0.55);white-space:nowrap;">${item.direction === 'boom' ? '引爆' : `${item.newMin}~${item.newMax}`}</span>
            </div>`
        }).join('')

    // 即時得分榜（2～8 人皆舒適不溢出）
    const compactBoard = standings.length >= 6
    const standingsHtml = standings.map((row) => {
      const highlight = row.isCurrent
        ? `border:2px solid ${heat.main};background:rgba(251,146,60,0.18);box-shadow:0 0 18px rgba(251,146,60,0.28);`
        : row.rank === 1 && row.score > 0
          ? 'border:1px solid rgba(250,204,21,0.48);background:rgba(250,204,21,0.1);'
          : 'border:1px solid rgba(255,255,255,0.1);background:rgba(15,23,42,0.45);'
      const rankBadge = row.rank === 1 ? '🥇' : row.rank === 2 ? '🥈' : row.rank === 3 ? '🥉' : `${row.rank}`
      return `
        <div style="display:flex;align-items:center;gap:8px;padding:${compactBoard ? '5px 9px' : '7px 11px'};border-radius:12px;${highlight}${row.online ? '' : 'opacity:0.55;'}">
          <span style="width:22px;text-align:center;font-size:${compactBoard ? '13px' : '15px'};font-weight:900;color:#fde68a;flex-shrink:0;">${rankBadge}</span>
          <span style="width:${compactBoard ? '26px' : '30px'};height:${compactBoard ? '26px' : '30px'};border-radius:999px;background:${row.hex};display:grid;place-items:center;font-size:${compactBoard ? '14px' : '16px'};flex-shrink:0;">${escapeHtml(row.emoji)}</span>
          <div style="flex:1;min-width:0;display:flex;align-items:center;gap:6px;">
            <span style="font-size:${compactBoard ? '13px' : '15px'};font-weight:900;color:#fff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(row.name)}</span>
            ${row.isCurrent ? '<span style="font-size:10px;font-weight:900;background:#fb923c;color:#0f172a;padding:1px 6px;border-radius:999px;flex-shrink:0;">輪到</span>' : ''}
            ${!row.online ? '<span style="font-size:10px;font-weight:800;background:rgba(148,163,184,0.3);color:#e2e8f0;padding:1px 6px;border-radius:999px;flex-shrink:0;">離線</span>' : ''}
          </div>
          <span style="font-size:11px;font-weight:800;color:${row.hits > 0 ? '#fda4af' : 'rgba(255,255,255,0.45)'};white-space:nowrap;">💥×${row.hits}</span>
          <span style="font-family:ui-monospace,SFMono-Regular,monospace;font-size:${compactBoard ? '15px' : '17px'};font-weight:900;color:#fef08a;min-width:44px;text-align:right;">${row.score}</span>
        </div>`
    }).join('')

    // 主舞台中央內容（猜數字中 / 引爆揭曉 / 終局）
    let centerBanner = ''
    if (isBoom && engine.lastBoom) {
      const boom = engine.lastBoom
      centerBanner = `
        <div style="display:flex;flex-direction:column;align-items:center;gap:12px;padding:18px 28px;border-radius:24px;background:rgba(127,29,29,0.72);border:2px solid #fb7185;box-shadow:0 0 42px rgba(244,63,94,0.55);text-align:center;width:100%;max-width:680px;box-sizing:border-box;">
          <div style="font-size:16px;font-weight:900;letter-spacing:0.22em;color:#fde68a;">BOOM!! 炸彈引爆！</div>
          <div style="display:flex;align-items:baseline;justify-content:center;gap:14px;flex-wrap:wrap;">
            <span style="font-size:22px;font-weight:800;color:#fecdd3;">終極密碼是</span>
            <span style="font-family:ui-monospace,SFMono-Regular,monospace;font-size:clamp(54px,6.4vw,88px);line-height:1;font-weight:900;color:#fef08a;text-shadow:0 0 28px rgba(250,204,21,0.75);">${boom.bomb}</span>
          </div>
          <div style="font-size:20px;font-weight:900;color:#fff;">
            ${escapeHtml(boom.emoji)} ${escapeHtml(boom.playerName)} 踩中炸彈（+0 分）　｜　<span style="color:#86efac;">其餘全員 +100 分！</span>
          </div>
          <div style="font-size:13px;font-weight:800;color:rgba(255,255,255,0.78);">
            ${engine.round >= engine.totalRounds ? '即將揭曉最終排名…' : `第 ${engine.round + 1} 局將於 ${Math.ceil(engine.boomRemainingSec)} 秒後開始`}
          </div>
        </div>`
    } else if (isFinished) {
      const champ = standings[0]
      centerBanner = `
        <div style="display:flex;flex-direction:column;align-items:center;gap:10px;padding:22px 30px;border-radius:24px;background:rgba(15,23,42,0.72);border:2px solid #facc15;box-shadow:0 0 36px rgba(250,204,21,0.35);text-align:center;width:100%;max-width:680px;box-sizing:border-box;">
          <div style="font-size:16px;font-weight:900;letter-spacing:0.2em;color:#fde68a;">🏁 全部局數結束</div>
          <div style="font-size:clamp(28px,3.2vw,44px);font-weight:900;color:#fff;">
            👑 ${champ ? `${escapeHtml(champ.emoji)} ${escapeHtml(champ.name)}` : '比賽結束'}
          </div>
          ${champ ? `<div style="font-size:18px;font-weight:800;color:#86efac;">總分 ${champ.score} 分｜僅中彈 ${champ.hits} 次</div>` : ''}
        </div>`
    } else {
      centerBanner = `
        <div style="display:flex;align-items:center;gap:16px;padding:12px 22px;border-radius:22px;background:rgba(15,23,42,0.6);border:2px solid ${cur ? cur.hex : 'rgba(255,255,255,0.2)'};box-shadow:0 0 28px ${cur ? `${cur.hex}44` : 'transparent'};width:100%;max-width:680px;box-sizing:border-box;">
          <div style="width:56px;height:56px;border-radius:999px;background:${cur?.hex ?? '#fb923c'};display:grid;place-items:center;font-size:30px;flex-shrink:0;box-shadow:0 6px 18px rgba(0,0,0,0.35);">${escapeHtml(cur?.emoji ?? '🎲')}</div>
          <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:6px;">
            <div style="display:flex;align-items:baseline;justify-content:space-between;gap:10px;">
              <div style="font-size:clamp(20px,2.2vw,30px);font-weight:900;color:#fff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                輪到 <span style="color:${cur?.hex ?? '#fde68a'};">${escapeHtml(cur?.name ?? '')}</span>
              </div>
              <div style="font-family:ui-monospace,SFMono-Regular,monospace;font-size:clamp(20px,2.2vw,28px);font-weight:900;color:${secLeft <= 5 ? '#fda4af' : '#fde68a'};white-space:nowrap;">
                ${secLeft}s
              </div>
            </div>
            <div style="height:9px;border-radius:999px;background:rgba(255,255,255,0.12);overflow:hidden;">
              <div style="height:100%;width:${timePct.toFixed(1)}%;border-radius:999px;background:${secLeft <= 5 ? 'linear-gradient(90deg,#f43f5e,#fb7185)' : 'linear-gradient(90deg,#fbbf24,#f97316)'};transition:width 0.18s linear;"></div>
            </div>
            <div style="font-size:13px;font-weight:700;color:rgba(255,255,255,0.75);">
              ${engine.availableCount === 1
                ? `<span style="color:#fda4af;font-weight:900;">⚠️ 只剩下最後一個數字 ${engine.min + 1}！避無可避！</span>`
                : `請在手機輸入 <span style="color:#fde68a;font-weight:900;">${engine.min + 1} ～ ${engine.max - 1}</span> 之間的整數`}
            </div>
          </div>
        </div>`
    }

    // 刻度文字
    const tick1 = engine.initialMin
    const tick2 = Math.round(engine.initialMin + span * 0.25)
    const tick3 = Math.round(engine.initialMin + span * 0.5)
    const tick4 = Math.round(engine.initialMin + span * 0.75)
    const tick5 = engine.initialMax

    contentEl.innerHTML = `
      ${flashOverlay}
      <div style="position:absolute;inset:0;display:flex;flex-direction:column;gap:16px;padding:20px 30px 22px;box-sizing:border-box;color:#fff;font-family:system-ui,-apple-system,'PingFang TC','Noto Sans TC',sans-serif;background:radial-gradient(circle at 42% 40%,rgba(251,146,60,0.12) 0%,rgba(15,23,42,0.52) 56%,rgba(8,10,20,0.68) 100%);overflow:hidden;${stageShake}">
        <!-- 頂部狀態列（右側預留 76px 避開系統齒輪按鈕） -->
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding-right:76px;flex-shrink:0;">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <span style="background:linear-gradient(135deg,#f97316,#e11d48);color:#fff;font-weight:900;padding:7px 16px;border-radius:999px;font-size:18px;box-shadow:0 4px 16px rgba(249,115,22,0.38);">💣 終極密碼</span>
            <span style="background:rgba(15,23,42,0.58);border:1px solid rgba(255,255,255,0.16);backdrop-filter:blur(8px);padding:7px 14px;border-radius:999px;font-weight:800;font-size:16px;">第 ${engine.round} / ${engine.totalRounds} 局</span>
            <span style="background:rgba(15,23,42,0.58);border:1px solid rgba(255,255,255,0.16);backdrop-filter:blur(8px);padding:7px 14px;border-radius:999px;font-weight:800;font-size:16px;color:#fde68a;">範圍 1 ~ ${engine.initialMax}</span>
            <span style="background:rgba(251,146,60,0.2);border:1px solid ${heat.main}88;padding:7px 14px;border-radius:999px;font-weight:900;font-size:15px;color:#fed7aa;">剩 ${engine.availableCount} 個可猜數</span>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
            ${!isFinished ? `<button data-act="finish" style="cursor:pointer;border:1px solid rgba(255,255,255,0.24);border-radius:12px;padding:7px 13px;font-size:13px;font-weight:800;background:rgba(15,23,42,0.55);color:rgba(255,255,255,0.9);backdrop-filter:blur(8px);">立即結算</button>` : ''}
          </div>
        </div>

        <!-- 主體兩欄 -->
        <div style="flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1.55fr) minmax(300px,0.88fr);gap:18px;align-items:stretch;">
          <!-- 左側主舞台 -->
          <div style="display:flex;flex-direction:column;align-items:center;justify-content:space-between;gap:14px;padding:20px 26px;border-radius:26px;background:rgba(15,23,42,0.44);border:1px solid rgba(255,255,255,0.14);backdrop-filter:blur(10px);min-height:0;position:relative;overflow:hidden;">
            <!-- 動態炸彈 -->
            <div style="display:flex;flex-direction:column;align-items:center;gap:4px;">
              ${bombSvg(tension, isBoom)}
              <div style="font-size:12px;font-weight:900;letter-spacing:0.18em;color:${isBoom ? '#fecdd3' : heat.fuse};text-transform:uppercase;">
                ${isBoom ? 'DETONATED' : tension >= 0.75 ? '極度危險・隨時引爆' : tension >= 0.45 ? '溫度急升・步步逼近' : '安全距離尚寬・小心縮圈'}
              </div>
            </div>

            <!-- 超大區間顯示 -->
            <div style="display:flex;align-items:center;justify-content:center;gap:clamp(14px,2.4vw,34px);width:100%;">
              <div style="display:flex;flex-direction:column;align-items:center;gap:2px;min-width:110px;">
                <span style="font-size:12px;font-weight:800;color:#7dd3fc;letter-spacing:0.1em;">下限（不含）</span>
                <div style="font-family:ui-monospace,SFMono-Regular,monospace;font-size:clamp(54px,6.6vw,108px);line-height:0.98;font-weight:900;color:#e0f2fe;text-shadow:0 0 26px rgba(56,189,248,0.45);${minAnim}">${engine.min}</div>
              </div>
              <div style="font-size:clamp(38px,4.5vw,66px);font-weight:900;color:${heat.main};text-shadow:0 0 18px ${heat.glow};">~</div>
              <div style="display:flex;flex-direction:column;align-items:center;gap:2px;min-width:110px;">
                <span style="font-size:12px;font-weight:800;color:#fcd34d;letter-spacing:0.1em;">上限（不含）</span>
                <div style="font-family:ui-monospace,SFMono-Regular,monospace;font-size:clamp(54px,6.6vw,108px);line-height:0.98;font-weight:900;color:#fef3c7;text-shadow:0 0 26px rgba(251,191,36,0.45);${maxAnim}">${engine.max}</div>
              </div>
            </div>

            <!-- 進度尺規條 -->
            <div style="width:100%;max-width:720px;display:flex;flex-direction:column;gap:6px;">
              <div style="position:relative;height:26px;border-radius:999px;background:rgba(15,23,42,0.72);border:1px solid rgba(255,255,255,0.16);overflow:visible;">
                <!-- 安全區間高亮 -->
                <div style="position:absolute;top:2px;bottom:2px;left:${safeStartPct.toFixed(2)}%;width:${safeWidthPct.toFixed(2)}%;border-radius:999px;background:linear-gradient(90deg,#38bdf8 0%,${heat.main} 50%,#fbbf24 100%);box-shadow:0 0 18px ${heat.glow};transition:left 0.32s cubic-bezier(0.22,1,0.36,1),width 0.32s cubic-bezier(0.22,1,0.36,1);"></div>
                <!-- 上一手指標 -->
                ${markerPct !== null ? `
                  <div style="position:absolute;top:-7px;bottom:-7px;left:${markerPct.toFixed(2)}%;width:4px;margin-left:-2px;border-radius:4px;background:${lastEntry?.direction === 'boom' ? '#f43f5e' : '#ffffff'};box-shadow:0 0 10px ${lastEntry?.direction === 'boom' ? '#f43f5e' : '#ffffff'};transition:left 0.25s ease;">
                    <div style="position:absolute;bottom:100%;left:50%;transform:translateX(-50%);margin-bottom:3px;font-size:11px;font-weight:900;padding:1px 6px;border-radius:999px;background:${lastEntry?.direction === 'boom' ? '#e11d48' : 'rgba(15,23,42,0.9)'};color:#fff;white-space:nowrap;border:1px solid rgba(255,255,255,0.28);">${lastEntry?.guess}</div>
                  </div>` : ''}
              </div>
              <div style="display:flex;justify-content:space-between;font-family:ui-monospace,SFMono-Regular,monospace;font-size:12px;font-weight:800;color:rgba(255,255,255,0.52);padding:0 2px;">
                <span>${tick1}</span><span>${tick2}</span><span>${tick3}</span><span>${tick4}</span><span>${tick5}</span>
              </div>
            </div>

            <!-- 當回合名牌／引爆揭曉 -->
            ${centerBanner}
          </div>

          <!-- 右側資訊欄 -->
          <div style="display:flex;flex-direction:column;gap:14px;min-height:0;">
            <!-- 即時得分榜 -->
            <div style="display:flex;flex-direction:column;gap:8px;padding:14px 16px;border-radius:22px;background:rgba(15,23,42,0.48);border:1px solid rgba(255,255,255,0.14);backdrop-filter:blur(10px);flex-shrink:0;max-height:52%;overflow:hidden;">
              <div style="display:flex;align-items:center;justify-content:space-between;flex-shrink:0;">
                <span style="font-size:15px;font-weight:900;color:#fde68a;letter-spacing:0.06em;">🏆 即時得分榜</span>
                <span style="font-size:11px;font-weight:800;color:rgba(255,255,255,0.55);">未中彈 +100 分</span>
              </div>
              <div style="display:flex;flex-direction:column;gap:${compactBoard ? '5px' : '6px'};overflow-y:auto;">
                ${standingsHtml}
              </div>
            </div>

            <!-- 歷史縮圈紀錄 -->
            <div style="flex:1;min-height:0;display:flex;flex-direction:column;gap:8px;padding:14px 16px;border-radius:22px;background:rgba(15,23,42,0.48);border:1px solid rgba(255,255,255,0.14);backdrop-filter:blur(10px);overflow:hidden;">
              <div style="display:flex;align-items:center;justify-content:space-between;flex-shrink:0;">
                <span style="font-size:15px;font-weight:900;color:#7dd3fc;letter-spacing:0.06em;">📜 歷史縮圈紀錄</span>
                <span style="font-size:11px;font-weight:800;color:rgba(255,255,255,0.55);">本局共 ${engine.history.length} 步</span>
              </div>
              <div style="flex:1;min-height:0;display:flex;flex-direction:column;gap:6px;overflow-y:auto;">
                ${historyHtml}
              </div>
            </div>
          </div>
        </div>
      </div>`
  }

  function finishNow() {
    if (finished) return
    finished = true
    engine.forceFinish()
    syncPlayers()
    render()
    ctx.audio.victory()
    ctx.audio.finish()
    ctx.end()
  }

  function applyBoomEffects() {
    boomSeq += 1
    boomAnimHoldSec = 0.72
    lastSec = Math.ceil(engine.boomRemainingSec)
    playBoomSound()
  }

  return {
    initialize() {
      backdrop = mountPartyBackdrop(ctx, {
        bgA: [0.09, 0.05, 0.16],
        bgB: [0.24, 0.06, 0.13],
        accent: [0.98, 0.52, 0.18],
      })
      root = document.createElement('div')
      root.style.cssText = 'position:absolute;inset:0;z-index:10;'
      ensureStyles(root)
      contentEl = document.createElement('div')
      contentEl.style.cssText = 'position:absolute;inset:0;'
      root.appendChild(contentEl)
      ctx.stage.appendChild(root)

      ctx.addListener(root, 'click', (e: MouseEvent) => {
        const btn = (e.target as HTMLElement | null)?.closest('[data-act]') as HTMLElement | null
        if (btn?.dataset.act === 'finish') finishNow()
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
      if (input.inputType !== 'guess') return
      const res = engine.submitGuess(input.playerId, input.inputData?.value)
      if (!res.ok) {
        // 僅通知輸入錯誤的那位玩家更新驗證提示
        ctx.sendToPlayers({ ultimateCodeView: engine.playerView(input.playerId) }, [input.playerId])
        return
      }
      if (res.outcome === 'boom') {
        applyBoomEffects()
      } else {
        playTensionSound(engine.tension)
      }
      syncPlayers()
      render()
    },
    update(dt: number) {
      if (finished) return
      if (ctx.gameTime() >= ctx.duration - 2) {
        finishNow()
        return
      }
      const tickRes = engine.tick(dt)
      if (tickRes.changed) {
        if (tickRes.event === 'finished') {
          finishNow()
          return
        }
        if (tickRes.event === 'auto-boom') {
          applyBoomEffects()
        } else if (tickRes.event === 'auto-guess') {
          playTensionSound(engine.tension)
        } else if (tickRes.event === 'next-round') {
          boomAnimHoldSec = 0
          ctx.audio.go()
        } else if (tickRes.event === 'skip-offline') {
          ctx.audio.tick()
        }
        syncPlayers()
        render()
        lastSec = Math.ceil(engine.phase === 'boom' ? engine.boomRemainingSec : engine.turnRemainingSec)
        return
      }

      if (boomAnimHoldSec > 0) {
        boomAnimHoldSec = Math.max(0, boomAnimHoldSec - dt)
        return
      }

      const sec = Math.ceil(engine.phase === 'boom' ? engine.boomRemainingSec : engine.turnRemainingSec)
      if (sec !== lastSec) {
        lastSec = sec
        if (engine.phase === 'guessing' && sec > 0 && sec <= 5) {
          ctx.audio.beep(660 + (5 - sec) * 95, 0.065, 'triangle', 0.08)
        }
        pendingRender = true
      }
      if (pendingRender) {
        pendingRender = false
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
      backdrop?.destroy()
      backdrop = null
      root?.remove()
      root = null
      contentEl = null
    },
  }
}

export default defineGame({
  gameId: '311-ultimate-code',
  instructions: [
    '每局系統會秘密鎖定一個介於 1 與上限之間的炸彈數字（引爆前絕不公開）',
    '輪到你時，在手機數字鍵盤輸入目前安全區間內（不含上下限）的整數；安全過關就縮小區間、張力飆升！',
    '猜中炸彈立刻轟然引爆！中彈者本局 +0 分並記 1 次中彈，其餘全員 +100 分；全部局數結束後依總分排行（同分少中彈優先）',
  ],
  thumbnail: '💣',
  controller: { type: 'multi-button', ultimateCodePad: true },
  scoring: { unit: '分' },
  create,
})
