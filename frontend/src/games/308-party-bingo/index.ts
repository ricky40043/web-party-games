import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput, type RosterPlayer } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import { escapePartyHtml, renderAvatarHtml, renderSpotlightCardHtml } from '@/sdk/party-avatar'
import { ensurePartyStageStyles } from '@/sdk/party-stage'
import { PartyBingoEngine, type BingoLeaderboardRow, type BingoPlayerState } from './logic'

const PARTY_BINGO_CSS = `
@keyframes pb-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
@keyframes pb-pop { 0% { transform: scale(0.45); opacity: 0.4; } 70% { transform: scale(1.1); } 100% { transform: scale(1); opacity: 1; } }

.pb-stage-bg {
  background: linear-gradient(155deg, rgba(15, 23, 42, 0.52) 0%, rgba(30, 27, 75, 0.44) 55%, rgba(15, 23, 42, 0.58) 100%);
}
.pb-header {
  padding-right: var(--ps-safe-top);
}
.pb-title-badge {
  background: linear-gradient(135deg, #f59e0b, #ea580c);
  color: #0f172a;
  font-size: 15px;
  padding: 5px 13px;
  box-shadow: 0 4px 14px rgba(245, 158, 11, 0.32);
}
.pb-banner {
  width: 100%;
  text-align: center;
  font-size: clamp(14px, 1.8vw, 20px);
  font-weight: 900;
  padding: 8px 14px;
  border-radius: 14px;
  background: rgba(251, 191, 36, 0.22);
  border: 2px solid #fbbf24;
  color: #fef3c7;
}
.pb-grid {
  width: 100%;
  height: 100%;
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(185px, 0.85fr) minmax(250px, 1.25fr) minmax(225px, 1fr);
  grid-template-areas: "ball wall rank";
  gap: 10px;
  align-items: stretch;
}
.pb-ball-card {
  grid-area: ball;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 12px;
  min-width: 0;
}
.pb-ball-main {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
}
.pb-ball-side {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-width: 0;
}
.pb-ball-wrap {
  position: relative;
  width: 146px;
  height: 146px;
  display: grid;
  place-items: center;
  flex-shrink: 0;
}
.pb-ball-ring {
  position: absolute;
  inset: -6px;
  border-radius: 999px;
  border: 3px dashed rgba(251, 191, 36, 0.5);
  animation: pb-spin 18s linear infinite;
}
.pb-ball-core {
  width: 134px;
  height: 134px;
  border-radius: 999px;
  display: grid;
  place-items: center;
  font-weight: 900;
}
.pb-recent-row {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 6px;
  min-height: 34px;
}
.pb-recent-chip {
  width: 34px;
  height: 34px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.16);
  border: 1px solid rgba(255, 255, 255, 0.3);
  display: grid;
  place-items: center;
  font-size: 14px;
  font-weight: 900;
}
.pb-wish-box {
  width: 100%;
  border-top: 1px solid rgba(255, 255, 255, 0.12);
  padding-top: 8px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
}
.pb-wish-list {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 5px;
}
.pb-wall-card {
  grid-area: wall;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 8px;
  padding: 12px;
  min-width: 0;
}
.pb-wall-wrap {
  flex: 1 1 auto;
  min-height: 0;
  display: grid;
  place-items: center;
  width: 100%;
}
.pb-wall {
  width: 100%;
  display: grid;
  gap: 8px;
}
.pb-wall-cell {
  position: relative;
  aspect-ratio: 1 / 1;
  border-radius: 999px;
  display: grid;
  place-items: center;
  font-weight: 900;
  line-height: 1;
}
.pb-rank-card {
  grid-area: rank;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  height: 100%;
  max-height: 100%;
  min-width: 0;
  overflow: hidden;
}
.pb-rank-list {
  flex: 1 1 auto;
  min-height: 0;
  max-height: none;
  display: flex;
  flex-direction: column;
  gap: 7px;
  overflow-y: auto;
}
.pb-rank-dense {
  gap: 5px;
}
.pb-rank-dense .pb-rank-row {
  padding: 5px 9px;
  gap: 3px;
}
.pb-rank-row {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 8px 10px;
  border-radius: 13px;
  min-width: 0;
}
.pb-action-btn {
  cursor: pointer;
  border-radius: 11px;
  padding: 7px 14px;
  font-size: 13px;
  font-weight: 900;
}

@container party-stage (max-height: 900px) and (min-width: 561px) {
  .pb-rank-card { padding: 8px 10px; gap: 5px; }
  .pb-rank-dense { gap: 3px; }
  .pb-rank-dense .pb-rank-row { padding: 3px 8px; gap: 2px; border-radius: 10px; }
  .pb-rank-dense .pa-avatar { width: 22px !important; height: 22px !important; }
}

@container party-stage (max-height: 580px) {
  .pb-title-badge { font-size: 14px; padding: 4px 11px; }
  .pb-ball-card, .pb-wall-card, .pb-rank-card { padding: 9px 10px; gap: 6px; }
  .pb-ball-wrap { width: 116px; height: 116px; }
  .pb-ball-core { width: 106px; height: 106px; font-size: 46px !important; }
  .pb-ball-core.pb-ball-prep { font-size: 32px !important; }
  .pb-wall-5 { max-width: 274px !important; gap: 5px !important; }
  .pb-wall-4 { max-width: 262px !important; gap: 7px !important; }
  .pb-wall-5 .pb-wall-cell { font-size: 14px !important; }
  .pb-wall-4 .pb-wall-cell { font-size: 17px !important; }
  .pb-rank-list { max-height: 175px; }
  .pb-rank-card .pa-spotlight-sm.pa-spotlight-hero .pa-spotlight-portrait {
    height: 82px;
    max-width: 96px;
  }
}

@container party-stage (max-width: 760px) {
  .pb-grid {
    grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.15fr);
    grid-template-areas:
      "ball wall"
      "rank rank";
  }
  .pb-rank-list { max-height: 220px; }
}

@container party-stage (max-width: 560px) {
  .pb-header { padding-right: 64px; }
  .pb-title-badge { font-size: 13px; padding: 4px 10px; }
  .pb-grid {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas:
      "ball"
      "wall"
      "rank";
    gap: 8px;
  }
  .pb-ball-card {
    padding: 8px 10px;
    gap: 6px;
  }
  .pb-ball-main {
    flex-direction: row;
    align-items: center;
    justify-content: flex-start;
    width: 100%;
    gap: 10px;
  }
  .pb-ball-side {
    align-items: flex-start;
    flex: 1 1 auto;
    gap: 5px;
  }
  .pb-ball-wrap {
    width: 76px;
    height: 76px;
  }
  .pb-ball-ring {
    inset: -4px;
    border-width: 2px;
  }
  .pb-ball-core {
    width: 68px;
    height: 68px;
    font-size: 30px !important;
  }
  .pb-ball-core.pb-ball-prep {
    font-size: 22px !important;
  }
  .pb-recent-row {
    justify-content: flex-start;
    min-height: 26px;
  }
  .pb-recent-chip {
    width: 26px;
    height: 26px;
    font-size: 12px;
  }
  .pb-wish-box {
    border-top: none;
    padding-top: 2px;
    align-items: flex-start;
    gap: 4px;
  }
  .pb-wish-list {
    justify-content: flex-start;
  }
  .pb-wall-card {
    padding: 8px 10px;
    gap: 6px;
  }
  .pb-wall-5 {
    max-width: 248px !important;
    gap: 5px !important;
  }
  .pb-wall-4 {
    max-width: 236px !important;
    gap: 6px !important;
  }
  .pb-wall-5 .pb-wall-cell { font-size: 13px !important; }
  .pb-wall-4 .pb-wall-cell { font-size: 15px !important; }
  .pb-rank-card {
    padding: 8px 10px;
  }
  .pb-rank-list {
    max-height: 210px;
  }
}

@container party-stage (min-width: 1180px) and (min-height: 680px) {
  .pb-header { padding-top: 12px; padding-bottom: 12px; padding-left: 20px; }
  .pb-title-badge { font-size: clamp(18px, 1.35cqw, 22px); padding: 7px 17px; }
  .pb-banner { font-size: clamp(18px, 1.5cqw, 26px); padding: 11px 18px; }
  .pb-grid { grid-template-columns: minmax(240px, 0.88fr) minmax(320px, 1.24fr) minmax(280px, 1fr); gap: 16px; }
  .pb-ball-wrap { width: clamp(150px, 24cqh, 196px); height: clamp(150px, 24cqh, 196px); }
  .pb-ball-core { width: clamp(136px, 22cqh, 180px); height: clamp(136px, 22cqh, 180px); }
  .pb-rank-list { max-height: none; gap: 8px; }
  .pb-rank-dense { gap: 5px; }
  .pb-action-btn { font-size: clamp(15px, 1.15cqw, 19px); padding: 9px 18px; }
}
/* 1280×720、1366×768 也符合上面的大螢幕規則，緊湊尺寸要放在它後面才會生效 */
@container party-stage (min-width: 1180px) and (min-height: 680px) and (max-height: 900px) {
  .pb-banner { padding: 5px 14px; }
  .pb-rank-dense { gap: 3px; }
  .pb-rank-dense .pb-rank-name { font-size: 13px !important; display: block !important; white-space: nowrap; text-overflow: ellipsis; }
  .pb-rank-card .pa-spotlight-name { -webkit-line-clamp: 1; }
}
/* 1024×576：8 人清單不限高；最上方的領先者卡和第一列重複，讓出空間 */
@container party-stage (min-width: 900px) and (min-height: 480px) and (max-height: 580px) {
  .pb-rank-list { max-height: none; }
  .pb-rank-card:has(.pb-rank-dense) .pa-spotlight { display: none; }
  .pb-rank-dense { gap: 2px; }
  .pb-rank-dense .pb-rank-row { padding: 2px 8px; gap: 2px; line-height: 1.2; }
  .pb-rank-dense .pb-rank-name { font-size: 13px !important; display: block !important; white-space: nowrap; text-overflow: ellipsis; }
}
`

