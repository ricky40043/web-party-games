import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import {
  heatLabel,
  themeLabel,
  TimeBombEngine,
  type BombHeat,
} from './logic'

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch))
}

function heatPalette(heat: BombHeat): { main: string; glow: string; fuse: string; badgeBg: string; badgeBorder: string; swayDur: string; sparkDur: string } {
  if (heat === 'hot') {
    return {
      main: '#ef4444',
      glow: 'rgba(239,68,68,0.72)',
      fuse: '#fef08a',
      badgeBg: 'rgba(225,29,72,0.42)',
      badgeBorder: 'rgba(251,113,133,0.85)',
      swayDur: '0.26s',
      sparkDur: '0.22s',
    }
  }
  if (heat === 'warm') {
    return {
      main: '#f97316',
      glow: 'rgba(249,115,22,0.58)',
      fuse: '#fde047',
      badgeBg: 'rgba(234,88,12,0.34)',
      badgeBorder: 'rgba(251,146,60,0.72)',
      swayDur: '0.62s',
      sparkDur: '0.36s',
    }
  }
  return {
    main: '#fbbf24',
    glow: 'rgba(251,191,36,0.38)',
    fuse: '#fef9c3',
    badgeBg: 'rgba(245,158,11,0.22)',
    badgeBorder: 'rgba(253,224,71,0.45)',
    swayDur: '1.35s',
    sparkDur: '0.52s',
  }
}

/** 僅依粗粒度緊張階段（calm / warm / hot）渲染脈動炸彈，絕不顯示精確剩餘毫秒 */
function renderBombSvg(heat: BombHeat, isBoom: boolean, theme: 0 | 1 | 2): string {
  const pal = heatPalette(heat)
  if (isBoom) {
    return `
      <div style="position:relative;width:190px;height:190px;display:grid;place-items:center;animation:tb-boom-burst 0.6s cubic-bezier(0.16,1,0.3,1) both;">
        <div style="position:absolute;inset:-28px;border-radius:999px;background:radial-gradient(circle,rgba(254,240,138,0.95) 0%,rgba(249,115,22,0.78) 42%,rgba(239,68,68,0) 74%);"></div>
        <div style="position:relative;font-size:132px;line-height:1;filter:drop-shadow(0 0 36px rgba(249,115,22,0.95));">💥</div>
      </div>`
  }

  const anim = heat === 'hot'
    ? `animation:tb-jitter ${pal.swayDur} ease-in-out infinite;`
    : `animation:tb-sway ${pal.swayDur} ease-in-out infinite;`
  const coreOpacity = heat === 'hot' ? '0.78' : heat === 'warm' ? '0.48' : '0.2'
  const ribbonAccent = theme === 1 ? '#10b981' : pal.main
  const centerIcon = heat === 'hot' ? '🔥' : theme === 1 ? '🎁' : '⚠️'

  return `
    <div style="position:relative;width:190px;height:190px;display:grid;place-items:center;${anim}">
      <div style="position:absolute;inset:-18px;border-radius:999px;background:radial-gradient(circle,${pal.glow} 0%,rgba(0,0,0,0) 70%);"></div>
      <svg viewBox="0 0 180 180" width="176" height="176" style="position:relative;overflow:visible;filter:drop-shadow(0 16px 30px rgba(0,0,0,0.48));">
        <defs>
          <radialGradient id="tb-shell" cx="35%" cy="32%" r="68%">
            <stop offset="0%" stop-color="#64748b"/>
            <stop offset="48%" stop-color="#1e293b"/>
            <stop offset="100%" stop-color="#090d16"/>
          </radialGradient>
          <radialGradient id="tb-core" cx="50%" cy="54%" r="55%">
            <stop offset="0%" stop-color="${pal.fuse}" stop-opacity="${coreOpacity}"/>
            <stop offset="56%" stop-color="${pal.main}" stop-opacity="${heat === 'hot' ? '0.68' : heat === 'warm' ? '0.38' : '0.16'}"/>
            <stop offset="100%" stop-color="${pal.main}" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <!-- 引信導火線 -->
        <path d="M100 44 C112 16, 138 18, 146 34" fill="none" stroke="#e7e5e4" stroke-width="6.5" stroke-linecap="round"/>
        <path d="M100 44 C112 16, 138 18, 146 34" fill="none" stroke="${ribbonAccent}" stroke-width="3" stroke-dasharray="5 6" stroke-linecap="round"/>
        <!-- 動態火花 -->
        <circle cx="147" cy="35" r="${heat === 'hot' ? '18' : heat === 'warm' ? '13' : '9'}" fill="${pal.main}" opacity="0.58" style="transform-origin:147px 35px;animation:tb-spark ${pal.sparkDur} ease-in-out infinite alternate;"/>
        <circle cx="147" cy="35" r="${heat === 'hot' ? '9' : '6'}" fill="#fef9c3"/>
        <circle cx="158" cy="24" r="${heat === 'hot' ? '4.5' : '3'}" fill="#fde047" style="animation:tb-spark-fly ${pal.sparkDur} ease-out infinite;"/>
        <circle cx="136" cy="18" r="${heat === 'hot' ? '4' : '2.5'}" fill="#fb923c" style="animation:tb-spark-fly ${pal.sparkDur} ease-out 0.1s infinite;"/>
        <!-- 頸環 -->
        <rect x="74" y="37" width="32" height="18" rx="6" fill="#475569" stroke="rgba(255,255,255,0.28)" stroke-width="2"/>
        <!-- 炸彈本體 -->
        <circle cx="90" cy="104" r="58" fill="url(#tb-shell)" stroke="${pal.main}" stroke-width="${heat === 'hot' ? '6.5' : heat === 'warm' ? '4.5' : '3'}" stroke-opacity="${heat === 'hot' ? '0.98' : heat === 'warm' ? '0.78' : '0.45'}"/>
        <circle cx="90" cy="104" r="56" fill="url(#tb-core)"/>
        <!-- 玻璃反光 -->
        <ellipse cx="68" cy="79" rx="16" ry="10" transform="rotate(-28 68 79)" fill="rgba(255,255,255,0.26)"/>
        <!-- 中心階段圖示 -->
        <text x="90" y="116" text-anchor="middle" font-size="38" style="filter:drop-shadow(0 0 10px rgba(0,0,0,0.5));">${centerIcon}</text>
      </svg>
    </div>`
}

