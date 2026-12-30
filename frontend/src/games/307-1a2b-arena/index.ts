import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput, type RosterPlayer } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import { escapePartyHtml, renderAvatarHtml, renderSpotlightCardHtml } from '@/sdk/party-avatar'
import { ensurePartyStageStyles } from '@/sdk/party-stage'
import { Arena1A2BEngine, type Arena1A2BBoardCard } from './logic'

function hitBadgeStyle(a: number, b: number, digits: number, hasGuess: boolean): string {
  if (!hasGuess) return 'background:rgba(148,163,184,0.22);color:#cbd5e1;'
  if (a === digits) return 'background:linear-gradient(135deg,#10b981,#06b6d4);color:#0f172a;'
  if (a >= digits - 1) return 'background:rgba(244,63,94,0.85);color:#fff;'
  if (a >= 1) return 'background:rgba(245,158,11,0.88);color:#0f172a;'
  if (b >= 2) return 'background:rgba(14,165,233,0.78);color:#0f172a;'
  return 'background:rgba(71,85,105,0.78);color:#f1f5f9;'
}

const ARENA_1A2B_CSS = `
.a1b-stage-bg {
  background: linear-gradient(155deg, rgba(9, 14, 32, 0.52), rgba(20, 12, 42, 0.44));
}
.a1b-header {
  padding-right: var(--ps-safe-top);
}
.a1b-title-badge {
  background: linear-gradient(135deg, #22d3ee, #3b82f6);
  color: #0f172a;
  font-size: 15px;
  padding: 5px 13px;
}
.a1b-timer {
  font-size: 18px;
  font-weight: 900;
  min-width: 60px;
  text-align: center;
  padding: 3px 11px;
  border-radius: 12px;
  background: rgba(15, 23, 42, 0.62);
  border: 1px solid rgba(255, 255, 255, 0.22);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.a1b-timer.warn {
  background: rgba(225, 29, 72, 0.9);
  border-color: rgba(253, 164, 175, 0.7);
}
.a1b-banner {
  width: 100%;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 12px;
  padding: 7px 14px;
  border-radius: 12px;
  background: rgba(15, 23, 42, 0.46);
  border: 1px solid rgba(255, 255, 255, 0.12);
  font-size: 13px;
  font-weight: 700;
  color: #cbd5e1;
}
.a1b-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(220px, 265px);
  grid-template-rows: auto minmax(0, 1fr);
  grid-template-areas:
    "cards spotlight"
    "cards feed";
  gap: 10px;
  width: 100%;
  min-width: 0;
  align-items: start;
}
.a1b-spotlight-slot {
  grid-area: spotlight;
  min-width: 0;
}
.a1b-cards-grid {
  grid-area: cards;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 10px;
  min-width: 0;
  align-content: start;
}
.a1b-player-card {
  border-radius: 16px;
  padding: 11px 13px;
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.28);
  min-width: 0;
}
.a1b-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}
.a1b-card-identity {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1 1 auto;
}
.a1b-card-name {
  font-size: 14px;
  font-weight: 900;
  line-height: 1.2;
  color: #fff;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: normal;
  word-break: break-word;
  min-width: 0;
}
.a1b-card-stats {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 8px;
}
.a1b-stat-label {
  font-size: 11px;
  color: #94a3b8;
  font-weight: 700;
}
.a1b-stat-num {
  font-size: 22px;
  font-weight: 900;
  line-height: 1.1;
  color: #f8fafc;
  font-variant-numeric: tabular-nums;
}
.a1b-card-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 8px;
  padding-top: 6px;
  border-top: 1px solid rgba(255, 255, 255, 0.12);
  font-size: 12px;
  color: #cbd5e1;
}
.a1b-feed {
  grid-area: feed;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 11px 12px;
  min-width: 0;
  min-height: 0;
}
.a1b-feed-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 220px;
  overflow-y: auto;
  min-width: 0;
}
.a1b-feed-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 10px;
  font-size: 13px;
  min-width: 0;
}
.a1b-action-btn {
  cursor: pointer;
  border-radius: 11px;
  padding: 7px 14px;
  font-size: 13px;
  font-weight: 900;
}
.a1b-footer-note {
  text-align: center;
  font-size: 12px;
  font-weight: 700;
  color: #cbd5e1;
}

@container party-stage (max-height: 580px) {
  .a1b-title-badge { font-size: 14px; padding: 4px 11px; }
  .a1b-timer { font-size: 16px; padding: 2px 9px; }
  .a1b-banner { padding: 5px 11px; font-size: 12px; }
  .a1b-layout { grid-template-columns: minmax(0, 1fr) minmax(200px, 238px); gap: 8px; }
  .a1b-player-card { padding: 9px 11px; }
  .a1b-stat-num { font-size: 19px; }
  .a1b-feed-list { max-height: 165px; }
  .a1b-spotlight-slot .pa-spotlight-sm.pa-spotlight-hero .pa-spotlight-portrait {
    height: 92px;
    max-width: 108px;
  }
}

@container party-stage (max-width: 560px) {
  .a1b-header { padding-right: 64px; }
  .a1b-title-badge { font-size: 13px; padding: 4px 10px; }
  .a1b-layout {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto auto;
    grid-template-areas:
      "spotlight"
      "cards"
      "feed";
    gap: 8px;
  }
  .a1b-cards-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }
  .a1b-feed-list {
    max-height: 180px;
  }
}

@container party-stage (min-width: 1180px) and (min-height: 680px) {
  .a1b-header { padding-top: 12px; padding-bottom: 12px; padding-left: 20px; }
  .a1b-title-badge { font-size: clamp(18px, 1.35cqw, 22px); padding: 7px 17px; }
  .a1b-timer { font-size: clamp(22px, 1.65cqw, 28px); min-width: 76px; padding: 5px 15px; }
  .a1b-banner { font-size: clamp(16px, 1.2cqw, 20px); padding: 10px 18px; }
  .a1b-layout { grid-template-columns: minmax(0, 1fr) minmax(270px, 340px); gap: 14px; }
  .a1b-card-name { font-size: clamp(16px, 1.15cqw, 20px); }
  .a1b-stat-num { font-size: clamp(26px, 2cqw, 34px); }
  .a1b-feed-list { max-height: clamp(220px, 38cqh, 380px); }
  .a1b-action-btn { font-size: clamp(15px, 1.15cqw, 19px); padding: 9px 18px; }
  .a1b-footer-note { font-size: clamp(15px, 1.1cqw, 18px); }
}
`