function hasNearLine(state: BingoPlayerState | undefined, boardSize: number): boolean {
  if (!state) return false
  const need = boardSize - 1
  for (let i = 0; i < boardSize; i++) {
    let rowMarked = 0
    let colMarked = 0
    for (let j = 0; j < boardSize; j++) {
      if (state.marked.has(i * boardSize + j)) rowMarked++
      if (state.marked.has(j * boardSize + i)) colMarked++
    }
    if (rowMarked === need || colMarked === need) return true
  }
  let diagA = 0
  let diagB = 0
  for (let i = 0; i < boardSize; i++) {
    if (state.marked.has(i * boardSize + i)) diagA++
    if (state.marked.has(i * boardSize + (boardSize - 1 - i))) diagB++
  }
  return diagA === need || diagB === need
}

function create(ctx: GameContext): MiniGame {
  const engine = new PartyBingoEngine(
    ctx.players,
    {
      boardSize: ctx.options?.boardSize ?? 5,
      targetLines: ctx.options?.targetLines ?? 3,
      callSeconds: ctx.options?.callSeconds ?? 8,
    },
    ctx.random,
  )

  const playerById = new Map<string, RosterPlayer>(ctx.players.map((p) => [p.id, p]))
  let backdrop: { canvas: HTMLCanvasElement; destroy: () => void } | null = null
  let styleEl: HTMLStyleElement | null = null
  let root: HTMLElement | null = null
  let lastSec = -1
  let lastBallSeq = -1
  let finished = false
  let sizeBadgeEl: HTMLElement | null = null
  let targetBadgeEl: HTMLElement | null = null
  let countBadgeEl: HTMLElement | null = null
  let timerBadgeEl: HTMLElement | null = null
  let bannerEl: HTMLElement | null = null
  let ballCoreEl: HTMLElement | null = null
  let ballLabelEl: HTMLElement | null = null
  let recentRowEl: HTMLElement | null = null
  let wishListEl: HTMLElement | null = null
  let poolRemainEl: HTMLElement | null = null
  let wallGridEl: HTMLElement | null = null
  let spotlightHostEl: HTMLElement | null = null
  let rankListEl: HTMLElement | null = null
  let actionsWrapEl: HTMLElement | null = null
  let btnCallNext: HTMLButtonElement | null = null
  let btnFinish: HTMLButtonElement | null = null
  let endedNoteEl: HTMLElement | null = null
  let lastRecentKey = ''
  let lastWishKey = ''
  let lastWallKey = ''
  let lastSpotKey = ''
  const rankNodes = new Map<string, HTMLElement>()
  const rankKeys = new Map<string, string>()

  function buildSkeleton() {
    if (!root) return
    root.innerHTML = `
      <div class="ps-root pb-stage-bg">
        <header class="ps-header pb-header">
          <div class="ps-header-group">
            <span class="ps-badge pb-title-badge">🎱 賓果連線</span>
            <span class="ps-badge" data-pb-size style="background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.18);color:#fff;"></span>
            <span class="ps-badge" data-pb-target style="background:rgba(16,185,129,.22);border:1px solid rgba(16,185,129,.45);color:#a7f3d0;"></span>
            <span class="ps-badge" data-pb-count style="background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.18);color:#fff;"></span>
          </div>
          <div class="ps-header-group">
            <div class="ps-badge" data-pb-timer style="background:rgba(15,23,42,.62);border:1px solid rgba(251,191,36,.42);color:#fde68a;"></div>
          </div>
        </header>
        <main class="ps-main">
          <div class="ps-center">
            <div class="pb-banner" data-pb-banner style="display:none;"></div>
            <div class="pb-grid">
              <div class="ps-card pb-ball-card">
                <div class="pb-ball-main">
                  <div class="pb-ball-wrap">
                    <div class="pb-ball-ring"></div>
                    <div class="pb-ball-core" data-pb-ball-core></div>
                  </div>
                  <div class="pb-ball-side">
                    <div data-pb-ball-label style="font-size:13px;font-weight:900;letter-spacing:1px;color:#fde68a;"></div>
                    <div class="pb-recent-row" data-pb-recent></div>
                    <div class="pb-wish-box">
                      <div style="font-size:11px;font-weight:800;color:#f0abfc;">全場許願熱號</div>
                      <div class="pb-wish-list" data-pb-wishes></div>
                    </div>
                  </div>
                </div>
              </div>
              <div class="ps-card pb-wall-card">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                  <span style="font-size:14px;font-weight:900;color:#bae6fd;">📋 已開號碼牆</span>
                  <span data-pb-pool style="font-size:12px;font-weight:700;color:rgba(255,255,255,.68);"></span>
                </div>
                <div class="pb-wall-wrap">
                  <div class="pb-wall pb-wall-${engine.boardSize}" data-pb-wall style="max-width:${engine.boardSize === 5 ? '360px' : '320px'};grid-template-columns:repeat(${engine.boardSize},minmax(0,1fr));"></div>
                </div>
              </div>
              <div class="ps-card pb-rank-card">
                <div style="display:flex;align-items:center;justify-content:flex-start;gap:10px;">
                  <span style="font-size:14px;font-weight:900;color:#a7f3d0;">🏆 即時排行</span>
                  <span style="font-size:11px;font-weight:800;color:#fde68a;">+10/格・+100/線</span>
                </div>
                <div data-pb-spot style="display:contents;"></div>
                <div class="pb-rank-list" data-pb-rank-list></div>
              </div>
            </div>
          </div>
        </main>
        <footer class="ps-footer">
          <div class="ps-actions" data-pb-actions>
            <button type="button" class="ps-btn pb-action-btn" data-act="call_next" data-testid="bingo-host-call" style="border:none;background:#10b981;color:#0f172a;box-shadow:0 4px 14px rgba(16,185,129,.32);">🎲 立即開號</button>
            <button type="button" class="ps-btn pb-action-btn" data-act="finish" style="border:1px solid rgba(255,255,255,.28);background:rgba(255,255,255,.1);color:#fff;">立即結算</button>
          </div>
          <div data-pb-ended style="display:none;text-align:center;font-size:12px;font-weight:700;color:#fde68a;">🎉 本局賓果已結算完成</div>
        </footer>
      </div>`
    sizeBadgeEl = root.querySelector('[data-pb-size]')
    targetBadgeEl = root.querySelector('[data-pb-target]')
    countBadgeEl = root.querySelector('[data-pb-count]')
    timerBadgeEl = root.querySelector('[data-pb-timer]')
    bannerEl = root.querySelector('[data-pb-banner]')
    ballCoreEl = root.querySelector('[data-pb-ball-core]')
    ballLabelEl = root.querySelector('[data-pb-ball-label]')
    recentRowEl = root.querySelector('[data-pb-recent]')
    wishListEl = root.querySelector('[data-pb-wishes]')
    poolRemainEl = root.querySelector('[data-pb-pool]')
    wallGridEl = root.querySelector('[data-pb-wall]')
    spotlightHostEl = root.querySelector('[data-pb-spot]')
    rankListEl = root.querySelector('[data-pb-rank-list]')
    actionsWrapEl = root.querySelector('[data-pb-actions]')
    btnCallNext = root.querySelector('[data-act="call_next"]')
    btnFinish = root.querySelector('[data-act="finish"]')
    endedNoteEl = root.querySelector('[data-pb-ended]')
  }

  function syncPlayers() {
    for (const p of ctx.players) {
      const view = engine.playerView(p.id)
      if (view) {
        ctx.sendToPlayers({ partyBingoView: view }, [p.id])
      }
    }
  }

  function resolveAvatarPlayer(row: BingoLeaderboardRow) {
    const roster = playerById.get(row.id)
    if (roster) return roster
    return { id: row.id, name: row.name, hex: row.hex, emoji: row.emoji }
  }

  function pickSpotlight(board: BingoLeaderboardRow[]) {
    if (board.length === 0) return null
    const winnerRow = board.find((r) => r.isWinner)
    if (winnerRow) return { row: winnerRow, label: engine.bingo ? 'BINGO 冠軍' : engine.winnerIds.length > 1 ? '並列冠軍' : '本局冠軍', accent: '#fbbf24' }
    const reachedRow = board.find((r) => r.lines >= engine.targetLines)
    if (reachedRow) return { row: reachedRow, label: '達線賓果', accent: '#fbbf24' }
    const nearRow = board.find(
      (r) =>
        (r.lines >= Math.max(1, engine.targetLines - 1)) ||
        hasNearLine(engine.getPlayer(r.id), engine.boardSize),
    )
    if (nearRow) return { row: nearRow, label: '達線聽牌', accent: '#34d399' }
    if (board.length === 1) return { row: board[0], label: '本局主角', accent: '#38bdf8' }
    return { row: board[0], label: '目前領先', accent: '#38bdf8' }
  }

  function render() {
    if (!root) return
    const latest = engine.latestNumber
    const isFinished = engine.phase === 'finished'
    const winner = engine.winnerIds.length ? engine.getPlayer(engine.winnerIds[0]) : null
    const recent = engine.calledNumbers.slice(-5, -1).reverse()
    const wishes = engine.wishLeaderboard().slice(0, 6)
    const wishMap = new Map(engine.wishLeaderboard().map((w) => [w.number, w.count]))
    const board = engine.leaderboard()
    const shouldPop = lastBallSeq !== engine.lastCalledAtSeq && latest !== null
    lastBallSeq = engine.lastCalledAtSeq

    const countText = engine.poolRemaining > 0
      ? `下次開號 ${Math.max(0, Math.ceil(engine.nextCallIn))}s`
      : `補劃倒數 ${Math.max(0, Math.ceil(engine.graceRemaining))}s`

    if (sizeBadgeEl) sizeBadgeEl.textContent = `${engine.boardSize}×${engine.boardSize}`
    if (targetBadgeEl) targetBadgeEl.textContent = `目標 ${engine.targetLines} 線`
    if (countBadgeEl) countBadgeEl.textContent = `${engine.calledNumbers.length}/${engine.maxNumber} 球`
    if (timerBadgeEl) timerBadgeEl.textContent = isFinished ? '已結算' : countText
    if (poolRemainEl) poolRemainEl.textContent = `剩餘 ${engine.poolRemaining} 顆`
    if (ballLabelEl) ballLabelEl.textContent = latest !== null ? '最新開出號碼' : '開球倒數準備'

    if (bannerEl) {
      bannerEl.style.display = isFinished ? '' : 'none'
      if (isFinished) {
        bannerEl.textContent = winner
          ? `🎉 BINGO 結算！${engine.winnerIds.length > 1 ? '並列冠軍' : '冠軍'}：${engine.winnerNames() ?? ''}（${engine.winnerIds.length > 1 ? '' : `${winner.lines} 條連線・`}${winner.score} 分）`
          : '時間到！全場都沒有得分'
      }
    }

    // 球芯僅在開出新球時寫入 pb-pop，倒數更新絕不觸碰 animation
    if (ballCoreEl) {
      ballCoreEl.className = `pb-ball-core${latest === null ? ' pb-ball-prep' : ''}`
      ballCoreEl.textContent = latest !== null ? `${latest}` : `${Math.max(0, Math.ceil(engine.nextCallIn))}`
      if (shouldPop) {
        // 同名動畫要先關掉並重排才會重播，否則只有第一球會彈
        ballCoreEl.style.animation = 'none'
        void ballCoreEl.offsetWidth
        ballCoreEl.style.cssText = 'font-size:56px;color:#0f172a;background:radial-gradient(circle at 32% 28%,#ffffff 0%,#fef08a 18%,#f59e0b 58%,#c2410c 100%);box-shadow:0 12px 28px rgba(0,0,0,.5),0 0 28px rgba(251,191,36,.6);animation:pb-pop .45s cubic-bezier(.18,.8,.3,1.35);'
      } else if (latest === null) {
        ballCoreEl.style.cssText = 'font-size:38px;color:#e2e8f0;background:radial-gradient(circle at 32% 28%,rgba(148,163,184,.5) 0%,rgba(51,65,85,.7) 65%,rgba(15,23,42,.9) 100%);box-shadow:0 12px 28px rgba(0,0,0,.5),0 0 24px rgba(56,189,248,.25);'
      }
    }

    const recentKey = recent.join(',')
    if (recentRowEl && recentKey !== lastRecentKey) {
      lastRecentKey = recentKey
      recentRowEl.innerHTML = recent.length > 0
        ? recent.map((n) => `<div class="pb-recent-chip">${n}</div>`).join('')
        : '<span style="font-size:11px;opacity:.55;font-weight:700;">開球歷史將顯示於此</span>'
    }

    const wishKey = wishes.map((w) => `${w.number}:${w.count}`).join(',')
    if (wishListEl && wishKey !== lastWishKey) {
      lastWishKey = wishKey
      wishListEl.innerHTML = wishes.length > 0
        ? wishes.map((w) => `<span class="ps-badge" style="padding:2px 8px;font-size:11px;background:rgba(232,121,249,.22);border:1px solid rgba(232,121,249,.55);color:#fae8ff;">📣 ${w.number}<small style="color:#fde68a;">×${w.count}</small></span>`).join('')
        : '<span style="font-size:11px;font-weight:700;color:rgba(255,255,255,.55);">點未開格可許願喊號</span>'
    }

    const wallKey = `${latest ?? ''}|${engine.calledNumbers.length}|${wishKey}`
    if (wallGridEl && wallKey !== lastWallKey) {
      lastWallKey = wallKey
      wallGridEl.innerHTML = Array.from({ length: engine.maxNumber }, (_, i) => {
        const num = i + 1
        const called = engine.calledSet.has(num)
        const isLatest = latest === num
        const wishCount = wishMap.get(num) ?? 0
        const bg = isLatest
          ? 'background:radial-gradient(circle at 30% 28%,#fef08a 0%,#f59e0b 55%,#ea580c 100%);color:#0f172a;border:2px solid #fff;box-shadow:0 0 18px rgba(251,191,36,.85);transform:scale(1.06);'
          : called
            ? 'background:radial-gradient(circle at 30% 30%,rgba(52,211,153,.95) 0%,rgba(13,148,136,.88) 72%,rgba(15,118,110,.95) 100%);color:#fff;border:1.5px solid rgba(167,243,208,.75);box-shadow:0 4px 10px rgba(16,185,129,.3);'
            : wishCount > 0
              ? 'background:rgba(192,132,252,.22);color:#f5d0fe;border:1.5px dashed rgba(232,121,249,.8);'
              : 'background:rgba(255,255,255,.08);color:rgba(255,255,255,.45);border:1px solid rgba(255,255,255,.14);'
        const badge = !called && wishCount > 0
          ? `<span style="position:absolute;top:-5px;right:-5px;min-width:16px;height:16px;padding:0 4px;border-radius:999px;background:#e879f9;color:#0f172a;font-size:10px;font-weight:900;display:grid;place-items:center;">${wishCount}</span>`
          : ''
        return `<div class="pb-wall-cell" style="font-size:${engine.boardSize === 5 ? 'clamp(13px,1.7vw,20px)' : 'clamp(15px,2vw,24px)'};${bg}">${num}${badge}</div>`
      }).join('')
    }

    const spotlight = pickSpotlight(board)
    const spotKey = spotlight ? `${spotlight.row.id}|${spotlight.label}|${spotlight.row.lines}|${spotlight.row.markedCount}|${spotlight.row.score}` : 'none'
    if (spotlightHostEl && spotKey !== lastSpotKey) {
      lastSpotKey = spotKey
      spotlightHostEl.innerHTML = spotlight
        ? renderSpotlightCardHtml(resolveAvatarPlayer(spotlight.row), {
            label: spotlight.label,
            subtitle: `${spotlight.row.lines}/${engine.targetLines} 線・已劃 ${spotlight.row.markedCount} 格`,
            badge: `${spotlight.row.score} 分`,
            view: 'full',
            layout: ctx.players.length >= 6 ? 'row' : 'hero',
            size: 'sm',
            accentColor: spotlight.accent,
            glow: true,
          })
        : ''
    }

    // 排行榜複用節點並保留 scrollTop
    if (rankListEl) {
      const list = rankListEl
      const dense = ctx.players.length >= 7
      list.classList.toggle('pb-rank-dense', dense)
      const savedScroll = list.scrollTop
      const activeIds = new Set<string>()
      board.forEach((row, idx) => {
        activeIds.add(row.id)
        const rKey = `${row.rank}|${row.score}|${row.lines}|${row.markedCount}|${row.wishNumber}|${row.isWinner}|${row.online}`
        let el = rankNodes.get(row.id)
        if (!el || rankKeys.get(row.id) !== rKey) {
          const pct = Math.min(100, Math.round((row.lines / engine.targetLines) * 100))
          const cellPct = Math.min(100, Math.round((row.markedCount / engine.maxNumber) * 100))
          const isLeader = row.isWinner || row.rank === 1
          const medal = row.isWinner ? '👑' : row.rank === 1 ? '🥇' : row.rank === 2 ? '🥈' : row.rank === 3 ? '🥉' : `#${row.rank}`
          const glow = row.isWinner
            ? 'border:2px solid #fbbf24;box-shadow:0 0 18px rgba(251,191,36,.35);background:rgba(251,191,36,.16);'
            : isLeader
              ? 'border:1.5px solid rgba(52,211,153,.55);background:rgba(15,23,42,.56);'
              : 'border:1px solid rgba(255,255,255,.16);background:rgba(15,23,42,.48);'
          const avatarHtml = renderAvatarHtml(resolveAvatarPlayer(row), { size: dense ? 26 : 34, view: 'head', ringColor: row.isWinner ? '#fbbf24' : row.hex, glow: isLeader })
          const tmp = document.createElement('div')
          tmp.innerHTML = `<div class="pb-rank-row" style="opacity:${row.online ? '1' : '0.55'};${glow}"><div style="display:flex;align-items:center;gap:8px;min-width:0;"><span style="min-width:22px;text-align:center;font-size:14px;font-weight:900;flex-shrink:0;">${medal}</span>${avatarHtml}<div style="min-width:0;flex:1;"><div class="pb-rank-name" style="font-size:14px;font-weight:900;line-height:1.2;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word;">${escapePartyHtml(row.name)}${row.online ? '' : '（離線）'}</div><div style="font-size:11px;font-weight:700;color:rgba(255,255,255,.7);">已劃 ${row.markedCount}/${engine.maxNumber}${row.wishNumber !== null ? `・喊 ${row.wishNumber}` : ''}</div></div><div style="text-align:right;flex-shrink:0;"><div style="font-size:14px;font-weight:900;color:#6ee7b7;">${row.lines}/${engine.targetLines} 線</div><div style="font-size:11px;font-weight:800;color:#fde68a;">${row.score} 分</div></div></div><div style="position:relative;height:7px;border-radius:999px;background:rgba(255,255,255,.12);overflow:hidden;"><div style="position:absolute;inset:0 auto 0 0;width:${cellPct}%;background:rgba(56,189,248,.35);border-radius:999px;"></div><div style="position:relative;height:100%;width:${pct}%;background:linear-gradient(90deg,#10b981,#fbbf24);border-radius:999px;"></div></div></div>`.trim()
          const fresh = tmp.firstElementChild as HTMLElement
          if (!el) {
            el = fresh
            rankNodes.set(row.id, el)
            list.appendChild(el)
          } else {
            el.setAttribute('style', fresh.getAttribute('style') ?? '')
            el.innerHTML = fresh.innerHTML
          }
          rankKeys.set(row.id, rKey)
        }
        el.style.order = String(idx)
      })
      for (const [id, el] of rankNodes) {
        if (!activeIds.has(id)) {
          el.remove()
          rankNodes.delete(id)
          rankKeys.delete(id)
        }
      }
      list.scrollTop = savedScroll
    }

    if (actionsWrapEl) actionsWrapEl.style.display = isFinished ? 'none' : ''
    if (endedNoteEl) endedNoteEl.style.display = isFinished ? '' : 'none'
    if (btnCallNext) btnCallNext.style.display = !isFinished && engine.poolRemaining > 0 ? '' : 'none'
    if (btnFinish) btnFinish.style.display = isFinished ? 'none' : ''
  }

  function finishNow() {
    if (finished) return
    finished = true
    engine.forceFinish()
    syncPlayers()
    render()
    ctx.audio.stopBgm?.()
    ctx.audio.finish()
    ctx.end()
  }

  function callNextBall() {
    if (finished) return
    const num = engine.callNextNumber()
    if (num === null) return
    ctx.audio.whoosh()
    syncPlayers()
    render()
  }

  function handleAction(act: string) {
    if (finished) return
    if (act === 'call_next') callNextBall()
    else if (act === 'finish') finishNow()
  }

  return {
    initialize() {
      ensurePartyStageStyles()
      backdrop = mountPartyBackdrop(ctx, {
        bgA: [0.06, 0.09, 0.24],
        bgB: [0.22, 0.07, 0.34],
        accent: [0.98, 0.72, 0.22],
      })
      backdrop.canvas.style.zIndex = '0'
      styleEl = document.createElement('style')
      styleEl.textContent = PARTY_BINGO_CSS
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
      if (input.inputType === 'shuffle') {
        const ok = engine.shuffleCard(input.playerId)
        if (ok) ctx.audio.tick()
        syncPlayers()
        render()
        return
      }
      if (input.inputType === 'mark') {
        const idx = Number(input.inputData?.index)
        const res = engine.tapCell(input.playerId, idx)
        if (res.won) {
          ctx.audio.victory()
          finishNow()
          return
        }
        if (res.ok && res.newLines > 0) ctx.audio.success()
        else if (res.ok) ctx.audio.score()
        else if (res.reason === 'uncalled') ctx.audio.fail()
        syncPlayers()
        render()
        return
      }
      if (input.inputType === 'wish') {
        const num = Number(input.inputData?.number)
        if (engine.setWishNumber(input.playerId, num)) {
          ctx.audio.tick()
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
      const tickRes = engine.tick(dt)
      if (tickRes.finishedNow) {
        finishNow()
        return
      }
      if (tickRes.calledNumber !== null) {
        ctx.audio.whoosh()
        lastSec = Math.ceil(engine.poolRemaining > 0 ? engine.nextCallIn : engine.graceRemaining)
        syncPlayers()
        render()
        return
      }
      const sec = Math.ceil(engine.poolRemaining > 0 ? engine.nextCallIn : engine.graceRemaining)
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
      rankNodes.clear()
      rankKeys.clear()
      root?.remove()
      root = null
      sizeBadgeEl = null
      targetBadgeEl = null
      countBadgeEl = null
      timerBadgeEl = null
      bannerEl = null
      ballCoreEl = null
      ballLabelEl = null
      recentRowEl = null
      wishListEl = null
      poolRemainEl = null
      wallGridEl = null
      spotlightHostEl = null
      rankListEl = null
      actionsWrapEl = null
      btnCallNext = null
      btnFinish = null
      endedNoteEl = null
      styleEl?.remove()
      styleEl = null
      backdrop?.destroy()
      backdrop = null
    },
  }
}

export default defineGame({
  gameId: '308-party-bingo',
  instructions: [
    '每人獲得一張隨機洗牌的 4×4 或 5×5 賓果卡，第 1 球開出前可點「重洗卡片」',
    '系統定時自動開號（房主也可點「立即開號」）；在手機點擊已開號碼亮框格劃記',
    '劃中 +10 分、每完成一條線 +100 分，搶先達成目標連線數額外 +200 分並結算！',
  ],
  thumbnail: '🎱',
  controller: { type: 'touchpad', partyBingoPad: true },
  scoring: { unit: '分' },
  create,
})
