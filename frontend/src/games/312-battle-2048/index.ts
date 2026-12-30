import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import { ensurePartyStageStyles } from '@/sdk/party-stage'
import { escapePartyHtml, renderAvatarHtml, renderSpotlightCardHtml } from '@/sdk/party-avatar'
import { Battle2048Engine, GRID_SIZE, MILESTONE_BONUS, getTileStyle, isValidDirection } from './logic'

const STYLE_ID = 'b2048-stage-styles'

function ensureStyles() {
  if (typeof document === 'undefined' || !document.head) return
  if (document.getElementById(STYLE_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = `
    .b2048-stage-root {
      background: rgba(15, 23, 42, 0.42);
    }
    .b2048-stage-root .ps-header {
      padding-right: var(--ps-safe-top);
    }
    .b2048-milestone {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-wrap: wrap;
      gap: 8px;
      padding: 6px 16px;
      border-radius: 999px;
      background: linear-gradient(90deg, rgba(251,191,36,0.92), rgba(245,158,11,0.92));
      color: #1e1b4b;
      font-weight: 900;
      font-size: 14px;
      max-width: 100%;
      box-shadow: 0 6px 18px rgba(245,158,11,0.38);
      text-align: center;
    }
    .b2048-solo-wrap {
      align-items: center;
    }
    .b2048-solo-hero {
      display: flex;
      flex-direction: column;
      justify-content: center;
      min-width: 0;
    }
    .b2048-multi-grid {
      display: grid;
      gap: 10px;
      width: 100%;
      min-width: 0;
      justify-items: stretch;
      align-items: stretch;
    }
    .b2048-multi-cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .b2048-multi-cols-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .b2048-multi-cols-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }

    .b2048-card {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 10px 12px;
      border-radius: 18px;
      background: rgba(15, 23, 42, 0.80);
      min-width: 0;
      min-height: 0;
      overflow: hidden;
    }
    .b2048-card.b2048-compact {
      gap: 5px;
      padding: 7px 9px;
      border-radius: 14px;
    }
    .b2048-card.b2048-leader {
      border: 2px solid rgba(251, 191, 36, 0.94);
      box-shadow: 0 10px 28px rgba(251, 191, 36, 0.24), inset 0 0 20px rgba(251, 191, 36, 0.1);
    }
    .b2048-card.b2048-stuck {
      border: 2px solid rgba(244, 63, 94, 0.72);
      box-shadow: 0 8px 20px rgba(0, 0, 0, 0.28);
    }
    .b2048-card.b2048-normal {
      border: 1.5px solid rgba(255, 255, 255, 0.16);
      box-shadow: 0 8px 20px rgba(0, 0, 0, 0.26);
    }
    .b2048-card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      min-width: 0;
    }
    .b2048-player-info {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      flex: 1 1 auto;
    }
    .b2048-rank-pill {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 24px;
      height: 24px;
      padding: 0 5px;
      border-radius: 999px;
      font-weight: 900;
      font-size: 12px;
      flex-shrink: 0;
    }
    .b2048-player-name {
      font-weight: 900;
      font-size: 14px;
      line-height: 1.2;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      white-space: normal;
      word-break: break-word;
      color: #f8fafc;
      min-width: 0;
    }
    .b2048-compact .b2048-player-name {
      font-size: 13px;
    }
    .b2048-board-wrap {
      flex: 0 0 auto;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      min-width: 0;
    }
    .b2048-board {
      width: min(100%, var(--b2048-board-max, 240px));
      aspect-ratio: 1 / 1;
      height: auto;
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      grid-template-rows: repeat(4, minmax(0, 1fr));
      gap: 5px;
      padding: 6px;
      border-radius: 14px;
      background: rgba(15, 23, 42, 0.68);
      border: 1px solid rgba(255, 255, 255, 0.14);
      box-sizing: border-box;
    }
    .b2048-compact .b2048-board {
      gap: 3px;
      padding: 4px;
      border-radius: 10px;
    }
    .b2048-cell {
      aspect-ratio: 1 / 1;
      min-width: 0;
      min-height: 0;
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 8px;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
      line-height: 1;
      overflow: hidden;
    }
    .b2048-compact .b2048-cell {
      border-radius: 6px;
    }
    .b2048-solo-card .b2048-board {
      --b2048-board-max: min(330px, 58cqh);
      gap: 7px;
      padding: 8px;
    }
    .b2048-multi-cols-2 .b2048-board { --b2048-board-max: min(290px, 52cqh); }
    .b2048-multi-cols-3 .b2048-board { --b2048-board-max: min(220px, 44cqh); }
    .b2048-multi-cols-4 .b2048-board { --b2048-board-max: min(176px, 38cqh); }
    .b2048-card.b2048-compact .b2048-board { --b2048-board-max: min(132px, 28cqh); }

    .b2048-card-foot {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 6px;
      flex: 0 0 auto;
    }
    .b2048-score-val {
      font-size: 24px;
      font-weight: 900;
      line-height: 1;
      font-variant-numeric: tabular-nums;
    }
    .b2048-compact .b2048-score-val {
      font-size: 17px;
    }
    .b2048-timer-pill {
      min-width: 72px;
      text-align: center;
      padding: 4px 12px;
      border-radius: 14px;
      font-size: 22px;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
      line-height: 1.15;
    }
    .b2048-footer-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 4px 12px;
      font-size: 12px;
      font-weight: 800;
      color: rgba(226, 232, 240, 0.85);
    }

    @container party-stage (max-height: 580px) {
      .b2048-solo-card .b2048-board { --b2048-board-max: min(290px, 56cqh); }
      .b2048-card.b2048-compact .b2048-board { --b2048-board-max: min(126px, 26cqh); }
      .b2048-timer-pill { font-size: 19px; padding: 3px 10px; min-width: 64px; }
    }

    @container party-stage (max-width: 560px) {
      .b2048-stage-root .ps-header {
        padding-right: 10px;
      }
      .b2048-solo-hero {
        order: -1;
      }
      .b2048-solo-card {
        padding: 8px 10px;
        gap: 6px;
      }
      .b2048-solo-card .b2048-board {
        --b2048-board-max: min(260px, 48cqh);
        gap: 5px;
        padding: 6px;
      }
      .b2048-multi-cols-3,
      .b2048-multi-cols-4 {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .b2048-multi-cols-2 .b2048-board,
      .b2048-multi-cols-3 .b2048-board,
      .b2048-multi-cols-4 .b2048-board,
      .b2048-card.b2048-compact .b2048-board {
        --b2048-board-max: 140px;
      }
      .b2048-footer-row {
        justify-content: center;
        text-align: center;
        font-size: 11px;
      }
    }
    @container party-stage (max-width: 560px) and (max-height: 500px) {
      .b2048-solo-card .b2048-board {
        --b2048-board-max: min(188px, 44cqh);
        gap: 4px;
        padding: 5px;
      }
      .b2048-score-val {
        font-size: 19px;
      }
    }
  `
  document.head.appendChild(style)
}

function gridColumnsForCount(count: number): number {
  if (count <= 1) return 1
  if (count === 2) return 2
  if (count === 3) return 3
  if (count === 4) return 4
  if (count <= 6) return 3
  return 4
}

function create(ctx: GameContext): MiniGame {
  const engine = new Battle2048Engine(
    ctx.players,
    {
      durationSec: ctx.options?.durationSec ?? 120,
      targetTile: ctx.options?.targetTile ?? 2048,
    },
    ctx.random,
  )

  let backdrop: ReturnType<typeof mountPartyBackdrop> | null = null
  let root: HTMLElement | null = null
  let dirty = true
  let lastRenderAt = 0
  let lastBroadcastSec = -1
  let lastSoundAt = 0
  let finished = false

  function syncPlayer(playerId: string) {
    ctx.sendToPlayers({ battle2048View: engine.playerView(playerId) }, [playerId])
  }

  function syncAllPlayers() {
    for (const p of ctx.players) {
      syncPlayer(p.id)
    }
  }

  function renderBoardCells(
    grid: number[][],
    lastSpawn: [number, number] | null,
    lastMerged: Array<[number, number]>,
    compact: boolean,
    isSolo: boolean,
  ): string {
    const mergedSet = new Set(lastMerged.map(([r, c]) => `${r},${c}`))
    let html = ''
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const val = grid[r][c]
        const st = getTileStyle(val)
        const isMerged = mergedSet.has(`${r},${c}`)
        const isSpawn = lastSpawn !== null && lastSpawn[0] === r && lastSpawn[1] === c
        const fontSize = compact
          ? (val >= 1024 ? '10px' : val >= 128 ? '12px' : '14px')
          : isSolo
            ? (val >= 1024 ? 'clamp(12px, 3.2cqw, 20px)' : val >= 128 ? 'clamp(14px, 3.8cqw, 24px)' : 'clamp(16px, 4.4cqw, 28px)')
            : (val >= 1024 ? '12px' : val >= 128 ? '15px' : '19px')
        const ring = isMerged
          ? 'box-shadow:0 0 0 2px #fef08a,' + (st.glow ?? '0 0 12px rgba(254,240,138,0.65)') + ';'
          : isSpawn
            ? 'box-shadow:0 0 0 2px rgba(103,232,249,0.75);'
            : st.glow
              ? `box-shadow:${st.glow};`
              : ''
        const border = st.border ? `border:1.5px solid ${st.border};` : 'border:1px solid rgba(255,255,255,0.06);'
        html += `<div class="b2048-cell" style="background:${st.bg};color:${st.fg};font-size:${fontSize};${border}${ring}">${val > 0 ? val : ''}</div>`
      }
    }
    return html
  }

  function renderPlayerCard(p: typeof ctx.players[number], rank: number, compact: boolean, isSolo: boolean): string {
    const st = engine.boards.get(p.id)!
    const isFirst = rank === 1
    const maxTileStyle = getTileStyle(st.maxTile)
    const stateCls = isFirst ? 'b2048-leader' : st.stuck ? 'b2048-stuck' : 'b2048-normal'
    const cardCls = ['b2048-card', stateCls, compact ? 'b2048-compact' : '', isSolo ? 'b2048-solo-card' : ''].filter(Boolean).join(' ')
    const badgeHtml = st.isFirstToTarget
      ? `<span class="ps-badge" style="background:#fbbf24;color:#1e1b4b;font-size:10px;padding:1px 6px;">👑首達+${MILESTONE_BONUS}</span>`
      : st.reachedTarget
        ? '<span class="ps-badge" style="background:rgba(16,185,129,0.85);color:#fff;font-size:10px;padding:1px 6px;">🎯達標</span>'
        : st.stuck
          ? '<span class="ps-badge" style="background:rgba(244,63,94,0.88);color:#fff;font-size:10px;padding:1px 6px;">😅卡死</span>'
          : !st.online
            ? '<span class="ps-badge" style="background:rgba(100,116,139,0.75);color:#fff;font-size:10px;padding:1px 6px;">離線</span>'
            : ''

    return `
      <section class="${cardCls}">
        <div class="b2048-card-head">
          <div class="b2048-player-info">
            <span class="b2048-rank-pill" style="background:${isFirst ? '#fbbf24' : 'rgba(255,255,255,0.14)'};color:${isFirst ? '#1e1b4b' : '#f1f5f9'};">${isFirst ? '👑' : `#${rank}`}</span>
            ${renderAvatarHtml(p, {
              size: 30,
              view: 'head',
              glow: isFirst,
              ringColor: isFirst ? '#fbbf24' : p.hex,
            })}
            <span class="b2048-player-name">${escapePartyHtml(p.name)}</span>
          </div>
          <div style="flex-shrink:0;display:flex;align-items:center;gap:4px;">${badgeHtml}</div>
        </div>

        <div class="b2048-board-wrap">
          <div class="b2048-board">
            ${renderBoardCells(st.grid, st.lastSpawn, st.lastMerged, compact, isSolo)}
          </div>
        </div>

        <div class="b2048-card-foot">
          <div>
            <div style="font-size:10px;font-weight:800;letter-spacing:.06em;color:rgba(226,232,240,0.68);">總分</div>
            <div class="b2048-score-val" style="color:${isFirst ? '#fde047' : '#fbbf24'};">${st.score}</div>
          </div>
          <div style="display:flex;flex-direction:column;align-items:flex-end;gap:2px;">
            <span class="ps-badge" style="padding:1px 8px;font-size:${compact ? '10px' : '11px'};background:${maxTileStyle.bg};color:${maxTileStyle.fg};">最高 ${st.maxTile}</span>
            <span style="font-size:10px;font-weight:700;color:rgba(203,213,225,0.75);white-space:nowrap;">步數 ${st.moves}${st.resets > 0 ? ` · 重置 ${st.resets}` : ''}</span>
          </div>
        </div>
      </section>`
  }

  function render() {
    if (!root) return
    ensurePartyStageStyles()
    ensureStyles()

    const count = ctx.players.length
    const isSolo = count <= 1
    const cols = gridColumnsForCount(count)
    const compact = count > 4
    const ranked = engine.rankedPlayers()
    const places = engine.placesOf(ranked)
    const rankMap = new Map<string, number>()
    ranked.forEach((p, idx) => rankMap.set(p.id, places[idx]))
    const leader = ranked[0]
    const leaderScore = leader ? (engine.boards.get(leader.id)?.score ?? 0) : 0
    const secLeft = Math.ceil(engine.remainingSec)
    const urgent = engine.phase === 'playing' && secLeft <= 10

    root.setAttribute('data-b2048-leader-score', String(leaderScore))

    const milestoneBanner = engine.lastMilestone
      ? `<div class="b2048-milestone">
          👑 ${escapePartyHtml(engine.lastMilestone.playerName)} 率先合成 ${engine.lastMilestone.targetTile}！獲得 +${engine.lastMilestone.bonus} 分獎勵！
        </div>`
      : ''

    let mainStageHtml = ''
    if (isSolo && ctx.players[0]) {
      const soloPlayer = ctx.players[0]
      const soloState = engine.boards.get(soloPlayer.id)!
      const spotlightHtml = renderSpotlightCardHtml(soloPlayer, {
        label: soloState.stuck ? '盤面卡住囉' : soloState.reachedTarget ? '目標達成！' : '挑戰主角',
        subtitle: `最高方塊 ${soloState.maxTile}｜步數 ${soloState.moves}`,
        badge: `${soloState.score} 分`,
        view: 'full',
        layout: 'hero',
        size: 'md',
        accentColor: soloState.stuck ? '#fb7185' : soloState.reachedTarget ? '#34d399' : '#fbbf24',
        glow: true,
        grayscale: soloState.stuck,
      })
      mainStageHtml = `
        <div class="ps-split-stage b2048-solo-wrap">
          ${renderPlayerCard(soloPlayer, 1, false, true)}
          <aside class="b2048-solo-hero">
            ${spotlightHtml}
          </aside>
        </div>`
    } else {
      const cards = ctx.players
        .map((p) => renderPlayerCard(p, rankMap.get(p.id) ?? count, compact, false))
        .join('')
      mainStageHtml = `
        <div class="b2048-multi-grid b2048-multi-cols-${cols}">
          ${cards}
        </div>`
    }

    root.innerHTML = `
      <header class="ps-header">
        <div class="ps-header-group">
          <span class="ps-badge" style="background:linear-gradient(135deg,#fbbf24,#f97316);color:#1e1b4b;box-shadow:0 4px 14px rgba(249,115,22,0.38);">🔢 ${isSolo ? '2048 挑戰' : '多人 2048 競速'}</span>
          <span class="ps-badge" style="background:rgba(15,23,42,0.58);border:1px solid rgba(251,191,36,0.45);color:#fde68a;">🎯 目標 ${engine.opts.targetTile}${isSolo ? '' : ` · 首達 +${MILESTONE_BONUS}`}</span>
          ${!isSolo && leader ? `<span class="ps-badge" style="background:rgba(15,23,42,0.56);border:1px solid rgba(255,255,255,0.18);color:#e2e8f0;">👑 ${escapePartyHtml(leader.name)}（${leaderScore}）</span>` : ''}
        </div>
        <div class="ps-header-group">
          <div class="b2048-timer-pill" style="background:${urgent ? 'rgba(225,29,72,0.92)' : 'rgba(15,23,42,0.66)'};border:2px solid ${urgent ? '#fda4af' : 'rgba(56,189,248,0.48)'};box-shadow:${urgent ? '0 0 18px rgba(225,29,72,0.65)' : 'none'};">
            ${engine.phase === 'ended' ? '結束' : `${secLeft}s`}
          </div>
        </div>
      </header>

      <main class="ps-main">
        <div class="ps-center">
          ${milestoneBanner}
          ${mainStageHtml}
        </div>
      </main>

      <footer class="ps-footer">
        <div class="b2048-footer-row">
          <span>📱 滑動盤面或點擊方向鍵合併方塊</span>
          <span>卡死時點「🔄 重置盤面」保留總分繼續衝分</span>
        </div>
      </footer>
    `
  }

  function finishNow() {
    if (finished) return
    finished = true
    engine.finish()
    syncAllPlayers()
    render()
    ctx.audio.stopBgm?.()
    ctx.audio.finish()
    ctx.end()
  }

  return {
    initialize() {
      ensurePartyStageStyles()
      ensureStyles()
      backdrop = mountPartyBackdrop(ctx, {
        bgA: [0.07, 0.08, 0.22],
        bgB: [0.22, 0.09, 0.34],
        accent: [0.98, 0.62, 0.18],
      })
      root = document.createElement('div')
      root.className = 'ps-root b2048-stage-root'
      root.setAttribute('data-testid', 'b2048-stage')
      root.setAttribute('data-b2048-leader-score', '0')
      ctx.stage.appendChild(root)
      render()
    },
    start() {
      ctx.audio.startBgm?.(112, { mood: 'chill', volume: 0.44 })
      ctx.audio.go()
      syncAllPlayers()
      dirty = true
      render()
    },
    onPlayerInput(input: PlayerInput) {
      if (finished) return
      if (input.inputType === 'move') {
        const dir = input.inputData?.dir
        if (!isValidDirection(dir)) return
        const outcome = engine.move(input.playerId, dir)
        if (!outcome.moved) return
        const now = ctx.now()
        if (outcome.firstToTargetNow) {
          ctx.audio.victory()
        } else if (outcome.reachedTargetNow || outcome.gained >= 128) {
          if (now - lastSoundAt >= 80) {
            lastSoundAt = now
            ctx.audio.score()
          }
        } else if (outcome.gained > 0 && now - lastSoundAt >= 90) {
          lastSoundAt = now
          ctx.audio.tick()
        }
        syncPlayer(input.playerId)
        dirty = true
      } else if (input.inputType === 'reset') {
        if (engine.resetBoard(input.playerId)) {
          ctx.audio.whoosh()
          syncPlayer(input.playerId)
          dirty = true
        }
      }
    },
    update(dt: number) {
      if (finished) return
      if (ctx.gameTime() >= ctx.duration - 2) {
        finishNow()
        return
      }
      if (engine.tick(dt)) {
        finishNow()
        return
      }
      const sec = Math.ceil(engine.remainingSec)
      if (sec !== lastBroadcastSec) {
        lastBroadcastSec = sec
        syncAllPlayers()
        dirty = true
      }
      const now = ctx.now()
      if (dirty && now - lastRenderAt >= 60) {
        dirty = false
        lastRenderAt = now
        render()
      }
    },
    pause() { ctx.audio.pauseBgm?.() },
    resume() { ctx.audio.resumeBgm?.() },
    onPlayerDisconnected(playerId: string) {
      engine.setOnline(playerId, false)
      dirty = true
    },
    onPlayerReconnected(playerId: string) {
      engine.setOnline(playerId, true)
      dirty = true
    },
    getResult(): GameResult | null {
      if (!finished) return null
      return engine.getResult()
    },
    destroy() {
      ctx.audio.stopBgm?.()
      backdrop?.destroy()
      backdrop = null
      root?.remove()
      root = null
    },
  }
}

export default defineGame({
  gameId: '312-battle-2048',
  instructions: [
    '每人手機擁有獨立 4×4 盤面，可滑動螢幕、按方向按鈕或鍵盤方向鍵合併相同數字方塊',
    '率先合成目標方塊（預設 2048）可獲得 +500 里程碑獎勵，大螢幕即時轉播全場進度與皇冠排名',
    '盤面卡死無合法移動時，可點擊「🔄 重置盤面」保留目前總分繼續衝分，時間到最高分勝',
  ],
  thumbnail: '🔢',
  controller: { type: 'touchpad', battle2048Pad: true },
  scoring: { unit: '分' },
  create,
})
