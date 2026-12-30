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
  heatLabel,
  themeLabel,
  TimeBombEngine,
  type BombHeat,
} from './logic'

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
      <div class="tb-bomb-box" style="animation:tb-boom-burst 0.6s cubic-bezier(0.16,1,0.3,1) both;">
        <div style="position:absolute;inset:-14px;border-radius:999px;background:radial-gradient(circle,rgba(254,240,138,0.95) 0%,rgba(249,115,22,0.78) 42%,rgba(239,68,68,0) 74%);pointer-events:none;"></div>
        <div class="tb-boom-emoji">💥</div>
      </div>`
  }

  const anim = heat === 'hot'
    ? `animation:tb-jitter ${pal.swayDur} ease-in-out infinite;`
    : `animation:tb-sway ${pal.swayDur} ease-in-out infinite;`
  const coreOpacity = heat === 'hot' ? '0.78' : heat === 'warm' ? '0.48' : '0.2'
  const ribbonAccent = theme === 1 ? '#10b981' : pal.main
  const centerIcon = heat === 'hot' ? '🔥' : theme === 1 ? '🎁' : '⚠️'

  return `
    <div class="tb-bomb-box" style="${anim}">
      <div style="position:absolute;inset:-10px;border-radius:999px;background:radial-gradient(circle,${pal.glow} 0%,rgba(0,0,0,0) 70%);pointer-events:none;"></div>
      <svg class="tb-bomb-svg" viewBox="0 0 180 180" style="position:relative;overflow:visible;filter:drop-shadow(0 12px 24px rgba(0,0,0,0.48));">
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
        <path d="M100 44 C112 16, 138 18, 146 34" fill="none" stroke="#e7e5e4" stroke-width="6.5" stroke-linecap="round"/>
        <path d="M100 44 C112 16, 138 18, 146 34" fill="none" stroke="${ribbonAccent}" stroke-width="3" stroke-dasharray="5 6" stroke-linecap="round"/>
        <circle cx="147" cy="35" r="${heat === 'hot' ? '18' : heat === 'warm' ? '13' : '9'}" fill="${pal.main}" opacity="0.58" style="transform-origin:147px 35px;animation:tb-spark ${pal.sparkDur} ease-in-out infinite alternate;"/>
        <circle cx="147" cy="35" r="${heat === 'hot' ? '9' : '6'}" fill="#fef9c3"/>
        <circle cx="158" cy="24" r="${heat === 'hot' ? '4.5' : '3'}" fill="#fde047" style="animation:tb-spark-fly ${pal.sparkDur} ease-out infinite;"/>
        <circle cx="136" cy="18" r="${heat === 'hot' ? '4' : '2.5'}" fill="#fb923c" style="animation:tb-spark-fly ${pal.sparkDur} ease-out 0.1s infinite;"/>
        <rect x="74" y="37" width="32" height="18" rx="6" fill="#475569" stroke="rgba(255,255,255,0.28)" stroke-width="2"/>
        <circle cx="90" cy="104" r="58" fill="url(#tb-shell)" stroke="${pal.main}" stroke-width="${heat === 'hot' ? '6.5' : heat === 'warm' ? '4.5' : '3'}" stroke-opacity="${heat === 'hot' ? '0.98' : heat === 'warm' ? '0.78' : '0.45'}"/>
        <circle cx="90" cy="104" r="56" fill="url(#tb-core)"/>
        <ellipse cx="68" cy="79" rx="16" ry="10" transform="rotate(-28 68 79)" fill="rgba(255,255,255,0.26)"/>
        <text x="90" y="116" text-anchor="middle" font-size="38" style="filter:drop-shadow(0 0 10px rgba(0,0,0,0.5));">${centerIcon}</text>
      </svg>
    </div>`
}

const STYLE_ID = 'tb-stage-styles'

function ensureStyles() {
  ensurePartyStageStyles()
  if (typeof document === 'undefined' || !document.head) return
  if (document.getElementById(STYLE_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = `
    .tb-root {
      background: radial-gradient(circle at 38% 42%, rgba(249,115,22,0.14) 0%, rgba(20,10,18,0.44) 56%, rgba(8,6,14,0.62) 100%);
    }
    .tb-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.56fr) minmax(240px, 0.9fr);
      gap: 12px;
      width: 100%;
      align-items: stretch;
    }
    .tb-stage-card {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }
    .tb-topic-card {
      width: 100%;
      padding: 10px 16px;
      border-radius: 18px;
      text-align: center;
      box-shadow: 0 8px 24px rgba(0,0,0,0.24);
    }
    .tb-topic-title {
      margin-top: 2px;
      font-size: clamp(20px, 2.8vw, 34px);
      font-weight: 900;
      line-height: 1.22;
      color: #fff;
      text-shadow: 0 4px 14px rgba(0,0,0,0.45);
      word-break: break-word;
    }
    .tb-hero-row {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      align-items: center;
      gap: 14px;
      width: 100%;
    }
    .tb-bomb-col {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }
    .tb-bomb-box {
      position: relative;
      width: 146px;
      height: 146px;
      display: grid;
      place-items: center;
      flex-shrink: 0;
    }
    .tb-bomb-svg {
      width: 138px;
      height: 138px;
    }
    .tb-boom-emoji {
      position: relative;
      font-size: 98px;
      line-height: 1;
      filter: drop-shadow(0 0 28px rgba(249,115,22,0.95));
    }
    .tb-wall {
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 9px 12px;
      border-radius: 14px;
      background: rgba(15,23,42,0.48);
      border: 1px solid rgba(255,255,255,0.14);
      max-height: 104px;
      overflow: hidden;
    }
    .tb-wall-list {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      overflow-y: auto;
    }
    .tb-side-card {
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-width: 0;
      min-height: 0;
    }
    .tb-standing-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
      overflow-y: auto;
      max-height: 310px;
    }
    .tb-roster-chip {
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
    .tb-btn-primary {
      cursor: pointer;
      border: 2px solid rgba(254,240,138,0.8);
      border-radius: 12px;
      padding: 8px 14px;
      min-width: 108px;
      min-height: 40px;
      font-size: 14px;
      font-weight: 900;
      color: #fff;
      background: linear-gradient(135deg,#f97316,#e11d48);
      box-shadow: 0 6px 18px rgba(244,63,94,0.38);
    }
    .tb-btn-secondary {
      cursor: pointer;
      border: 1px solid rgba(255,255,255,0.26);
      border-radius: 12px;
      padding: 8px 14px;
      min-width: 100px;
      min-height: 40px;
      font-size: 13px;
      font-weight: 800;
      background: rgba(15,23,42,0.68);
      color: rgba(255,255,255,0.94);
    }
    .tb-btn-primary:hover, .tb-btn-secondary:hover { filter: brightness(1.08); }
    .tb-btn-primary:active, .tb-btn-secondary:active { transform: scale(0.97); }
    .tb-fx {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 6;
    }
    .tb-footer-inner {
      display: flex;
      flex-direction: column;
      gap: 6px;
      width: 100%;
    }
    @container party-stage (min-width: 720px) {
      .tb-root .ps-header { padding-right: var(--ps-safe-top); }
    }
    @container party-stage (max-height: 580px) {
      .tb-bomb-box { width: 118px; height: 118px; }
      .tb-bomb-svg { width: 112px; height: 112px; }
      .tb-boom-emoji { font-size: 76px; }
      .tb-topic-card { padding: 8px 14px; }
      .tb-topic-title { font-size: clamp(18px, 2.5vw, 28px); }
      .tb-wall { max-height: 76px; padding: 6px 10px; }
      .tb-standing-list { max-height: 230px; }
    }
    @container party-stage (max-width: 560px) {
      .tb-grid {
        grid-template-columns: minmax(0, 1fr);
        gap: 8px;
      }
      .tb-hero-row {
        grid-template-columns: minmax(0, 1fr);
        justify-items: center;
        gap: 8px;
      }
      .tb-hero-row > .pa-spotlight {
        width: 100%;
      }
      .tb-bomb-box { width: 120px; height: 120px; }
      .tb-bomb-svg { width: 114px; height: 114px; }
      .tb-boom-emoji { font-size: 80px; }
      .tb-standing-list { max-height: 200px; }
    }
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
      48% { transform: scale(1.22) rotate(6deg); opacity: 1; }
      100% { transform: scale(1) rotate(0deg); opacity: 1; }
    }
    @keyframes tb-screen-shake {
      0%, 100% { transform: translate(0, 0); }
      12% { transform: translate(-12px, 8px); }
      26% { transform: translate(11px, -7px); }
      40% { transform: translate(-9px, -5px); }
      55% { transform: translate(8px, 6px); }
      70% { transform: translate(-5px, 3px); }
      85% { transform: translate(3px, -2px); }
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
  document.head.appendChild(style)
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
  let fxEl: HTMLElement | null = null
  let headerEl: HTMLElement | null = null
  let centerEl: HTMLElement | null = null
  let footerEl: HTMLElement | null = null
  let finished = false
  let tickAcc = 0
  let boomSeq = 0
  let lastBoomSeq = 0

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
    if (!root || !fxEl || !headerEl || !centerEl || !footerEl) return
    const snap = engine.publicSnapshot()
    const isBoom = snap.phase === 'boom' && snap.boom !== null
    const isFinished = snap.phase === 'finished'
    const pal = heatPalette(snap.heat)
    const holder = engine.getHolder()

    const shouldShake = isBoom && lastBoomSeq !== boomSeq
    if (shouldShake) lastBoomSeq = boomSeq
    root.style.animation = shouldShake ? 'tb-screen-shake 0.58s ease-out' : 'none'

    const flashOverlay = shouldShake
      ? '<div style="position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle,rgba(254,240,138,0.88) 0%,rgba(239,68,68,0.68) 54%,rgba(127,29,29,0.28) 100%);animation:tb-flash 0.58s ease-out forwards;"></div>'
      : ''
    const hotEdge = !isBoom && !isFinished && snap.heat !== 'calm'
      ? `<div style="position:absolute;inset:0;pointer-events:none;box-shadow:inset 0 0 ${snap.heat === 'hot' ? '90px rgba(239,68,68,0.6)' : '54px rgba(249,115,22,0.34)'};animation:tb-edge-pulse ${snap.heat === 'hot' ? '0.6s' : '1.4s'} ease-in-out infinite;"></div>`
      : ''
    fxEl.innerHTML = `${hotEdge}${flashOverlay}`

    // 頂部狀態列
    headerEl.innerHTML = `
      <div class="ps-header-group">
        <span class="ps-badge" style="background:linear-gradient(135deg,#f97316,#e11d48);color:#fff;font-size:14px;padding:4px 12px;box-shadow:0 4px 12px rgba(244,63,94,0.36);">💣 定時炸彈</span>
        <span class="ps-badge" style="background:rgba(15,23,42,0.68);border:1px solid rgba(255,255,255,0.18);">第 ${snap.round} / ${snap.totalRounds} 回合</span>
        <span class="ps-badge" style="background:rgba(15,23,42,0.68);border:1px solid rgba(255,255,255,0.18);color:#fde68a;">${escapePartyHtml(themeLabel(snap.theme))}</span>
        <span class="ps-badge" style="background:rgba(15,23,42,0.68);border:1px solid rgba(255,255,255,0.18);color:#bae6fd;">${snap.inputMode === 0 ? '🗣️ 口頭交棒' : '⌨️ 打字作答'}</span>
      </div>
      <div class="ps-header-group">
        <span class="ps-badge" style="background:${pal.badgeBg};border:1px solid ${pal.badgeBorder};color:#fff;">
          ${isBoom ? '💥 引爆！' : isFinished ? '🏆 結算' : `${snap.heat === 'hot' ? '🔥' : snap.heat === 'warm' ? '🟠' : '🟡'} ${heatLabel(snap.heat)}`}
        </span>
      </div>`

    // 已喊過答案動態標籤牆 / 口頭交棒進度牆
    let wallHtml = ''
    if (snap.inputMode === 1) {
      const tags = snap.answers.slice(-24).reverse().map((ans) => `
        <span style="display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:999px;background:rgba(15,23,42,0.7);border:1.5px solid ${escapePartyHtml(ans.hex)}99;font-size:13px;font-weight:800;color:#fff;animation:tb-tag-pop 0.25s ease-out;">
          <span style="width:8px;height:8px;border-radius:999px;background:${escapePartyHtml(ans.hex)};flex:none;"></span>
          <span>${escapePartyHtml(ans.text)}</span>
        </span>`).join('')
      wallHtml = `
        <div class="tb-wall">
          <div style="display:flex;align-items:center;justify-content:space-between;font-size:11px;font-weight:900;letter-spacing:0.06em;color:#fde68a;">
            <span>🏷️ 本回合已喊過答案（嚴禁重複）</span>
            <span>共 ${snap.answers.length} 題</span>
          </div>
          <div class="tb-wall-list">
            ${tags || '<span style="font-size:12px;font-weight:700;color:rgba(255,255,255,0.52);">等待首位持彈者輸入答案…</span>'}
          </div>
        </div>`
    } else {
      const recent = snap.recentPasses.slice(-6).reverse().map((rec) => `
        <span style="display:inline-flex;align-items:center;gap:4px;padding:4px 9px;border-radius:999px;background:rgba(15,23,42,0.66);border:1px solid ${escapePartyHtml(rec.fromHex)}88;font-size:12px;font-weight:800;color:rgba(255,255,255,0.92);">
          <span>${escapePartyHtml(rec.fromEmoji)} ${escapePartyHtml(rec.fromName)}</span>
          <span style="color:#fbbf24;">→</span>
          <span>${escapePartyHtml(rec.toName)}</span>
          ${rec.hostAssisted ? '<span style="font-size:10px;color:#fcd34d;">(房主)</span>' : ''}
        </span>`).join('')
      wallHtml = `
        <div class="tb-wall">
          <div style="display:flex;align-items:center;justify-content:space-between;font-size:11px;font-weight:900;letter-spacing:0.06em;color:#fde68a;">
            <span>🔥 現場口頭接棒紀錄</span>
            <span>本回合已交棒 ${snap.passCount} 次</span>
          </div>
          <div class="tb-wall-list">
            ${recent || '<span style="font-size:12px;font-weight:700;color:rgba(255,255,255,0.52);">喊出符合話題的答案後，立刻按下大按鈕傳給下一位！</span>'}
          </div>
        </div>`
    }

    // 持彈者 / 爆炸受害者 / 冠軍聚光登場卡
    let spotlightHtml = ''
    if (isBoom && snap.boom) {
      const victim = avatarPlayer(snap.boom.victimId, {
        name: snap.boom.victimName,
        emoji: snap.boom.victimEmoji,
        hex: snap.boom.victimHex,
      })
      const nextHint = snap.round >= snap.totalRounds
        ? '即將進入最終頒獎台…'
        : `下一回合將於 ${Math.ceil(engine.boomRemainingSec)} 秒後開始`
      spotlightHtml = renderSpotlightCardHtml(victim, {
        label: '💥 炸彈爆了！',
        subtitle: `引信撐了 ${snap.boom.fuseDurationSec} 秒｜其餘全員存活 +100 分（${nextHint}）`,
        badge: '中彈',
        view: 'full',
        layout: 'hero',
        size: 'sm',
        accentColor: '#fb7185',
        glow: true,
        grayscale: false,
      })
    } else if (isFinished) {
      const champRow = snap.standings[0]
      const champ = avatarPlayer(champRow?.id, {
        name: champRow?.name ?? '比賽結束',
        emoji: champRow?.emoji ?? '🏆',
        hex: champRow?.hex ?? '#facc15',
      })
      spotlightHtml = renderSpotlightCardHtml(champ, {
        label: championLabel(snap.standings, '🏁 最終冠軍'),
        subtitle: champRow ? `總分 ${champRow.score} 分｜僅爆炸 ${champRow.booms} 次` : '全部回合結束',
        badge: champRow ? `${champRow.score} 分` : '結束',
        view: 'full',
        layout: 'hero',
        size: 'sm',
        accentColor: '#facc15',
        glow: true,
      })
    } else {
      const holderPlayer = avatarPlayer(holder?.id, {
        name: holder?.name ?? '等待玩家',
        emoji: holder?.emoji ?? '💣',
        hex: holder?.hex ?? pal.main,
      })
      spotlightHtml = renderSpotlightCardHtml(holderPlayer, {
        label: '💣 目前持彈',
        subtitle: snap.inputMode === 0 ? '口頭喊出答案後，按大按鈕交棒！' : '正在手機輸入不重複答案…',
        badge: snap.inputMode === 0 ? '快傳' : '打字中',
        view: 'full',
        layout: 'hero',
        size: 'sm',
        accentColor: '#fbbf24',
        glow: true,
      })
    }

    // 右側玩家順位榜（附真實 3D 角色頭像）
    const standingsHtml = snap.standings.map((row) => {
      const rankBadge = row.rank === 1 ? '🥇' : row.rank === 2 ? '🥈' : row.rank === 3 ? '🥉' : `${row.rank}`
      const isVictim = isBoom && snap.boom?.victimId === row.id
      const isOut = isVictim || !row.online
      const pObj = avatarPlayer(row.id, { name: row.name, emoji: row.emoji, hex: row.hex })
      const cardStyle = row.isHolder
        ? `border:2px solid ${pal.main};background:rgba(239,68,68,0.24);box-shadow:0 0 16px ${pal.glow};`
        : isVictim
          ? 'border:2px solid #fb7185;background:rgba(127,29,29,0.4);'
          : row.rank === 1 && row.score > 0
            ? 'border:1px solid rgba(250,204,21,0.52);background:rgba(250,204,21,0.12);'
            : 'border:1px solid rgba(255,255,255,0.12);background:rgba(15,23,42,0.5);'
      return `
        <div style="display:flex;align-items:center;gap:8px;padding:6px 9px;border-radius:12px;${cardStyle}${row.online ? '' : 'opacity:0.65;'}">
          <span style="width:20px;text-align:center;font-size:13px;font-weight:900;color:#fde68a;flex:none;">${rankBadge}</span>
          ${renderAvatarHtml(pObj, { size: 36, glow: row.isHolder, grayscale: isOut })}
          <div style="flex:1;min-width:0;display:flex;align-items:center;gap:5px;">
            <span style="font-size:14px;font-weight:900;line-height:1.2;color:#fff;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word;">${escapePartyHtml(row.name)}</span>
            ${row.isHolder ? '<span style="font-size:10px;font-weight:900;padding:1px 6px;border-radius:999px;background:#ef4444;color:#fff;flex:none;">💣</span>' : ''}
            ${isVictim ? '<span style="font-size:10px;font-weight:900;padding:1px 6px;border-radius:999px;background:#fb7185;color:#fff;flex:none;">💥</span>' : ''}
            ${!row.online ? '<span style="font-size:10px;font-weight:800;padding:1px 5px;border-radius:999px;background:rgba(148,163,184,0.3);color:#e2e8f0;flex:none;">離線</span>' : ''}
          </div>
          <span style="font-size:11px;font-weight:800;color:${row.booms > 0 ? '#fda4af' : 'rgba(255,255,255,0.48)'};white-space:nowrap;">💥×${row.booms}</span>
          <span style="font-family:ui-monospace,monospace;font-size:16px;font-weight:900;color:#fef08a;min-width:36px;text-align:right;">${row.score}</span>
        </div>`
    }).join('')

    centerEl.innerHTML = `
      <div class="tb-grid">
        <div class="ps-card tb-stage-card" style="border-color:${snap.heat === 'hot' ? 'rgba(248,113,113,0.55)' : 'rgba(255,255,255,0.16)'};">
          <div class="tb-topic-card" style="background:linear-gradient(135deg,rgba(249,115,22,0.22),rgba(225,29,72,0.22));border:1.5px solid ${pal.badgeBorder};">
            <div style="font-size:12px;font-weight:900;letter-spacing:0.1em;color:#fde68a;">
              ${escapePartyHtml(snap.topic.icon)} ${escapePartyHtml(snap.topic.pack)}
            </div>
            <div class="tb-topic-title">${escapePartyHtml(snap.topic.text)}</div>
          </div>

          <div class="tb-hero-row">
            <div class="tb-bomb-col">
              ${renderBombSvg(snap.heat, isBoom, snap.theme)}
              <div style="font-size:11px;font-weight:900;letter-spacing:0.12em;color:${isBoom ? '#fecdd3' : pal.fuse};text-align:center;">
                ${isBoom ? 'BOOM!' : snap.heat === 'hot' ? '隨時引爆！' : snap.heat === 'warm' ? '溫度急升' : '引信保密燃燒中…'}
              </div>
            </div>
            ${spotlightHtml}
          </div>

          ${wallHtml}
        </div>

        <div class="ps-card tb-side-card">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
            <span style="font-size:14px;font-weight:900;color:#fde68a;">🏆 存活與得分榜</span>
            <span style="font-size:11px;font-weight:800;color:#86efac;">存活 +100</span>
          </div>
          <div class="tb-standing-list">${standingsHtml}</div>
          <div style="padding:7px 10px;border-radius:10px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.1);font-size:11px;font-weight:700;color:rgba(255,255,255,0.78);line-height:1.4;">
            引信保密（12～28 秒隨機），爆炸當下持彈者記 1 次爆炸，其餘全員存活 +100 分。
          </div>
        </div>
      </div>`

    // 底部列：操作按鈕 + 角色頭像條
    const rosterHtml = snap.standings.map((row) => {
      const isVictim = isBoom && snap.boom?.victimId === row.id
      const isOut = isVictim || !row.online
      const pObj = avatarPlayer(row.id, { name: row.name, emoji: row.emoji, hex: row.hex })
      return `
        <div class="tb-roster-chip" style="${row.isHolder ? `border-color:${pal.main};background:rgba(239,68,68,0.28);` : ''}">
          ${renderAvatarHtml(pObj, { size: 36, glow: row.isHolder, grayscale: isOut })}
          <span>${escapePartyHtml(row.name)}</span>
          <span style="color:#fde68a;font-family:ui-monospace,monospace;">${row.score}</span>
        </div>`
    }).join('')

    footerEl.innerHTML = `
      <div class="tb-footer-inner">
        <div class="ps-actions">
          ${!isFinished && snap.inputMode === 0 ? '<button type="button" data-act="host-pass" class="ps-btn tb-btn-primary">💣 交給下一位</button>' : ''}
          ${!isFinished ? '<button type="button" data-act="finish" class="ps-btn tb-btn-secondary">🏁 立即結算</button>' : ''}
        </div>
        <div class="ps-roster-strip">${rosterHtml}</div>
      </div>`
  }

  function finishNow() {
    if (finished) return
    finished = true
    engine.forceFinish()
    syncPlayers()
    render()
    ctx.audio.victory()
    ctx.audio.stopBgm?.()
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
      ensureStyles()

      root = document.createElement('div')
      root.className = 'ps-root tb-root'
      root.style.cssText = 'position:absolute;inset:0;z-index:2;'

      fxEl = document.createElement('div')
      fxEl.className = 'tb-fx'

      headerEl = document.createElement('header')
      headerEl.className = 'ps-header'

      const mainEl = document.createElement('main')
      mainEl.className = 'ps-main'

      centerEl = document.createElement('div')
      centerEl.className = 'ps-center'
      mainEl.appendChild(centerEl)

      footerEl = document.createElement('footer')
      footerEl.className = 'ps-footer'

      root.appendChild(fxEl)
      root.appendChild(headerEl)
      root.appendChild(mainEl)
      root.appendChild(footerEl)
      ctx.stage.appendChild(root)

      ctx.addListener(root, 'click', (e: MouseEvent) => {
        const btn = (e.target as HTMLElement | null)?.closest('[data-act]') as HTMLElement | null
        if (btn?.dataset.act) handleHostAction(btn.dataset.act)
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
      fxEl = null
      headerEl = null
      centerEl = null
      footerEl = null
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
