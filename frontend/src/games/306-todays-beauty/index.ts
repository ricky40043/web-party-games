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
  max-width: 190px;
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
  .bty-judge-grid { grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); }
  .bty-roster-strip { justify-content: flex-start; }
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

    let actions = ''
    if (engine.phase === 'capturing') {
      actions = '<button data-act="skip" class="ps-btn bty-btn bty-btn-purple">換一題</button>'
        + '<button data-act="judge" class="ps-btn bty-btn bty-btn-amber">截止開始評選</button>'
    } else if (engine.phase === 'judging') {
      if (q.mode === 'group') {
        actions += `<button data-act="coop" class="ps-btn bty-btn bty-btn-coop${engine.groupBonus ? ' bty-btn-coop-on' : ''}">${engine.groupBonus ? '✅ ' : ''}全場合作 +${GROUP_COOP_BONUS}</button>`
      }
      actions += `<button data-act="confirm" class="ps-btn bty-btn bty-btn-green">${engine.questionIndex >= engine.opts.questionCount ? '確認並看照片牆' : '確認並下一題 →'}</button>`
    } else if (engine.phase === 'gallery') {
      actions = '<button data-act="finish" class="ps-btn bty-btn bty-btn-gold">🏆 結算成績</button>'
    }

    let bodyHtml = ''
    let footerHtml = ''
    if (engine.phase === 'capturing') {
      const center = showPopup && featured
        ? `<div class="bty-popup-card">
            <img src="${escapePartyHtml(featured.url)}" alt="${escapePartyHtml(featured.playerName)}" class="bty-popup-img" />
            ${renderSpotlightCardHtml(avatarPlayer(featured.playerId, featured.playerName, featured.playerHex), {
              label: '新投稿焦點',
              subtitle: '剛剛上傳最新作品！',
              badge: '✨ NEW',
              view: 'head',
              layout: 'row',
              size: 'sm',
              accentColor: '#ec4899',
              glow: true,
            })}
          </div>`
        : q.exampleSvg
          ? `<div class="bty-svg-card">
              <div style="font-size:14px;font-weight:800;color:#fbcfe8;margin-bottom:6px;">👥 團體示範站位圖</div>
              <div class="bty-svg-box">${q.exampleSvg}</div>
            </div>`
          : `<div class="ps-card bty-prompt-card">
              <div style="font-size:clamp(19px,2.4vw,26px);font-weight:900;color:#fbcfe8;">📱 請拿起手機自拍上傳！</div>
              <div style="font-size:14px;font-weight:700;opacity:.82;margin-top:6px;">新照片會即時彈出於大螢幕中央</div>
            </div>`

      const thumbs = subs
        .map(
          (s) => `<div class="bty-thumb-chip">
            <img src="${escapePartyHtml(s.url)}" alt="${escapePartyHtml(s.playerName)}" class="bty-thumb-img" />
            ${renderAvatarHtml(avatarPlayer(s.playerId, s.playerName, s.playerHex), { size: 32, view: 'head', ringColor: '#ec4899', glow: true })}
            <div style="font-size:12px;font-weight:800;line-height:1.18;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word;max-width:136px;">${escapePartyHtml(s.playerName)}</div>
          </div>`,
        )
        .join('')

      bodyHtml = center
      footerHtml = `<div class="ps-roster-strip">${thumbs || '<div style="font-size:13px;opacity:.7;font-weight:700;">尚未收到照片投稿…</div>'}</div>`
    } else if (engine.phase === 'judging') {
      const topId = engine.rankedIds[0]
      const topSub = topId ? engine.submissions.get(topId) : null
      const focusHtml = topSub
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

      const grid = subs
        .map((s) => {
          const rIdx = engine.rankedIds.indexOf(s.playerId)
          const badge = rIdx >= 0 ? `<span class="bty-rank-pill">${MEDALS[rIdx]}（+${RANK_POINTS[rIdx]}）</span>` : ''
          return `<div data-pick="${escapePartyHtml(s.playerId)}" class="bty-photo-card${rIdx >= 0 ? ' bty-photo-card-ranked' : ''}">
            <div class="bty-photo-toolbar">
              ${badge}
              <button data-zoom="${escapePartyHtml(s.url)}" class="bty-zoom-btn" aria-label="放大照片">🔍</button>
            </div>
            <img src="${escapePartyHtml(s.url)}" alt="${escapePartyHtml(s.playerName)}" class="bty-photo-img" />
            <div class="bty-photo-author">
              ${renderAvatarHtml(avatarPlayer(s.playerId, s.playerName, s.playerHex), { size: 36, view: 'head', glow: rIdx >= 0, ringColor: rIdx >= 0 ? '#fbbf24' : s.playerHex })}
              <span class="bty-photo-name">${escapePartyHtml(s.playerName)}</span>
            </div>
          </div>`
        })
        .join('')

      bodyHtml = `
        <div class="bty-judge-hint">👆 房主點擊照片依序頒發 1–5 名（再點一次可取消）</div>
        ${focusHtml}
        <div class="bty-judge-grid">
          ${grid || '<div class="ps-card" style="grid-column:1/-1;text-align:center;font-size:18px;opacity:.75;">本題沒有收到投稿照片</div>'}
        </div>`

      const roster = ctx.players
        .map((p) => {
          const rIdx = engine.rankedIds.indexOf(p.id)
          const status = rIdx >= 0 ? MEDALS[rIdx] : engine.submissions.has(p.id) ? '已投稿' : '未交'
          return `<div class="bty-roster-chip">
            ${renderAvatarHtml(p, { size: 34, view: 'head', glow: rIdx >= 0, ringColor: rIdx >= 0 ? '#fbbf24' : p.hex })}
            <span style="font-size:12px;font-weight:900;white-space:nowrap;">${escapePartyHtml(p.name)}</span>
            <span style="font-size:11px;opacity:.82;white-space:nowrap;">${status}</span>
          </div>`
        })
        .join('')
      footerHtml = `<div class="ps-roster-strip">${roster}</div>`
    } else {
      const sorted = [...ctx.players].sort((a, b) => (engine.scores.get(b.id) ?? 0) - (engine.scores.get(a.id) ?? 0))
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
          (c) => `<div class="bty-wall-card">
            <img src="${escapePartyHtml(c.url)}" alt="${escapePartyHtml(c.playerName)}" class="bty-wall-img" />
            <div style="font-size:12px;font-weight:800;color:#db2777;">第 ${c.questionIndex} 題・${escapePartyHtml(c.questionText)}</div>
            <div class="bty-wall-author">
              ${renderAvatarHtml(avatarPlayer(c.playerId, c.playerName, c.playerHex), { size: 38, view: 'head', glow: true, ringColor: '#fbbf24' })}
              <span style="font-size:15px;font-weight:900;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">🥇 ${escapePartyHtml(c.playerName)}</span>
            </div>
          </div>`,
        )
        .join('')

      const ranks = sorted
        .map(
          (p, i) => `<div class="bty-rank-row">
            <span style="width:22px;color:#fde68a;font-size:13px;flex-shrink:0;">#${places[i]}</span>
            ${renderAvatarHtml(p, { size: 36, view: 'head', glow: i === 0, ringColor: i === 0 ? '#fbbf24' : p.hex })}
            <span style="flex:1;min-width:0;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapePartyHtml(p.name)}</span>
            <span style="color:#fde68a;font-size:14px;flex-shrink:0;">${engine.scores.get(p.id) ?? 0} 分</span>
          </div>`,
        )
        .join('')

      bodyHtml = `
        <div class="ps-split-stage bty-gallery-split">
          <div class="bty-wall-grid">
            ${wall || '<div class="ps-card" style="grid-column:1/-1;text-align:center;font-size:18px;opacity:.75;padding:28px;">尚無冠軍照片</div>'}
          </div>
          <div class="bty-side-rank">
            ${leaderSpotlight}
            <div class="ps-card" style="display:flex;flex-direction:column;gap:6px;">
              <div style="font-size:16px;font-weight:900;color:#fde68a;">🏆 總積分榜</div>
              ${ranks}
              <div style="margin-top:4px;text-align:center;font-size:12px;opacity:.78;">${Math.ceil(engine.galleryTimer)} 秒後自動結算</div>
            </div>
          </div>
        </div>`

      footerHtml = `<div style="text-align:center;font-size:13px;font-weight:800;color:rgba(248,250,252,0.85);">📸 本局共收錄 ${engine.hallOfFame.length} 張冠軍佳作・照片僅暫存於記憶體，關房自動釋放</div>`
    }

    const zoomOverlay = zoomUrl
      ? `<div data-act="close_zoom" class="bty-zoom-overlay">
          <img src="${escapePartyHtml(zoomUrl)}" alt="放大檢視照片" style="max-width:92%;max-height:90%;border-radius:14px;object-fit:contain;" />
        </div>`
      : ''

    root.innerHTML = `
      <header class="ps-header bty-header">
        <div class="ps-header-group">
          <span class="ps-badge bty-title-badge">📸 今日我最美</span>
          <span class="ps-badge bty-round-badge">第 ${engine.questionIndex}/${engine.opts.questionCount} 題・${q.mode === 'group' ? '團體合體' : '單人挑戰'}</span>
          <span class="ps-badge bty-count-badge">已交 ${engine.submissions.size}/${ctx.players.length}</span>
        </div>
        <div class="ps-header-group">
          ${engine.phase === 'capturing' ? `<div class="bty-timer${engine.remainingSec <= 10 ? ' bty-timer-urgent' : ''}">${Math.ceil(engine.remainingSec)}s</div>` : ''}
          <div class="ps-actions" style="width:auto;">
            ${actions}
          </div>
        </div>
      </header>

      <main class="ps-main">
        <div class="ps-center bty-center">
          <div class="bty-question">${escapePartyHtml(q.text)}</div>
          ${bodyHtml}
        </div>
      </main>

      <footer class="ps-footer">
        ${footerHtml}
      </footer>
      ${zoomOverlay}
    `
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
      root?.remove()
      root = null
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
