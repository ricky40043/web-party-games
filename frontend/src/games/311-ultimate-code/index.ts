import { championLabel } from '@/sdk/ranks'
import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput, type RosterPlayer } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import { ensurePartyStageStyles } from '@/sdk/party-stage'
import { escapePartyHtml, renderAvatarHtml, renderSpotlightCardHtml, type PartyAvatarPlayer } from '@/sdk/party-avatar'
import { UltimateCodeEngine, type GuessDirection } from './logic'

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
      <div class="uc-bomb-wrap" style="${shakeAnim}">
        <div class="uc-bomb-halo" style="background:radial-gradient(circle,rgba(254,240,138,0.92) 0%,rgba(249,115,22,0.72) 45%,rgba(239,68,68,0) 75%);"></div>
        <div class="uc-boom-emoji">💥</div>
      </div>`
  }

  const coreOpacity = (0.18 + tension * 0.58).toFixed(2)
  const sparkRadius = (9 + tension * 6).toFixed(1)
  return `
    <div class="uc-bomb-wrap" style="${shakeAnim}">
      <div class="uc-bomb-halo" style="background:radial-gradient(circle,${heat.glow} 0%,rgba(0,0,0,0) 72%);"></div>
      <svg class="uc-bomb-svg" viewBox="0 0 140 140" style="filter:drop-shadow(0 10px 20px rgba(0,0,0,0.45));">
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
        <path d="M78 36 C86 14, 108 16, 114 28" fill="none" stroke="#d6d3d1" stroke-width="5.5" stroke-linecap="round"/>
        <path d="M78 36 C86 14, 108 16, 114 28" fill="none" stroke="${heat.main}" stroke-width="2.5" stroke-dasharray="4 5" stroke-linecap="round"/>
        <circle cx="115" cy="28" r="${sparkRadius}" fill="${heat.main}" opacity="0.55" style="animation:uc-spark 0.35s ease-in-out infinite alternate;transform-origin:115px 28px;"/>
        <circle cx="115" cy="28" r="5" fill="#fef9c3"/>
        <rect x="57" y="29" width="26" height="14" rx="5" fill="#475569" stroke="rgba(255,255,255,0.22)" stroke-width="2"/>
        <circle cx="70" cy="80" r="46" fill="url(#uc-metal)" stroke="${heat.main}" stroke-width="${(2.5 + tension * 3.5).toFixed(1)}" stroke-opacity="${(0.38 + tension * 0.62).toFixed(2)}"/>
        <circle cx="70" cy="80" r="44" fill="url(#uc-core)"/>
        <ellipse cx="52" cy="60" rx="13" ry="8" transform="rotate(-28 52 60)" fill="rgba(255,255,255,0.28)"/>
        <text x="70" y="90" text-anchor="middle" fill="#fff" font-size="28" font-weight="900" font-family="ui-monospace,SFMono-Regular,monospace" opacity="0.92">${Math.round(tension * 100)}%</text>
      </svg>
    </div>`
}

const STYLE_ID = 'uc-stage-styles'

function ensureStyles() {
  if (typeof document === 'undefined' || !document.head) return
  if (document.getElementById(STYLE_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = `
    @keyframes uc-bomb-breathe {
      0%, 100% { transform: scale(1); }
      50% { transform: scale(1.05); }
    }
    @keyframes uc-bomb-jitter {
      0% { transform: scale(1.02) rotate(-3deg) translate(-1px, 1px); }
      25% { transform: scale(1.07) rotate(3deg) translate(2px, -1px); }
      50% { transform: scale(1.03) rotate(-2deg) translate(-2px, 0px); }
      75% { transform: scale(1.08) rotate(2deg) translate(1px, 1px); }
      100% { transform: scale(1.02) rotate(-3deg) translate(-1px, 1px); }
    }
    @keyframes uc-spark {
      from { transform: scale(0.75); opacity: 0.45; }
      to { transform: scale(1.3); opacity: 0.95; }
    }
    @keyframes uc-boom-burst {
      0% { transform: scale(0.4) rotate(-12deg); opacity: 0.4; }
      45% { transform: scale(1.24) rotate(6deg); opacity: 1; }
      100% { transform: scale(1) rotate(0deg); opacity: 1; }
    }
    @keyframes uc-screen-shake {
      0%, 100% { transform: translate(0, 0); }
      15% { transform: translate(-10px, 7px); }
      30% { transform: translate(9px, -6px); }
      45% { transform: translate(-8px, -5px); }
      60% { transform: translate(7px, 5px); }
      75% { transform: translate(-3px, 2px); }
      90% { transform: translate(2px, -1px); }
    }
    @keyframes uc-flash {
      0% { opacity: 0.78; }
      100% { opacity: 0; }
    }
    @keyframes uc-pop {
      0% { transform: scale(1.22); filter: brightness(1.4); }
      100% { transform: scale(1); filter: brightness(1); }
    }
    .uc-stage-root {
      background: radial-gradient(circle at 42% 40%, rgba(251,146,60,0.14) 0%, rgba(15,23,42,0.52) 56%, rgba(8,10,20,0.68) 100%);
    }
    .uc-stage-root .ps-header {
      padding-right: 76px;
    }
    .uc-stage-root.uc-shake {
      animation: uc-screen-shake 0.56s ease-out;
    }
    .uc-flash-layer {
      position: absolute;
      inset: 0;
      z-index: 5;
      pointer-events: none;
      background: radial-gradient(circle, rgba(254,240,138,0.85) 0%, rgba(239,68,68,0.65) 55%, rgba(127,29,29,0.22) 100%);
      animation: uc-flash 0.55s ease-out forwards;
    }
    .uc-arena-card {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 14px 18px;
      min-height: 0;
    }
    .uc-side-col {
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-width: 0;
      min-height: 0;
    }
    .uc-bomb-wrap {
      position: relative;
      width: 112px;
      height: 112px;
      display: grid;
      place-items: center;
      flex-shrink: 0;
    }
    .uc-bomb-halo {
      position: absolute;
      inset: -10px;
      border-radius: 999px;
    }
    .uc-bomb-svg {
      position: relative;
      width: 106px;
      height: 106px;
      overflow: visible;
    }
    .uc-boom-emoji {
      position: relative;
      font-size: 74px;
      line-height: 1;
      filter: drop-shadow(0 0 24px rgba(249,115,22,0.9));
    }
    .uc-range-row {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: clamp(10px, 2.2cqw, 28px);
      width: 100%;
    }
    .uc-range-num {
      font-family: ui-monospace, SFMono-Regular, monospace;
      font-size: clamp(44px, 7.6cqw, 88px);
      line-height: 0.98;
      font-weight: 900;
    }
    .uc-range-tilde {
      font-size: clamp(30px, 4.6cqw, 56px);
      font-weight: 900;
    }
    .uc-ruler-wrap {
      width: 100%;
      max-width: 680px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .uc-status-bar {
      width: 100%;
      border-radius: 14px;
      padding: 8px 12px;
      display: flex;
      flex-direction: column;
      gap: 5px;
      text-align: center;
    }
    .uc-history-card {
      flex: 1 1 auto;
      min-height: 0;
      max-height: 190px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 8px 10px;
    }
    .uc-history-list {
      display: flex;
      flex-direction: column;
      gap: 5px;
      overflow-y: auto;
      min-height: 0;
    }
    .uc-history-row {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 4px 7px;
      border-radius: 10px;
      background: rgba(15,23,42,0.52);
      font-size: 12px;
      min-width: 0;
    }
    .uc-finish-btn {
      cursor: pointer;
      border: 1px solid rgba(255,255,255,0.24);
      border-radius: 12px;
      padding: 6px 12px;
      font-size: 12px;
      font-weight: 800;
      background: rgba(15,23,42,0.58);
      color: #fff;
    }
    .uc-tension-label {
      font-size: 11px;
      font-weight: 900;
      letter-spacing: 0.14em;
    }
    .uc-bound-label {
      font-size: 11px;
      font-weight: 800;
    }
    .uc-ruler-track {
      position: relative;
      height: 20px;
      border-radius: 999px;
      background: rgba(15,23,42,0.72);
      border: 1px solid rgba(255,255,255,0.16);
      overflow: visible;
    }
    .uc-ruler-marker-tag {
      position: absolute;
      bottom: 100%;
      left: 50%;
      transform: translateX(-50%);
      margin-bottom: 2px;
      font-size: 10px;
      font-weight: 900;
      padding: 1px 5px;
      border-radius: 999px;
      color: #fff;
      white-space: nowrap;
      border: 1px solid rgba(255,255,255,0.28);
    }
    .uc-ruler-ticks {
      display: flex;
      justify-content: space-between;
      font-family: ui-monospace, SFMono-Regular, monospace;
      font-size: 10px;
      font-weight: 800;
      color: rgba(255,255,255,0.52);
      padding: 0 2px;
    }
    .uc-turn-progress {
      height: 7px;
      border-radius: 999px;
      background: rgba(255,255,255,0.12);
      overflow: hidden;
    }
    .uc-turn-hint {
      font-size: 12px;
      font-weight: 800;
      color: rgba(255,255,255,0.85);
    }
    .uc-boom-head {
      font-size: 12px;
      font-weight: 900;
      letter-spacing: 0.16em;
      color: #fde68a;
    }
    .uc-boom-code {
      font-family: ui-monospace, SFMono-Regular, monospace;
      font-size: 20px;
      color: #fef08a;
    }
    .uc-boom-body {
      font-size: 13px;
      font-weight: 900;
      color: #fff;
    }
    .uc-boom-sub {
      font-size: 11px;
      font-weight: 800;
      color: rgba(255,255,255,0.78);
    }
    .uc-finish-title {
      font-size: 13px;
      font-weight: 900;
      color: #fde68a;
    }
    .uc-finish-body {
      font-size: 15px;
      font-weight: 900;
      color: #fff;
    }
    .uc-history-title {
      font-size: 12px;
      font-weight: 900;
      color: #7dd3fc;
    }
    .uc-history-count {
      font-size: 10px;
      font-weight: 800;
      color: rgba(255,255,255,0.52);
    }
    .uc-history-empty {
      padding: 10px 6px;
      text-align: center;
      color: rgba(255,255,255,0.48);
      font-size: 12px;
      font-weight: 700;
    }
    .uc-history-guess {
      font-family: ui-monospace, SFMono-Regular, monospace;
      font-size: 14px;
      font-weight: 900;
      color: #fff;
      flex-shrink: 0;
    }
    .uc-history-dir {
      font-size: 10px;
      font-weight: 900;
      padding: 2px 6px;
      border-radius: 999px;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .uc-roster-strip {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(185px, 1fr));
      align-items: stretch;
      gap: 8px;
      width: 100%;
      overflow: visible;
      padding: 2px 0;
    }
    .uc-roster-card {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 4px 8px 4px 5px;
      border-radius: 14px;
      border: 1.5px solid rgba(255,255,255,0.14);
      background: rgba(15,23,42,0.58);
      width: 100%;
      min-width: 0;
      max-width: none;
    }
    .uc-roster-card.uc-is-turn {
      border-color: #fb923c;
      background: rgba(251,146,60,0.22);
      box-shadow: 0 0 14px rgba(251,146,60,0.3);
    }
    .uc-roster-card.uc-is-boom {
      border-color: #fb7185;
      background: rgba(127,29,29,0.58);
    }
    .uc-roster-card.uc-is-offline {
      opacity: 0.58;
    }
    .uc-roster-meta {
      display: flex;
      flex-direction: column;
      min-width: 0;
      line-height: 1.18;
    }
    .uc-roster-name {
      font-size: 12px;
      font-weight: 900;
      line-height: 1.18;
      color: #fff;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      white-space: normal;
      word-break: break-word;
      max-width: none;
    }
    .uc-roster-score {
      font-family: ui-monospace, SFMono-Regular, monospace;
      font-size: 11px;
      font-weight: 800;
      color: #fde68a;
      white-space: nowrap;
    }
    @container party-stage (max-height: 580px) {
      .uc-arena-card { padding: 10px 14px; gap: 6px; }
      .uc-bomb-wrap { width: 88px; height: 88px; }
      .uc-bomb-svg { width: 84px; height: 84px; }
      .uc-boom-emoji { font-size: 60px; }
      .uc-range-num { font-size: clamp(38px, 7cqw, 72px); }
      .uc-history-card { max-height: 162px; }
    }
    @container party-stage (max-width: 560px) {
      .uc-stage-root .ps-header {
        padding-right: 10px;
      }
      .uc-stage-root .ps-split-stage > .uc-side-col {
        order: -1;
      }
      .uc-stage-root .ps-split-stage > .uc-side-col .uc-history-card {
        display: none;
      }
      .uc-arena-card { padding: 8px 10px; gap: 6px; }
      .uc-bomb-wrap { width: 68px; height: 68px; }
      .uc-bomb-svg { width: 66px; height: 66px; }
      .uc-boom-emoji { font-size: 48px; }
      .uc-range-num { font-size: clamp(34px, 11cqw, 52px); }
      .uc-range-tilde { font-size: 26px; }
      .uc-status-bar { padding: 6px 8px; }
      .uc-roster-strip {
        display: flex;
        flex-wrap: nowrap;
        overflow-x: auto;
        justify-content: flex-start;
      }
      .uc-roster-card {
        flex: 0 0 auto;
        width: auto;
        min-width: 148px;
        max-width: 210px;
      }
    }
    @container party-stage (min-width: 1180px) and (min-height: 680px) {
      .uc-stage-root .ps-header { padding: 12px 92px 12px 20px; }
      .uc-stage-root .ps-header .ps-badge { font-size: clamp(16px, 1.2cqw, 20px); padding: 6px 15px; }
      .uc-finish-btn { font-size: clamp(15px, 1.1cqw, 18px); padding: 8px 16px; }
      .uc-stage-root .ps-center { max-width: min(95%, 1600px); }
      .uc-stage-root .ps-split-stage { grid-template-columns: minmax(0, 1fr) minmax(300px, 380px); gap: 20px; }
      .uc-arena-card { padding: 24px 28px; gap: 16px; }
      .uc-bomb-wrap { width: 144px; height: 144px; }
      .uc-bomb-svg { width: 138px; height: 138px; }
      .uc-boom-emoji { font-size: 94px; }
      .uc-tension-label, .uc-bound-label { font-size: clamp(16px, 1.2cqw, 20px); }
      .uc-range-num { font-size: clamp(72px, 7.2cqw, 118px); }
      .uc-range-tilde { font-size: clamp(44px, 4.4cqw, 70px); }
      .uc-ruler-wrap { max-width: 960px; gap: 8px; }
      .uc-ruler-track { height: 26px; }
      .uc-ruler-marker-tag { font-size: 15px; padding: 2px 9px; }
      .uc-ruler-ticks { font-size: 15px; }
      .uc-status-bar { padding: 14px 18px; gap: 8px; }
      .uc-turn-progress { height: 10px; }
      .uc-turn-hint { font-size: clamp(18px, 1.4cqw, 23px); }
      .uc-boom-head { font-size: clamp(17px, 1.3cqw, 21px); }
      .uc-boom-code { font-size: clamp(28px, 2.2cqw, 36px); }
      .uc-boom-body { font-size: clamp(18px, 1.45cqw, 24px); }
      .uc-boom-sub { font-size: clamp(15px, 1.15cqw, 19px); }
      .uc-finish-title { font-size: clamp(18px, 1.4cqw, 22px); }
      .uc-finish-body { font-size: clamp(22px, 1.7cqw, 28px); }
      .uc-side-col { gap: 14px; }
      .uc-side-col .pa-spotlight-sm.pa-spotlight-hero .pa-spotlight-portrait { height: 148px; max-width: 164px; }
      .uc-side-col .pa-spotlight-label { font-size: 14px; }
      .uc-side-col .pa-spotlight-sm .pa-spotlight-name { font-size: clamp(20px, 1.45cqw, 25px); }
      .uc-side-col .pa-spotlight-sub { font-size: clamp(15px, 1.1cqw, 18px); }
      .uc-side-col .pa-spotlight-badge { font-size: 16px; }
      .uc-history-card { max-height: 290px; padding: 14px 16px; }
      .uc-history-title { font-size: 17px; }
      .uc-history-count { font-size: 14px; }
      .uc-history-empty { font-size: 15px; }
      .uc-history-row { font-size: 16px; padding: 7px 10px; }
      .uc-history-guess { font-size: 19px; }
      .uc-history-dir { font-size: 14px; }
      .uc-roster-strip { grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 8px; }
      .uc-roster-card { padding: 6px 12px 6px 8px; gap: 9px; max-width: none; }
      .uc-roster-card .pa-avatar { width: 44px !important; height: 44px !important; }
      .uc-roster-name { font-size: clamp(15px, 1.05cqw, 18px); max-width: none; }
      .uc-roster-score { font-size: clamp(13px, 0.95cqw, 16px); }
    }
    /* 1280×720 也符合上方大螢幕規則，緊湊規則必須放在它之後才會生效 */
    @container party-stage (min-width: 1180px) and (min-height: 680px) and (max-height: 760px) {
      .uc-stage-root .ps-header { padding: 6px 80px 6px 14px; }
      .uc-stage-root .ps-main { padding-top: 6px; padding-bottom: 6px; padding-left: 14px; }
      .uc-stage-root .ps-footer { padding: 5px 12px; }
      .uc-stage-root .ps-split-stage { gap: 14px; }
      .uc-arena-card { padding: 12px 18px; gap: 8px; }
      .uc-bomb-wrap { width: 92px; height: 92px; }
      .uc-bomb-svg { width: 88px; height: 88px; }
      .uc-boom-emoji { font-size: 62px; }
      .uc-tension-label, .uc-bound-label { font-size: 13px; }
      .uc-range-num { font-size: clamp(54px, 5.4cqw, 72px); }
      .uc-range-tilde { font-size: 38px; }
      .uc-ruler-wrap { gap: 4px; }
      .uc-ruler-track { height: 20px; }
      .uc-ruler-marker-tag { font-size: 12px; padding: 1px 7px; }
      .uc-ruler-ticks { font-size: 12px; }
      .uc-status-bar { padding: 8px 14px; gap: 4px; }
      .uc-turn-hint { font-size: 16px; }
      .uc-boom-head { font-size: 15px; }
      .uc-boom-code { font-size: 22px; }
      .uc-boom-body { font-size: 16px; }
      .uc-boom-sub { font-size: 13px; }
      .uc-side-col { gap: 8px; }
      .uc-side-col .pa-spotlight-sm.pa-spotlight-hero .pa-spotlight-portrait { height: 108px; max-width: 128px; }
      .uc-side-col .pa-spotlight-sm .pa-spotlight-name { font-size: 18px; }
      .uc-side-col .pa-spotlight-sub { font-size: 14px; }
      .uc-history-card { max-height: 240px; padding: 10px 12px; gap: 6px; }
      .uc-history-title { font-size: 15px; }
      .uc-history-row { font-size: 14px; padding: 5px 8px; }
      .uc-history-guess { font-size: 16px; }
      .uc-roster-strip { grid-template-columns: repeat(auto-fit, minmax(132px, 1fr)); gap: 6px; }
      .uc-roster-card { padding: 4px 7px 4px 5px; gap: 6px; }
      .uc-roster-card .pa-avatar { width: 30px !important; height: 30px !important; }
      .uc-roster-name { font-size: 13px; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .uc-roster-score { font-size: 12px; }
    }
  `
  document.head.appendChild(style)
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
  let flashLayer: HTMLElement | null = null
  let skeletonBuilt = false
  let elRoundBadge: HTMLElement | null = null
  let elAvailBadge: HTMLElement | null = null
  let elFinishBtn: HTMLButtonElement | null = null
  let elBombWrap: HTMLElement | null = null
  let elTensionLabel: HTMLElement | null = null
  let elMinNum: HTMLElement | null = null
  let elTilde: HTMLElement | null = null
  let elMaxNum: HTMLElement | null = null
  let elRulerBar: HTMLElement | null = null
  let elMarkerWrap: HTMLElement | null = null
  let elTickSpans: HTMLElement[] = []
  let elStatusWrap: HTMLElement | null = null
  let elSpotlightWrap: HTMLElement | null = null
  let elHistoryCount: HTMLElement | null = null
  let elHistoryList: HTMLElement | null = null
  let elRosterStrip: HTMLElement | null = null

  let lastBombKey = ''
  let lastMarkerKey = ''
  let lastStatusMode = ''
  let lastStatusKey = ''
  let lastSpotlightKey = ''
  let lastHistoryRound = -1
  let lastHistoryCount = 0
  let lastHistoryTailKey = ''
  const rosterRefs = new Map<string, {
    card: HTMLElement
    avatarSlot: HTMLElement
    nameEl: HTMLElement
    scoreEl: HTMLElement
    avatarKey: string
  }>()

  let lastSec = -1
  let lastPulseRendered = -1
  let lastBoomSeq = 0
  let boomSeq = 0
  let boomAnimHoldSec = 0
  let finished = false
  let pendingRender = false

  function resolveAvatarPlayer(
    id: string,
    fallback: { name: string; hex: string; emoji: string },
  ): RosterPlayer | PartyAvatarPlayer {
    return ctx.player(id) ?? {
      id,
      name: fallback.name,
      hex: fallback.hex,
      emoji: fallback.emoji,
    }
  }

  function syncPlayers() {
    const standings = engine.getStandings()
    for (const p of ctx.players) {
      ctx.sendToPlayers({ ultimateCodeView: engine.playerView(p.id, standings) }, [p.id])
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
    ctx.audio.beep(108, 0.4, 'triangle', 0.16)
    ctx.audio.beep(64, 0.52, 'sine', 0.16)
    ctx.after(0.08, () => {
      ctx.audio.beep(220, 0.24, 'triangle', 0.13)
    })
  }

  function triggerFlash() {
    if (!flashLayer) return
    flashLayer.innerHTML = '<div class="uc-flash-layer"></div>'
  }

  function buildSkeleton() {
    if (!root || skeletonBuilt) return
    skeletonBuilt = true
    root.innerHTML = `
      <header class="ps-header">
        <div class="ps-header-group">
          <span class="ps-badge" style="background:linear-gradient(135deg,#f97316,#e11d48);color:#fff;box-shadow:0 4px 14px rgba(249,115,22,0.38);">💣 終極密碼</span>
          <span class="ps-badge" data-uc-round="1" style="background:rgba(15,23,42,0.62);border:1px solid rgba(255,255,255,0.16);color:#fff;"></span>
          <span class="ps-badge" data-uc-avail="1" style="background:rgba(251,146,60,0.22);color:#fed7aa;"></span>
        </div>
        <div class="ps-header-group">
          <button type="button" class="ps-btn uc-finish-btn" data-act="finish">立即結算</button>
        </div>
      </header>

      <main class="ps-main">
        <div class="ps-center">
          <div class="ps-split-stage">
            <section class="ps-card uc-arena-card">
              <div style="display:flex;flex-direction:column;align-items:center;gap:2px;">
                <div data-uc-bomb-wrap="1" style="display:contents;"></div>
                <div class="uc-tension-label" data-uc-tension-label="1"></div>
              </div>

              <div class="uc-range-row">
                <div style="display:flex;flex-direction:column;align-items:center;min-width:0;">
                  <span class="uc-bound-label" style="color:#7dd3fc;">下限（不含）</span>
                  <div class="uc-range-num" data-uc-min="1" style="color:#e0f2fe;text-shadow:0 0 22px rgba(56,189,248,0.45);"></div>
                </div>
                <div class="uc-range-tilde" data-uc-tilde="1">~</div>
                <div style="display:flex;flex-direction:column;align-items:center;min-width:0;">
                  <span class="uc-bound-label" style="color:#fcd34d;">上限（不含）</span>
                  <div class="uc-range-num" data-uc-max="1" style="color:#fef3c7;text-shadow:0 0 22px rgba(251,191,36,0.45);"></div>
                </div>
              </div>

              <div class="uc-ruler-wrap">
                <div class="uc-ruler-track">
                  <div data-uc-ruler-bar="1" style="position:absolute;top:2px;bottom:2px;border-radius:999px;transition:left 0.32s cubic-bezier(0.22,1,0.36,1),width 0.32s cubic-bezier(0.22,1,0.36,1);"></div>
                  <div data-uc-marker-wrap="1" style="display:contents;"></div>
                </div>
                <div class="uc-ruler-ticks" data-uc-ticks="1">
                  <span></span><span></span><span></span><span></span><span></span>
                </div>
              </div>

              <div data-uc-status-wrap="1" style="width:100%;"></div>
            </section>

            <aside class="uc-side-col">
              <div data-uc-spotlight="1" style="display:contents;"></div>
              <div class="ps-card uc-history-card">
                <div style="display:flex;align-items:center;justify-content:space-between;flex-shrink:0;">
                  <span class="uc-history-title">📜 近期縮圈</span>
                  <span class="uc-history-count" data-uc-history-count="1"></span>
                </div>
                <div class="uc-history-list"></div>
              </div>
            </aside>
          </div>
        </div>
      </main>

      <footer class="ps-footer">
        <div class="ps-roster-strip uc-roster-strip"></div>
      </footer>`

    elRoundBadge = root.querySelector('[data-uc-round]')
    elAvailBadge = root.querySelector('[data-uc-avail]')
    elFinishBtn = root.querySelector<HTMLButtonElement>('[data-act="finish"]')
    elBombWrap = root.querySelector('[data-uc-bomb-wrap]')
    elTensionLabel = root.querySelector('[data-uc-tension-label]')
    elMinNum = root.querySelector('[data-uc-min]')
    elTilde = root.querySelector('[data-uc-tilde]')
    elMaxNum = root.querySelector('[data-uc-max]')
    elRulerBar = root.querySelector('[data-uc-ruler-bar]')
    elMarkerWrap = root.querySelector('[data-uc-marker-wrap]')
    elTickSpans = Array.from(root.querySelectorAll<HTMLElement>('[data-uc-ticks] > span'))
    elStatusWrap = root.querySelector('[data-uc-status-wrap]')
    elSpotlightWrap = root.querySelector('[data-uc-spotlight]')
    elHistoryCount = root.querySelector('[data-uc-history-count]')
    elHistoryList = root.querySelector('.uc-history-list')
    elRosterStrip = root.querySelector('.uc-roster-strip')
  }

  function createHistoryRowEl(item: (typeof engine.history)[number]): HTMLElement {
    const dir = directionLabel(item.direction)
    const p = resolveAvatarPlayer(item.playerId, {
      name: item.playerName,
      hex: item.hex,
      emoji: item.emoji,
    })
    const row = document.createElement('div')
    row.className = 'uc-history-row'
    row.style.border = `1px solid ${item.direction === 'boom' ? 'rgba(244,63,94,0.65)' : 'rgba(255,255,255,0.1)'}`
    row.innerHTML = `
      ${renderAvatarHtml(p, { size: 22, view: 'head', ringColor: item.hex })}
      <span style="font-weight:800;color:rgba(255,255,255,0.88);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0;">${escapePartyHtml(item.playerName)}</span>
      <span class="uc-history-guess">${item.guess}</span>
      <span class="uc-history-dir" style="background:${dir.bg};color:${dir.color};">${dir.text}</span>`
    return row
  }

  function render() {
    if (!root) return
    ensurePartyStageStyles()
    ensureStyles()
    if (!skeletonBuilt) buildSkeleton()

    const isBoom = engine.phase === 'boom' && engine.lastBoom !== null
    const isFinished = engine.phase === 'finished'
    const tension = engine.tension
    const heat = heatColor(tension)
    const cur = engine.currentPlayer()
    const standings = engine.getStandings()
    const champ = standings[0] ?? null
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

    const shouldShake = isBoom && lastBoomSeq !== boomSeq
    if (shouldShake) {
      lastBoomSeq = boomSeq
      root.classList.remove('uc-shake')
      void root.offsetWidth
      root.classList.add('uc-shake')
      triggerFlash()
    } else if (!isBoom) {
      root.classList.remove('uc-shake')
      if (flashLayer && flashLayer.innerHTML) flashLayer.innerHTML = ''
    }

    // 頂欄文字局部更新（不重建 [data-act="finish"]）
    if (elRoundBadge) elRoundBadge.textContent = `第 ${engine.round}/${engine.totalRounds} 局`
    if (elAvailBadge) {
      elAvailBadge.textContent = `剩 ${engine.availableCount} 數`
      elAvailBadge.style.border = `1px solid ${heat.main}88`
    }
    if (elFinishBtn) {
      elFinishBtn.style.display = isFinished ? 'none' : ''
    }

    // 炸彈圖形僅在百分比/狀態變化時重建
    const bombKey = `${isBoom ? 1 : 0}|${Math.round(tension * 100)}`
    if (elBombWrap && bombKey !== lastBombKey) {
      lastBombKey = bombKey
      elBombWrap.innerHTML = bombSvg(tension, isBoom)
    }
    if (elTensionLabel) {
      elTensionLabel.style.color = isBoom ? '#fecdd3' : heat.fuse
      elTensionLabel.textContent = isBoom
        ? 'DETONATED'
        : tension >= 0.75
          ? '極度危險・隨時引爆'
          : tension >= 0.45
            ? '溫度急升・步步逼近'
            : '安全距離尚寬・小心縮圈'
    }

    // 上下限數字局部更新
    if (elMinNum) {
      elMinNum.textContent = String(engine.min)
      if (animateRange && engine.lastChangedSide === 'min') {
        elMinNum.style.animation = 'none'
        void elMinNum.offsetWidth
        elMinNum.style.animation = 'uc-pop 0.42s cubic-bezier(0.22,1,0.36,1)'
      }
    }
    if (elTilde) {
      elTilde.style.color = heat.main
      elTilde.style.textShadow = `0 0 16px ${heat.glow}`
    }
    if (elMaxNum) {
      elMaxNum.textContent = String(engine.max)
      if (animateRange && engine.lastChangedSide === 'max') {
        elMaxNum.style.animation = 'none'
        void elMaxNum.offsetWidth
        elMaxNum.style.animation = 'uc-pop 0.42s cubic-bezier(0.22,1,0.36,1)'
      }
    }

    // 尺規與刻度局部更新
    if (elRulerBar) {
      elRulerBar.style.left = `${safeStartPct.toFixed(2)}%`
      elRulerBar.style.width = `${safeWidthPct.toFixed(2)}%`
      elRulerBar.style.background = `linear-gradient(90deg,#38bdf8 0%,${heat.main} 50%,#fbbf24 100%)`
      elRulerBar.style.boxShadow = `0 0 16px ${heat.glow}`
    }
    const markerKey = lastEntry ? `${lastEntry.guess}|${lastEntry.direction}|${engine.history.length}` : 'none'
    if (elMarkerWrap && markerKey !== lastMarkerKey) {
      lastMarkerKey = markerKey
      elMarkerWrap.innerHTML = markerPct !== null && lastEntry
        ? `<div style="position:absolute;top:-5px;bottom:-5px;left:${markerPct.toFixed(2)}%;width:3px;margin-left:-1.5px;border-radius:3px;background:${lastEntry.direction === 'boom' ? '#f43f5e' : '#ffffff'};box-shadow:0 0 8px ${lastEntry.direction === 'boom' ? '#f43f5e' : '#ffffff'};">
            <div class="uc-ruler-marker-tag" style="background:${lastEntry.direction === 'boom' ? '#e11d48' : 'rgba(15,23,42,0.92)'};">${lastEntry.guess}</div>
          </div>`
        : ''
    }
    const ticks = [
      engine.initialMin,
      Math.round(engine.initialMin + span * 0.25),
      Math.round(engine.initialMin + span * 0.5),
      Math.round(engine.initialMin + span * 0.75),
      engine.initialMax,
    ]
    elTickSpans.forEach((spanEl, idx) => {
      const txt = String(ticks[idx])
      if (spanEl.textContent !== txt) spanEl.textContent = txt
    })

    // 主舞台中央提示／引爆橫幅（局部更新）
    if (elStatusWrap) {
      if (isBoom && engine.lastBoom) {
        const boom = engine.lastBoom
        const modeKey = `boom|${boom.playerId}|${boom.bomb}|${engine.round}`
        if (lastStatusKey !== modeKey) {
          lastStatusMode = 'boom'
          lastStatusKey = modeKey
          elStatusWrap.innerHTML = `
            <div class="uc-status-bar" style="background:rgba(127,29,29,0.72);border:1.5px solid #fb7185;box-shadow:0 0 28px rgba(244,63,94,0.45);">
              <div class="uc-boom-head">BOOM!! 終極密碼是 <span class="uc-boom-code">${boom.bomb}</span></div>
              <div class="uc-boom-body">
                ${escapePartyHtml(boom.playerName)} 踩雷 +0 分 ｜ <span style="color:#86efac;">其餘全員 +100 分</span>
              </div>
              <div class="uc-boom-sub" data-uc-boom-sub="1"></div>
            </div>`
        }
        const sub = elStatusWrap.querySelector<HTMLElement>('[data-uc-boom-sub]')
        if (sub) {
          sub.textContent = engine.round >= engine.totalRounds
            ? '即將揭曉最終排名…'
            : `第 ${engine.round + 1} 局將於 ${Math.ceil(engine.boomRemainingSec)} 秒後開始`
        }
      } else if (isFinished) {
        const modeKey = `finished|${champ?.id ?? ''}|${champ?.score ?? 0}|${champ?.hits ?? 0}`
        if (lastStatusKey !== modeKey) {
          lastStatusMode = 'finished'
          lastStatusKey = modeKey
          elStatusWrap.innerHTML = `
            <div class="uc-status-bar" style="background:rgba(15,23,42,0.74);border:1.5px solid #facc15;">
              <div class="uc-finish-title">🏁 全部局數結束</div>
              <div class="uc-finish-body">
                ${champ ? `${standings.filter((r) => r.rank === 1).length > 1 ? championLabel(standings, '') : `👑 ${escapePartyHtml(champ.name)} 奪冠`}（${champ.score} 分 · 中彈 ${champ.hits} 次）` : '比賽結束'}
              </div>
            </div>`
        }
      } else {
        const borderCol = cur ? `${cur.hex}aa` : 'rgba(255,255,255,0.18)'
        if (lastStatusMode !== 'guessing') {
          lastStatusMode = 'guessing'
          lastStatusKey = ''
          elStatusWrap.innerHTML = `
            <div class="uc-status-bar" data-uc-status-box="1" style="background:rgba(15,23,42,0.58);border:1.5px solid ${borderCol};">
              <div class="uc-turn-progress">
                <div data-uc-progress="1" style="height:100%;border-radius:999px;transition:width 0.18s linear;"></div>
              </div>
              <div class="uc-turn-hint" data-uc-turn-hint="1"></div>
            </div>`
        }
        const statusBox = elStatusWrap.querySelector<HTMLElement>('[data-uc-status-box]')
        if (statusBox) statusBox.style.borderColor = borderCol
        const bar = elStatusWrap.querySelector<HTMLElement>('[data-uc-progress]')
        if (bar) {
          bar.style.width = `${timePct.toFixed(1)}%`
          bar.style.background = secLeft <= 5
            ? 'linear-gradient(90deg,#f43f5e,#fb7185)'
            : 'linear-gradient(90deg,#fbbf24,#f97316)'
        }
        const hintKey = `${engine.availableCount === 1 ? 1 : 0}|${engine.min}|${engine.max}`
        const hintEl = elStatusWrap.querySelector<HTMLElement>('[data-uc-turn-hint]')
        if (hintEl && lastStatusKey !== hintKey) {
          lastStatusKey = hintKey
          hintEl.innerHTML = engine.availableCount === 1
            ? `<span style="color:#fda4af;font-weight:900;">⚠️ 只剩下最後一個數字 ${engine.min + 1}！避無可避！</span>`
            : `請在手機輸入 <span style="color:#fde68a;font-weight:900;">${engine.min + 1} ～ ${engine.max - 1}</span> 之間的整數（剩 <span data-uc-sec="1" style="color:${secLeft <= 5 ? '#fda4af' : '#fde68a'};font-weight:900;">${secLeft}s</span>）`
        }
        const secEl = elStatusWrap.querySelector<HTMLElement>('[data-uc-sec]')
        if (secEl) {
          secEl.textContent = `${secLeft}s`
          secEl.style.color = secLeft <= 5 ? '#fda4af' : '#fde68a'
        }
      }
    }

    // 聚光角色立繪卡（僅在目標/文字變更時重寫，倒數秒數就地改 badge）
    if (elSpotlightWrap) {
      let spKey = 'none'
      if (isBoom && engine.lastBoom) {
        const boom = engine.lastBoom
        spKey = `boom|${boom.playerId}|${boom.bomb}`
        if (spKey !== lastSpotlightKey) {
          lastSpotlightKey = spKey
          const victim = resolveAvatarPlayer(boom.playerId, {
            name: boom.playerName,
            hex: boom.hex,
            emoji: boom.emoji,
          })
          elSpotlightWrap.innerHTML = renderSpotlightCardHtml(victim, {
            label: '踩中炸彈！',
            subtitle: `密碼 ${boom.bomb} · +0 分`,
            badge: '💥',
            view: 'full',
            layout: 'hero',
            size: 'sm',
            accentColor: '#fb7185',
            grayscale: true,
          })
        }
      } else if (isFinished && champ) {
        spKey = `fin|${champ.id}|${champ.score}|${champ.hits}`
        if (spKey !== lastSpotlightKey) {
          lastSpotlightKey = spKey
          const champPlayer = resolveAvatarPlayer(champ.id, champ)
          elSpotlightWrap.innerHTML = renderSpotlightCardHtml(champPlayer, {
            label: championLabel(standings, '本場冠軍'),
            subtitle: `總分 ${champ.score}｜中彈 ${champ.hits} 次`,
            badge: '👑',
            view: 'full',
            layout: 'hero',
            size: 'sm',
            accentColor: '#facc15',
          })
        }
      } else if (cur) {
        const subText = engine.availableCount === 1
          ? `只剩 ${engine.min + 1}！避無可避`
          : `範圍 ${engine.min + 1} ～ ${engine.max - 1}`
        spKey = `turn|${cur.id}|${subText}`
        if (spKey !== lastSpotlightKey) {
          lastSpotlightKey = spKey
          const activePlayer = resolveAvatarPlayer(cur.id, cur)
          elSpotlightWrap.innerHTML = renderSpotlightCardHtml(activePlayer, {
            label: '輪到猜數字',
            subtitle: subText,
            badge: `${secLeft}s`,
            view: 'full',
            layout: 'hero',
            size: 'sm',
            accentColor: secLeft <= 5 ? '#fb7185' : (cur.hex || '#fb923c'),
          })
        } else {
          const badgeEl = elSpotlightWrap.querySelector<HTMLElement>('.pa-spotlight-badge')
          if (badgeEl) badgeEl.textContent = `${secLeft}s`
          const spotlightCard = elSpotlightWrap.querySelector<HTMLElement>('.pa-spotlight')
          if (spotlightCard) spotlightCard.style.setProperty('--pa-accent', secLeft <= 5 ? '#fb7185' : (cur.hex || '#fb923c'))
        }
      } else if (lastSpotlightKey !== 'none') {
        lastSpotlightKey = 'none'
        elSpotlightWrap.innerHTML = ''
      }
    }

    // 歷史縮圈紀錄（保留 .uc-history-list 節點與 scrollTop，新紀錄增量 prepend）
    if (elHistoryCount) elHistoryCount.textContent = `共 ${engine.history.length} 步`
    if (elHistoryList) {
      const len = engine.history.length
      if (len === 0) {
        if (lastHistoryRound !== engine.round || lastHistoryCount !== 0 || !elHistoryList.querySelector('.uc-history-empty')) {
          elHistoryList.innerHTML = '<div class="uc-history-empty">等待第一位玩家出手…</div>'
        }
        lastHistoryRound = engine.round
        lastHistoryCount = 0
        lastHistoryTailKey = ''
      } else {
        const prevEntry = lastHistoryCount > 0 && lastHistoryCount <= len ? engine.history[lastHistoryCount - 1] : null
        const prevKey = prevEntry ? `${prevEntry.playerId}|${prevEntry.guess}|${prevEntry.direction}` : ''
        const canAppend = lastHistoryRound === engine.round && lastHistoryCount > 0 && len >= lastHistoryCount && prevKey === lastHistoryTailKey
        if (!canAppend) {
          elHistoryList.innerHTML = ''
          const recent = engine.history.slice(-4).reverse()
          for (const item of recent) {
            elHistoryList.appendChild(createHistoryRowEl(item))
          }
        } else if (len > lastHistoryCount) {
          elHistoryList.querySelector('.uc-history-empty')?.remove()
          for (let i = lastHistoryCount; i < len; i++) {
            elHistoryList.prepend(createHistoryRowEl(engine.history[i]))
          }
          while (elHistoryList.children.length > 4) {
            elHistoryList.lastElementChild?.remove()
          }
        }
        const tail = engine.history[len - 1]
        lastHistoryRound = engine.round
        lastHistoryCount = len
        lastHistoryTailKey = `${tail.playerId}|${tail.guess}|${tail.direction}`
      }
    }

    // 底部全員得分榜列（複用卡片與頭像節點）
    if (elRosterStrip) {
      const seen = new Set<string>()
      for (const row of standings) {
        seen.add(row.id)
        const isExploded = isBoom && engine.lastBoom?.playerId === row.id
        const glow = !isBoom && !isFinished && row.isCurrent
        const ringColor = isExploded ? '#fb7185' : (row.isCurrent ? heat.main : row.hex)
        const badge = isExploded ? '💥' : (row.rank === 1 && row.score > 0 ? '👑' : undefined)
        const avatarKey = `${glow ? 1 : 0}|${isExploded ? 1 : 0}|${ringColor}|${badge ?? ''}`
        const cardCls = [
          'uc-roster-card',
          glow ? 'uc-is-turn' : '',
          isExploded ? 'uc-is-boom' : '',
          row.online ? '' : 'uc-is-offline',
        ].filter(Boolean).join(' ')

        let ref = rosterRefs.get(row.id)
        if (!ref) {
          const card = document.createElement('div')
          card.className = cardCls
          const avatarSlot = document.createElement('span')
          avatarSlot.style.display = 'contents'
          const meta = document.createElement('div')
          meta.className = 'uc-roster-meta'
          const nameEl = document.createElement('span')
          nameEl.className = 'uc-roster-name'
          const scoreEl = document.createElement('span')
          scoreEl.className = 'uc-roster-score'
          meta.appendChild(nameEl)
          meta.appendChild(scoreEl)
          card.appendChild(avatarSlot)
          card.appendChild(meta)
          ref = { card, avatarSlot, nameEl, scoreEl, avatarKey: '' }
          rosterRefs.set(row.id, ref)
        }
        if (ref.card.className !== cardCls) ref.card.className = cardCls
        if (ref.avatarKey !== avatarKey) {
          ref.avatarKey = avatarKey
          const p = resolveAvatarPlayer(row.id, row)
          ref.avatarSlot.innerHTML = renderAvatarHtml(p, {
            size: 36,
            view: 'head',
            glow,
            grayscale: isExploded,
            ringColor,
            badge,
          })
        }
        if (ref.nameEl.textContent !== row.name) ref.nameEl.textContent = row.name
        const scoreText = `${row.score}分 · 💥${row.hits}`
        if (ref.scoreEl.textContent !== scoreText) ref.scoreEl.textContent = scoreText
        elRosterStrip.appendChild(ref.card)
      }
      for (const [id, ref] of rosterRefs) {
        if (!seen.has(id)) {
          ref.card.remove()
          rosterRefs.delete(id)
        }
      }
    }
  }

  function patchCountdown(): boolean {
    if (!root) return false
    if (engine.phase === 'boom' && engine.lastBoom) {
      const boomSub = root.querySelector<HTMLElement>('[data-uc-boom-sub]')
      if (!boomSub) return false
      boomSub.textContent = engine.round >= engine.totalRounds
        ? '即將揭曉最終排名…'
        : `第 ${engine.round + 1} 局將於 ${Math.ceil(engine.boomRemainingSec)} 秒後開始`
      return true
    }
    if (engine.phase !== 'guessing') return false
    const bar = root.querySelector<HTMLElement>('[data-uc-progress]')
    const spotlightWrap = root.querySelector<HTMLElement>('[data-uc-spotlight]')
    if (!bar || !spotlightWrap) return false

    const secLeft = Math.max(0, Math.ceil(engine.turnRemainingSec))
    const timePct = Math.max(0, Math.min(100, (engine.turnRemainingSec / Math.max(1, engine.turnSeconds)) * 100))
    bar.style.width = `${timePct.toFixed(1)}%`
    bar.style.background = secLeft <= 5
      ? 'linear-gradient(90deg,#f43f5e,#fb7185)'
      : 'linear-gradient(90deg,#fbbf24,#f97316)'

    const secEl = root.querySelector<HTMLElement>('[data-uc-sec]')
    if (secEl) {
      secEl.textContent = `${secLeft}s`
      secEl.style.color = secLeft <= 5 ? '#fda4af' : '#fde68a'
    }

    const badgeEl = spotlightWrap.querySelector<HTMLElement>('.pa-spotlight-badge')
    if (badgeEl) badgeEl.textContent = `${secLeft}s`
    const spotlightCard = spotlightWrap.querySelector<HTMLElement>('.pa-spotlight')
    const cur = engine.currentPlayer()
    if (spotlightCard) {
      spotlightCard.style.setProperty('--pa-accent', secLeft <= 5 ? '#fb7185' : (cur?.hex || '#fb923c'))
    }
    return true
  }

  function finishNow() {
    if (finished) return
    finished = true
    engine.forceFinish()
    syncPlayers()
    const finishBtn = root?.querySelector<HTMLButtonElement>('[data-act="finish"]')
    if (finishBtn) {
      finishBtn.disabled = true
      finishBtn.textContent = '結算中…'
    }
    backdrop?.destroy()
    backdrop = null
    ctx.audio.stopBgm?.()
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
      ensurePartyStageStyles()
      ensureStyles()
      backdrop = mountPartyBackdrop(ctx, {
        bgA: [0.09, 0.05, 0.16],
        bgB: [0.24, 0.06, 0.13],
        accent: [0.98, 0.52, 0.18],
      })
      root = document.createElement('div')
      root.className = 'ps-root uc-stage-root'
      ctx.stage.appendChild(root)

      flashLayer = document.createElement('div')
      flashLayer.style.cssText = 'position:absolute;inset:0;z-index:5;pointer-events:none;'
      ctx.stage.appendChild(flashLayer)

      ctx.addListener(root, 'click', (e: MouseEvent) => {
        const btn = (e.target as HTMLElement | null)?.closest('[data-act]') as HTMLElement | null
        if (btn?.dataset.act === 'finish') finishNow()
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
        if (!patchCountdown()) render()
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
      backdrop?.destroy()
      backdrop = null
      flashLayer?.remove()
      flashLayer = null
      root?.remove()
      root = null
      skeletonBuilt = false
      elRoundBadge = null
      elAvailBadge = null
      elFinishBtn = null
      elBombWrap = null
      elTensionLabel = null
      elMinNum = null
      elTilde = null
      elMaxNum = null
      elRulerBar = null
      elMarkerWrap = null
      elTickSpans = []
      elStatusWrap = null
      elSpotlightWrap = null
      elHistoryCount = null
      elHistoryList = null
      elRosterStrip = null
      rosterRefs.clear()
      lastBombKey = ''
      lastMarkerKey = ''
      lastStatusMode = ''
      lastStatusKey = ''
      lastSpotlightKey = ''
      lastHistoryRound = -1
      lastHistoryCount = 0
      lastHistoryTailKey = ''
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