function pickSpotlightCard(cards: Arena1A2BBoardCard[], isSetup: boolean): Arena1A2BBoardCard | null {
  if (cards.length === 0) return null
  if (cards.length === 1) return cards[0]
  if (isSetup) {
    return cards.find((c) => c.secretReady) ?? cards[0]
  }
  const solvedCards = cards
    .filter((c) => c.solved)
    .sort((a, b) => (a.finishTimeSec ?? Number.POSITIVE_INFINITY) - (b.finishTimeSec ?? Number.POSITIVE_INFINITY) || a.rank - b.rank)
  if (solvedCards.length > 0) return solvedCards[0]
  return cards.find((c) => c.rank === 1) ?? cards[0]
}

function create(ctx: GameContext): MiniGame {
  const engine = new Arena1A2BEngine(
    ctx.players,
    {
      digits: ctx.options?.digits ?? 4,
      setupSeconds: ctx.options?.setupSeconds ?? 45,
      allowDuplicate: ctx.options?.allowDuplicate ?? 0,
    },
    ctx.random,
  )

  const playerById = new Map<string, RosterPlayer>(ctx.players.map((p) => [p.id, p]))
  let backdrop: ReturnType<typeof mountPartyBackdrop> | null = null
  let styleEl: HTMLStyleElement | null = null
  let root: HTMLElement | null = null
  let lastBroadcastSec = -1
  let finished = false
  let phaseBadgeEl: HTMLElement | null = null
  let ruleBadgeEl: HTMLElement | null = null
  let timerEl: HTMLElement | null = null
  let bannerTextEl: HTMLElement | null = null
  let bannerCountEl: HTMLElement | null = null
  let spotlightSlotEl: HTMLElement | null = null
  let cardsGridEl: HTMLElement | null = null
  let feedListEl: HTMLElement | null = null
  let feedEmptyEl: HTMLElement | null = null
  let actionsWrapEl: HTMLElement | null = null
  let btnFill: HTMLButtonElement | null = null
  let btnStart: HTMLButtonElement | null = null
  let btnAutoGuess: HTMLButtonElement | null = null
  let btnFinish: HTMLButtonElement | null = null
  let endedNoteEl: HTMLElement | null = null
  let lastSpotKey = ''
  let lastCardsKey = ''
  const feedNodes = new Map<number, HTMLElement>()

  function buildSkeleton() {
    if (!root) return
    root.innerHTML = `
      <div class="ps-root a1b-stage-bg">
        <header class="ps-header a1b-header">
          <div class="ps-header-group">
            <span class="ps-badge a1b-title-badge">🔐 1A2B 對決</span>
            <span class="ps-badge" data-a1b-phase style="background:rgba(255,255,255,0.14);color:#f8fafc;"></span>
            <span class="ps-badge" data-a1b-rule style="background:rgba(56,189,248,0.2);color:#bae6fd;"></span>
          </div>
          <div class="ps-header-group">
            <div class="a1b-timer" data-a1b-timer></div>
          </div>
        </header>
        <main class="ps-main">
          <div class="ps-center">
            <div class="a1b-banner">
              <span data-a1b-banner-text></span>
              <span data-a1b-banner-count style="color:#fde68a;font-weight:900;flex-shrink:0;"></span>
            </div>
            <div class="a1b-layout">
              <div class="a1b-spotlight-slot" data-a1b-spot></div>
              <div class="a1b-cards-grid" data-a1b-cards></div>
              <div class="ps-card a1b-feed">
                <div style="display:flex;align-items:center;gap:7px;font-size:13px;font-weight:900;color:#bae6fd;">
                  <span style="width:7px;height:7px;border-radius:999px;background:#f43f5e;flex-shrink:0;"></span>
                  即時戰況實況牆
                </div>
                <div class="a1b-feed-list" data-a1b-feed>
                  <div data-a1b-feed-empty style="text-align:center;color:#94a3b8;font-size:12px;font-weight:700;padding:16px 6px;">尚無猜測紀錄<br/>公開動態只顯示 xAyB，不洩漏數字</div>
                </div>
              </div>
            </div>
          </div>
        </main>
        <footer class="ps-footer">
          <div class="ps-actions" data-a1b-actions>
            <button type="button" class="ps-btn a1b-action-btn" data-act="fill-secrets" data-testid="a1b-host-fill" style="display:none;border:1px solid rgba(251,191,36,0.6);background:rgba(245,158,11,0.24);color:#fde68a;">🎲 隨機補完設定</button>
            <button type="button" class="ps-btn a1b-action-btn" data-act="start-guessing" data-testid="a1b-host-start" style="display:none;border:none;background:linear-gradient(135deg,#22d3ee,#34d399);color:#0f172a;">▶ 直接開戰</button>
            <button type="button" class="ps-btn a1b-action-btn" data-act="auto-guess" style="display:none;border:none;background:#8b5cf6;color:#fff;">🤖 電腦猜一輪</button>
            <button type="button" class="ps-btn a1b-action-btn" data-act="finish" data-testid="a1b-host-finish" style="display:none;border:1px solid rgba(251,113,133,0.6);background:rgba(244,63,94,0.28);color:#ffe4e6;">🏁 結束結算</button>
          </div>
          <div class="a1b-footer-note" data-a1b-ended style="display:none;">🏁 恭喜完賽！各玩家秘密密碼已於上方卡片揭曉</div>
        </footer>
      </div>`
    phaseBadgeEl = root.querySelector('[data-a1b-phase]')
    ruleBadgeEl = root.querySelector('[data-a1b-rule]')
    timerEl = root.querySelector('[data-a1b-timer]')
    bannerTextEl = root.querySelector('[data-a1b-banner-text]')
    bannerCountEl = root.querySelector('[data-a1b-banner-count]')
    spotlightSlotEl = root.querySelector('[data-a1b-spot]')
    cardsGridEl = root.querySelector('[data-a1b-cards]')
    feedListEl = root.querySelector('[data-a1b-feed]')
    feedEmptyEl = root.querySelector('[data-a1b-feed-empty]')
    actionsWrapEl = root.querySelector('[data-a1b-actions]')
    btnFill = root.querySelector('[data-act="fill-secrets"]')
    btnStart = root.querySelector('[data-act="start-guessing"]')
    btnAutoGuess = root.querySelector('[data-act="auto-guess"]')
    btnFinish = root.querySelector('[data-act="finish"]')
    endedNoteEl = root.querySelector('[data-a1b-ended]')
  }

  function remainingGameSec(): number {
    return Math.max(0, ctx.duration - ctx.gameTime())
  }

  function syncPlayers() {
    const rem = remainingGameSec()
    for (const p of ctx.players) {
      ctx.sendToPlayers({ arena1a2bView: engine.playerView(p.id, rem) }, [p.id])
    }
  }

  function resolveAvatarPlayer(id: string, fallback: { name: string; hex: string; emoji?: string }) {
    const roster = playerById.get(id)
    if (roster) return roster
    return { id, name: fallback.name, hex: fallback.hex, emoji: fallback.emoji ?? '🔐' }
  }

  function render() {
    if (!root) return
    const cards = engine.publicBoard()
    const isSetup = engine.phase === 'setup'
    const isEnded = engine.phase === 'ended'
    const isSolo = cards.length === 1
    const timerVal = isSetup ? Math.ceil(engine.setupRemainingSec) : Math.ceil(remainingGameSec())
    const timerWarn = !isEnded && timerVal <= 10
    const ruleLabel = `${engine.digits} 位數・${engine.allowDuplicate ? '可重複' : '不重複'}`
    const phaseLabel = isSetup ? '秘密出題中' : isEnded ? '最終結算' : '即時破解戰'

    if (phaseBadgeEl) phaseBadgeEl.textContent = phaseLabel
    if (ruleBadgeEl) ruleBadgeEl.textContent = ruleLabel
    if (timerEl) {
      timerEl.className = `a1b-timer${timerWarn ? ' warn' : ''}`
      timerEl.textContent = isEnded ? '完賽' : `${timerVal}s`
    }
    if (bannerTextEl) {
      bannerTextEl.textContent = isSetup
        ? `請所有玩家在手機秘密設定 ${engine.digits} 位密碼（或點「隨機生成」）`
        : isEnded
          ? '恭喜完賽！各玩家秘密密碼已於卡片揭曉'
          : '環狀配對互猜：先猜中全 A 且次數越少、速度越快排名越高！'
    }
    if (bannerCountEl) {
      bannerCountEl.textContent = isSetup ? `就緒 ${engine.readyCount}/${cards.length}` : `已破解 ${engine.solvedCount}/${cards.length}`
    }

    const spotlightCard = pickSpotlightCard(cards, isSetup)
    const spotKey = spotlightCard
      ? `${engine.phase}|${spotlightCard.id}|${spotlightCard.secretReady}|${spotlightCard.solved}|${spotlightCard.guessCount}|${spotlightCard.score}|${spotlightCard.bestText}`
      : 'none'
    if (spotlightSlotEl && spotKey !== lastSpotKey) {
      lastSpotKey = spotKey
      spotlightSlotEl.innerHTML = spotlightCard
        ? (() => {
            const spotPlayer = resolveAvatarPlayer(spotlightCard.id, spotlightCard)
            const label = isSetup ? (spotlightCard.secretReady ? '已鎖定出題' : isSolo ? '本局主角' : '出題準備中') : (spotlightCard.solved ? '破解成功' : '目前領先')
            const subtitle = isSetup
              ? (spotlightCard.secretReady ? '等待全員就緒開戰' : '請在手機設定秘密密碼')
              : (spotlightCard.solved ? `${spotlightCard.guessCount} 次猜中・${spotlightCard.finishTimeSec ?? 0}s` : spotlightCard.hasGuess ? `最佳 ${spotlightCard.bestText}・已猜 ${spotlightCard.guessCount} 次` : '等待送出第一猜')
            const badge = isSetup ? (spotlightCard.secretReady ? '🔒 就緒' : '出題中') : `${spotlightCard.score} 分`
            return renderSpotlightCardHtml(spotPlayer, { label, subtitle, badge, view: 'full', layout: 'hero', size: 'sm', accentColor: spotlightCard.solved ? '#34d399' : '#fbbf24', glow: true })
          })()
        : ''
    }

    const cardsKey = `${engine.phase}|${cards.map((c) => `${c.id}:${c.online}:${c.secretReady}:${c.solved}:${c.guessCount}:${c.bestText}:${c.score}:${c.rank}:${c.attackerGuessCount}:${c.secretReveal ?? ''}`).join('|')}`
    if (cardsGridEl && cardsKey !== lastCardsKey) {
      lastCardsKey = cardsKey
      cardsGridEl.innerHTML = cards
        .map((c) => {
          const isLeader = !isSetup && c.rank === 1
          const cardBorder = c.solved
            ? 'border:2px solid rgba(52,211,153,0.92);background:rgba(6,78,59,0.52);'
            : isSetup && c.secretReady
              ? 'border:2px solid rgba(56,189,248,0.8);background:rgba(12,74,110,0.48);'
              : 'border:1px solid rgba(148,163,184,0.3);background:rgba(15,23,42,0.54);'
          const statusChip = isSetup
            ? c.secretReady
              ? '<span class="ps-badge" style="background:rgba(16,185,129,0.88);color:#0f172a;">🔒 已鎖定</span>'
              : '<span class="ps-badge" style="background:rgba(245,158,11,0.28);color:#fde68a;">⌨️ 設定中</span>'
            : c.solved
              ? '<span class="ps-badge" style="background:#34d399;color:#0f172a;">🎉 已破解</span>'
              : '<span class="ps-badge" style="background:rgba(255,255,255,0.14);color:#e2e8f0;">推理中</span>'
          const avatarHtml = renderAvatarHtml(resolveAvatarPlayer(c.id, c), {
            size: 36,
            view: 'head',
            ringColor: c.solved ? '#34d399' : c.hex,
            glow: isLeader || c.solved,
            badge: isLeader ? '👑' : undefined,
          })
          const mainStats = isSetup
            ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:8px;font-size:13px;color:#cbd5e1;"><span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">將猜測：<strong style="color:${escapePartyHtml(c.targetHex)};">${escapePartyHtml(c.targetName)}</strong></span><span style="flex-shrink:0;opacity:${c.online ? '1' : '0.5'};">${c.online ? '連線中' : '離線'}</span></div>`
            : `<div class="a1b-card-stats"><div><div class="a1b-stat-label">猜測次數</div><div class="a1b-stat-num">${c.guessCount}</div></div><div style="text-align:center;"><div class="a1b-stat-label">最佳命中</div><div style="margin-top:2px;padding:3px 10px;border-radius:10px;font-size:17px;font-weight:900;${hitBadgeStyle(c.bestA, c.bestB, engine.digits, c.hasGuess)}">${escapePartyHtml(c.bestText)}</div></div><div style="text-align:right;"><div class="a1b-stat-label">得分</div><div class="a1b-stat-num" style="color:#fde68a;">${c.score}</div></div></div><div class="a1b-card-foot"><span style="min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">→ 猜 ${escapePartyHtml(c.targetName)}</span><span style="flex-shrink:0;">${isEnded && c.secretReveal ? `秘密：<strong style="color:#fde68a;letter-spacing:0.12em;">${escapePartyHtml(c.secretReveal)}</strong>` : `被猜 ${c.attackerGuessCount} 次`}</span></div>`
          return `<div class="a1b-player-card" style="${cardBorder}"><div class="a1b-card-head"><div class="a1b-card-identity">${avatarHtml}<div style="min-width:0;flex:1;"><div class="a1b-card-name">${escapePartyHtml(c.name)}</div><div style="font-size:11px;font-weight:700;color:${isLeader ? '#fde68a' : '#94a3b8'};">${isSetup ? (c.online ? '準備中' : '離線') : `第 ${c.rank} 名`}</div></div></div>${statusChip}</div>${mainStats}</div>`
        })
        .join('')
    }

    // 實況牆增量 prepend 保留 scrollTop
    if (feedListEl && feedEmptyEl) {
      const savedScroll = feedListEl.scrollTop
      const visible = engine.liveFeed.slice(0, 10)
      const keepIds = new Set(visible.map((e) => e.id))
      for (const [id, node] of feedNodes) {
        if (!keepIds.has(id)) {
          node.remove()
          feedNodes.delete(id)
        }
      }
      for (let i = visible.length - 1; i >= 0; i--) {
        const entry = visible[i]
        if (feedNodes.has(entry.id)) continue
        const row = document.createElement('div')
        row.className = 'a1b-feed-row'
        row.dataset.a1bFeedId = String(entry.id)
        row.style.background = entry.solved ? 'rgba(16,185,129,0.28)' : 'rgba(255,255,255,0.08)'
        const miniAvatar = renderAvatarHtml(
          resolveAvatarPlayer(entry.playerId, { name: entry.playerName, hex: entry.hex }),
          { size: 24, view: 'head', ringColor: entry.solved ? '#34d399' : entry.hex, glow: entry.solved },
        )
        row.innerHTML = `<div style="display:flex;align-items:center;gap:6px;min-width:0;flex:1;">${miniAvatar}<span style="font-weight:800;color:#f8fafc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapePartyHtml(entry.playerName)}</span><span style="font-size:11px;color:#94a3b8;flex-shrink:0;">#${entry.guessCount}</span></div><span class="ps-badge" style="padding:2px 8px;font-size:11px;${hitBadgeStyle(entry.a, entry.b, engine.digits, true)}">${entry.solved ? `破解 ${entry.a}A0B` : `${entry.a}A${entry.b}B`}</span>`
        feedNodes.set(entry.id, row)
        feedListEl.prepend(row)
      }
      feedEmptyEl.style.display = visible.length === 0 ? '' : 'none'
      feedListEl.scrollTop = savedScroll
    }

    if (actionsWrapEl) actionsWrapEl.style.display = isEnded ? 'none' : ''
    if (endedNoteEl) endedNoteEl.style.display = isEnded ? '' : 'none'
    if (btnFill) btnFill.style.display = isSetup ? '' : 'none'
    if (btnStart) btnStart.style.display = isSetup ? '' : 'none'
    if (btnAutoGuess) btnAutoGuess.style.display = !isSetup && !isEnded && ctx.practice ? '' : 'none'
    if (btnFinish) btnFinish.style.display = !isSetup && !isEnded ? '' : 'none'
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
    if (act === 'fill-secrets' && engine.phase === 'setup') {
      engine.fillMissingSecrets()
      ctx.audio.tick()
      syncPlayers()
      render()
    } else if (act === 'start-guessing' && engine.phase === 'setup') {
      if (engine.startGuessing()) {
        ctx.audio.go()
        syncPlayers()
        render()
      }
    } else if (act === 'auto-guess' && engine.phase === 'guessing') {
      const auto = engine.autoGuessRound()
      ctx.audio.tick()
      if (auto.ended) {
        finishNow()
      } else {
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
      backdrop = mountPartyBackdrop(ctx, {
        bgA: [0.06, 0.09, 0.24],
        bgB: [0.16, 0.08, 0.32],
        accent: [0.14, 0.78, 0.92],
      })
      backdrop.canvas.style.zIndex = '0'
      styleEl = document.createElement('style')
      styleEl.textContent = ARENA_1A2B_CSS
      ctx.stage.appendChild(styleEl)
      root = document.createElement('div')
      root.style.cssText = 'position:absolute;inset:0;z-index:2;'
      buildSkeleton()
      ctx.stage.appendChild(root)
      ctx.addListener(root, 'click', (e: MouseEvent) => {
        const target = (e.target as HTMLElement | null)?.closest('[data-act]') as HTMLElement | null
        if (!target) return
        const act = target.dataset.act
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
      if (input.inputType === 'randomSecret') {
        const fb = engine.setRandomSecret(input.playerId)
        if (fb.ok) {
          if (fb.phaseChanged) ctx.audio.go()
          else ctx.audio.tick()
        }
        syncPlayers()
        render()
      } else if (input.inputType === 'setSecret') {
        const code = String(input.inputData?.code ?? '')
        const fb = engine.setSecret(input.playerId, code)
        if (fb.ok) {
          if (fb.phaseChanged) ctx.audio.go()
          else ctx.audio.tick()
        } else {
          ctx.audio.fail()
        }
        syncPlayers()
        render()
      } else if (input.inputType === 'guess') {
        const code = String(input.inputData?.code ?? '')
        const fb = engine.submitGuess(input.playerId, code)
        if (fb.ok) {
          if (fb.solved) ctx.audio.score()
          else ctx.audio.hit()
          if (engine.phase === 'ended') {
            finishNow()
            return
          }
        } else {
          ctx.audio.fail()
        }
        syncPlayers()
        render()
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
        ctx.audio.go()
        syncPlayers()
        render()
        return
      }
      const sec = engine.phase === 'setup' ? Math.ceil(engine.setupRemainingSec) : Math.ceil(remainingGameSec())
      if (sec !== lastBroadcastSec) {
        lastBroadcastSec = sec
        syncPlayers()
        render()
      }
    },
    pause() { ctx.audio.pauseBgm?.() },
    resume() { ctx.audio.resumeBgm?.() },
    onPlayerDisconnected(playerId: string) {
      const ended = engine.setOnline(playerId, false)
      if (ended) {
        finishNow()
        return
      }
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
      feedNodes.clear()
      root?.remove()
      root = null
      phaseBadgeEl = null
      ruleBadgeEl = null
      timerEl = null
      bannerTextEl = null
      bannerCountEl = null
      spotlightSlotEl = null
      cardsGridEl = null
      feedListEl = null
      feedEmptyEl = null
      actionsWrapEl = null
      btnFill = null
      btnStart = null
      btnAutoGuess = null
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
  gameId: '307-1a2b-arena',
  instructions: [
    '出題階段在手機秘密設定密碼，或一鍵點擊「隨機生成並鎖定」快速開戰',
    '開戰後採環狀配對互猜下一位玩家的密碼，數字與位置全對為 A、數字對位置錯為 B',
    '越少猜測次數且越快破解全 A 者得分越高，實況牆只顯示 xAyB 不洩漏密碼',
  ],
  thumbnail: '🔐',
  controller: { type: 'multi-button', arena1a2bPad: true },
  scoring: { unit: '分' },
  create,
})
