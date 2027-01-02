import { tiedRanks } from '@/sdk/ranks'
import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import { ensurePartyStageStyles } from '@/sdk/party-stage'
import { escapePartyHtml, renderAvatarHtml, renderSpotlightCardHtml, type PartyAvatarPlayer } from '@/sdk/party-avatar'
import { BeautyEngine, GROUP_COOP_BONUS, RANK_POINTS } from './logic'
import { clearPracticePhotos } from './practice-photos'

const STYLE_ID = 'wpg-306-beauty-css'

function ensureGameStyles(): void {
  if (typeof document === 'undefined' || !document.head) return
  if (document.getElementById(STYLE_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = `
.bty-stage {
  background: linear-gradient(135deg, rgba(48, 12, 36, 0.42) 0%, rgba(15, 23, 42, 0.38) 100%);
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.45);
}
.bty-header { padding-right: var(--ps-safe-top); }
.bty-title-badge { background: #ec4899; color: #fff; font-size: 15px; padding: 5px 14px; }
.bty-round-badge { background: rgba(255, 255, 255, 0.15); color: #fff; font-size: 13px; padding: 5px 12px; }
.bty-count-badge { background: rgba(56, 189, 248, 0.22); color: #bae6fd; font-size: 13px; padding: 5px 12px; }
.bty-timer {
  font-size: 19px;
  font-weight: 900;
  padding: 4px 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.14);
  min-width: 58px;
  text-align: center;
  flex-shrink: 0;
  white-space: nowrap;
}
.bty-timer-urgent { background: #e11d48; }
.bty-btn {
  cursor: pointer;
  border: none;
  border-radius: 12px;
  padding: 7px 13px;
  font-size: 13px;
  font-weight: 900;
}
.bty-btn-purple { background: #8b5cf6; color: #fff; }
.bty-btn-amber { background: #f59e0b; color: #0f172a; }
.bty-btn-green { background: #10b981; color: #0f172a; }
.bty-btn-gold { background: #fbbf24; color: #0f172a; }
.bty-btn-coop {
  border: 2px solid rgba(255, 255, 255, 0.3);
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
}
.bty-btn-coop-on {
  border-color: #34d399;
  background: rgba(16, 185, 129, 0.35);
}
.bty-center {
  width: 100%;
  max-width: 1240px;
  gap: 10px;
}
.bty-question {
  text-align: center;
  font-size: clamp(20px, 2.7vw, 34px);
  font-weight: 900;
  line-height: 1.24;
  max-width: 980px;
  word-break: break-word;
}
.bty-popup-card {
  background: #fff;
  color: #0f172a;
  text-shadow: none;
  border-radius: 20px;
  padding: 12px;
  box-shadow: 0 20px 48px rgba(0, 0, 0, 0.45);
  width: min(100%, 440px);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.bty-popup-img {
  width: 100%;
  max-height: 240px;
  object-fit: contain;
  border-radius: 12px;
  background: #0f172a;
  display: block;
}
.bty-popup-card .pa-spotlight {
  background: linear-gradient(135deg, rgba(236, 72, 153, 0.12), rgba(15, 23, 42, 0.92) 60%);
  color: #fff;
}
.bty-svg-card {
  background: rgba(15, 23, 42, 0.78);
  border: 2px solid rgba(244, 114, 182, 0.45);
  border-radius: 20px;
  padding: 12px 16px;
  text-align: center;
  width: min(100%, 540px);
}
.bty-svg-box {
  width: 100%;
  max-width: 440px;
  margin: 0 auto;
}
.bty-svg-box svg {
  width: 100%;
  height: auto;
  max-height: 230px;
  display: block;
  margin: 0 auto;
}
.bty-prompt-card {
  text-align: center;
  padding: 20px 24px;
  width: min(100%, 520px);
}
.bty-judge-hint {
  text-align: center;
  font-size: 15px;
  font-weight: 800;
  color: #fde68a;
}
.bty-judge-focus {
  width: min(100%, 420px);
}
.bty-judge-grid {
  width: 100%;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 12px;
}
.bty-judge-grid-dense {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
.bty-photo-card {
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 7px;
  background: rgba(255, 255, 255, 0.1);
  border: 3px solid rgba(255, 255, 255, 0.18);
  border-radius: 16px;
  padding: 9px;
  min-width: 0;
}
.bty-photo-card-ranked {
  border-color: #fbbf24;
  background: rgba(251, 191, 36, 0.14);
}
.bty-photo-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-height: 28px;
}
.bty-rank-pill {
  background: #fbbf24;
  color: #0f172a;
  font-weight: 900;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 12px;
  text-shadow: none;
  white-space: nowrap;
}
.bty-zoom-btn {
  cursor: pointer;
  border: none;
  border-radius: 999px;
  width: 30px;
  height: 30px;
  background: rgba(15, 23, 42, 0.78);
  color: #fff;
  font-size: 14px;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  margin-left: auto;
}
.bty-photo-img {
  width: 100%;
  height: 155px;
  object-fit: contain;
  border-radius: 10px;
  background: #0f172a;
  display: block;
}
.bty-photo-author {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-width: 0;
}
.bty-photo-name {
  font-size: 15px;
  font-weight: 900;
  line-height: 1.2;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: normal;
  word-break: break-word;
}
.bty-gallery-split {
  grid-template-columns: minmax(0, 1fr) minmax(220px, 270px);
  align-items: start;
}
.bty-wall-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(195px, 1fr));
  gap: 12px;
  min-width: 0;
}
.bty-wall-card {
  background: #fff;
  color: #0f172a;
  text-shadow: none;
  border-radius: 16px;
  padding: 9px 9px 11px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.bty-wall-img {
  width: 100%;
  height: 150px;
  object-fit: contain;
  border-radius: 10px;
  background: #0f172a;
  display: block;
}
.bty-wall-author {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.bty-side-rank {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.bty-rank-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 8px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.1);
  font-weight: 900;
  min-width: 0;
}
.bty-thumb-chip {
  display: flex;
  align-items: center;
  gap: 7px;
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.15);
  padding: 4px 8px;
  border-radius: 12px;
  min-width: 0;
  max-width: clamp(140px, 11.5cqw, 190px);
}
.bty-thumb-img {
  width: 48px;
  height: 36px;
  object-fit: cover;
  border-radius: 7px;
  background: #0f172a;
  flex-shrink: 0;
}
.bty-roster-chip {
  display: flex;
  align-items: center;
  gap: 7px;
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.15);
  padding: 4px 10px;
  border-radius: 12px;
  min-width: 0;
  max-width: clamp(140px, 11.5cqw, 215px);
}
.bty-chip-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bty-chip-status {
  flex-shrink: 0;
  white-space: nowrap;
}
.bty-zoom-overlay {
  position: absolute;
  inset: 0;
  z-index: 50;
  background: rgba(0, 0, 0, 0.88);
  display: grid;
  place-items: center;
  padding: 20px;
  cursor: pointer;
}
@container party-stage (max-height: 580px) {
  .bty-center { gap: 7px; }
  .bty-question { font-size: clamp(19px, 2.3vw, 26px); }
  .bty-popup-img { max-height: 195px; }
  .bty-svg-box svg { max-height: 195px; }
  .bty-photo-img { height: 130px; }
  .bty-wall-img { height: 125px; }
}
@container party-stage (max-width: 560px) {
  .bty-header { padding-right: 52px; }
  .bty-title-badge, .bty-round-badge, .bty-count-badge { font-size: 12px; padding: 3px 8px; }
  .bty-timer { font-size: 15px; min-width: 48px; padding: 3px 8px; }
  .bty-btn { font-size: 12px; padding: 6px 9px; }
  .bty-gallery-split { grid-template-columns: minmax(0, 1fr); }
  .bty-judge-grid, .bty-judge-grid-dense { grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); }
  .bty-roster-strip { justify-content: flex-start; }
}
@container party-stage (min-width: 1180px) and (min-height: 680px) {
  .bty-stage .ps-header { padding-top: 12px; padding-bottom: 12px; padding-left: 20px; }
  .bty-title-badge { font-size: clamp(18px, 1.35cqw, 22px); padding: 7px 18px; }
  .bty-round-badge, .bty-count-badge { font-size: clamp(15px, 1.15cqw, 19px); }
  .bty-timer { font-size: clamp(24px, 1.7cqw, 30px); min-width: 78px; padding: 6px 15px; }
  .bty-btn { font-size: clamp(15px, 1.15cqw, 19px); padding: 8px 16px; }
  .bty-center { max-width: min(95%, 1580px); gap: 14px; }
  .bty-question { font-size: clamp(28px, 2.7cqw, 44px); max-width: 1280px; }
  .bty-judge-hint { font-size: clamp(18px, 1.35cqw, 22px); }
  .bty-photo-name { font-size: clamp(17px, 1.2cqw, 20px); }
  .bty-rank-row { font-size: clamp(15px, 1.1cqw, 18px); }
  .bty-roster-chip { max-width: clamp(140px, 11.5cqw, 215px); }
}
/* 1280×720 也符合上方大螢幕規則，緊湊規則必須放在它之後才會生效 */
@container party-stage (min-width: 1180px) and (min-height: 680px) and (max-height: 760px) {
  .bty-stage .ps-header { padding: 6px var(--ps-safe-top) 6px 14px; }
  .bty-center { gap: 6px; }
  .bty-question { font-size: clamp(20px, 2cqw, 28px); }
  .bty-judge-hint { font-size: 14px; }
  .bty-judge-grid { gap: 8px; }
  .bty-photo-card { padding: 6px; gap: 4px; }
  .bty-photo-toolbar { min-height: 22px; }
  .bty-zoom-btn { width: 24px; height: 24px; font-size: 12px; }
  .bty-photo-img { height: 108px; }
  .bty-has-focus .bty-photo-img { height: 92px; }
  .bty-photo-author .pa-avatar { width: 26px !important; height: 26px !important; }
  .bty-photo-name { font-size: 14px; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .bty-rank-row { padding: 3px 7px; font-size: 13px; }
  .bty-side-rank .pa-avatar { width: 24px !important; height: 24px !important; }
  .bty-roster-chip { padding: 3px 7px; gap: 5px; }
  .bty-roster-chip .pa-avatar { width: 26px !important; height: 26px !important; }
}
`
  document.head.appendChild(style)
}

const MEDALS = ['🥇 1st', '🥈 2nd', '🥉 3rd', '4️⃣ 4th', '5️⃣ 5th']

function create(ctx: GameContext): MiniGame {
  const engine = new BeautyEngine(
    ctx.players,
    {
      playMode: ctx.options?.playMode ?? 2,
      questionCount: ctx.options?.questionCount ?? 3,
      captureSeconds: ctx.options?.captureSeconds ?? 45,
    },
    ctx.random,
    ctx.practice,
  )

  let root: HTMLElement | null = null
  let backdrop: ReturnType<typeof mountPartyBackdrop> | null = null
  let lastSec = -1
  let finished = false
  let zoomUrl: string | null = null
  let roundBadgeEl: HTMLElement | null = null
  let countBadgeEl: HTMLElement | null = null
  let timerEl: HTMLElement | null = null
  let btnSkip: HTMLButtonElement | null = null
  let btnJudge: HTMLButtonElement | null = null
  let btnCoop: HTMLButtonElement | null = null
  let btnConfirm: HTMLButtonElement | null = null
  let btnFinish: HTMLButtonElement | null = null
  let questionEl: HTMLElement | null = null
  let capturingWrapEl: HTMLElement | null = null
  let popupCardEl: HTMLElement | null = null
  let popupImgEl: HTMLImageElement | null = null
  let popupSpotEl: HTMLElement | null = null
  let svgCardEl: HTMLElement | null = null
  let svgBoxEl: HTMLElement | null = null
  let promptCardEl: HTMLElement | null = null
  let judgingWrapEl: HTMLElement | null = null
  let judgeFocusEl: HTMLElement | null = null
  let judgeGridEl: HTMLElement | null = null
  let judgeEmptyEl: HTMLElement | null = null
  let galleryWrapEl: HTMLElement | null = null
  let galleryTimerEl: HTMLElement | null = null
  let footerCapturingEl: HTMLElement | null = null
  let footerCapturingEmptyEl: HTMLElement | null = null
  let footerJudgingEl: HTMLElement | null = null
  let footerGalleryEl: HTMLElement | null = null
  let zoomOverlayEl: HTMLElement | null = null
  let zoomImgEl: HTMLImageElement | null = null
  let lastPopupKey = ''
  let lastSvgQid = -1
  let lastJudgeQid = -1
  let lastJudgeFocusKey = ''
  let lastGalleryKey = ''
  let lastFooterJudgingKey = ''
  const thumbNodes = new Map<string, { el: HTMLElement; img: HTMLImageElement; url: string }>()
  const judgeCardNodes = new Map<string, { el: HTMLElement; img: HTMLImageElement; badge: HTMLElement; url: string; rIdx: number }>()

  function buildSkeleton() {
    if (!root) return
    root.innerHTML = `
      <header class="ps-header bty-header">
        <div class="ps-header-group">
          <span class="ps-badge bty-title-badge">📸 今日我最美</span>
          <span class="ps-badge bty-round-badge" data-bty-round></span>
          <span class="ps-badge bty-count-badge" data-bty-count></span>
        </div>
        <div class="ps-header-group">
          <div class="bty-timer" data-bty-timer></div>
          <div class="ps-actions" style="width:auto;">
            <button type="button" data-act="skip" class="ps-btn bty-btn bty-btn-purple" style="display:none;">換一題</button>
            <button type="button" data-act="judge" class="ps-btn bty-btn bty-btn-amber" style="display:none;">截止開始評選</button>
            <button type="button" data-act="coop" class="ps-btn bty-btn bty-btn-coop" style="display:none;"></button>
            <button type="button" data-act="confirm" class="ps-btn bty-btn bty-btn-green" style="display:none;"></button>
            <button type="button" data-act="finish" class="ps-btn bty-btn bty-btn-gold" style="display:none;">🏆 結算成績</button>
          </div>
        </div>
      </header>
      <main class="ps-main">
        <div class="ps-center bty-center">
          <div class="bty-question" data-bty-question></div>

          <div data-bty-capturing style="display:none;width:100%;flex-direction:column;align-items:center;gap:10px;">
            <div class="bty-popup-card" data-bty-popup style="display:none;">
              <img class="bty-popup-img" data-bty-popup-img alt="" />
              <div data-bty-popup-spot></div>
            </div>
            <div class="bty-svg-card" data-bty-svg-card style="display:none;">
              <div style="font-size:14px;font-weight:800;color:#fbcfe8;margin-bottom:6px;">👥 團體示範站位圖</div>
              <div class="bty-svg-box" data-bty-svg-box></div>
            </div>
            <div class="ps-card bty-prompt-card" data-bty-prompt-card style="display:none;">
              <div style="font-size:clamp(19px,2.4vw,26px);font-weight:900;color:#fbcfe8;">📱 請拿起手機自拍上傳！</div>
              <div style="font-size:14px;font-weight:700;opacity:.82;margin-top:6px;">新照片會即時彈出於大螢幕中央</div>
            </div>
          </div>

          <div data-bty-judging style="display:none;width:100%;flex-direction:column;align-items:center;gap:10px;">
            <div class="bty-judge-hint">👆 房主點擊照片依序頒發 1–5 名（再點一次可取消）</div>
            <div data-bty-judge-focus style="display:contents;"></div>
            <div class="bty-judge-grid" data-bty-judge-grid>
              <div class="ps-card" data-bty-judge-empty style="grid-column:1/-1;text-align:center;font-size:18px;opacity:.75;display:none;">本題沒有收到投稿照片</div>
            </div>
          </div>

          <div data-bty-gallery style="display:none;width:100%;"></div>
        </div>
      </main>
      <footer class="ps-footer">
        <div class="ps-roster-strip" data-bty-foot-cap style="display:none;">
          <div data-bty-foot-cap-empty style="font-size:13px;opacity:.7;font-weight:700;">尚未收到照片投稿…</div>
        </div>
        <div class="ps-roster-strip" data-bty-foot-judge style="display:none;"></div>
        <div data-bty-foot-gallery style="display:none;text-align:center;font-size:13px;font-weight:800;color:rgba(248,250,252,0.85);"></div>
      </footer>
      <div data-act="close_zoom" class="bty-zoom-overlay" data-bty-zoom style="display:none;">
        <img alt="放大檢視照片" data-bty-zoom-img style="max-width:92%;max-height:90%;border-radius:14px;object-fit:contain;" />
      </div>`
    roundBadgeEl = root.querySelector('[data-bty-round]')
    countBadgeEl = root.querySelector('[data-bty-count]')
    timerEl = root.querySelector('[data-bty-timer]')
    btnSkip = root.querySelector('[data-act="skip"]')
    btnJudge = root.querySelector('[data-act="judge"]')
    btnCoop = root.querySelector('[data-act="coop"]')
    btnConfirm = root.querySelector('[data-act="confirm"]')
    btnFinish = root.querySelector('[data-act="finish"]')
    questionEl = root.querySelector('[data-bty-question]')
    capturingWrapEl = root.querySelector('[data-bty-capturing]')
    popupCardEl = root.querySelector('[data-bty-popup]')
    popupImgEl = root.querySelector('[data-bty-popup-img]')
    popupSpotEl = root.querySelector('[data-bty-popup-spot]')
    svgCardEl = root.querySelector('[data-bty-svg-card]')
    svgBoxEl = root.querySelector('[data-bty-svg-box]')
    promptCardEl = root.querySelector('[data-bty-prompt-card]')
    judgingWrapEl = root.querySelector('[data-bty-judging]')
    judgeFocusEl = root.querySelector('[data-bty-judge-focus]')
    judgeGridEl = root.querySelector('[data-bty-judge-grid]')
    judgeEmptyEl = root.querySelector('[data-bty-judge-empty]')
    galleryWrapEl = root.querySelector('[data-bty-gallery]')
    footerCapturingEl = root.querySelector('[data-bty-foot-cap]')
    footerCapturingEmptyEl = root.querySelector('[data-bty-foot-cap-empty]')
    footerJudgingEl = root.querySelector('[data-bty-foot-judge]')
    footerGalleryEl = root.querySelector('[data-bty-foot-gallery]')
    zoomOverlayEl = root.querySelector('[data-bty-zoom]')
    zoomImgEl = root.querySelector('[data-bty-zoom-img]')
  }

  function avatarPlayer(playerId: string, fallbackName: string, fallbackHex: string): PartyAvatarPlayer {
    const rp = ctx.player(playerId)
    if (rp) return rp
    return { id: playerId, name: fallbackName, hex: fallbackHex, emoji: '📸' }
  }

  function syncPlayers() {
    for (const p of ctx.players) {
      ctx.sendToPlayers({ beautyView: engine.playerView(p.id) }, [p.id])
    }
  }

  function render() {
    if (!root) return
    const q = engine.currentQuestion
    const nowMs = ctx.now()
    const subs = [...engine.submissions.values()].sort((a, b) => a.submittedAt - b.submittedAt)
    const featured = engine.featuredPlayerId ? engine.submissions.get(engine.featuredPlayerId) : null
    const showPopup = engine.phase === 'capturing' && featured && nowMs < featured.featuredUntil

    if (roundBadgeEl) roundBadgeEl.textContent = `第 ${engine.questionIndex}/${engine.opts.questionCount} 題・${q.mode === 'group' ? '團體合體' : '單人挑戰'}`
    if (countBadgeEl) countBadgeEl.textContent = `已交 ${engine.submissions.size}/${ctx.players.length}`
    if (timerEl) {
      timerEl.style.display = engine.phase === 'capturing' ? '' : 'none'
      timerEl.className = `bty-timer${engine.remainingSec <= 10 ? ' bty-timer-urgent' : ''}`
      timerEl.textContent = `${Math.ceil(engine.remainingSec)}s`
    }
    if (btnSkip) btnSkip.style.display = engine.phase === 'capturing' ? '' : 'none'
    if (btnJudge) btnJudge.style.display = engine.phase === 'capturing' ? '' : 'none'
    if (btnCoop) {
      btnCoop.style.display = engine.phase === 'judging' && q.mode === 'group' ? '' : 'none'
      btnCoop.className = `ps-btn bty-btn bty-btn-coop${engine.groupBonus ? ' bty-btn-coop-on' : ''}`
      btnCoop.textContent = `${engine.groupBonus ? '✅ ' : ''}全場合作 +${GROUP_COOP_BONUS}`
    }
    if (btnConfirm) {
      btnConfirm.style.display = engine.phase === 'judging' ? '' : 'none'
      btnConfirm.textContent = engine.questionIndex >= engine.opts.questionCount ? '確認並看照片牆' : '確認並下一題 →'
    }
    if (btnFinish) btnFinish.style.display = engine.phase === 'gallery' ? '' : 'none'
    if (questionEl) questionEl.textContent = q.text

    if (capturingWrapEl) capturingWrapEl.style.display = engine.phase === 'capturing' ? 'flex' : 'none'
    if (judgingWrapEl) judgingWrapEl.style.display = engine.phase === 'judging' ? 'flex' : 'none'
    if (galleryWrapEl) galleryWrapEl.style.display = engine.phase === 'gallery' || engine.phase === 'finished' ? 'block' : 'none'
    if (footerCapturingEl) footerCapturingEl.style.display = engine.phase === 'capturing' ? '' : 'none'
    if (footerJudgingEl) footerJudgingEl.style.display = engine.phase === 'judging' ? '' : 'none'
    if (footerGalleryEl) footerGalleryEl.style.display = engine.phase === 'gallery' || engine.phase === 'finished' ? '' : 'none'

    if (engine.phase === 'capturing') {
      if (popupCardEl && popupImgEl && popupSpotEl && svgCardEl && svgBoxEl && promptCardEl) {
        if (showPopup && featured) {
          popupCardEl.style.display = 'flex'
          svgCardEl.style.display = 'none'
          promptCardEl.style.display = 'none'
          const pKey = `${featured.playerId}|${featured.photoId}|${featured.url}`
          if (pKey !== lastPopupKey) {
            lastPopupKey = pKey
            if (popupImgEl.getAttribute('src') !== featured.url) popupImgEl.src = featured.url
            popupImgEl.alt = featured.playerName
            popupSpotEl.innerHTML = renderSpotlightCardHtml(avatarPlayer(featured.playerId, featured.playerName, featured.playerHex), {
              label: '新投稿焦點',
              subtitle: '剛剛上傳最新作品！',
              badge: '✨ NEW',
              view: 'head',
              layout: 'row',
              size: 'sm',
              accentColor: '#ec4899',
              glow: true,
            })
          }
        } else if (q.exampleSvg) {
          popupCardEl.style.display = 'none'
          svgCardEl.style.display = 'block'
          promptCardEl.style.display = 'none'
          if (lastSvgQid !== q.id) {
            lastSvgQid = q.id
            svgBoxEl.innerHTML = q.exampleSvg
          }
        } else {
          popupCardEl.style.display = 'none'
          svgCardEl.style.display = 'none'
          promptCardEl.style.display = 'block'
        }
      }
      if (footerCapturingEl && footerCapturingEmptyEl) {
        const capFooter = footerCapturingEl
        const keep = new Set(subs.map((s) => s.playerId))
        for (const [id, entry] of thumbNodes) {
          if (!keep.has(id)) {
            entry.el.remove()
            thumbNodes.delete(id)
          }
        }
        subs.forEach((s, idx) => {
          let entry = thumbNodes.get(s.playerId)
          if (!entry) {
            const el = document.createElement('div')
            el.className = 'bty-thumb-chip'
            el.innerHTML = `<img src="${escapePartyHtml(s.url)}" alt="${escapePartyHtml(s.playerName)}" class="bty-thumb-img" />${renderAvatarHtml(avatarPlayer(s.playerId, s.playerName, s.playerHex), { size: 32, view: 'head', ringColor: '#ec4899', glow: true })}<div class="bty-chip-name" style="font-size:12px;font-weight:800;line-height:1.18;flex:1 1 auto;">${escapePartyHtml(s.playerName)}</div>`
            const img = el.querySelector('img.bty-thumb-img') as HTMLImageElement
            entry = { el, img, url: s.url }
            thumbNodes.set(s.playerId, entry)
            capFooter.appendChild(el)
          } else if (entry.url !== s.url) {
            entry.url = s.url
            entry.img.src = s.url
          }
          entry.el.style.order = String(idx)
        })
        footerCapturingEmptyEl.style.display = subs.length === 0 ? '' : 'none'
      }
    } else if (engine.phase === 'judging') {
      const topId = engine.rankedIds[0]
      const topSub = topId ? engine.submissions.get(topId) : null
      judgingWrapEl?.classList.toggle('bty-has-focus', Boolean(topSub))
      const fKey = topSub ? `${topSub.playerId}|${topSub.photoId}` : 'none'
      if (judgeFocusEl && fKey !== lastJudgeFocusKey) {
        lastJudgeFocusKey = fKey
        judgeFocusEl.innerHTML = topSub
          ? renderSpotlightCardHtml(avatarPlayer(topSub.playerId, topSub.playerName, topSub.playerHex), {
              label: '評選焦點 1st',
              subtitle: `暫居冠軍 +${RANK_POINTS[0]} 分`,
              badge: '🥇',
              view: 'head',
              layout: 'row',
              size: 'sm',
              accentColor: '#fbbf24',
              glow: true,
              className: 'bty-judge-focus',
            })
          : ''
      }
      if (judgeGridEl && judgeEmptyEl) {
        const grid = judgeGridEl
        grid.classList.toggle('bty-judge-grid-dense', subs.length >= 6)
        if (lastJudgeQid !== q.id) {
          lastJudgeQid = q.id
          for (const item of judgeCardNodes.values()) item.el.remove()
          judgeCardNodes.clear()
        }
        const keep = new Set(subs.map((s) => s.playerId))
        for (const [id, item] of judgeCardNodes) {
          if (!keep.has(id)) {
            item.el.remove()
            judgeCardNodes.delete(id)
          }
        }
        subs.forEach((s, idx) => {
          const rIdx = engine.rankedIds.indexOf(s.playerId)
          let item = judgeCardNodes.get(s.playerId)
          if (!item) {
            const el = document.createElement('div')
            el.dataset.pick = s.playerId
            el.className = `bty-photo-card${rIdx >= 0 ? ' bty-photo-card-ranked' : ''}`
            el.innerHTML = `
              <div class="bty-photo-toolbar">
                <span class="bty-rank-pill" style="${rIdx >= 0 ? '' : 'display:none;'}">${rIdx >= 0 ? `${MEDALS[rIdx]}（+${RANK_POINTS[rIdx]}）` : ''}</span>
                <button type="button" data-zoom="${escapePartyHtml(s.url)}" class="bty-zoom-btn" aria-label="放大照片">🔍</button>
              </div>
              <img src="${escapePartyHtml(s.url)}" alt="${escapePartyHtml(s.playerName)}" class="bty-photo-img" />
              <div class="bty-photo-author">
                ${renderAvatarHtml(avatarPlayer(s.playerId, s.playerName, s.playerHex), { size: 36, view: 'head', glow: rIdx >= 0, ringColor: rIdx >= 0 ? '#fbbf24' : s.playerHex })}
                <span class="bty-photo-name">${escapePartyHtml(s.playerName)}</span>
              </div>`
            const img = el.querySelector('img.bty-photo-img') as HTMLImageElement
            const badge = el.querySelector('.bty-rank-pill') as HTMLElement
            item = { el, img, badge, url: s.url, rIdx }
            judgeCardNodes.set(s.playerId, item)
            grid.appendChild(el)
          } else {
            if (item.url !== s.url) {
              item.url = s.url
              item.img.src = s.url
            }
            if (item.rIdx !== rIdx) {
              item.rIdx = rIdx
              item.el.className = `bty-photo-card${rIdx >= 0 ? ' bty-photo-card-ranked' : ''}`
              item.badge.style.display = rIdx >= 0 ? '' : 'none'
              item.badge.textContent = rIdx >= 0 ? `${MEDALS[rIdx]}（+${RANK_POINTS[rIdx]}）` : ''
            }
          }
          item.el.style.order = String(idx)
        })
        judgeEmptyEl.style.display = subs.length === 0 ? '' : 'none'
      }
      if (footerJudgingEl) {
        const fjKey = ctx.players.map((p) => `${p.id}:${engine.rankedIds.indexOf(p.id)}:${engine.submissions.has(p.id)}`).join('|')
        if (fjKey !== lastFooterJudgingKey) {
          lastFooterJudgingKey = fjKey
          footerJudgingEl.innerHTML = ctx.players
            .map((p) => {
              const rIdx = engine.rankedIds.indexOf(p.id)
              const status = rIdx >= 0 ? MEDALS[rIdx] : engine.submissions.has(p.id) ? '已投稿' : '未交'
              return `<div class="bty-roster-chip">${renderAvatarHtml(p, { size: 34, view: 'head', glow: rIdx >= 0, ringColor: rIdx >= 0 ? '#fbbf24' : p.hex })}<span class="bty-chip-name" style="font-size:12px;font-weight:900;">${escapePartyHtml(p.name)}</span><span class="bty-chip-status" style="font-size:11px;opacity:.82;">${status}</span></div>`
            })
            .join('')
        }
      }
    } else {
      const sorted = [...ctx.players].sort((a, b) => (engine.scores.get(b.id) ?? 0) - (engine.scores.get(a.id) ?? 0))
      const gKey = `${engine.hallOfFame.map((h) => h.photoId).join(',')}|${sorted.map((p) => `${p.id}:${engine.scores.get(p.id) ?? 0}`).join('|')}`
      if (galleryWrapEl && gKey !== lastGalleryKey) {
        lastGalleryKey = gKey
        const places = tiedRanks(sorted.map((p) => engine.scores.get(p.id) ?? 0))
        const leader = sorted[0]
        const leaderSpotlight = leader
          ? renderSpotlightCardHtml(leader, {
              label: '本場領先',
              subtitle: `奪冠 ${engine.wins.get(leader.id) ?? 0} 次`,
              badge: `${engine.scores.get(leader.id) ?? 0} 分`,
              view: 'full',
              layout: 'hero',
              size: 'sm',
              accentColor: '#fbbf24',
              glow: true,
            })
          : ''
        const wall = engine.hallOfFame
          .map(
            (c) => `<div class="bty-wall-card"><img src="${escapePartyHtml(c.url)}" alt="${escapePartyHtml(c.playerName)}" class="bty-wall-img" /><div style="font-size:12px;font-weight:800;color:#db2777;">第 ${c.questionIndex} 題・${escapePartyHtml(c.questionText)}</div><div class="bty-wall-author">${renderAvatarHtml(avatarPlayer(c.playerId, c.playerName, c.playerHex), { size: 38, view: 'head', glow: true, ringColor: '#fbbf24' })}<span style="font-size:15px;font-weight:900;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">🥇 ${escapePartyHtml(c.playerName)}</span></div></div>`,
          )
          .join('')
        const ranks = sorted
          .map(
            (p, i) => `<div class="bty-rank-row"><span style="width:22px;color:#fde68a;font-size:13px;flex-shrink:0;">#${places[i]}</span>${renderAvatarHtml(p, { size: 36, view: 'head', glow: i === 0, ringColor: i === 0 ? '#fbbf24' : p.hex })}<span style="flex:1;min-width:0;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapePartyHtml(p.name)}</span><span style="color:#fde68a;font-size:14px;flex-shrink:0;">${engine.scores.get(p.id) ?? 0} 分</span></div>`,
          )
          .join('')
        galleryWrapEl.innerHTML = `
          <div class="ps-split-stage bty-gallery-split">
            <div class="bty-wall-grid">${wall || '<div class="ps-card" style="grid-column:1/-1;text-align:center;font-size:18px;opacity:.75;padding:28px;">尚無冠軍照片</div>'}</div>
            <div class="bty-side-rank">${leaderSpotlight}<div class="ps-card" style="display:flex;flex-direction:column;gap:6px;"><div style="font-size:16px;font-weight:900;color:#fde68a;">🏆 總積分榜</div>${ranks}<div data-bty-gallery-timer style="margin-top:4px;text-align:center;font-size:12px;opacity:.78;"></div></div></div>
          </div>`
        galleryTimerEl = galleryWrapEl.querySelector('[data-bty-gallery-timer]')
      }
      if (galleryTimerEl) galleryTimerEl.textContent = `${Math.ceil(engine.galleryTimer)} 秒後自動結算`
      if (footerGalleryEl) footerGalleryEl.textContent = `📸 本局共收錄 ${engine.hallOfFame.length} 張冠軍佳作・照片僅暫存於記憶體，關房自動釋放`
    }

    // 獨立常駐 zoomOverlay（離線重連與倒數不會關閉或重建）
    if (zoomOverlayEl && zoomImgEl) {
      if (zoomUrl) {
        zoomOverlayEl.style.display = 'grid'
        if (zoomImgEl.getAttribute('src') !== zoomUrl) zoomImgEl.src = zoomUrl
      } else {
        zoomOverlayEl.style.display = 'none'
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

  function handleAction(act: string) {
    if (finished) return
    if (act === 'close_zoom') {
      zoomUrl = null
      render()
      return
    }
    if (act === 'skip' && engine.skipQuestion()) {
      ctx.audio.whoosh()
    } else if (act === 'judge') {
      engine.enterJudging()
      ctx.audio.go()
    } else if (act === 'coop') {
      engine.toggleGroupBonus()
      ctx.audio.tick()
    } else if (act === 'confirm') {
      engine.confirmJudging()
      ctx.audio.score()
    } else if (act === 'finish') {
      finishNow()
      return
    }
    syncPlayers()
    render()
  }

  return {
    initialize() {
      ensurePartyStageStyles()
      ensureGameStyles()
      backdrop = mountPartyBackdrop(ctx, {
        bgA: [0.26, 0.05, 0.18],
        bgB: [0.12, 0.08, 0.26],
        accent: [0.93, 0.30, 0.62],
      })
      root = document.createElement('div')
      root.className = 'ps-root bty-stage'
      buildSkeleton()
      ctx.stage.appendChild(root)
      ctx.addListener(root, 'click', (e: MouseEvent) => {
        const target = e.target as HTMLElement | null
        const zoomBtn = target?.closest('[data-zoom]') as HTMLElement | null
        if (zoomBtn?.dataset.zoom) {
          zoomUrl = zoomBtn.dataset.zoom
          render()
          return
        }
        const actBtn = target?.closest('[data-act]') as HTMLElement | null
        if (actBtn?.dataset.act) {
          handleAction(actBtn.dataset.act)
          return
        }
        const pickCard = target?.closest('[data-pick]') as HTMLElement | null
        if (pickCard?.dataset.pick && engine.toggleRank(pickCard.dataset.pick)) {
          ctx.audio.tick()
          render()
        }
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
      if (input.inputType === 'photo_submit') {
        const d = input.inputData ?? {}
        if (engine.submitPhoto(input.playerId, Number(d.questionId), String(d.photoId ?? ''), String(d.url ?? ''), ctx.now())) {
          ctx.audio.score()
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
      const changed = engine.tick(dt)
      if (changed) {
        if (engine.phase === 'finished') {
          finishNow()
          return
        }
        syncPlayers()
        render()
        return
      }
      const sec = engine.phase === 'capturing' ? Math.ceil(engine.remainingSec) : engine.phase === 'gallery' ? Math.ceil(engine.galleryTimer) : -1
      if (sec !== lastSec) {
        lastSec = sec
        syncPlayers()
        render()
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
      if (ctx.practice) clearPracticePhotos()
      thumbNodes.clear()
      judgeCardNodes.clear()
      root?.remove()
      root = null
      roundBadgeEl = null
      countBadgeEl = null
      timerEl = null
      btnSkip = null
      btnJudge = null
      btnCoop = null
      btnConfirm = null
      btnFinish = null
      questionEl = null
      capturingWrapEl = null
      popupCardEl = null
      popupImgEl = null
      popupSpotEl = null
      svgCardEl = null
      svgBoxEl = null
      promptCardEl = null
      judgingWrapEl = null
      judgeFocusEl = null
      judgeGridEl = null
      judgeEmptyEl = null
      galleryWrapEl = null
      galleryTimerEl = null
      footerCapturingEl = null
      footerCapturingEmptyEl = null
      footerJudgingEl = null
      footerGalleryEl = null
      zoomOverlayEl = null
      zoomImgEl = null
      backdrop?.destroy()
      backdrop = null
    },
  }
}

export default defineGame({
  gameId: '306-todays-beauty',
  instructions: [
    '大螢幕與手機顯示拍照題目（團體題附火柴人站位示範圖），用手機開相機自拍上傳',
    '新投稿會彈出於大螢幕中央 3 秒，收桌後由房主點擊照片依序頒發 1–5 名（團體題可另加全場合作分）',
    '最後展示本局「得獎照片牆」與總積分排行榜；照片僅存於記憶體，關房自動釋放',
  ],
  thumbnail: '📸',
  controller: { type: 'single-button', beautyCam: true },
  scoring: { unit: '分' },
  create,
})
