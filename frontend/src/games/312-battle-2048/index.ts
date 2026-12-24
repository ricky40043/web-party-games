import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import { Battle2048Engine, GRID_SIZE, MILESTONE_BONUS, getTileStyle, isValidDirection } from './logic'

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch))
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

  function renderBoardCells(grid: number[][], lastSpawn: [number, number] | null, lastMerged: Array<[number, number]>, compact: boolean): string {
    const mergedSet = new Set(lastMerged.map(([r, c]) => `${r},${c}`))
    let html = ''
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const val = grid[r][c]
        const st = getTileStyle(val)
        const isMerged = mergedSet.has(`${r},${c}`)
        const isSpawn = lastSpawn !== null && lastSpawn[0] === r && lastSpawn[1] === c
        const fontSize = compact
          ? (val >= 1024 ? '14px' : val >= 128 ? '16px' : '19px')
          : (val >= 1024 ? '18px' : val >= 128 ? '22px' : '28px')
        const ring = isMerged
          ? 'box-shadow:0 0 0 2px #fef08a,' + (st.glow ?? '0 0 12px rgba(254,240,138,0.65)') + ';'
          : isSpawn
            ? 'box-shadow:0 0 0 2px rgba(103,232,249,0.75);'
            : st.glow
              ? `box-shadow:${st.glow};`
              : ''
        const border = st.border ? `border:1.5px solid ${st.border};` : 'border:1px solid rgba(255,255,255,0.06);'
        html += `<div style="display:flex;align-items:center;justify-content:center;border-radius:${compact ? '8px' : '10px'};font-weight:900;font-variant-numeric:tabular-nums;background:${st.bg};color:${st.fg};font-size:${fontSize};line-height:1;${border}${ring}">${val > 0 ? val : ''}</div>`
      }
    }
    return html
  }

  function render() {
    if (!root) return
    const count = ctx.players.length
    const cols = gridColumnsForCount(count)
    const compact = count > 4
    const ranked = engine.rankedPlayers()
    const rankMap = new Map<string, number>()
    ranked.forEach((p, idx) => rankMap.set(p.id, idx + 1))
    const leader = ranked[0]
    const leaderScore = leader ? (engine.boards.get(leader.id)?.score ?? 0) : 0
    const secLeft = Math.ceil(engine.remainingSec)
    const urgent = engine.phase === 'playing' && secLeft <= 10

    const cards = ctx.players
      .map((p) => {
        const st = engine.boards.get(p.id)!
        const rank = rankMap.get(p.id) ?? count
        const isFirst = rank === 1
        const maxTileStyle = getTileStyle(st.maxTile)
        const cardBorder = isFirst
          ? '2px solid rgba(251,191,36,0.92)'
          : st.stuck
            ? '2px solid rgba(244,63,94,0.72)'
            : '1.5px solid rgba(255,255,255,0.18)'
        const cardGlow = isFirst
          ? '0 12px 32px rgba(251,191,36,0.22), inset 0 0 24px rgba(251,191,36,0.08)'
          : '0 8px 24px rgba(0,0,0,0.28)'
        const badgeHtml = st.isFirstToTarget
          ? `<span style="background:#fbbf24;color:#1e1b4b;font-weight:900;font-size:11px;padding:2px 8px;border-radius:999px;">👑首達+${MILESTONE_BONUS}</span>`
          : st.reachedTarget
            ? '<span style="background:rgba(16,185,129,0.85);color:#fff;font-weight:900;font-size:11px;padding:2px 8px;border-radius:999px;">🎯達標</span>'
            : st.stuck
              ? '<span style="background:rgba(244,63,94,0.88);color:#fff;font-weight:900;font-size:11px;padding:2px 8px;border-radius:999px;">😅卡死</span>'
              : !st.online
                ? '<span style="background:rgba(100,116,139,0.75);color:#fff;font-weight:900;font-size:11px;padding:2px 8px;border-radius:999px;">離線</span>'
                : ''

        return `
          <div style="display:flex;flex-direction:column;gap:${compact ? '8px' : '12px'};padding:${compact ? '10px 12px' : '14px 16px'};border-radius:20px;background:rgba(15,23,42,0.56);backdrop-filter:blur(10px);border:${cardBorder};box-shadow:${cardGlow};min-width:0;min-height:0;overflow:hidden;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0;">
              <div style="display:flex;align-items:center;gap:8px;min-width:0;flex:1;">
                <span style="display:inline-flex;align-items:center;justify-content:center;min-width:28px;height:28px;padding:0 7px;border-radius:999px;font-weight:900;font-size:14px;background:${isFirst ? '#fbbf24' : 'rgba(255,255,255,0.14)'};color:${isFirst ? '#1e1b4b' : '#f1f5f9'};flex:none;">
                  ${isFirst ? '👑' : `#${rank}`}
                </span>
                <span style="width:12px;height:12px;border-radius:999px;background:${p.hex};flex:none;box-shadow:0 0 8px ${p.hex};"></span>
                <span style="font-weight:900;font-size:${compact ? '15px' : '18px'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#f8fafc;">${escapeHtml(p.emoji)} ${escapeHtml(p.name)}</span>
              </div>
              <div style="flex:none;display:flex;align-items:center;gap:6px;">${badgeHtml}</div>
            </div>

            <div style="flex:1;min-height:0;display:flex;align-items:center;justify-content:center;">
              <div style="aspect-ratio:1/1;height:100%;max-width:100%;display:grid;grid-template-columns:repeat(4,1fr);grid-template-rows:repeat(4,1fr);gap:${compact ? '5px' : '7px'};padding:${compact ? '6px' : '8px'};border-radius:14px;background:rgba(15,23,42,0.62);border:1px solid rgba(255,255,255,0.12);box-sizing:border-box;">
                ${renderBoardCells(st.grid, st.lastSpawn, st.lastMerged, compact)}
              </div>
            </div>

            <div style="display:flex;align-items:flex-end;justify-content:space-between;gap:8px;flex:none;">
              <div>
                <div style="font-size:11px;font-weight:800;letter-spacing:.08em;color:rgba(226,232,240,0.68);">總分</div>
                <div style="font-size:${compact ? '22px' : '30px'};font-weight:900;line-height:1;font-variant-numeric:tabular-nums;color:${isFirst ? '#fde047' : '#fbbf24'};">${st.score}</div>
              </div>
              <div style="display:flex;flex-direction:column;align-items:flex-end;gap:3px;">
                <span style="padding:2px 10px;border-radius:999px;font-size:${compact ? '12px' : '14px'};font-weight:900;background:${maxTileStyle.bg};color:${maxTileStyle.fg};">最高 ${st.maxTile}</span>
                <span style="font-size:11px;font-weight:700;color:rgba(203,213,225,0.72);">步數 ${st.moves}${st.resets > 0 ? ` · 重置 ${st.resets}` : ''}</span>
              </div>
            </div>
          </div>`
      })
      .join('')

    const milestoneBanner = engine.lastMilestone
      ? `<div style="display:inline-flex;align-items:center;gap:10px;padding:7px 20px;border-radius:999px;background:linear-gradient(90deg,rgba(251,191,36,0.9),rgba(245,158,11,0.9));color:#1e1b4b;font-weight:900;font-size:17px;box-shadow:0 8px 24px rgba(245,158,11,0.4);">
          👑 ${escapeHtml(engine.lastMilestone.playerName)} 率先合成 ${engine.lastMilestone.targetTile}！獲得 +${engine.lastMilestone.bonus} 分獎勵！
        </div>`
      : ''

    root.innerHTML = `
      <div data-testid="b2048-stage" data-b2048-leader-score="${leaderScore}" style="position:absolute;inset:0;display:flex;flex-direction:column;gap:14px;padding:22px 28px 22px 28px;background:rgba(15,23,42,0.40);color:#fff;font-family:system-ui,-apple-system,sans-serif;box-sizing:border-box;overflow:hidden;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;padding-right:76px;flex:none;">
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
            <span style="background:linear-gradient(135deg,#fbbf24,#f97316);color:#1e1b4b;font-weight:900;padding:8px 18px;border-radius:999px;font-size:20px;box-shadow:0 4px 16px rgba(249,115,22,0.4);">🔢 多人 2048 競速</span>
            <span style="background:rgba(15,23,42,0.55);border:1px solid rgba(251,191,36,0.45);color:#fde68a;padding:7px 16px;border-radius:999px;font-weight:800;font-size:16px;">🎯 目標 ${engine.opts.targetTile} · 首達 +${MILESTONE_BONUS}</span>
            ${leader ? `<span style="background:rgba(15,23,42,0.52);border:1px solid rgba(255,255,255,0.18);color:#e2e8f0;padding:7px 14px;border-radius:999px;font-weight:800;font-size:15px;">👑 領先：${escapeHtml(leader.name)}（${leaderScore}）</span>` : ''}
          </div>
          <div style="display:flex;align-items:center;gap:12px;">
            <div style="min-width:96px;text-align:center;padding:6px 18px;border-radius:18px;font-size:34px;font-weight:900;font-variant-numeric:tabular-nums;background:${urgent ? 'rgba(225,29,72,0.92)' : 'rgba(15,23,42,0.62)'};border:2px solid ${urgent ? '#fda4af' : 'rgba(56,189,248,0.45)'};box-shadow:${urgent ? '0 0 22px rgba(225,29,72,0.65)' : 'none'};">
              ${engine.phase === 'ended' ? '結束' : `${secLeft}s`}
            </div>
          </div>
        </div>

        ${milestoneBanner ? `<div style="display:flex;justify-content:center;flex:none;">${milestoneBanner}</div>` : ''}

        <div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));grid-auto-rows:minmax(0,1fr);gap:${compact ? '12px' : '16px'};">
          ${cards}
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;flex:none;font-size:14px;font-weight:800;color:rgba(226,232,240,0.82);padding:0 4px;">
          <span>📱 在手機滑動盤面或點擊方向鍵合併方塊</span>
          <span>卡死時點「🔄 重置盤面」保留總分繼續衝分</span>
        </div>
      </div>
    `
  }

  function finishNow() {
    if (finished) return
    finished = true
    engine.finish()
    syncAllPlayers()
    render()
    ctx.audio.finish()
    ctx.end()
  }

  return {
    initialize() {
      backdrop = mountPartyBackdrop(ctx, {
        bgA: [0.07, 0.08, 0.22],
        bgB: [0.22, 0.09, 0.34],
        accent: [0.98, 0.62, 0.18],
      })
      root = document.createElement('div')
      root.style.cssText = 'position:absolute;inset:0;z-index:10;'
      ctx.stage.appendChild(root)
      render()
    },
    start() {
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
    pause() {},
    resume() {},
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