const STYLE_ID = 'tb-stage-styles'

function ensureStyles(container: HTMLElement) {
  if (container.querySelector(`#${STYLE_ID}`)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = `
    @keyframes tb-sway {
      0%, 100% { transform: rotate(-6deg) scale(1); }
      50% { transform: rotate(6deg) scale(1.06); }
    }
    @keyframes tb-jitter {
      0% { transform: scale(1.04) rotate(-5deg) translate(-2px, 2px); }
      25% { transform: scale(1.1) rotate(5deg) translate(3px, -2px); }
      50% { transform: scale(1.06) rotate(-4deg) translate(-3px, 1px); }
      75% { transform: scale(1.12) rotate(4deg) translate(2px, 2px); }
      100% { transform: scale(1.04) rotate(-5deg) translate(-2px, 2px); }
    }
    @keyframes tb-spark {
      from { transform: scale(0.75); opacity: 0.45; }
      to { transform: scale(1.38); opacity: 0.98; }
    }
    @keyframes tb-spark-fly {
      0% { transform: translate(0, 0) scale(1); opacity: 1; }
      100% { transform: translate(10px, -16px) scale(0.15); opacity: 0; }
    }
    @keyframes tb-boom-burst {
      0% { transform: scale(0.35) rotate(-14deg); opacity: 0.4; }
      48% { transform: scale(1.26) rotate(6deg); opacity: 1; }
      100% { transform: scale(1) rotate(0deg); opacity: 1; }
    }
    @keyframes tb-screen-shake {
      0%, 100% { transform: translate(0, 0); }
      12% { transform: translate(-14px, 9px); }
      26% { transform: translate(13px, -8px); }
      40% { transform: translate(-11px, -6px); }
      55% { transform: translate(9px, 7px); }
      70% { transform: translate(-6px, 4px); }
      85% { transform: translate(4px, -3px); }
    }
    @keyframes tb-flash {
      0% { opacity: 0.85; }
      100% { opacity: 0; }
    }
    @keyframes tb-tag-pop {
      0% { transform: scale(0.7); opacity: 0; }
      100% { transform: scale(1); opacity: 1; }
    }
    @keyframes tb-edge-pulse {
      0%, 100% { opacity: 0.45; }
      50% { opacity: 0.92; }
    }
  `
  container.appendChild(style)
}

function create(ctx: GameContext): MiniGame {
  const engine = new TimeBombEngine(
    ctx.players,
    {
      inputMode: ctx.options?.inputMode ?? 0,
      theme: ctx.options?.theme ?? 2,
      rounds: ctx.options?.rounds ?? 3,
    },
    ctx.random,
  )

  let backdrop: ReturnType<typeof mountPartyBackdrop> | null = null
  let root: HTMLElement | null = null
  let contentEl: HTMLElement | null = null
  let finished = false
  let tickAcc = 0
  let boomSeq = 0
  let lastBoomSeq = 0

  function syncPlayers() {
    for (const p of ctx.players) {
      ctx.sendToPlayers({ timeBombView: engine.playerView(p.id) }, [p.id])
    }
  }

  function playPassSound() {
    ctx.audio.beep(640, 0.065, 'triangle', 0.13)
    ctx.after(0.055, () => {
      if (!finished) ctx.audio.beep(880, 0.08, 'sine', 0.1)
    })
  }

  function playBoomSound() {
    ctx.audio.fail()
    ctx.audio.beep(112, 0.44, 'sawtooth', 0.18)
    ctx.audio.beep(62, 0.62, 'square', 0.14)
    ctx.after(0.09, () => {
      ctx.audio.beep(196, 0.28, 'triangle', 0.14)
    })
  }

  function render() {
    if (!contentEl) return
    const snap = engine.publicSnapshot()
    const isBoom = snap.phase === 'boom' && snap.boom !== null
    const isFinished = snap.phase === 'finished'
    const pal = heatPalette(snap.heat)
    const holder = engine.getHolder()

    const shouldShake = isBoom && lastBoomSeq !== boomSeq
    if (shouldShake) lastBoomSeq = boomSeq
    const stageShake = shouldShake ? 'animation:tb-screen-shake 0.58s ease-out;' : ''
    const flashOverlay = shouldShake
      ? '<div style="position:absolute;inset:0;pointer-events:none;z-index:30;background:radial-gradient(circle,rgba(254,240,138,0.88) 0%,rgba(239,68,68,0.68) 54%,rgba(127,29,29,0.28) 100%);animation:tb-flash 0.58s ease-out forwards;"></div>'
      : ''
    const hotEdge = !isBoom && !isFinished && snap.heat !== 'calm'
      ? `<div style="position:absolute;inset:0;pointer-events:none;z-index:1;box-shadow:inset 0 0 ${snap.heat === 'hot' ? '95px rgba(239,68,68,0.62)' : '58px rgba(249,115,22,0.34)'};animation:tb-edge-pulse ${snap.heat === 'hot' ? '0.6s' : '1.4s'} ease-in-out infinite;"></div>`
      : ''

    // 已喊過答案動態標籤牆 / 口頭交棒進度牆
    let wallHtml = ''
    if (snap.inputMode === 1) {
      const tags = snap.answers.slice(-24).reverse().map((ans) => `
        <span style="display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;background:rgba(15,23,42,0.68);border:1.5px solid ${ans.hex}99;font-size:15px;font-weight:800;color:#fff;box-shadow:0 4px 12px rgba(0,0,0,0.25);animation:tb-tag-pop 0.25s ease-out;">
          <span style="width:10px;height:10px;border-radius:999px;background:${ans.hex};flex:none;"></span>
          <span>${escapeHtml(ans.text)}</span>
        </span>
      `).join('')
      wallHtml = `
        <div style="width:100%;display:flex;flex-direction:column;gap:8px;padding:12px 16px;border-radius:18px;background:rgba(15,23,42,0.46);border:1px solid rgba(255,255,255,0.14);min-height:84px;max-height:132px;overflow:hidden;">
          <div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;font-weight:900;letter-spacing:0.08em;color:#fde68a;">
            <span>🏷️ 本回合已喊過答案（嚴禁重複）</span>
            <span>共 ${snap.answers.length} 題</span>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:7px;overflow-y:auto;">
            ${tags || '<span style="font-size:14px;font-weight:700;color:rgba(255,255,255,0.5);">等待首位持彈者輸入答案…</span>'}
          </div>
        </div>`
    } else {
      const recent = snap.recentPasses.slice(-6).reverse().map((rec) => `
        <span style="display:inline-flex;align-items:center;gap:5px;padding:5px 11px;border-radius:999px;background:rgba(15,23,42,0.62);border:1px solid ${rec.fromHex}88;font-size:13px;font-weight:800;color:rgba(255,255,255,0.92);">
          <span>${escapeHtml(rec.fromEmoji)} ${escapeHtml(rec.fromName)}</span>
          <span style="color:#fbbf24;">→</span>
          <span>${escapeHtml(rec.toName)}</span>
          ${rec.hostAssisted ? '<span style="font-size:10px;color:#fcd34d;">(房主)</span>' : ''}
        </span>
      `).join('')
      wallHtml = `
        <div style="width:100%;display:flex;flex-direction:column;gap:8px;padding:12px 16px;border-radius:18px;background:rgba(15,23,42,0.46);border:1px solid rgba(255,255,255,0.14);min-height:80px;max-height:118px;overflow:hidden;">
          <div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;font-weight:900;letter-spacing:0.08em;color:#fde68a;">
            <span>🔥 現場口頭接棒紀錄</span>
            <span>本回合已交棒 ${snap.passCount} 次</span>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:7px;overflow-y:auto;">
            ${recent || '<span style="font-size:14px;font-weight:700;color:rgba(255,255,255,0.5);">喊出符合話題的答案後，立刻按下大按鈕傳給下一位！</span>'}
          </div>
        </div>`
    }

    // 中央持彈者高亮名牌 / 爆炸揭曉卡
    let holderCardHtml = ''
    if (isBoom && snap.boom) {
      holderCardHtml = `
        <div style="display:flex;flex-direction:column;align-items:center;gap:8px;width:100%;max-width:740px;padding:16px 26px;border-radius:24px;background:rgba(127,29,29,0.74);border:2.5px solid #fb7185;box-shadow:0 0 40px rgba(244,63,94,0.55);text-align:center;">
          <div style="font-size:15px;font-weight:900;letter-spacing:0.22em;color:#fde68a;">💥 BOOM！炸彈引爆！</div>
          <div style="font-size:clamp(26px,3vw,42px);font-weight:900;color:#fff;">
            ${escapeHtml(snap.boom.victimEmoji)} ${escapeHtml(snap.boom.victimName)} 中彈！
          </div>
          <div style="font-size:18px;font-weight:800;color:#fecdd3;">
            本回合引信撐了 <span style="color:#fef08a;font-family:ui-monospace,monospace;">${snap.boom.fuseDurationSec}</span> 秒　｜　<span style="color:#86efac;">其餘全員存活 +100 分！</span>
          </div>
          <div style="font-size:13px;font-weight:700;color:rgba(255,255,255,0.82);">
            ${snap.round >= snap.totalRounds ? '即將進入最終頒獎台…' : `下一回合將於 ${Math.ceil(engine.boomRemainingSec)} 秒後開始`}
          </div>
        </div>`
    } else if (isFinished) {
      const champ = snap.standings[0]
      holderCardHtml = `
        <div style="display:flex;flex-direction:column;align-items:center;gap:8px;width:100%;max-width:700px;padding:18px 28px;border-radius:24px;background:rgba(15,23,42,0.72);border:2px solid #facc15;box-shadow:0 0 36px rgba(250,204,21,0.35);text-align:center;">
          <div style="font-size:15px;font-weight:900;letter-spacing:0.2em;color:#fde68a;">🏁 全部回合結束</div>
          <div style="font-size:clamp(28px,3.2vw,44px);font-weight:900;color:#fff;">
            👑 ${champ ? `${escapeHtml(champ.emoji)} ${escapeHtml(champ.name)}` : '比賽結束'}
          </div>
          ${champ ? `<div style="font-size:17px;font-weight:800;color:#86efac;">總分 ${champ.score} 分｜僅爆炸 ${champ.booms} 次</div>` : ''}
        </div>`
    } else {
      holderCardHtml = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;width:100%;padding:12px 20px;border-radius:22px;background:rgba(15,23,42,0.62);border:2.5px solid ${holder?.hex ?? pal.main};box-shadow:0 0 30px ${holder ? `${holder.hex}55` : pal.glow};box-sizing:border-box;">
          <div style="display:flex;align-items:center;gap:14px;min-width:0;">
            <div style="width:62px;height:62px;border-radius:999px;background:${holder?.hex ?? pal.main};display:grid;place-items:center;font-size:34px;flex:none;box-shadow:0 6px 18px rgba(0,0,0,0.4);">${escapeHtml(holder?.emoji ?? '💣')}</div>
            <div style="min-width:0;">
              <div style="font-size:12px;font-weight:900;letter-spacing:0.12em;color:${pal.fuse};">💣 目前持彈者</div>
              <div style="font-size:clamp(22px,2.5vw,34px);font-weight:900;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                ${escapeHtml(holder?.name ?? '等待玩家')}
              </div>
              <div style="font-size:13px;font-weight:700;color:rgba(255,255,255,0.78);">
                ${snap.inputMode === 0 ? '口頭喊出答案後，按手機大按鈕交棒！' : '正在手機輸入不重複答案…'}
              </div>
            </div>
          </div>
          ${snap.inputMode === 0
            ? '<button data-act="host-pass" style="cursor:pointer;flex:none;border:2px solid rgba(254,240,138,0.75);border-radius:16px;padding:12px 20px;font-size:16px;font-weight:900;color:#fff;background:linear-gradient(135deg,#f97316,#e11d48);box-shadow:0 8px 22px rgba(244,63,94,0.42);white-space:nowrap;">💣 交給下一位</button>'
            : `<div style="flex:none;padding:9px 15px;border-radius:14px;background:${pal.badgeBg};border:1px solid ${pal.badgeBorder};font-size:14px;font-weight:900;color:#fff;white-space:nowrap;">⌨️ 打字作答中</div>`}
        </div>`
    }

    // 右側玩家順位與得分榜（支援 2～8 人）
    const compact = snap.standings.length >= 6
    const standingsHtml = snap.standings.map((row) => {
      const rankBadge = row.rank === 1 ? '🥇' : row.rank === 2 ? '🥈' : row.rank === 3 ? '🥉' : `${row.rank}`
      const cardStyle = row.isHolder
        ? `border:2.5px solid ${pal.main};background:rgba(239,68,68,0.24);box-shadow:0 0 20px ${pal.glow};`
        : row.rank === 1 && row.score > 0
          ? 'border:1px solid rgba(250,204,21,0.52);background:rgba(250,204,21,0.12);'
          : 'border:1px solid rgba(255,255,255,0.12);background:rgba(15,23,42,0.46);'
      return `
        <div style="display:flex;align-items:center;gap:9px;padding:${compact ? '6px 10px' : '9px 12px'};border-radius:14px;${cardStyle}${row.online ? '' : 'opacity:0.5;'}">
          <span style="width:22px;text-align:center;font-size:${compact ? '13px' : '15px'};font-weight:900;color:#fde68a;flex:none;">${rankBadge}</span>
          <span style="width:${compact ? '28px' : '34px'};height:${compact ? '28px' : '34px'};border-radius:999px;background:${row.hex};display:grid;place-items:center;font-size:${compact ? '15px' : '18px'};flex:none;">${escapeHtml(row.emoji)}</span>
          <div style="flex:1;min-width:0;display:flex;align-items:center;gap:6px;">
            <span style="font-size:${compact ? '14px' : '16px'};font-weight:900;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(row.name)}</span>
            ${row.isHolder ? '<span style="font-size:11px;font-weight:900;padding:1px 7px;border-radius:999px;background:#ef4444;color:#fff;flex:none;">💣 持彈</span>' : ''}
            ${!row.online ? '<span style="font-size:10px;font-weight:800;padding:1px 6px;border-radius:999px;background:rgba(148,163,184,0.3);color:#e2e8f0;flex:none;">離線</span>' : ''}
          </div>
          <span style="font-size:12px;font-weight:800;color:${row.booms > 0 ? '#fda4af' : 'rgba(255,255,255,0.48)'};white-space:nowrap;">💥×${row.booms}</span>
          <span style="font-family:ui-monospace,monospace;font-size:${compact ? '16px' : '18px'};font-weight:900;color:#fef08a;min-width:44px;text-align:right;">${row.score}</span>
        </div>`
    }).join('')

    contentEl.innerHTML = `
      ${hotEdge}
      ${flashOverlay}
      <div style="position:relative;z-index:2;width:100%;height:100%;display:flex;flex-direction:column;gap:14px;padding:18px 28px 22px;box-sizing:border-box;color:#fff;font-family:system-ui,-apple-system,'PingFang TC','Noto Sans TC',sans-serif;background:radial-gradient(circle at 38% 42%,rgba(249,115,22,0.14) 0%,rgba(20,10,18,0.46) 56%,rgba(8,6,14,0.64) 100%);overflow:hidden;${stageShake}">
        <!-- 頂部狀態列（右側預留 76px 避開系統齒輪） -->
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding-right:76px;flex:none;">
          <div style="display:flex;align-items:center;gap:9px;flex-wrap:wrap;">
            <span style="background:linear-gradient(135deg,#f97316,#e11d48);color:#fff;font-weight:900;padding:7px 16px;border-radius:999px;font-size:18px;box-shadow:0 4px 16px rgba(244,63,94,0.4);">💣 定時炸彈</span>
            <span style="background:rgba(15,23,42,0.58);border:1px solid rgba(255,255,255,0.18);backdrop-filter:blur(8px);padding:7px 14px;border-radius:999px;font-weight:800;font-size:15px;">第 ${snap.round} / ${snap.totalRounds} 回合</span>
            <span style="background:rgba(15,23,42,0.58);border:1px solid rgba(255,255,255,0.18);backdrop-filter:blur(8px);padding:7px 14px;border-radius:999px;font-weight:800;font-size:15px;color:#fde68a;">${escapeHtml(themeLabel(snap.theme))}</span>
            <span style="background:rgba(15,23,42,0.58);border:1px solid rgba(255,255,255,0.18);backdrop-filter:blur(8px);padding:7px 14px;border-radius:999px;font-weight:800;font-size:15px;color:#bae6fd;">${snap.inputMode === 0 ? '🗣️ 口頭交棒' : '⌨️ 打字作答'}</span>
            <span style="background:${pal.badgeBg};border:1px solid ${pal.badgeBorder};padding:7px 14px;border-radius:999px;font-weight:900;font-size:15px;color:#fff;">
              ${isBoom ? '💥 引爆！' : isFinished ? '🏆 結算' : `${snap.heat === 'hot' ? '🔥' : snap.heat === 'warm' ? '🟠' : '🟡'} ${heatLabel(snap.heat)}`}
            </span>
          </div>
          ${!isFinished ? '<button data-act="finish" style="cursor:pointer;flex:none;border:1px solid rgba(255,255,255,0.24);border-radius:12px;padding:7px 13px;font-size:13px;font-weight:800;background:rgba(15,23,42,0.55);color:rgba(255,255,255,0.92);backdrop-filter:blur(8px);">立即結算</button>' : ''}
        </div>

        <!-- 主舞台雙欄 -->
        <div style="flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1.62fr) minmax(310px,0.88fr);gap:18px;align-items:stretch;">
          <!-- 左側中央炸彈舞台 -->
          <div style="display:flex;flex-direction:column;align-items:center;justify-content:space-between;gap:12px;padding:20px 26px;border-radius:28px;background:rgba(15,23,42,0.44);border:1.5px solid ${snap.heat === 'hot' ? 'rgba(248,113,113,0.55)' : 'rgba(255,255,255,0.16)'};backdrop-filter:blur(12px);min-height:0;overflow:hidden;">
            <!-- 話題卡 -->
            <div style="width:100%;padding:14px 24px;border-radius:22px;background:linear-gradient(135deg,rgba(249,115,22,0.22),rgba(225,29,72,0.22));border:2px solid ${pal.badgeBorder};text-align:center;box-shadow:0 10px 28px rgba(0,0,0,0.26);box-sizing:border-box;">
              <div style="font-size:13px;font-weight:900;letter-spacing:0.12em;color:#fde68a;">
                ${escapeHtml(snap.topic.icon)} ${escapeHtml(snap.topic.pack)}
              </div>
              <div style="margin-top:4px;font-size:clamp(24px,3.1vw,42px);font-weight:900;line-height:1.22;color:#fff;text-shadow:0 4px 18px rgba(0,0,0,0.45);">
                ${escapeHtml(snap.topic.text)}
              </div>
            </div>

            <!-- 中央大顆發熱定時炸彈（保密引信、絕不顯示倒數數字） -->
            <div style="display:flex;flex-direction:column;align-items:center;gap:6px;flex:none;">
              ${renderBombSvg(snap.heat, isBoom, snap.theme)}
              <div style="font-size:13px;font-weight:900;letter-spacing:0.22em;color:${isBoom ? '#fecdd3' : pal.fuse};text-transform:uppercase;">
                ${isBoom ? 'BOOM!' : snap.heat === 'hot' ? 'DANGER・隨時可能引爆！' : snap.heat === 'warm' ? 'WARNING・溫度快速升高' : '引信保密燃燒中…'}
              </div>
            </div>

            <!-- 持彈者高亮名牌 -->
            ${holderCardHtml}

            <!-- 已喊過答案標籤牆 / 接棒動態 -->
            ${wallHtml}
          </div>

          <!-- 右側玩家排行榜 -->
          <div style="display:flex;flex-direction:column;gap:10px;padding:16px 18px;border-radius:26px;background:rgba(15,23,42,0.48);border:1px solid rgba(255,255,255,0.16);backdrop-filter:blur(12px);min-height:0;overflow:hidden;">
            <div style="display:flex;align-items:center;justify-content:space-between;flex:none;">
              <span style="font-size:16px;font-weight:900;color:#fde68a;">🏆 存活與得分榜</span>
              <span style="font-size:12px;font-weight:800;color:#86efac;">每回合存活 +100</span>
            </div>
            <div style="flex:1;min-height:0;display:flex;flex-direction:column;gap:${compact ? '6px' : '8px'};overflow-y:auto;">
              ${standingsHtml}
            </div>
            <div style="flex:none;padding:10px 12px;border-radius:14px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.1);font-size:12px;font-weight:700;color:rgba(255,255,255,0.78);line-height:1.45;">
              引信秒數完全保密（12～28 秒隨機），爆炸當下持彈者記 1 次爆炸，其餘全員存活 +100 分。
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

  function handleHostAction(act: string) {
    if (finished) return
    if (act === 'host-pass') {
      const res = engine.hostForcePass()
      if (res.ok) {
        playPassSound()
        syncPlayers()
        render()
      }
    } else if (act === 'finish') {
      finishNow()
    }
  }

  return {
    initialize() {
      backdrop = mountPartyBackdrop(ctx, {
        bgA: [0.14, 0.04, 0.12],
        bgB: [0.28, 0.07, 0.08],
        accent: [0.98, 0.42, 0.12],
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
        if (btn?.dataset.act) handleHostAction(btn.dataset.act)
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
      if (input.inputType === 'pass' || (input.inputType === 'press' && engine.inputMode === 0)) {
        const res = engine.submitPass(input.playerId)
        if (res.ok) {
          playPassSound()
          syncPlayers()
          render()
        }
        return
      }
      if (input.inputType === 'answer') {
        const res = engine.submitAnswer(input.playerId, input.inputData?.text)
        if (res.ok) {
          playPassSound()
          syncPlayers()
          render()
        } else {
          ctx.audio.beep(190, 0.08, 'sawtooth', 0.07)
          ctx.sendToPlayers({ timeBombView: engine.playerView(input.playerId) }, [input.playerId])
        }
      }
    },
    update(dt: number) {
      if (finished) return
      if (ctx.gameTime() >= ctx.duration - 2) {
        finishNow()
        return
      }

      const prevBoomSec = Math.ceil(engine.boomRemainingSec)
      const event = engine.tick(dt)
      if (event === 'finished') {
        finishNow()
        return
      }
      if (event === 'boom') {
        boomSeq += 1
        tickAcc = 0
        playBoomSound()
        syncPlayers()
        render()
        return
      }
      if (event === 'next-round') {
        tickAcc = 0
        ctx.audio.go()
        syncPlayers()
        render()
        return
      }
      if (event === 'heat-change') {
        syncPlayers()
        render()
      }

      if (engine.phase === 'boom') {
        const nextBoomSec = Math.ceil(engine.boomRemainingSec)
        if (nextBoomSec !== prevBoomSec) render()
        return
      }

      // 滴答音效只依 3 段公開熱度固定節奏播放，絕不洩漏精確剩餘毫秒
      if (engine.phase === 'playing') {
        const heat = engine.getHeat()
        const interval = heat === 'hot' ? 0.28 : heat === 'warm' ? 0.56 : 1.05
        const freq = heat === 'hot' ? 760 : heat === 'warm' ? 520 : 340
        tickAcc += dt
        if (tickAcc >= interval) {
          tickAcc -= interval
          ctx.audio.beep(freq, 0.045, 'triangle', heat === 'hot' ? 0.1 : 0.06)
        }
      }
    },
    pause() {},
    resume() {},
    onPlayerDisconnected(playerId: string) {
      const changed = engine.setOnline(playerId, false)
      syncPlayers()
      if (changed) render()
      else render()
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
      contentEl = null
      backdrop?.destroy()
      backdrop = null
    },
  }
}

export default defineGame({
  gameId: '314-time-bomb-topic',
  instructions: [
    '每回合隨機抽出話題並保密設定炸彈引信（12～28 秒），引爆前絕不顯示倒數秒數！',
    '口頭交棒模式：喊出符合話題的答案後按下大按鈕傳給下一位；打字模式：輸入本回合未重複的答案送出傳棒',
    '引信歸零即爆炸！持彈者記 1 次爆炸，其餘全員存活 +100 分，全部回合結束依總分排行',
  ],
  thumbnail: '💣',
  controller: { type: 'single-button', timeBombPad: true },
  scoring: { unit: '分' },
  create,
})
