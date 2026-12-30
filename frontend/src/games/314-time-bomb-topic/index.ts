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
      max-height: 100%;
      overflow: hidden;
    }
    .tb-standing-list {
      flex: 1 1 auto;
      min-height: 0;
      max-height: none;
      display: flex;
      flex-direction: column;
      gap: 6px;
      overflow-y: auto;
    }
    .tb-standing-dense {
      gap: 5px;
    }
    .tb-standing-card {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 9px;
      border-radius: 12px;
    }
    .tb-standing-name {
      font-size: 14px;
      font-weight: 900;
      line-height: 1.2;
      color: #fff;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      word-break: break-word;
    }
    .tb-standing-meta {
      flex-shrink: 0;
      white-space: nowrap;
    }
    .tb-side-tip {
      padding: 7px 10px;
      border-radius: 10px;
      background: rgba(255,255,255,0.06);
      border: 1px solid rgba(255,255,255,0.1);
      font-size: 11px;
      font-weight: 700;
      color: rgba(255,255,255,0.78);
      line-height: 1.4;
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
      min-width: 0;
      max-width: clamp(138px, 11.5cqw, 210px);
    }
    .tb-roster-name {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .tb-roster-score {
      flex-shrink: 0;
      color: #fde68a;
      font-family: ui-monospace, monospace;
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
    @container party-stage (min-width: 1180px) and (min-height: 680px) {
      .tb-root .ps-header { padding-top: 12px; padding-bottom: 12px; padding-left: 20px; }
      .tb-root .ps-header .ps-badge { font-size: clamp(16px, 1.2cqw, 20px); padding: 6px 14px; }
      .tb-root .ps-center { max-width: min(95%, 1600px); }
      .tb-grid { grid-template-columns: minmax(0, 1.56fr) minmax(300px, 0.92fr); gap: 18px; }
      .tb-topic-card { padding: clamp(12px, 1.9cqh, 20px) 22px; }
      .tb-topic-title { font-size: clamp(30px, 3cqw, 46px); }
      .tb-bomb-box { width: clamp(146px, 24cqh, 196px); height: clamp(146px, 24cqh, 196px); }
      .tb-bomb-svg { width: clamp(138px, 22.5cqh, 184px); height: clamp(138px, 22.5cqh, 184px); }
      .tb-wall { max-height: clamp(92px, 17cqh, 148px); padding: 10px 14px; }
      .tb-standing-list { max-height: none; gap: 8px; }
      .tb-standing-dense { gap: 5px; }
      .tb-btn-primary, .tb-btn-secondary { min-height: clamp(44px, 6.2cqh, 54px); font-size: clamp(16px, 1.25cqw, 20px); }
      .tb-roster-chip { font-size: clamp(14px, 1.05cqw, 17px); max-width: clamp(138px, 11.5cqw, 210px); }
    }
    /* 1280×720、1366×768 也符合上面的大螢幕規則，緊湊尺寸要放在它後面才會生效 */
    @container party-stage (min-width: 1180px) and (min-height: 680px) and (max-height: 860px) {
      .tb-side-card { padding: 8px 10px; gap: 5px; }
      .tb-standing-dense { gap: 3px; }
      .tb-standing-dense .tb-standing-card { padding: 4px 8px; gap: 6px; border-radius: 10px; }
      .tb-standing-dense .pa-avatar { width: 26px !important; height: 26px !important; }
      .tb-standing-dense .tb-standing-name { font-size: 13px; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .tb-side-tip { padding: 4px 8px; font-size: 11px; line-height: 1.25; }
      .tb-roster-chip { padding: 2px 7px 2px 4px; gap: 4px; }
      .tb-roster-chip .pa-avatar { width: 26px !important; height: 26px !important; }
    }
    /* 1024×576：8 人清單不限高，改用緊湊列距 */
    @container party-stage (min-width: 900px) and (min-height: 480px) and (max-height: 580px) {
      .tb-side-card { padding: 8px 10px; gap: 5px; }
      .tb-standing-list { max-height: none; }
      .tb-standing-dense { gap: 2px; }
      .tb-standing-dense .tb-standing-card { padding: 2px 8px; gap: 6px; border-radius: 9px; }
      .tb-standing-dense .pa-avatar { width: 22px !important; height: 22px !important; }
      .tb-standing-dense .tb-standing-name { font-size: 13px; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .tb-side-tip { padding: 4px 8px; line-height: 1.25; }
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
  let stageCardEl: HTMLElement | null = null
  let headerRoundEl: HTMLElement | null = null
  let headerThemeEl: HTMLElement | null = null
  let headerModeEl: HTMLElement | null = null
  let headerHeatEl: HTMLElement | null = null
  let topicCardEl: HTMLElement | null = null
  let topicMetaEl: HTMLElement | null = null
  let topicTitleEl: HTMLElement | null = null
  let bombHostEl: HTMLElement | null = null
  let bombHintEl: HTMLElement | null = null
  let spotlightHostEl: HTMLElement | null = null
  let wallTitleEl: HTMLElement | null = null
  let wallCountEl: HTMLElement | null = null
  let wallListEl: HTMLElement | null = null
  let wallEmptyEl: HTMLElement | null = null
  let standingListEl: HTMLElement | null = null
  let btnHostPass: HTMLButtonElement | null = null
  let btnFinish: HTMLButtonElement | null = null
  let rosterStripEl: HTMLElement | null = null

  let finished = false
  let tickAcc = 0
  let boomSeq = 0
  let lastFxKey = ''
  let lastBombKey = ''
  let lastSpotKey = ''
  let lastWallRound = -1
  let lastWallMode = -1
  let lastRosterKey = ''
  const wallNodes = new Map<number, HTMLElement>()
  const standingNodes = new Map<string, HTMLElement>()
  const standingKeys = new Map<string, string>()

  function buildSkeleton() {
    if (!headerEl || !centerEl || !footerEl) return
    headerEl.innerHTML = `
      <div class="ps-header-group">
        <span class="ps-badge" style="background:linear-gradient(135deg,#f97316,#e11d48);color:#fff;font-size:14px;padding:4px 12px;box-shadow:0 4px 12px rgba(244,63,94,0.36);">💣 定時炸彈</span>
        <span class="ps-badge" data-tb-round style="background:rgba(15,23,42,0.68);border:1px solid rgba(255,255,255,0.18);"></span>
        <span class="ps-badge" data-tb-theme style="background:rgba(15,23,42,0.68);border:1px solid rgba(255,255,255,0.18);color:#fde68a;"></span>
        <span class="ps-badge" data-tb-mode style="background:rgba(15,23,42,0.68);border:1px solid rgba(255,255,255,0.18);color:#bae6fd;"></span>
      </div>
      <div class="ps-header-group">
        <span class="ps-badge" data-tb-heat style="color:#fff;"></span>
      </div>`

    centerEl.innerHTML = `
      <div class="tb-grid">
        <div class="ps-card tb-stage-card" data-tb-stage-card>
          <div class="tb-topic-card" data-tb-topic-card style="background:linear-gradient(135deg,rgba(249,115,22,0.22),rgba(225,29,72,0.22));">
            <div data-tb-topic-meta style="font-size:12px;font-weight:900;letter-spacing:0.1em;color:#fde68a;"></div>
            <div class="tb-topic-title" data-tb-topic-title></div>
          </div>

          <div class="tb-hero-row">
            <div class="tb-bomb-col">
              <div data-tb-bomb-host></div>
              <div data-tb-bomb-hint style="font-size:11px;font-weight:900;letter-spacing:0.12em;text-align:center;"></div>
            </div>
            <div data-tb-spot-host style="min-width:0;width:100%;"></div>
          </div>

          <div class="tb-wall">
            <div style="display:flex;align-items:center;justify-content:space-between;font-size:11px;font-weight:900;letter-spacing:0.06em;color:#fde68a;">
              <span data-tb-wall-title></span>
              <span data-tb-wall-count></span>
            </div>
            <div class="tb-wall-list" data-tb-wall-list>
              <span data-tb-wall-empty style="font-size:12px;font-weight:700;color:rgba(255,255,255,0.52);"></span>
            </div>
          </div>
        </div>

        <div class="ps-card tb-side-card">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
            <span style="font-size:14px;font-weight:900;color:#fde68a;">🏆 存活與得分榜</span>
            <span style="font-size:11px;font-weight:800;color:#86efac;">存活 +100</span>
          </div>
          <div class="tb-standing-list" data-tb-standing-list></div>
          <div class="tb-side-tip">
            引信保密（12～28 秒隨機），爆炸當下持彈者記 1 次爆炸，其餘全員存活 +100 分。
          </div>
        </div>
      </div>`

    footerEl.innerHTML = `
      <div class="tb-footer-inner">
        <div class="ps-actions">
          <button type="button" data-act="host-pass" class="ps-btn tb-btn-primary">💣 交給下一位</button>
          <button type="button" data-act="finish" class="ps-btn tb-btn-secondary">🏁 立即結算</button>
        </div>
        <div class="ps-roster-strip" data-tb-roster-strip></div>
      </div>`

    stageCardEl = centerEl.querySelector('[data-tb-stage-card]')
    headerRoundEl = headerEl.querySelector('[data-tb-round]')
    headerThemeEl = headerEl.querySelector('[data-tb-theme]')
    headerModeEl = headerEl.querySelector('[data-tb-mode]')
    headerHeatEl = headerEl.querySelector('[data-tb-heat]')
    topicCardEl = centerEl.querySelector('[data-tb-topic-card]')
    topicMetaEl = centerEl.querySelector('[data-tb-topic-meta]')
    topicTitleEl = centerEl.querySelector('[data-tb-topic-title]')
    bombHostEl = centerEl.querySelector('[data-tb-bomb-host]')
    bombHintEl = centerEl.querySelector('[data-tb-bomb-hint]')
    spotlightHostEl = centerEl.querySelector('[data-tb-spot-host]')
    wallTitleEl = centerEl.querySelector('[data-tb-wall-title]')
    wallCountEl = centerEl.querySelector('[data-tb-wall-count]')
    wallListEl = centerEl.querySelector('[data-tb-wall-list]')
    wallEmptyEl = centerEl.querySelector('[data-tb-wall-empty]')
    standingListEl = centerEl.querySelector('[data-tb-standing-list]')
    btnHostPass = footerEl.querySelector('[data-act="host-pass"]')
    btnFinish = footerEl.querySelector('[data-act="finish"]')
    rosterStripEl = footerEl.querySelector('[data-tb-roster-strip]')
  }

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

    // 整個引爆階段都掛著同一個動畫（只播一次）；引爆後有人斷線或倒數更新重畫時，震動與閃光才不會被中途清掉
    root.style.animation = isBoom ? 'tb-screen-shake 0.58s ease-out' : 'none'

    const fxKey = `${isFinished}|${isBoom ? `boom${boomSeq}` : snap.heat}`
    if (fxKey !== lastFxKey) {
      lastFxKey = fxKey
      const flashOverlay = isBoom
        ? '<div style="position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle,rgba(254,240,138,0.88) 0%,rgba(239,68,68,0.68) 54%,rgba(127,29,29,0.28) 100%);animation:tb-flash 0.58s ease-out forwards;"></div>'
        : ''
      const hotEdge = !isBoom && !isFinished && snap.heat !== 'calm'
        ? `<div style="position:absolute;inset:0;pointer-events:none;box-shadow:inset 0 0 ${snap.heat === 'hot' ? '90px rgba(239,68,68,0.6)' : '54px rgba(249,115,22,0.34)'};animation:tb-edge-pulse ${snap.heat === 'hot' ? '0.6s' : '1.4s'} ease-in-out infinite;"></div>`
        : ''
      fxEl.innerHTML = `${hotEdge}${flashOverlay}`
    }

    if (headerRoundEl) headerRoundEl.textContent = `第 ${snap.round} / ${snap.totalRounds} 回合`
    if (headerThemeEl) headerThemeEl.textContent = themeLabel(snap.theme)
    if (headerModeEl) headerModeEl.textContent = snap.inputMode === 0 ? '🗣️ 口頭交棒' : '⌨️ 打字作答'
    if (headerHeatEl) {
      headerHeatEl.style.background = pal.badgeBg
      headerHeatEl.style.border = `1px solid ${pal.badgeBorder}`
      headerHeatEl.textContent = isBoom ? '💥 引爆！' : isFinished ? '🏆 結算' : `${snap.heat === 'hot' ? '🔥' : snap.heat === 'warm' ? '🟠' : '🟡'} ${heatLabel(snap.heat)}`
    }
    if (stageCardEl) stageCardEl.style.borderColor = snap.heat === 'hot' ? 'rgba(248,113,113,0.55)' : 'rgba(255,255,255,0.16)'
    if (topicCardEl) topicCardEl.style.border = `1.5px solid ${pal.badgeBorder}`
    if (topicMetaEl) topicMetaEl.textContent = `${snap.topic.icon} ${snap.topic.pack}`
    if (topicTitleEl) topicTitleEl.textContent = snap.topic.text

    const bombKey = `${snap.heat}|${isBoom}|${snap.theme}`
    if (bombHostEl && bombKey !== lastBombKey) {
      lastBombKey = bombKey
      bombHostEl.innerHTML = renderBombSvg(snap.heat, isBoom, snap.theme)
    }
    if (bombHintEl) {
      bombHintEl.style.color = isBoom ? '#fecdd3' : pal.fuse
      bombHintEl.textContent = isBoom ? 'BOOM!' : snap.heat === 'hot' ? '隨時引爆！' : snap.heat === 'warm' ? '溫度急升' : '引信保密燃燒中…'
    }

    // 聚光卡僅在狀態變化時更新
    if (spotlightHostEl) {
      const boomSec = isBoom ? Math.ceil(engine.boomRemainingSec) : 0
      const champRow = snap.standings[0]
      const spotKey = `${snap.phase}|${snap.round}|${holder?.id ?? ''}|${snap.boom?.victimId ?? ''}|${boomSec}|${champRow?.id ?? ''}|${champRow?.score ?? 0}`
      if (spotKey !== lastSpotKey) {
        lastSpotKey = spotKey
        if (isBoom && snap.boom) {
          const victim = avatarPlayer(snap.boom.victimId, {
            name: snap.boom.victimName,
            emoji: snap.boom.victimEmoji,
            hex: snap.boom.victimHex,
          })
          const nextHint = snap.round >= snap.totalRounds
            ? '即將進入最終頒獎台…'
            : `下一回合將於 ${boomSec} 秒後開始`
          spotlightHostEl.innerHTML = renderSpotlightCardHtml(victim, {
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
          const champ = avatarPlayer(champRow?.id, {
            name: champRow?.name ?? '比賽結束',
            emoji: champRow?.emoji ?? '🏆',
            hex: champRow?.hex ?? '#facc15',
          })
          spotlightHostEl.innerHTML = renderSpotlightCardHtml(champ, {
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
          spotlightHostEl.innerHTML = renderSpotlightCardHtml(holderPlayer, {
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
      }
    }

    // 詞牆增量 prepend，保留既有詞條與 scrollTop
    if (wallBoxRefsValid()) {
      const savedScroll = wallListEl!.scrollTop
      if (lastWallRound !== snap.round || lastWallMode !== snap.inputMode) {
        lastWallRound = snap.round
        lastWallMode = snap.inputMode
        for (const el of wallNodes.values()) el.remove()
        wallNodes.clear()
      }
      if (snap.inputMode === 1) {
        wallTitleEl!.textContent = '🏷️ 本回合已喊過答案（嚴禁重複）'
        wallCountEl!.textContent = `共 ${snap.answers.length} 題`
        wallEmptyEl!.textContent = '等待首位持彈者輸入答案…'
        const visible = snap.answers.slice(-24)
        const keepIds = new Set(visible.map((a) => a.id))
        for (const [id, el] of wallNodes) {
          if (!keepIds.has(id)) {
            el.remove()
            wallNodes.delete(id)
          }
        }
        for (const ans of visible) {
          if (wallNodes.has(ans.id)) continue
          const tag = document.createElement('span')
          tag.dataset.tbAnswerId = String(ans.id)
          tag.style.cssText = `display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:999px;background:rgba(15,23,42,0.7);border:1.5px solid ${escapePartyHtml(ans.hex)}99;font-size:13px;font-weight:800;color:#fff;animation:tb-tag-pop 0.25s ease-out;`
          tag.innerHTML = `<span style="width:8px;height:8px;border-radius:999px;background:${escapePartyHtml(ans.hex)};flex:none;"></span><span>${escapePartyHtml(ans.text)}</span>`
          wallNodes.set(ans.id, tag)
          wallListEl!.prepend(tag)
        }
        wallEmptyEl!.style.display = visible.length === 0 ? '' : 'none'
      } else {
        wallTitleEl!.textContent = '🔥 現場口頭接棒紀錄'
        wallCountEl!.textContent = `本回合已交棒 ${snap.passCount} 次`
        wallEmptyEl!.textContent = '喊出符合話題的答案後，立刻按下大按鈕傳給下一位！'
        const visible = snap.recentPasses.slice(-6)
        const keepIds = new Set(visible.map((r) => r.id))
        for (const [id, el] of wallNodes) {
          if (!keepIds.has(id)) {
            el.remove()
            wallNodes.delete(id)
          }
        }
        for (const rec of visible) {
          if (wallNodes.has(rec.id)) continue
          const tag = document.createElement('span')
          tag.dataset.tbPassId = String(rec.id)
          tag.style.cssText = `display:inline-flex;align-items:center;gap:4px;padding:4px 9px;border-radius:999px;background:rgba(15,23,42,0.66);border:1px solid ${escapePartyHtml(rec.fromHex)}88;font-size:12px;font-weight:800;color:rgba(255,255,255,0.92);`
          tag.innerHTML = `<span>${escapePartyHtml(rec.fromEmoji)} ${escapePartyHtml(rec.fromName)}</span><span style="color:#fbbf24;">→</span><span>${escapePartyHtml(rec.toName)}</span>${rec.hostAssisted ? '<span style="font-size:10px;color:#fcd34d;">(房主)</span>' : ''}`
          wallNodes.set(rec.id, tag)
          wallListEl!.prepend(tag)
        }
        wallEmptyEl!.style.display = visible.length === 0 ? '' : 'none'
      }
      wallListEl!.scrollTop = savedScroll
    }

    // 右側玩家順位榜（複用節點保留 scrollTop）
    if (standingListEl) {
      standingListEl.classList.toggle('tb-standing-dense', snap.standings.length >= 7)
      const list = standingListEl
      const savedSideScroll = list.scrollTop
      const activeIds = new Set<string>()
      snap.standings.forEach((row, idx) => {
        activeIds.add(row.id)
        const isVictim = isBoom && snap.boom?.victimId === row.id
        const rKey = `${row.rank}|${row.score}|${row.booms}|${row.isHolder}|${isVictim}|${row.online}|${snap.heat}`
        let el = standingNodes.get(row.id)
        if (!el || standingKeys.get(row.id) !== rKey) {
          const rankBadge = row.rank === 1 ? '🥇' : row.rank === 2 ? '🥈' : row.rank === 3 ? '🥉' : `${row.rank}`
          const isOut = isVictim || !row.online
          const pObj = avatarPlayer(row.id, { name: row.name, emoji: row.emoji, hex: row.hex })
          const cardStyle = row.isHolder
            ? `border:2px solid ${pal.main};background:rgba(239,68,68,0.24);box-shadow:0 0 16px ${pal.glow};`
            : isVictim
              ? 'border:2px solid #fb7185;background:rgba(127,29,29,0.4);'
              : row.rank === 1 && row.score > 0
                ? 'border:1px solid rgba(250,204,21,0.52);background:rgba(250,204,21,0.12);'
                : 'border:1px solid rgba(255,255,255,0.12);background:rgba(15,23,42,0.5);'
          const tmp = document.createElement('div')
          tmp.innerHTML = `
            <div class="tb-standing-card" style="${cardStyle}${row.online ? '' : 'opacity:0.65;'}">
              <span style="width:20px;text-align:center;font-size:13px;font-weight:900;color:#fde68a;flex:none;">${rankBadge}</span>
              ${renderAvatarHtml(pObj, { size: 36, glow: row.isHolder, grayscale: isOut })}
              <div style="flex:1;min-width:0;display:flex;align-items:center;gap:5px;">
                <span class="tb-standing-name">${escapePartyHtml(row.name)}</span>
                ${row.isHolder ? '<span style="font-size:10px;font-weight:900;padding:1px 6px;border-radius:999px;background:#ef4444;color:#fff;flex:none;">💣</span>' : ''}
                ${isVictim ? '<span style="font-size:10px;font-weight:900;padding:1px 6px;border-radius:999px;background:#fb7185;color:#fff;flex:none;">💥</span>' : ''}
                ${!row.online ? '<span style="font-size:10px;font-weight:800;padding:1px 5px;border-radius:999px;background:rgba(148,163,184,0.3);color:#e2e8f0;flex:none;">離線</span>' : ''}
              </div>
              <span class="tb-standing-meta" style="font-size:11px;font-weight:800;color:${row.booms > 0 ? '#fda4af' : 'rgba(255,255,255,0.48)'};">💥×${row.booms}</span>
              <span class="tb-standing-meta" style="font-family:ui-monospace,monospace;font-size:16px;font-weight:900;color:#fef08a;min-width:36px;text-align:right;">${row.score}</span>
            </div>`.trim()
          const fresh = tmp.firstElementChild as HTMLElement
          if (!el) {
            el = fresh
            standingNodes.set(row.id, el)
            list.appendChild(el)
          } else {
            el.setAttribute('style', fresh.getAttribute('style') ?? '')
            el.innerHTML = fresh.innerHTML
          }
          standingKeys.set(row.id, rKey)
        }
        el.style.order = String(idx)
      })
      for (const [id, el] of standingNodes) {
        if (!activeIds.has(id)) {
          el.remove()
          standingNodes.delete(id)
          standingKeys.delete(id)
        }
      }
      standingListEl.scrollTop = savedSideScroll
    }

    if (btnHostPass) btnHostPass.style.display = !isFinished && snap.inputMode === 0 ? '' : 'none'
    if (btnFinish) btnFinish.style.display = !isFinished ? '' : 'none'

    if (rosterStripEl) {
      const rosterKey = snap.standings.map((r) => `${r.id}:${r.score}:${r.isHolder}:${isBoom && snap.boom?.victimId === r.id}:${r.online}`).join('|') + `|${snap.heat}`
      if (rosterKey !== lastRosterKey) {
        lastRosterKey = rosterKey
        rosterStripEl.innerHTML = snap.standings.map((row) => {
          const isVictim = isBoom && snap.boom?.victimId === row.id
          const isOut = isVictim || !row.online
          const pObj = avatarPlayer(row.id, { name: row.name, emoji: row.emoji, hex: row.hex })
          return `
            <div class="tb-roster-chip" style="${row.isHolder ? `border-color:${pal.main};background:rgba(239,68,68,0.28);` : ''}">
              ${renderAvatarHtml(pObj, { size: 36, glow: row.isHolder, grayscale: isOut })}
              <span class="tb-roster-name">${escapePartyHtml(row.name)}</span>
              <span class="tb-roster-score">${row.score}</span>
            </div>`
        }).join('')
      }
    }
  }

  function wallBoxRefsValid(): boolean {
    return Boolean(wallTitleEl && wallCountEl && wallListEl && wallEmptyEl)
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
      buildSkeleton()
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
      stageCardEl = null
      headerRoundEl = null
      headerThemeEl = null
      headerModeEl = null
      headerHeatEl = null
      topicCardEl = null
      topicMetaEl = null
      topicTitleEl = null
      bombHostEl = null
      bombHintEl = null
      spotlightHostEl = null
      wallTitleEl = null
      wallCountEl = null
      wallListEl = null
      wallEmptyEl = null
      standingListEl = null
      btnHostPass = null
      btnFinish = null
      rosterStripEl = null
      wallNodes.clear()
      standingNodes.clear()
      standingKeys.clear()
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
