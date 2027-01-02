import { tiedRanks } from '@/sdk/ranks'
import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import { ensurePartyStageStyles } from '@/sdk/party-stage'
import { escapePartyHtml, renderAvatarHtml, renderSpotlightCardHtml } from '@/sdk/party-avatar'
import { CANVAS_SIZE, DrawGuessEngine, wrapPromptSvg, type InkStroke } from './logic'

const STYLE_ID = 'wpg-305-draw-guess-css'

function ensureGameStyles(): void {
  if (typeof document === 'undefined' || !document.head) return
  if (document.getElementById(STYLE_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = `
.dg-stage {
  background: linear-gradient(135deg, rgba(15, 23, 42, 0.42) 0%, rgba(12, 32, 74, 0.36) 100%);
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.45);
}
.dg-header { padding-right: var(--ps-safe-top); }
.dg-title-badge { background: #38bdf8; color: #0f172a; font-size: 15px; padding: 5px 14px; text-shadow: none; }
.dg-round-badge { background: rgba(255, 255, 255, 0.14); color: #fff; font-size: 13px; padding: 5px 12px; }
.dg-desc-badge { background: rgba(251, 191, 36, 0.2); color: #fde68a; font-size: 13px; padding: 3px 10px 3px 5px; }
.dg-timer {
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
.dg-timer-urgent { background: #e11d48; }
.dg-btn {
  cursor: pointer;
  border: none;
  border-radius: 12px;
  padding: 7px 12px;
  font-size: 13px;
  font-weight: 900;
}
.dg-btn-purple { background: #8b5cf6; color: #fff; }
.dg-btn-amber { background: #f59e0b; color: #0f172a; }
.dg-btn-green { background: #10b981; color: #0f172a; }
.dg-btn-ghost {
  border: 1px solid rgba(255, 255, 255, 0.25);
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
}
.dg-center {
  width: 100%;
  max-width: 1360px;
  gap: 10px;
}
.dg-reveal-banner {
  width: 100%;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 16px;
  padding: 10px 18px;
  border-radius: 18px;
  background: rgba(251, 191, 36, 0.16);
  border: 2px solid rgba(251, 191, 36, 0.6);
}
.dg-reveal-svg {
  width: 82px;
  height: 82px;
  background: #fff;
  border-radius: 14px;
  padding: 6px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
}
.dg-reveal-svg svg {
  width: 100%;
  height: 100%;
  display: block;
}
.dg-split {
  grid-template-columns: minmax(0, 1fr) minmax(220px, 268px);
  align-items: start;
}
.dg-board-grid {
  display: grid;
  gap: 10px;
  min-width: 0;
}
.dg-tile {
  display: flex;
  flex-direction: column;
  gap: 6px;
  background: rgba(255, 255, 255, 0.08);
  border: 2px solid rgba(255, 255, 255, 0.16);
  border-radius: 16px;
  padding: 8px;
  min-width: 0;
}
.dg-tile-solved {
  border-color: #34d399;
  background: rgba(16, 185, 129, 0.14);
}
.dg-tile-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
}
.dg-tile-player {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  flex: 1 1 auto;
}
.dg-tile-name {
  font-weight: 900;
  font-size: 13px;
  line-height: 1.2;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: normal;
  word-break: break-word;
}
.dg-award-btn {
  cursor: pointer;
  border: none;
  border-radius: 9px;
  min-width: 48px;
  min-height: 28px;
  padding: 4px 10px;
  font-size: 12px;
  font-weight: 900;
  background: #10b981;
  color: #0f172a;
  flex-shrink: 0;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.dg-canvas-wrap {
  display: grid;
  place-items: center;
  overflow: hidden;
  background: #fff;
  border-radius: 10px;
  padding: 2px;
}
.dg-canvas {
  width: 100%;
  height: auto;
  max-width: 300px;
  max-height: 240px;
  aspect-ratio: 1 / 1;
  object-fit: contain;
  display: block;
  border-radius: 8px;
  background: #fff;
}
.dg-side {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.dg-panel-title {
  font-size: 13px;
  font-weight: 900;
  margin-bottom: 6px;
}
.dg-feed {
  max-height: none;
  overflow: visible;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.dg-feed > [data-dg-guess-id] {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dg-feed > [data-dg-guess-id]:nth-child(n+6) {
  display: none;
}
.dg-rank-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.dg-rank-row {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 4px 8px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.08);
  min-width: 0;
}
.dg-footer-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px 14px;
  font-size: 13px;
  font-weight: 800;
  color: rgba(248, 250, 252, 0.85);
}
@container party-stage (max-height: 1000px) and (min-width: 561px) {
  .dg-side { gap: 6px; }
  .dg-side .ps-card { padding: 6px 9px; }
  .dg-side .pa-spotlight-hero {
    flex-direction: row;
    text-align: left;
    justify-content: flex-start;
    padding: 6px 10px;
    gap: 8px;
  }
  .dg-side .pa-spotlight-hero .pa-spotlight-portrait {
    width: 52px;
    max-width: 52px;
    height: 52px;
  }
  .dg-side .pa-spotlight-hero .pa-spotlight-meta {
    align-items: flex-start;
    flex: 1 1 auto;
    width: auto;
  }
  .dg-panel-title { font-size: 12px; margin-bottom: 4px; }
  .dg-feed { gap: 3px; }
  .dg-feed > [data-dg-guess-id]:nth-child(n+4) { display: none; }
  .dg-rank-list { gap: 2px; }
  .dg-rank-row { padding: 2px 6px; }
  .dg-rank-row .pa-avatar { width: 22px !important; height: 22px !important; }
}
@container party-stage (max-height: 580px) {
  .dg-canvas { max-height: 156px; }
  .dg-reveal-svg { width: 66px; height: 66px; }
  .dg-feed > [data-dg-guess-id]:nth-child(n+3) { display: none; }
  .dg-side { gap: 6px; }
  .dg-side .ps-card { padding: 6px 8px; }
  .dg-side .pa-spotlight-hero { padding: 6px 8px; gap: 4px; }
  .dg-side .pa-spotlight-hero .pa-spotlight-portrait { height: 52px; max-width: 52px; }
  .dg-panel-title { margin-bottom: 4px; font-size: 12px; }
  .dg-rank-list { gap: 2px; }
  .dg-rank-row { padding: 2px 6px; }
}
@container party-stage (max-width: 560px) {
  .dg-header { padding-right: 52px; }
  .dg-title-badge, .dg-round-badge, .dg-desc-badge { font-size: 12px; padding: 3px 8px; }
  .dg-timer { font-size: 15px; min-width: 48px; padding: 3px 8px; }
  .dg-btn { font-size: 12px; padding: 6px 9px; }
  .dg-split { grid-template-columns: minmax(0, 1fr); }
  .dg-board-grid { grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)) !important; }
  .dg-canvas { max-height: 180px; }
}
@container party-stage (min-width: 1180px) and (min-height: 680px) {
  .dg-stage .ps-header { padding-top: 12px; padding-bottom: 12px; padding-left: 20px; }
  .dg-title-badge { font-size: clamp(18px, 1.35cqw, 22px); padding: 7px 18px; }
  .dg-round-badge, .dg-desc-badge { font-size: clamp(15px, 1.15cqw, 19px); }
  .dg-timer { font-size: clamp(24px, 1.7cqw, 30px); min-width: 78px; padding: 6px 15px; }
  .dg-btn { font-size: clamp(15px, 1.15cqw, 19px); padding: 8px 16px; }
  .dg-center { max-width: min(96%, 1640px); gap: 14px; }
  .dg-split { grid-template-columns: minmax(0, 1fr) minmax(280px, 340px); gap: 16px; }
  .dg-tile-name { font-size: clamp(15px, 1.1cqw, 18px); }
  .dg-award-btn { font-size: 14px; padding: 5px 12px; }
  .dg-panel-title { font-size: 16px; }
  .dg-side .pa-spotlight-hero .pa-spotlight-portrait { height: 108px; max-width: 120px; }
  .dg-rank-list { gap: 4px; }
  .dg-rank-row { padding: 3px 8px; }
  .dg-footer-bar { font-size: clamp(15px, 1.15cqw, 19px); }
}
/* 1280×720、1366×768 也符合上面的大螢幕規則，緊湊尺寸要放在它後面才會生效 */
@container party-stage (min-width: 1180px) and (min-height: 680px) and (max-height: 1000px) {
  .dg-center { gap: 10px; }
  .dg-canvas { max-height: 180px; }
  .dg-panel-title { font-size: 13px; margin-bottom: 3px; }
  .dg-side .pa-spotlight-hero .pa-spotlight-portrait { height: 52px; max-width: 52px; }
  .dg-side .pa-spotlight-name { -webkit-line-clamp: 1; }
  .dg-rank-list { gap: 2px; }
  .dg-rank-row { padding: 2px 6px; }
  .dg-reveal-banner { padding: 5px 16px; }
  .dg-reveal-svg { width: 58px; height: 58px; padding: 4px; }
  .dg-reveal-name { font-size: 24px !important; line-height: 1.1 !important; }
  .dg-reveal-line { font-size: 12px !important; line-height: 1.25; }
  .dg-revealing .dg-feed > [data-dg-guess-id]:nth-child(n+3) { display: none; }
}
`
  document.head.appendChild(style)
}

function paintCanvas(canvas: HTMLCanvasElement, strokes: InkStroke[]) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const scale = canvas.width / CANVAS_SIZE
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const s of strokes) {
    if (s.pts.length === 0) continue
    ctx.strokeStyle = s.c
    ctx.fillStyle = s.c
    ctx.lineWidth = Math.max(1, s.w * scale)
    if (s.pts.length === 2) {
      ctx.beginPath()
      ctx.arc(s.pts[0] * scale, s.pts[1] * scale, Math.max(1, (s.w * scale) / 2), 0, Math.PI * 2)
      ctx.fill()
      continue
    }
    ctx.beginPath()
    ctx.moveTo(s.pts[0] * scale, s.pts[1] * scale)
    for (let i = 2; i < s.pts.length; i += 2) {
      ctx.lineTo(s.pts[i] * scale, s.pts[i + 1] * scale)
    }
    ctx.stroke()
  }
}

