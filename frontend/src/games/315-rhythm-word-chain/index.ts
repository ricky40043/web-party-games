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
  PASS_SCORE,
  RhythmWordChainEngine,
  type ChainEventBanner,
} from './logic'

const STYLE_ID = 'rc-stage-styles'

function ensureStyles() {
  ensurePartyStageStyles()
  if (typeof document === 'undefined' || !document.head) return
  if (document.getElementById(STYLE_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = `
    .rc-root {
      background: radial-gradient(circle at 38% 36%, rgba(255,138,31,0.14) 0%, rgba(20,10,24,0.44) 55%, rgba(8,5,14,0.62) 100%);
    }
    .rc-fx {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 6;
    }
    .rc-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.62fr) minmax(240px, 0.86fr);
      gap: 12px;
      width: 100%;
      height: 100%;
      min-height: 0;
      align-items: stretch;
    }
    .rc-stage-card {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      min-width: 0;
      min-height: 0;
      overflow-y: auto;
    }
    .rc-topic-card {
      width: 100%;
      padding: 10px 16px;
      border-radius: 18px;
      background: linear-gradient(135deg, rgba(255,138,31,0.24), rgba(255,49,95,0.22));
      border: 1.5px solid rgba(255,224,107,0.52);
      text-align: center;
      box-shadow: 0 8px 24px rgba(0,0,0,0.26);
    }
    .rc-topic-title {
      margin-top: 2px;
      font-size: clamp(22px, 3.2vw, 40px);
      font-weight: 900;
      line-height: 1.16;
      color: #fff;
      text-shadow: 0 4px 18px rgba(255,138,31,0.45);
      word-break: break-word;
    }
    .rc-middle-row {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      align-items: center;
      gap: 16px;
      width: 100%;
    }
    .rc-beat-col {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    .rc-beat-orb-wrap {
      position: relative;
      width: 126px;
      height: 126px;
      display: grid;
      place-items: center;
      flex-shrink: 0;
    }
    .rc-beat-orb {
      position: relative;
      width: 112px;
      height: 112px;
      border-radius: 999px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      border: 3.5px solid rgba(255,255,255,0.84);
      color: #260908;
    }
    .rc-beat-num {
      font-family: ui-monospace, monospace;
      font-size: 46px;
      font-weight: 900;
      line-height: 0.95;
    }
    .rc-lamps {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 6px;
    }
    .rc-turn-col {
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-width: 0;
      width: 100%;
    }
    .rc-wall {
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 8px 12px;
      border-radius: 14px;
      background: rgba(15,23,42,0.5);
      border: 1px solid rgba(255,255,255,0.14);
      max-height: 92px;
      overflow: hidden;
    }
    .rc-wall-list {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      overflow-y: auto;
    }
    .rc-side-card {
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-width: 0;
      min-height: 0;
      max-height: 100%;
      overflow: hidden;
    }
    .rc-standing-list {
      flex: 1 1 auto;
      min-height: 0;
      max-height: none;
      display: flex;
      flex-direction: column;
      gap: 6px;
      overflow-y: auto;
    }
    .rc-standing-dense {
      gap: 5px;
    }
    .rc-standing-card {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 9px;
      border-radius: 12px;
    }
    .rc-standing-name {
      font-size: 14px;
      font-weight: 900;
      color: #fff;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .rc-standing-meta {
      flex-shrink: 0;
      white-space: nowrap;
    }
    .rc-side-tip {
      padding: 6px 9px;
      border-radius: 10px;
      background: rgba(255,255,255,0.06);
      border: 1px solid rgba(255,255,255,0.1);
      font-size: 11px;
      font-weight: 700;
      color: rgba(255,255,255,0.74);
    }
    .rc-footer-inner {
      display: flex;
      flex-direction: column;
      gap: 6px;
      width: 100%;
    }
    .rc-action-btn {
      cursor: pointer;
      min-width: 104px;
      min-height: 40px;
      flex: 1 1 auto;
      border-radius: 12px;
      padding: 8px 12px;
      font-size: 14px;
      font-weight: 900;
      white-space: nowrap;
    }
    .rc-action-btn:disabled {
      cursor: default;
      opacity: 0.45;
    }
    .rc-roster-chip {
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
    .rc-roster-name {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .rc-roster-score {
      flex-shrink: 0;
      color: #fde68a;
      font-family: ui-monospace, monospace;
    }
    @container party-stage (min-width: 720px) {
      .rc-root .ps-header { padding-right: var(--ps-safe-top); }
    }
    @container party-stage (max-height: 580px) {
      .rc-topic-card { padding: 7px 12px; }
      .rc-topic-title { font-size: clamp(20px, 2.8vw, 32px); }
      .rc-beat-orb-wrap { width: 108px; height: 108px; }
      .rc-beat-orb { width: 96px; height: 96px; }
      .rc-beat-num { font-size: 40px; }
      .rc-wall { max-height: 70px; padding: 6px 10px; }
      .rc-standing-list { max-height: 190px; }
    }
    @container party-stage (max-height: 480px) {
      .rc-stage-card { gap: 6px; padding: 8px 10px; }
      .rc-topic-card { padding: 5px 10px; }
      .rc-topic-title { font-size: clamp(18px, 2.4vw, 26px); }
      .rc-beat-orb-wrap { width: 84px; height: 84px; }
      .rc-beat-orb { width: 74px; height: 74px; }
      .rc-beat-num { font-size: 30px; }
      .rc-wall { max-height: 50px; padding: 4px 10px; }
    }
    @container party-stage (max-width: 560px) {
      .rc-grid {
        grid-template-columns: minmax(0, 1fr);
        gap: 8px;
      }
      .rc-middle-row {
        grid-template-columns: minmax(0, 1fr);
        justify-items: center;
        gap: 8px;
      }
      .rc-beat-orb-wrap { width: 106px; height: 106px; }
      .rc-beat-orb { width: 94px; height: 94px; }
      .rc-beat-num { font-size: 38px; }
      .rc-standing-list { max-height: 180px; }
    }
    @container party-stage (min-width: 1180px) and (min-height: 680px) {
      .rc-root .ps-header { padding-top: 12px; padding-bottom: 12px; padding-left: 20px; }
      .rc-root .ps-header .ps-badge { font-size: clamp(16px, 1.2cqw, 20px); padding: 6px 14px; }
      .rc-root .ps-center { max-width: min(95%, 1600px); }
      .rc-grid { grid-template-columns: minmax(0, 1.56fr) minmax(300px, 0.92fr); gap: 18px; }
      .rc-topic-card { padding: clamp(10px, 1.8cqh, 18px) 22px; }
      .rc-topic-title { font-size: clamp(32px, 3.2cqw, 52px); }
      .rc-beat-orb-wrap { width: clamp(132px, 21cqh, 170px); height: clamp(132px, 21cqh, 170px); }
      .rc-beat-orb { width: clamp(118px, 19cqh, 152px); height: clamp(118px, 19cqh, 152px); }
      .rc-beat-num { font-size: clamp(48px, 7.6cqh, 66px); }
      .rc-wall { max-height: clamp(92px, 16cqh, 146px); padding: 10px 14px; }
      .rc-standing-list { max-height: none; gap: 8px; }
      .rc-standing-dense { gap: 5px; }
      .rc-action-btn { min-height: clamp(44px, 6.2cqh, 54px); font-size: clamp(16px, 1.25cqw, 20px); }
      .rc-roster-chip { font-size: clamp(14px, 1.05cqw, 17px); max-width: clamp(138px, 11.5cqw, 210px); }
    }
    /* 1280×720、1366×768 也符合上面的大螢幕規則，緊湊尺寸要放在它後面才會生效 */
    @container party-stage (min-width: 1180px) and (min-height: 680px) and (max-height: 860px) {
      .rc-side-card { padding: 8px 10px; gap: 5px; }
      .rc-standing-dense { gap: 3px; }
      .rc-standing-dense .rc-standing-card { padding: 4px 8px; gap: 6px; border-radius: 10px; }
      .rc-standing-dense .pa-avatar { width: 26px !important; height: 26px !important; }
      .rc-standing-dense .rc-standing-name { font-size: 13px; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .rc-side-tip { padding: 4px 8px; font-size: 11px; line-height: 1.25; }
      .rc-roster-chip { padding: 2px 7px 2px 4px; gap: 4px; }
      .rc-roster-chip .pa-avatar { width: 26px !important; height: 26px !important; }
    }
    /* 1024×576：8 人清單不限高，改用緊湊列距 */
    @container party-stage (min-width: 900px) and (min-height: 480px) and (max-height: 580px) {
      .rc-side-card { padding: 8px 10px; gap: 5px; }
      .rc-standing-list { max-height: none; }
      .rc-standing-dense { gap: 2px; }
      .rc-standing-dense .rc-standing-card { padding: 2px 8px; gap: 6px; border-radius: 9px; }
      .rc-standing-dense .pa-avatar { width: 22px !important; height: 22px !important; }
      .rc-standing-dense .rc-standing-name { font-size: 13px; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .rc-side-tip { padding: 4px 8px; line-height: 1.25; }
    }
    @keyframes rc-ring-spin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
    @keyframes rc-ring-spin-rev {
      from { transform: rotate(360deg); }
      to { transform: rotate(0deg); }
    }
    @keyframes rc-beat-pop {
      0% { transform: scale(1.12); box-shadow: 0 0 48px rgba(255,138,31,0.88), inset 0 0 22px rgba(255,224,107,0.6); }
      100% { transform: scale(1); box-shadow: 0 0 24px rgba(255,49,95,0.36), inset 0 0 10px rgba(255,255,255,0.12); }
    }
    @keyframes rc-beat-pop-heavy {
      0% { transform: scale(1.18); box-shadow: 0 0 68px rgba(255,224,107,0.95), 0 0 90px rgba(255,49,95,0.62), inset 0 0 28px rgba(255,255,255,0.68); }
      100% { transform: scale(1); box-shadow: 0 0 32px rgba(255,138,31,0.4), inset 0 0 12px rgba(255,255,255,0.14); }
    }
    @keyframes rc-beat-pop-warn {
      0% { transform: scale(1.15); box-shadow: 0 0 60px rgba(255,49,95,0.92), inset 0 0 24px rgba(255,138,31,0.55); }
      100% { transform: scale(1); box-shadow: 0 0 28px rgba(255,49,95,0.44), inset 0 0 10px rgba(255,255,255,0.14); }
    }
    @keyframes rc-flash-wash {
      0% { opacity: 0.42; }
      100% { opacity: 0; }
    }
    @keyframes rc-pill-in {
      0% { transform: scale(0.76) translateY(6px); opacity: 0; }
      100% { transform: scale(1) translateY(0); opacity: 1; }
    }
    @keyframes rc-banner-in {
      0% { transform: translateY(-4px) scale(0.96); opacity: 0.65; }
      100% { transform: translateY(0) scale(1); opacity: 1; }
    }
  `
  document.head.appendChild(style)
}

function eventPalette(event: ChainEventBanner): { bg: string; border: string; color: string; icon: string } {
  if (event.kind === 'pass') {
    return {
      bg: 'rgba(16,185,129,0.24)',
      border: 'rgba(110,231,183,0.72)',
      color: '#d1fae5',
      icon: '✅',
    }
  }
  if (event.kind === 'miss') {
    return {
      bg: 'rgba(225,29,72,0.32)',
      border: 'rgba(251,113,133,0.82)',
      color: '#ffe4e6',
      icon: '💥',
    }
  }
  return {
    bg: 'rgba(245,158,11,0.24)',
    border: 'rgba(253,224,71,0.68)',
    color: '#fef3c7',
    icon: '🔄',
  }
}

function create(ctx: GameContext): MiniGame {
  const engine = new RhythmWordChainEngine(
    ctx.players,
    {
      bpm: ctx.options?.bpm ?? 100,
      answerBeats: ctx.options?.answerBeats ?? 4,
      inputMode: ctx.options?.inputMode ?? 0,
    },
    ctx.random,
  )

  let backdrop: ReturnType<typeof mountPartyBackdrop> | null = null
  let root: HTMLElement | null = null
  let fxEl: HTMLElement | null = null
  let headerEl: HTMLElement | null = null
  let centerEl: HTMLElement | null = null
  let footerEl: HTMLElement | null = null
  let headerModeEl: HTMLElement | null = null
  let headerBpmEl: HTMLElement | null = null
  let headerBeatsEl: HTMLElement | null = null
  let headerInputEl: HTMLElement | null = null
  let headerComboEl: HTMLElement | null = null
  let topicMetaEl: HTMLElement | null = null
  let topicTitleEl: HTMLElement | null = null
  let topicQuoteEl: HTMLElement | null = null
  let beatOrbEl: HTMLElement | null = null
  let lastBeatKey = ''
  let beatTagEl: HTMLElement | null = null
  let beatNumEl: HTMLElement | null = null
  let beatRemainEl: HTMLElement | null = null
  let lampsEl: HTMLElement | null = null
  let spotlightHostEl: HTMLElement | null = null
  let eventHostEl: HTMLElement | null = null
  let wallTitleEl: HTMLElement | null = null
  let wallModeEl: HTMLElement | null = null
  let wallListEl: HTMLElement | null = null
  let wallEmptyEl: HTMLElement | null = null
  let statComboEl: HTMLElement | null = null
  let statBestEl: HTMLElement | null = null
  let statMissEl: HTMLElement | null = null
  let rightTitleEl: HTMLElement | null = null
  let standingListEl: HTMLElement | null = null
  let soloBoxEl: HTMLElement | null = null
  let btnPass: HTMLButtonElement | null = null
  let btnSkip: HTMLButtonElement | null = null
  let btnMiss: HTMLButtonElement | null = null
  let btnFinish: HTMLButtonElement | null = null
  let rosterStripEl: HTMLElement | null = null

  let finished = false
  let lastNow: number | null = null
  let lastFlashKind: 'none' | 'downbeat' | 'pass' | 'miss' = 'none'
  let lastRenderedEventId = -1
  let lastRenderedSpotKey = ''
  let lastWallTopicIndex = -1
  let lastRosterKey = ''
  let renderedLampCount = -1
  const wordNodes = new Map<number, HTMLElement>()
  const standingNodes = new Map<string, HTMLElement>()
  const standingKeys = new Map<string, string>()

  function buildSkeleton() {
    if (!headerEl || !centerEl || !footerEl) return
    headerEl.innerHTML = `
      <div class="ps-header-group">
        <span class="ps-badge" style="background:linear-gradient(135deg,#ffe06b,#ff8a1f 55%,#ff315f);color:#260908;font-size:14px;padding:4px 12px;box-shadow:0 4px 14px rgba(255,138,31,0.42);">🥁 節奏接龍</span>
        <span class="ps-badge" data-rc-mode style="background:rgba(15,23,42,0.68);border:1px solid rgba(255,255,255,0.2);color:#fde68a;"></span>
        <span class="ps-badge" data-rc-bpm style="background:rgba(15,23,42,0.68);border:1px solid rgba(255,255,255,0.2);color:#fff;"></span>
        <span class="ps-badge" data-rc-beats style="background:rgba(15,23,42,0.68);border:1px solid rgba(255,255,255,0.2);color:#bae6fd;"></span>
        <span class="ps-badge" data-rc-input style="background:rgba(15,23,42,0.68);border:1px solid rgba(255,255,255,0.2);color:#fbcfe8;"></span>
      </div>
      <div class="ps-header-group">
        <span class="ps-badge" data-rc-combo style="background:rgba(255,138,31,0.28);border:1.5px solid rgba(255,224,107,0.68);color:#fef08a;"></span>
      </div>`

    centerEl.innerHTML = `
      <div class="rc-grid">
        <div class="ps-card rc-stage-card">
          <div class="rc-topic-card">
            <div data-rc-topic-meta style="font-size:11px;font-weight:900;letter-spacing:0.12em;color:#fde68a;"></div>
            <div class="rc-topic-title" data-rc-topic-title></div>
            <div data-rc-topic-quote style="margin-top:2px;font-size:12px;font-weight:800;color:#ffe6c3;"></div>
          </div>

          <div class="rc-middle-row">
            <div class="rc-beat-col">
              <div class="rc-beat-orb-wrap">
                <div class="rc-ring-outer" style="position:absolute;inset:-6px;border-radius:999px;border:2px dashed rgba(255,138,31,0.58);animation:rc-ring-spin 10s linear infinite;pointer-events:none;"></div>
                <div style="position:absolute;inset:-12px;border-radius:999px;border:1.5px dashed rgba(255,49,95,0.34);animation:rc-ring-spin-rev 14s linear infinite;pointer-events:none;"></div>
                <div class="rc-beat-orb" data-rc-beat-orb>
                  <div data-rc-beat-tag style="font-size:10px;font-weight:900;letter-spacing:0.08em;opacity:0.86;"></div>
                  <div class="rc-beat-num" data-rc-beat-num></div>
                  <div data-rc-beat-remain style="font-size:11px;font-weight:900;"></div>
                </div>
              </div>
              <div class="rc-lamps" data-rc-lamps></div>
            </div>

            <div class="rc-turn-col">
              <div data-rc-spot-host style="width:100%;"></div>
              <div data-rc-event-host style="width:100%;display:flex;justify-content:center;"></div>
            </div>
          </div>

          <div class="rc-wall">
            <div style="display:flex;align-items:center;justify-content:space-between;font-size:11px;font-weight:900;color:#fde68a;">
              <span data-rc-wall-title></span>
              <span data-rc-wall-mode></span>
            </div>
            <div class="rc-wall-list" data-rc-wall-list>
              <span data-rc-wall-empty style="font-size:12px;font-weight:700;color:rgba(255,255,255,0.52);">還沒開始接龍，跟著重拍喊出第一個答案吧！</span>
            </div>
          </div>
        </div>

        <div class="ps-card rc-side-card">
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;">
            <div style="padding:6px 4px;border-radius:10px;background:rgba(255,138,31,0.18);border:1px solid rgba(255,224,107,0.36);text-align:center;">
              <div style="font-size:10px;font-weight:800;color:#fde68a;">連擊</div>
              <div data-rc-stat-combo style="font-family:ui-monospace,monospace;font-size:18px;font-weight:900;color:#fff;"></div>
            </div>
            <div style="padding:6px 4px;border-radius:10px;background:rgba(16,185,129,0.16);border:1px solid rgba(110,231,183,0.36);text-align:center;">
              <div style="font-size:10px;font-weight:800;color:#a7f3d0;">最佳</div>
              <div data-rc-stat-best style="font-family:ui-monospace,monospace;font-size:18px;font-weight:900;color:#fff;"></div>
            </div>
            <div style="padding:6px 4px;border-radius:10px;background:rgba(225,29,72,0.18);border:1px solid rgba(253,164,175,0.36);text-align:center;">
              <div style="font-size:10px;font-weight:800;color:#fecdd3;">失誤</div>
              <div data-rc-stat-miss style="font-family:ui-monospace,monospace;font-size:18px;font-weight:900;color:#fff;"></div>
            </div>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
            <span data-rc-right-title style="font-size:14px;font-weight:900;color:#fde68a;"></span>
            <span style="font-size:11px;font-weight:800;color:#86efac;">每過關 +${PASS_SCORE}</span>
          </div>

          <div data-rc-solo-box style="display:none;"></div>
          <div class="rc-standing-list" data-rc-standing-list></div>

          <div class="rc-side-tip">
            快鍵：Space 過關 ｜ S 換題 ｜ X 失誤
          </div>
        </div>
      </div>`

    footerEl.innerHTML = `
      <div class="rc-footer-inner">
        <div class="ps-actions">
          <button type="button" data-act="pass" data-testid="rc-host-pass" class="ps-btn rc-action-btn" style="border:2px solid rgba(255,245,168,0.88);background:linear-gradient(135deg,#ffe06b 0%,#ff8a1f 55%,#f97316 100%);color:#260908;box-shadow:0 6px 18px rgba(255,138,31,0.38);">🥁 過關下一棒</button>
          <button type="button" data-act="skip" data-testid="rc-host-skip" class="ps-btn rc-action-btn" style="border:1.5px solid rgba(186,230,253,0.68);background:linear-gradient(135deg,#0284c7,#2563eb);color:#fff;">🔄 換一題</button>
          <button type="button" data-act="miss" data-testid="rc-host-miss" class="ps-btn rc-action-btn" style="border:1.5px solid rgba(253,164,175,0.72);background:linear-gradient(135deg,#e11d48,#9f1239);color:#fff;">💥 掉拍失誤</button>
          <button type="button" data-act="finish" data-testid="rc-host-finish" class="ps-btn rc-action-btn" style="border:1.5px solid rgba(255,255,255,0.35);background:rgba(15,23,42,0.76);color:#fef08a;">🏁 結算</button>
        </div>
        <div class="ps-roster-strip" data-rc-roster-strip style="display:none;"></div>
      </div>`

    headerModeEl = headerEl.querySelector('[data-rc-mode]')
    headerBpmEl = headerEl.querySelector('[data-rc-bpm]')
    headerBeatsEl = headerEl.querySelector('[data-rc-beats]')
    headerInputEl = headerEl.querySelector('[data-rc-input]')
    headerComboEl = headerEl.querySelector('[data-rc-combo]')
    topicMetaEl = centerEl.querySelector('[data-rc-topic-meta]')
    topicTitleEl = centerEl.querySelector('[data-rc-topic-title]')
    topicQuoteEl = centerEl.querySelector('[data-rc-topic-quote]')
    beatOrbEl = centerEl.querySelector('[data-rc-beat-orb]')
    beatTagEl = centerEl.querySelector('[data-rc-beat-tag]')
    beatNumEl = centerEl.querySelector('[data-rc-beat-num]')
    beatRemainEl = centerEl.querySelector('[data-rc-beat-remain]')
    lampsEl = centerEl.querySelector('[data-rc-lamps]')
    spotlightHostEl = centerEl.querySelector('[data-rc-spot-host]')
    eventHostEl = centerEl.querySelector('[data-rc-event-host]')
    wallTitleEl = centerEl.querySelector('[data-rc-wall-title]')
    wallModeEl = centerEl.querySelector('[data-rc-wall-mode]')
    wallListEl = centerEl.querySelector('[data-rc-wall-list]')
    wallEmptyEl = centerEl.querySelector('[data-rc-wall-empty]')
    statComboEl = centerEl.querySelector('[data-rc-stat-combo]')
    statBestEl = centerEl.querySelector('[data-rc-stat-best]')
    statMissEl = centerEl.querySelector('[data-rc-stat-miss]')
    rightTitleEl = centerEl.querySelector('[data-rc-right-title]')
    standingListEl = centerEl.querySelector('[data-rc-standing-list]')
    soloBoxEl = centerEl.querySelector('[data-rc-solo-box]')
    btnPass = footerEl.querySelector('[data-testid="rc-host-pass"]')
    btnSkip = footerEl.querySelector('[data-testid="rc-host-skip"]')
    btnMiss = footerEl.querySelector('[data-testid="rc-host-miss"]')
    btnFinish = footerEl.querySelector('[data-testid="rc-host-finish"]')
    rosterStripEl = footerEl.querySelector('[data-rc-roster-strip]')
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
      ctx.sendToPlayers({ rhythmChainView: engine.playerView(p.id) }, [p.id])
    }
  }

  function playBeatAudio(isDownbeat: boolean, isLastBeat: boolean) {
    if (isDownbeat) {
      ctx.audio.beep(108, 0.15, 'triangle', 0.24)
      ctx.audio.beep(66, 0.18, 'sine', 0.22)
    } else {
      ctx.audio.tick()
      ctx.audio.beep(
        isLastBeat ? 880 : 620,
        0.055,
        'triangle',
        isLastBeat ? 0.16 : 0.1,
      )
    }
  }

  function playPassAudio() {
    ctx.audio.success()
    ctx.audio.beep(784, 0.08, 'triangle', 0.14)
    ctx.after(0.06, () => {
      if (!finished) ctx.audio.beep(1046, 0.1, 'sine', 0.12)
    })
  }

  function playMissAudio() {
    ctx.audio.fail()
    ctx.audio.beep(140, 0.24, 'sawtooth', 0.16)
  }

  function playSkipAudio() {
    ctx.audio.beep(520, 0.06, 'sine', 0.1)
    ctx.after(0.055, () => {
      if (!finished) ctx.audio.beep(660, 0.08, 'triangle', 0.1)
    })
  }

  function render() {
    if (!fxEl || !headerEl || !centerEl || !footerEl) return
    // 最後一次出手或離線可能剛好補齊次數
    if (engine.phase === 'finished' && !finished) return finishNow()
    const snap = engine.publicSnapshot()
    const isFinished = snap.phase === 'finished'
    const isDownbeat = snap.currentBeat === 1
    const isLastBeat = snap.currentBeat === snap.answerBeats
    const beatAnimName = isFinished
      ? 'none'
      : isDownbeat
        ? 'rc-beat-pop-heavy'
        : isLastBeat
          ? 'rc-beat-pop-warn'
          : 'rc-beat-pop'
    const beatCoreBg = isFinished
      ? 'radial-gradient(circle, #fde68a 0%, #f59e0b 55%, #b45309 100%)'
      : isDownbeat
        ? 'radial-gradient(circle, #fff7b8 0%, #ff9d26 52%, #ff315f 100%)'
        : isLastBeat
          ? 'radial-gradient(circle, #ffe0e6 0%, #ff315f 58%, #9f1239 100%)'
          : 'radial-gradient(circle, #ffd599 0%, #ff7a18 56%, #b91c4d 100%)'

    let flashColor = ''
    if (lastFlashKind === 'pass') flashColor = 'rgba(16,185,129,0.52)'
    else if (lastFlashKind === 'miss') flashColor = 'rgba(244,63,94,0.62)'
    else if (lastFlashKind === 'downbeat') flashColor = 'rgba(255,180,66,0.32)'
    fxEl.innerHTML = flashColor
      ? `<div style="position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle,${flashColor} 0%,rgba(0,0,0,0) 72%);animation:rc-flash-wash 0.34s ease-out forwards;"></div>`
      : ''
    lastFlashKind = 'none'

    if (headerModeEl) headerModeEl.textContent = snap.isSolo ? '🎮 單機主持' : `👥 ${snap.standings.length} 人連線`
    if (headerBpmEl) headerBpmEl.textContent = `🎵 ${snap.bpm} BPM`
    if (headerBeatsEl) headerBeatsEl.textContent = `⏱ ${snap.answerBeats} 拍內`
    if (headerInputEl) headerInputEl.textContent = snap.inputMode === 0 ? '🗣️ 口頭' : '⌨️ 打字'
    if (headerComboEl) headerComboEl.textContent = `🔥 連擊 ×${snap.combo}`

    if (topicMetaEl) topicMetaEl.textContent = `第 ${snap.topicIndex} 題・${snap.topic.pack}`
    if (topicTitleEl) topicTitleEl.textContent = `${snap.topic.icon} ${snap.topic.text}`
    if (topicQuoteEl) topicQuoteEl.textContent = `「一想到 ${snap.topic.text}，我就想到⋯⋯」`

    if (beatOrbEl) {
      beatOrbEl.style.background = beatCoreBg
      const beatKey = `${snap.phase}|${snap.topicIndex}|${snap.turnSeq}|${snap.beatSeq}`
      if (beatKey !== lastBeatKey) {
        lastBeatKey = beatKey
        // 連續的普通拍用同名動畫，要先關掉並重排才會每拍都跳
        beatOrbEl.style.animation = 'none'
        void beatOrbEl.offsetWidth
        if (!isFinished) beatOrbEl.style.animation = `${beatAnimName} 0.36s cubic-bezier(0.16,1,0.3,1)`
      }
    }
    if (beatTagEl) beatTagEl.textContent = isFinished ? 'DONE' : isDownbeat ? 'DOWN' : isLastBeat ? 'LAST' : 'BEAT'
    if (beatNumEl) beatNumEl.textContent = isFinished ? '🏁' : `${snap.currentBeat}`
    if (beatRemainEl) beatRemainEl.textContent = isFinished ? '結束' : `剩 ${snap.remainingBeats} 拍`

    if (lampsEl) {
      if (renderedLampCount !== snap.answerBeats) {
        renderedLampCount = snap.answerBeats
        const lampSize = snap.answerBeats >= 8 ? 24 : 30
        lampsEl.innerHTML = Array.from({ length: snap.answerBeats }, (_, idx) => {
          const n = idx + 1
          return `<div data-rc-lamp="${n}" style="width:${lampSize}px;height:${lampSize}px;border-radius:999px;display:grid;place-items:center;font-size:${snap.answerBeats >= 8 ? '12px' : '14px'};font-weight:900;">${n}</div>`
        }).join('')
      }
      lampsEl.querySelectorAll<HTMLElement>('[data-rc-lamp]').forEach((lamp) => {
        const n = Number(lamp.dataset.rcLamp)
        const isNow = !isFinished && n === snap.currentBeat
        const isPassed = !isFinished && n < snap.currentBeat
        lamp.style.background = isNow
          ? (n === 1 ? 'linear-gradient(135deg,#fff5a8,#ff8a1f)' : n === snap.answerBeats ? 'linear-gradient(135deg,#fda4af,#e11d48)' : 'linear-gradient(135deg,#fed7aa,#f97316)')
          : isPassed
            ? 'rgba(255,138,31,0.34)'
            : 'rgba(15,23,42,0.58)'
        lamp.style.border = isNow
          ? '2px solid #fff'
          : isPassed
            ? '1.5px solid rgba(255,224,107,0.55)'
            : '1.5px solid rgba(255,255,255,0.22)'
        lamp.style.boxShadow = isNow
          ? (n === snap.answerBeats ? '0 0 16px rgba(244,63,94,0.85)' : '0 0 16px rgba(255,138,31,0.85)')
          : 'none'
        lamp.style.color = isNow ? '#2b0908' : isPassed ? '#fef08a' : 'rgba(255,255,255,0.5)'
        lamp.style.transform = isNow ? 'scale(1.12)' : 'scale(1)'
      })
    }

    if (eventHostEl) {
      const evId = snap.lastEvent?.id ?? 0
      if (evId !== lastRenderedEventId) {
        lastRenderedEventId = evId
        if (snap.lastEvent) {
          const ep = eventPalette(snap.lastEvent)
          eventHostEl.innerHTML = `
            <div style="display:inline-flex;align-items:center;gap:6px;max-width:100%;padding:5px 12px;border-radius:999px;background:${ep.bg};border:1.5px solid ${ep.border};color:${ep.color};font-size:12px;font-weight:900;animation:rc-banner-in 0.24s ease-out;">
              <span style="flex:none;">${ep.icon}</span>
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapePartyHtml(snap.lastEvent.text)}</span>
            </div>`
        } else {
          eventHostEl.innerHTML = '<div style="font-size:12px;font-weight:700;color:rgba(255,255,255,0.62);text-align:center;">跟著節拍燈號唸出詞彙，在倒數拍數內過關下一棒！</div>'
        }
      }
    }

    if (spotlightHostEl) {
      const champRow = snap.standings[0]
      const spotKey = `${snap.phase}|${snap.closing}|${snap.activePlayerId}|${snap.remainingBeats}|${snap.currentBeat}|${snap.combo}|${champRow?.id ?? ''}|${champRow?.score ?? 0}`
      if (spotKey !== lastRenderedSpotKey) {
        lastRenderedSpotKey = spotKey
        if (isFinished) {
          const champ = avatarPlayer(champRow?.id, {
            name: champRow?.name ?? '本局結束',
            emoji: champRow?.emoji ?? '🏆',
            hex: champRow?.hex ?? '#facc15',
          })
          spotlightHostEl.innerHTML = renderSpotlightCardHtml(champ, {
            label: championLabel(snap.standings, '🏆 本局結算冠軍'),
            subtitle: champRow ? `${champRow.score} 分｜最佳連擊 ×${champRow.bestCombo}` : `共接龍 ${snap.chainCount} 次`,
            badge: champRow ? `${champRow.score} 分` : '完成',
            view: 'full',
            layout: 'hero',
            size: 'sm',
            accentColor: '#facc15',
            glow: true,
          })
        } else {
          const turnPlayer = avatarPlayer(snap.activePlayerId, {
            name: snap.activePlayerName,
            emoji: snap.activePlayerEmoji,
            hex: snap.activePlayerHex,
          })
          spotlightHostEl.innerHTML = renderSpotlightCardHtml(turnPlayer, {
            label: snap.closing ? '🎤 補齊最後一圈' : '🎤 輪到接龍',
            subtitle: snap.isSolo ? '單機挑戰・跟著拍點接龍' : `剩 ${snap.remainingBeats} 拍・連擊 ×${snap.combo}`,
            badge: `第 ${snap.currentBeat}/${snap.answerBeats} 拍`,
            view: 'full',
            layout: 'hero',
            size: 'sm',
            accentColor: snap.activePlayerHex || '#ff8a1f',
            glow: true,
          })
        }
      }
    }

    // 詞牆增量 prepend，保留既有詞條與 scrollTop
    if (wallTitleEl && wallModeEl && wallListEl && wallEmptyEl) {
      const savedWallScroll = wallListEl.scrollTop
      wallTitleEl.textContent = `🏷️ 已接龍詞牆（本題 ${snap.topicChainCount}・累計 ${snap.chainCount}）`
      wallModeEl.textContent = snap.inputMode === 1 ? '本題嚴禁重複' : '現場口頭／按鈕過關'
      if (lastWallTopicIndex !== snap.topicIndex) {
        lastWallTopicIndex = snap.topicIndex
        for (const el of wordNodes.values()) el.remove()
        wordNodes.clear()
      }
      const visible = snap.topicWords.slice(-20)
      const keepIds = new Set(visible.map((e) => e.id))
      for (const [id, el] of wordNodes) {
        if (!keepIds.has(id)) {
          el.remove()
          wordNodes.delete(id)
        }
      }
      for (const entry of visible) {
        if (wordNodes.has(entry.id)) continue
        const pill = document.createElement('span')
        pill.dataset.rcWordId = String(entry.id)
        pill.style.cssText = `display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:999px;background:rgba(15,23,42,0.68);border:1.5px solid ${escapePartyHtml(entry.hex)}aa;font-size:12px;font-weight:800;color:#fff;animation:rc-pill-in 0.22s ease-out;`
        pill.innerHTML = `<span style="width:8px;height:8px;border-radius:999px;background:${escapePartyHtml(entry.hex)};flex:none;"></span><span>${snap.inputMode === 1 ? escapePartyHtml(entry.text) : `${escapePartyHtml(entry.emoji)} ${escapePartyHtml(entry.text)}`}</span>${entry.hostAssisted ? '<span style="font-size:10px;color:#fde68a;">主持</span>' : ''}`
        wordNodes.set(entry.id, pill)
        wallListEl.prepend(pill)
      }
      wallEmptyEl.style.display = visible.length === 0 ? '' : 'none'
      wallListEl.scrollTop = savedWallScroll
    }

    if (statComboEl) statComboEl.textContent = `×${snap.combo}`
    if (statBestEl) statBestEl.textContent = `×${snap.bestCombo}`
    if (statMissEl) statMissEl.textContent = `${snap.totalMisses}`
    if (rightTitleEl) rightTitleEl.textContent = snap.isSolo ? '🎤 挑戰紀錄' : '🏆 即時排行榜'

    if (soloBoxEl && standingListEl) {
      if (snap.isSolo) {
        standingListEl.style.display = 'none'
        soloBoxEl.style.display = ''
        const soloStats = snap.standings[0]
        const soloPlayer = avatarPlayer(soloStats?.id, {
          name: soloStats?.name ?? '現場挑戰',
          emoji: soloStats?.emoji ?? '🥁',
          hex: soloStats?.hex ?? '#ff8a1f',
        })
        soloBoxEl.innerHTML = `
          <div style="display:flex;flex-direction:column;gap:8px;padding:10px;border-radius:14px;background:rgba(255,138,31,0.12);border:1px solid rgba(255,224,107,0.36);">
            <div style="display:flex;align-items:center;gap:10px;min-width:0;">
              ${renderAvatarHtml(soloPlayer, { size: 36, glow: true })}
              <div style="min-width:0;">
                <div style="font-size:11px;font-weight:900;color:#fde68a;">單機大螢幕主持模式</div>
                <div style="font-size:15px;font-weight:900;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapePartyHtml(soloPlayer.name)}</div>
              </div>
            </div>
            <div style="font-size:12px;font-weight:700;color:rgba(255,255,255,0.82);line-height:1.45;">
              單人模式不會因拍數歸零強制失敗！每次點擊 <strong style="color:#fde68a;">過關下一棒</strong> 累加 <strong style="color:#86efac;">+${PASS_SCORE} 分</strong>。
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
              <div style="padding:7px;border-radius:10px;background:rgba(15,23,42,0.56);border:1px solid rgba(255,255,255,0.12);text-align:center;">
                <div style="font-size:10px;font-weight:800;color:#fde68a;">總得分</div>
                <div style="font-family:ui-monospace,monospace;font-size:22px;font-weight:900;color:#fff;">${soloStats?.score ?? snap.chainCount * PASS_SCORE}</div>
              </div>
              <div style="padding:7px;border-radius:10px;background:rgba(15,23,42,0.56);border:1px solid rgba(255,255,255,0.12);text-align:center;">
                <div style="font-size:10px;font-weight:800;color:#6ee7b7;">總接龍</div>
                <div style="font-family:ui-monospace,monospace;font-size:22px;font-weight:900;color:#fff;">${snap.chainCount}</div>
              </div>
            </div>
          </div>`
      } else {
        soloBoxEl.style.display = 'none'
        standingListEl.style.display = 'flex'
        standingListEl.classList.toggle('rc-standing-dense', snap.standings.length >= 7)
        const list = standingListEl
        const savedSideScroll = list.scrollTop
        const activeIds = new Set<string>()
        snap.standings.forEach((row, idx) => {
          activeIds.add(row.id)
          const rKey = `${row.rank}|${row.score}|${row.misses}|${row.isActive}|${row.online}`
          let el = standingNodes.get(row.id)
          if (!el || standingKeys.get(row.id) !== rKey) {
            const rankBadge = row.rank === 1 ? '🥇' : row.rank === 2 ? '🥈' : row.rank === 3 ? '🥉' : `${row.rank}`
            const pObj = avatarPlayer(row.id, { name: row.name, emoji: row.emoji, hex: row.hex })
            const cardStyle = row.isActive
              ? 'border:2px solid #ffe06b;background:rgba(255,138,31,0.28);box-shadow:0 0 16px rgba(255,138,31,0.44);'
              : row.rank === 1 && row.score > 0
                ? 'border:1px solid rgba(250,204,21,0.55);background:rgba(250,204,21,0.14);'
                : 'border:1px solid rgba(255,255,255,0.12);background:rgba(15,23,42,0.48);'
            const tmp = document.createElement('div')
            tmp.innerHTML = `
              <div class="rc-standing-card" style="${cardStyle}${row.online ? '' : 'opacity:0.55;'}">
                <span style="width:20px;text-align:center;font-size:13px;font-weight:900;color:#fde68a;flex:none;">${rankBadge}</span>
                ${renderAvatarHtml(pObj, { size: 36, glow: row.isActive, grayscale: !row.online })}
                <div style="flex:1;min-width:0;display:flex;align-items:center;gap:5px;">
                  <span class="rc-standing-name">${escapePartyHtml(row.name)}</span>
                  ${row.isActive ? '<span style="font-size:10px;font-weight:900;padding:1px 6px;border-radius:999px;background:#ffe06b;color:#2b0908;flex:none;">NOW</span>' : ''}
                  ${!row.online ? '<span style="font-size:10px;font-weight:800;padding:1px 5px;border-radius:999px;background:rgba(148,163,184,0.3);color:#e2e8f0;flex:none;">離線</span>' : ''}
                </div>
                <span class="rc-standing-meta" style="font-size:11px;font-weight:800;color:${row.misses > 0 ? '#fda4af' : 'rgba(255,255,255,0.45)'};">×${row.misses}</span>
                <span class="rc-standing-meta" style="font-family:ui-monospace,monospace;font-size:15px;font-weight:900;color:#fef08a;min-width:36px;text-align:right;">${row.score}</span>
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
    }

    if (btnPass) btnPass.disabled = isFinished
    if (btnSkip) btnSkip.disabled = isFinished
    if (btnMiss) btnMiss.disabled = isFinished
    if (btnFinish) {
      btnFinish.disabled = isFinished
      btnFinish.textContent = snap.closing && !isFinished ? '🏁 立即結束' : '🏁 結算'
    }

    if (rosterStripEl) {
      const rosterKey = snap.standings.map((r) => `${r.id}:${r.score}:${r.isActive}:${r.online}`).join('|')
      rosterStripEl.style.display = snap.standings.length > 0 ? '' : 'none'
      if (rosterKey !== lastRosterKey) {
        lastRosterKey = rosterKey
        rosterStripEl.innerHTML = snap.standings.map((row) => {
          const pObj = avatarPlayer(row.id, { name: row.name, emoji: row.emoji, hex: row.hex })
          return `
            <div class="rc-roster-chip" style="${row.isActive ? 'border-color:#ffe06b;background:rgba(255,138,31,0.28);' : ''}">
              ${renderAvatarHtml(pObj, { size: 36, glow: row.isActive, grayscale: !row.online })}
              <span class="rc-roster-name">${escapePartyHtml(row.name)}</span>
              <span class="rc-roster-score">${row.score}</span>
            </div>`
        }).join('')
      }
    }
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
    if (act === 'pass') {
      const res = engine.hostPass()
      if (res.ok) {
        lastFlashKind = 'pass'
        playPassAudio()
        syncPlayers()
        render()
      }
      return
    }
    if (act === 'skip') {
      const res = engine.hostSkipTopic()
      if (res.ok) {
        playSkipAudio()
        syncPlayers()
        render()
      }
      return
    }
    if (act === 'miss') {
      const res = engine.hostMiss()
      if (res.ok) {
        lastFlashKind = 'miss'
        playMissAudio()
        syncPlayers()
        render()
      }
      return
    }
    if (act === 'finish') {
      if (engine.requestFinish()) return finishNow()
      syncPlayers()
      render()
    }
  }

  return {
    initialize() {
      backdrop = mountPartyBackdrop(ctx, {
        bgA: [0.11, 0.04, 0.14],
        bgB: [0.29, 0.06, 0.14],
        accent: [1.0, 0.52, 0.14],
      })
      ensureStyles()

      root = document.createElement('div')
      root.className = 'ps-root rc-root'
      root.style.cssText = 'position:absolute;inset:0;z-index:2;'

      fxEl = document.createElement('div')
      fxEl.className = 'rc-fx'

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
        // 按鈕常駐後滑鼠點過會留著焦點，空白鍵會變成再按同一顆；鍵盤操作（detail=0）保留焦點
        if (e.detail > 0) btn?.blur()
        if (btn?.dataset.act) handleHostAction(btn.dataset.act)
      })

      ctx.addListener(window, 'keydown', (e: KeyboardEvent) => {
        if (finished || e.repeat) return
        const tag = (document.activeElement as HTMLElement | null)?.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
        if (e.code === 'Space') {
          e.preventDefault()
          handleHostAction('pass')
        } else if (e.key.toLowerCase() === 's') {
          e.preventDefault()
          handleHostAction('skip')
        } else if (e.key.toLowerCase() === 'x') {
          e.preventDefault()
          handleHostAction('miss')
        }
      })

      render()
    },
    start() {
      lastNow = null
      ctx.audio.go()
      lastFlashKind = 'downbeat'
      playBeatAudio(true, false)
      syncPlayers()
      render()
    },
    onPlayerInput(input: PlayerInput) {
      if (finished) return
      if (input.inputType === 'pass' || (input.inputType === 'press' && engine.inputMode === 0)) {
        const res = engine.submitPass(input.playerId)
        if (res.ok) {
          lastFlashKind = 'pass'
          playPassAudio()
          syncPlayers()
          render()
        }
        return
      }
      if (input.inputType === 'answer') {
        const res = engine.submitAnswer(input.playerId, input.inputData?.text)
        if (res.ok) {
          lastFlashKind = 'pass'
          playPassAudio()
          syncPlayers()
          render()
        } else {
          ctx.audio.beep(185, 0.08, 'sawtooth', 0.08)
          ctx.sendToPlayers({ rhythmChainView: engine.playerView(input.playerId) }, [input.playerId])
        }
      }
    },
    update(dt: number, now: number) {
      if (finished) return
      if (ctx.gameTime() >= ctx.duration - 2) {
        finishNow()
        return
      }
      const realDt = lastNow === null ? dt : Math.max(0, Math.min(1, now - lastNow))
      lastNow = now
      engine.timeLeft = ctx.duration - 2 - ctx.gameTime()
      const outcome = engine.tick(realDt)
      if (!outcome.advancedBeat) return

      if (outcome.timedOut) {
        lastFlashKind = 'miss'
        playMissAudio()
      } else {
        if (outcome.isDownbeat) lastFlashKind = 'downbeat'
        playBeatAudio(outcome.isDownbeat, outcome.isLastBeat)
      }
      syncPlayers()
      render()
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
      root?.remove()
      root = null
      fxEl = null
      headerEl = null
      centerEl = null
      footerEl = null
      headerModeEl = null
      headerBpmEl = null
      headerBeatsEl = null
      headerInputEl = null
      headerComboEl = null
      topicMetaEl = null
      topicTitleEl = null
      topicQuoteEl = null
      beatOrbEl = null
      beatTagEl = null
      beatNumEl = null
      beatRemainEl = null
      lampsEl = null
      spotlightHostEl = null
      eventHostEl = null
      wallTitleEl = null
      wallModeEl = null
      wallListEl = null
      wallEmptyEl = null
      statComboEl = null
      statBestEl = null
      statMissEl = null
      rightTitleEl = null
      standingListEl = null
      soloBoxEl = null
      btnPass = null
      btnSkip = null
      btnMiss = null
      btnFinish = null
      rosterStripEl = null
      wordNodes.clear()
      standingNodes.clear()
      standingKeys.clear()
      backdrop?.destroy()
      backdrop = null
    },
  }
}

export default defineGame({
  gameId: '315-rhythm-word-chain',
  instructions: [
    '支援 1 人單機大螢幕主持與 2～8 人連線雙模式！跟著 BPM 鼓點與節拍燈號輪流接龍。',
    '口頭模式：喊出符合主題的答案後按過關下一棒（大螢幕也能主持點擊）；打字模式：輸入本題不重複的詞送出！',
    '每過關一次 +100 分並累加連擊！多人模式超過作答拍數記失誤換下一位；單機模式可不中斷一直挑戰最高連擊。',
    '結束時每人出手次數相同：時間快到或主持人按結算後，還少的人會先補齊再結算。',
  ],
  thumbnail: '🥁',
  controller: { type: 'single-button', rhythmChainPad: true },
  scoring: { unit: '分' },
  create,
})