function create(ctx: GameContext): MiniGame {
  const engine = new DrawGuessEngine(
    ctx.players,
    {
      teamMode: ctx.options?.teamMode ?? 0,
      rounds: ctx.options?.rounds ?? 4,
      turnSeconds: ctx.options?.turnSeconds ?? 90,
    },
    ctx.random,
  )

  let root: HTMLElement | null = null
  let backdrop: ReturnType<typeof mountPartyBackdrop> | null = null
  let lastSec = -1
  let finished = false
  let boardCanvases = new Map<string, HTMLCanvasElement>()
  let roundBadgeEl: HTMLElement | null = null
  let descBadgeEl: HTMLElement | null = null
  let timerEl: HTMLElement | null = null
  let btnSkip: HTMLButtonElement | null = null
  let btnReveal: HTMLButtonElement | null = null
  let btnNext: HTMLButtonElement | null = null
  let btnFinish: HTMLButtonElement | null = null
  let revealBannerEl: HTMLElement | null = null
  let boardGridEl: HTMLElement | null = null
  let describerSpotEl: HTMLElement | null = null
  let feedEl: HTMLElement | null = null
  let feedEmptyEl: HTMLElement | null = null
  let rankListEl: HTMLElement | null = null
  let footerBarEl: HTMLElement | null = null
  let lastDescBadgeKey = ''
  let lastSpotKey = ''
  let lastBoardKey = ''
  let lastInkKey = ''
  let lastFeedTurn = -1
  let lastRankKey = ''
  const boardTiles = new Map<string, { tile: HTMLElement; nameEl: HTMLElement; awardBtn: HTMLButtonElement | null; solved: boolean; isReveal: boolean }>()
  const feedNodes = new Map<number, HTMLElement>()

  function buildSkeleton() {
    if (!root) return
    root.innerHTML = `
      <header class="ps-header dg-header">
        <div class="ps-header-group">
          <span class="ps-badge dg-title-badge">🎨 你畫我猜</span>
          <span class="ps-badge dg-round-badge" data-dg-round></span>
          <span class="ps-badge dg-desc-badge" data-dg-desc></span>
        </div>
        <div class="ps-header-group">
          <div class="dg-timer" data-dg-timer></div>
          <div class="ps-actions" style="width:auto;">
            <button type="button" data-act="skip" class="ps-btn dg-btn dg-btn-purple" style="display:none;">換一題</button>
            <button type="button" data-act="reveal" class="ps-btn dg-btn dg-btn-amber" style="display:none;">提早揭曉</button>
            <button type="button" data-act="next" class="ps-btn dg-btn dg-btn-green" style="display:none;"></button>
            <button type="button" data-act="finish" class="ps-btn dg-btn dg-btn-ghost" style="display:none;">結束</button>
          </div>
        </div>
      </header>
      <main class="ps-main">
        <div class="ps-center dg-center">
          <div class="dg-reveal-banner" data-dg-reveal-banner style="display:none;"></div>
          <div class="ps-split-stage dg-split">
            <div class="dg-board-grid" data-dg-board-grid></div>
            <div class="dg-side">
              <div data-dg-describer-spot style="display:contents;"></div>
              <div class="ps-card">
                <div class="dg-panel-title" style="color:#bae6fd;">💬 即時猜題動態</div>
                <div class="dg-feed" data-dg-feed>
                  <div data-dg-feed-empty style="opacity:.6;text-align:center;padding:8px;font-size:12px;">等待大家猜題…</div>
                </div>
              </div>
              <div class="ps-card">
                <div class="dg-panel-title" style="color:#fde68a;">🏆 即時排行榜</div>
                <div class="dg-rank-list" data-dg-rank-list></div>
              </div>
            </div>
          </div>
        </div>
      </main>
      <footer class="ps-footer">
        <div class="dg-footer-bar" data-dg-footer></div>
      </footer>`
    roundBadgeEl = root.querySelector('[data-dg-round]')
    descBadgeEl = root.querySelector('[data-dg-desc]')
    timerEl = root.querySelector('[data-dg-timer]')
    btnSkip = root.querySelector('[data-act="skip"]')
    btnReveal = root.querySelector('[data-act="reveal"]')
    btnNext = root.querySelector('[data-act="next"]')
    btnFinish = root.querySelector('[data-act="finish"]')
    revealBannerEl = root.querySelector('[data-dg-reveal-banner]')
    boardGridEl = root.querySelector('[data-dg-board-grid]')
    describerSpotEl = root.querySelector('[data-dg-describer-spot]')
    feedEl = root.querySelector('[data-dg-feed]')
    feedEmptyEl = root.querySelector('[data-dg-feed-empty]')
    rankListEl = root.querySelector('[data-dg-rank-list]')
    footerBarEl = root.querySelector('[data-dg-footer]')
  }

  function syncPlayers() {
    for (const p of ctx.players) {
      ctx.sendToPlayers({ drawGuessView: engine.playerView(p.id) }, [p.id])
    }
  }

  function redrawSingleCanvas(playerId: string) {
    const canvas = boardCanvases.get(playerId)
    if (!canvas) return
    paintCanvas(canvas, engine.strokesOf(playerId))
  }

  function render() {
    if (!root) return
    const describer = ctx.player(engine.describerId)
    const describerInfo = describer ?? { id: engine.describerId, name: '描述者', hex: '#38bdf8', emoji: '📣' }
    const drawers = ctx.players.filter((p) => p.id !== engine.describerId)
    const isReveal = engine.phase !== 'drawing'
    const sorted = [...ctx.players].sort((a, b) => engine.scoreOf(b.id) - engine.scoreOf(a.id))
    const ranks = tiedRanks(sorted.map((p) => engine.scoreOf(p.id)))
    const cols = drawers.length <= 2 ? drawers.length || 1 : drawers.length <= 4 ? 2 : drawers.length <= 6 ? 3 : 4 // 最多兩列，畫布才不會超出畫面

    if (roundBadgeEl) roundBadgeEl.textContent = `第 ${engine.turnNumber}/${engine.opts.rounds} 回合・${engine.opts.teamMode ? '分組賽' : '個人賽'}`
    const descBadgeKey = `${describerInfo.id}|${describerInfo.name}`
    if (descBadgeEl && descBadgeKey !== lastDescBadgeKey) {
      lastDescBadgeKey = descBadgeKey
      descBadgeEl.innerHTML = `${renderAvatarHtml(describerInfo, { size: 22, view: 'head', ringColor: '#fbbf24' })} 描述者：${escapePartyHtml(describerInfo.name)}`
    }
    if (timerEl) {
      timerEl.className = `dg-timer${!isReveal && engine.remainingSec <= 10 ? ' dg-timer-urgent' : ''}`
      timerEl.textContent = isReveal ? '揭曉' : `${Math.ceil(engine.remainingSec)}s`
    }
    if (btnSkip) btnSkip.style.display = !isReveal && engine.correctIds.length === 0 ? '' : 'none'
    if (btnReveal) btnReveal.style.display = !isReveal ? '' : 'none'
    if (btnNext) {
      btnNext.style.display = isReveal ? '' : 'none'
      btnNext.textContent = engine.turnNumber >= engine.opts.rounds ? '看最終成績' : '下一回合 →'
    }
    if (btnFinish) btnFinish.style.display = finished ? 'none' : ''

    root.querySelector('.dg-split')?.classList.toggle('dg-revealing', isReveal)
    if (revealBannerEl) {
      revealBannerEl.style.display = isReveal ? 'flex' : 'none'
      if (isReveal) {
        revealBannerEl.innerHTML = `
          <div class="dg-reveal-svg">${wrapPromptSvg(engine.currentPrompt.svg)}</div>
          <div>
            <div class="dg-reveal-line" style="font-size:13px;font-weight:800;color:#fde68a;">本回合正確答案</div>
            <div class="dg-reveal-name" style="font-size:clamp(26px,3.6vw,40px);font-weight:900;line-height:1.15;">${escapePartyHtml(engine.currentPrompt.name)}</div>
            <div class="dg-reveal-line" style="font-size:13px;opacity:.88;">共 ${engine.correctIds.length} 人答對・${Math.ceil(engine.revealTimer)} 秒後自動切換</div>
          </div>`
      }
    }

    const spotKey = `${describerInfo.id}|${isReveal}`
    if (describerSpotEl && spotKey !== lastSpotKey) {
      lastSpotKey = spotKey
      describerSpotEl.innerHTML = renderSpotlightCardHtml(describerInfo, {
        label: isReveal ? '本回出題' : '正在作畫',
        subtitle: isReveal ? '看大家畫得像不像' : '口頭描述題目線索',
        view: 'full',
        layout: 'hero',
        size: 'sm',
        accentColor: '#38bdf8',
        glow: true,
      })
    }

    // 畫布與判對鈕在同回合內常駐不重建
    if (boardGridEl) {
      boardGridEl.style.gridTemplateColumns = `repeat(${cols},minmax(0,1fr))`
      const boardKey = `${engine.turnNumber}|${engine.describerId}|${drawers.map((d) => d.id).join(',')}`
      const inkKey = `${engine.turnNumber}|${engine.skips}`
      if (boardKey !== lastBoardKey) {
        lastBoardKey = boardKey
        boardCanvases = new Map()
        boardTiles.clear()
        boardGridEl.innerHTML = drawers.length === 0
          ? '<div class="ps-card" style="text-align:center;opacity:.75;">等待其他玩家加入畫布…</div>'
          : ''
        for (const p of drawers) {
          const solved = engine.correctIds.includes(p.id)
          const g = engine.groupOf(p.id)
          const tile = document.createElement('div')
          tile.className = `dg-tile${solved ? ' dg-tile-solved' : ''}`
          tile.innerHTML = `
            <div class="dg-tile-head">
              <div class="dg-tile-player">
                ${renderAvatarHtml(p, { size: 28, view: 'head', ringColor: solved ? '#34d399' : p.hex, glow: solved })}
                <span class="dg-tile-name">${solved ? '✅ ' : ''}${escapePartyHtml(p.name)}${g ? `・${g}` : ''}</span>
              </div>
              <button type="button" data-award="${escapePartyHtml(p.id)}" class="dg-award-btn" style="${!isReveal && !solved ? '' : 'display:none;'}">判對</button>
            </div>
            <div class="dg-canvas-wrap">
              <canvas data-canvas-id="${escapePartyHtml(p.id)}" width="360" height="360" class="dg-canvas"></canvas>
            </div>`
          const canvas = tile.querySelector('canvas') as HTMLCanvasElement
          const nameEl = tile.querySelector('.dg-tile-name') as HTMLElement
          const awardBtn = tile.querySelector('[data-award]') as HTMLButtonElement | null
          boardCanvases.set(p.id, canvas)
          boardTiles.set(p.id, { tile, nameEl, awardBtn, solved, isReveal })
          boardGridEl.appendChild(tile)
          paintCanvas(canvas, engine.strokesOf(p.id))
        }
      } else {
        for (const p of drawers) {
          const entry = boardTiles.get(p.id)
          if (!entry) continue
          const solved = engine.correctIds.includes(p.id)
          // 換一題會清掉所有筆跡；畫布節點沿用，但要把上一題的畫擦掉
          if (inkKey !== lastInkKey) redrawSingleCanvas(p.id)
          if (entry.solved !== solved || entry.isReveal !== isReveal) {
            entry.solved = solved
            entry.isReveal = isReveal
            entry.tile.className = `dg-tile${solved ? ' dg-tile-solved' : ''}`
            const g = engine.groupOf(p.id)
            entry.nameEl.textContent = `${solved ? '✅ ' : ''}${p.name}${g ? `・${g}` : ''}`
            if (entry.awardBtn) entry.awardBtn.style.display = !isReveal && !solved ? '' : 'none'
          }
        }
      }
      lastInkKey = inkKey
    }

    // 猜題動態增量 prepend 保留 scrollTop
    if (feedEl && feedEmptyEl) {
      const savedScroll = feedEl.scrollTop
      if (lastFeedTurn !== engine.turnNumber) {
        lastFeedTurn = engine.turnNumber
        for (const el of feedNodes.values()) el.remove()
        feedNodes.clear()
      }
      const visible = engine.guesses.slice(-10)
      const keepIds = new Set(visible.map((g) => g.id))
      for (const [id, el] of feedNodes) {
        if (!keepIds.has(id)) {
          el.remove()
          feedNodes.delete(id)
        }
      }
      for (const g of visible) {
        if (feedNodes.has(g.id)) continue
        const row = document.createElement('div')
        row.dataset.dgGuessId = String(g.id)
        row.style.cssText = g.correct
          ? 'background:rgba(16,185,129,.25);border:1px solid rgba(52,211,153,.5);padding:5px 9px;border-radius:10px;font-weight:900;font-size:12px;color:#a7f3d0;'
          : 'background:rgba(255,255,255,.08);padding:5px 9px;border-radius:10px;font-size:12px;word-break:break-word;'
        row.innerHTML = g.correct
          ? `🎉 ${escapePartyHtml(g.name)} 答對！+${g.points ?? 1}`
          : `<b>${escapePartyHtml(g.name)}：</b>${escapePartyHtml(g.text ?? '')}`
        feedNodes.set(g.id, row)
        feedEl.prepend(row)
      }
      feedEmptyEl.style.display = visible.length === 0 ? '' : 'none'
      feedEl.scrollTop = savedScroll
    }

    if (rankListEl) {
      const rankKey = sorted.map((p, i) => `${p.id}:${ranks[i]}:${engine.scoreOf(p.id)}`).join('|')
      if (rankKey !== lastRankKey) {
        lastRankKey = rankKey
        const savedRankScroll = rankListEl.scrollTop
        rankListEl.innerHTML = sorted
          .map((p, i) => {
            const g = engine.groupOf(p.id)
            const avatarHtml = renderAvatarHtml(p, { size: 28, view: 'head', ringColor: i === 0 ? '#fbbf24' : p.hex, glow: i === 0 })
            return `<div class="dg-rank-row">
              <span style="width:20px;font-weight:900;font-size:12px;color:#fde68a;flex-shrink:0;">#${ranks[i]}</span>
              ${avatarHtml}
              <span style="flex:1;min-width:0;font-weight:800;font-size:13px;line-height:1.2;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word;">${escapePartyHtml(p.name)}${g ? ` (${g})` : ''}</span>
              <span style="font-weight:900;font-size:14px;color:#fde68a;flex-shrink:0;">${engine.scoreOf(p.id)}</span>
            </div>`
          })
          .join('')
        rankListEl.scrollTop = savedRankScroll
      }
    }

    if (footerBarEl) {
      footerBarEl.innerHTML = `<span>已答對 ${engine.correctIds.length} / ${drawers.length} 人</span><span>・</span><span>${isReveal ? '答案已揭曉，準備進入下一回合' : '畫布即時同步中・輸入答案猜中即得分'}</span>`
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
    if (act === 'skip' && engine.skipPrompt()) {
      ctx.audio.whoosh()
      syncPlayers()
      render()
    } else if (act === 'reveal') {
      engine.reveal()
      ctx.audio.score()
      syncPlayers()
      render()
    } else if (act === 'next') {
      if (engine.advance()) finishNow()
      else {
        ctx.audio.go()
        syncPlayers()
        render()
      }
    } else if (act === 'finish') {
      finishNow()
    }
  }

  return {
    initialize() {
      ensurePartyStageStyles()
      ensureGameStyles()
      backdrop = mountPartyBackdrop(ctx, {
        bgA: [0.05, 0.10, 0.28],
        bgB: [0.07, 0.18, 0.34],
        accent: [0.22, 0.74, 0.97],
      })
      root = document.createElement('div')
      root.className = 'ps-root dg-stage'
      buildSkeleton()
      ctx.stage.appendChild(root)
      ctx.addListener(root, 'click', (e: MouseEvent) => {
        const awardBtn = (e.target as HTMLElement | null)?.closest('[data-award]') as HTMLElement | null
        if (awardBtn?.dataset.award) {
          if (engine.awardCorrect(awardBtn.dataset.award)) {
            ctx.audio.score()
            syncPlayers()
            render()
          }
          return
        }
        const actBtn = (e.target as HTMLElement | null)?.closest('[data-act]') as HTMLElement | null
        if (actBtn?.dataset.act) handleAction(actBtn.dataset.act)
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
      const d = input.inputData ?? {}
      if (input.inputType === 'ink') {
        if (engine.addInk(input.playerId, Number(d.seq), Number(d.id), String(d.c ?? ''), Number(d.w ?? 10), d.pts ?? [])) {
          redrawSingleCanvas(input.playerId)
        }
      } else if (input.inputType === 'ink_edit') {
        const op = d.op === 'clear' ? 'clear' : 'undo'
        if (engine.editInk(input.playerId, Number(d.seq), op)) {
          redrawSingleCanvas(input.playerId)
        }
      } else if (input.inputType === 'guess') {
        const res = engine.submitGuess(input.playerId, String(d.text ?? ''), ctx.now())
        if (res.accepted) {
          if (res.correct) ctx.audio.score()
          else ctx.audio.tick()
          syncPlayers()
          render()
        }
      } else if (input.inputType === 'skip' && input.playerId === engine.describerId) {
        if (engine.skipPrompt()) {
          ctx.audio.whoosh()
          syncPlayers()
          render()
        }
      } else if (input.inputType === 'reveal' && input.playerId === engine.describerId) {
        engine.reveal()
        ctx.audio.score()
        syncPlayers()
        render()
      } else if (input.inputType === 'award' && input.playerId === engine.describerId) {
        if (engine.awardCorrect(String(d.playerId ?? ''))) {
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
      const sec = engine.phase === 'drawing' ? Math.ceil(engine.remainingSec) : Math.ceil(engine.revealTimer)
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
      boardCanvases.clear()
      boardTiles.clear()
      feedNodes.clear()
      root?.remove()
      root = null
      roundBadgeEl = null
      descBadgeEl = null
      timerEl = null
      btnSkip = null
      btnReveal = null
      btnNext = null
      btnFinish = null
      revealBannerEl = null
      boardGridEl = null
      describerSpotEl = null
      feedEl = null
      feedEmptyEl = null
      rankListEl = null
      footerBarEl = null
      backdrop?.destroy()
      backdrop = null
    },
  }
}

export default defineGame({
  gameId: '305-draw-and-guess',
  instructions: [
    '每回合由一位玩家擔任「描述者」看手機上的題目與簡筆畫提示，用嘴巴形容線索',
    '其他人在手機畫布即時作畫並輸入文字猜題，大螢幕會同步轉播所有人的畫布',
    '個人賽依答對順位給 3/2/1 分（有人答對描述者 +1）；分組賽首位答對即結束並加分',
  ],
  thumbnail: '🎨',
  controller: { type: 'touchpad', drawGuessPad: true },
  scoring: { unit: '分' },
  create,
})
