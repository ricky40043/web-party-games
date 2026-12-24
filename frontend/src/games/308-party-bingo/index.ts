import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import { PartyBingoEngine } from './logic'

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch))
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

  let backdrop: { canvas: HTMLCanvasElement; destroy: () => void } | null = null
  let styleEl: HTMLStyleElement | null = null
  let root: HTMLElement | null = null
  let lastSec = -1
  let lastBallSeq = -1
  let finished = false

  function syncPlayers() {
    for (const p of ctx.players) {
      const view = engine.playerView(p.id)
      if (view) {
        ctx.sendToPlayers({ partyBingoView: view }, [p.id])
      }
    }
  }

  function render() {
    if (!root) return
    const latest = engine.latestNumber
    const isFinished = engine.phase === 'finished'
    const winner = engine.winnerId ? engine.getPlayer(engine.winnerId) : null
    const recent = engine.calledNumbers.slice(-5, -1).reverse()
    const wishes = engine.wishLeaderboard().slice(0, 6)
    const wishMap = new Map(engine.wishLeaderboard().map((w) => [w.number, w.count]))
    const board = engine.leaderboard()
    const shouldPop = lastBallSeq !== engine.lastCalledAtSeq && latest !== null
    lastBallSeq = engine.lastCalledAtSeq

    const countText = engine.poolRemaining > 0
      ? `下次開號 ${Math.max(0, Math.ceil(engine.nextCallIn))}s`
      : `補劃倒數 ${Math.max(0, Math.ceil(engine.graceRemaining))}s`

    // 號碼牆（4×4 或 5×5 玻璃彩球）
    const wallBalls = Array.from({ length: engine.maxNumber }, (_, i) => {
      const num = i + 1
      const called = engine.calledSet.has(num)
      const isLatest = latest === num
      const wishCount = wishMap.get(num) ?? 0
      const bg = isLatest
        ? 'background:radial-gradient(circle at 30% 28%,#fef08a 0%,#f59e0b 55%,#ea580c 100%);color:#0f172a;border:3px solid #fff;box-shadow:0 0 26px rgba(251,191,36,.85);transform:scale(1.07);'
        : called
          ? 'background:radial-gradient(circle at 30% 30%,rgba(52,211,153,.95) 0%,rgba(13,148,136,.88) 72%,rgba(15,118,110,.95) 100%);color:#fff;border:2px solid rgba(167,243,208,.75);box-shadow:0 6px 16px rgba(16,185,129,.35);'
          : wishCount > 0
            ? 'background:rgba(192,132,252,.22);color:#f5d0fe;border:2px dashed rgba(232,121,249,.8);'
            : 'background:rgba(255,255,255,.08);color:rgba(255,255,255,.45);border:1px solid rgba(255,255,255,.14);'
      const badge = !called && wishCount > 0
        ? `<span style="position:absolute;top:-6px;right:-6px;min-width:20px;height:20px;padding:0 5px;border-radius:999px;background:#e879f9;color:#0f172a;font-size:11px;font-weight:900;display:grid;place-items:center;">${wishCount}</span>`
        : ''
      return `<div style="position:relative;aspect-ratio:1/1;border-radius:999px;display:grid;place-items:center;font-size:${engine.boardSize === 5 ? 'clamp(18px,2vw,28px)' : 'clamp(22px,2.4vw,34px)'};font-weight:900;${bg}">${num}${badge}</div>`
    }).join('')

    // 全場即時連線數排行榜與進度條
    const rankRows = board
      .map((row) => {
        const pct = Math.min(100, Math.round((row.lines / engine.targetLines) * 100))
        const cellPct = Math.min(100, Math.round((row.markedCount / engine.maxNumber) * 100))
        const medal = row.isWinner ? '👑' : row.rank === 1 ? '🥇' : row.rank === 2 ? '🥈' : row.rank === 3 ? '🥉' : `#${row.rank}`
        const glow = row.isWinner
          ? 'border:2px solid #fbbf24;box-shadow:0 0 24px rgba(251,191,36,.4);background:rgba(251,191,36,.16);'
          : 'border:1px solid rgba(255,255,255,.16);background:rgba(15,23,42,.48);'
        return `
          <div style="display:flex;flex-direction:column;gap:8px;padding:12px 14px;border-radius:18px;opacity:${row.online ? '1' : '0.55'};${glow}">
            <div style="display:flex;align-items:center;gap:10px;">
              <span style="min-width:30px;text-align:center;font-size:18px;font-weight:900;">${medal}</span>
              <span style="width:36px;height:36px;border-radius:999px;background:${escapeHtml(row.hex)};display:grid;place-items:center;font-size:18px;flex-shrink:0;box-shadow:0 0 12px rgba(0,0,0,.35);">${escapeHtml(row.emoji)}</span>
              <div style="min-width:0;flex:1;">
                <div style="font-size:17px;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(row.name)}${row.online ? '' : '（離線）'}</div>
                <div style="font-size:12px;font-weight:700;color:rgba(255,255,255,.7);">已劃 ${row.markedCount}/${engine.maxNumber} 格${row.wishNumber !== null ? `・喊 ${row.wishNumber} 號` : ''}</div>
              </div>
              <div style="text-align:right;flex-shrink:0;">
                <div style="font-size:18px;font-weight:900;color:#6ee7b7;">${row.lines}/${engine.targetLines} 線</div>
                <div style="font-size:13px;font-weight:800;color:#fde68a;">${row.score} 分</div>
              </div>
            </div>
            <div style="position:relative;height:10px;border-radius:999px;background:rgba(255,255,255,.12);overflow:hidden;">
              <div style="position:absolute;inset:0 auto 0 0;width:${cellPct}%;background:rgba(56,189,248,.35);border-radius:999px;"></div>
              <div style="position:relative;height:100%;width:${pct}%;background:linear-gradient(90deg,#10b981,#fbbf24);border-radius:999px;"></div>
            </div>
          </div>`
      })
      .join('')

    const wishChips = wishes.length > 0
      ? wishes
          .map(
            (w) => `<span style="display:inline-flex;align-items:center;gap:5px;padding:6px 12px;border-radius:999px;background:rgba(232,121,249,.22);border:1px solid rgba(232,121,249,.55);font-size:15px;font-weight:900;color:#fae8ff;">📣 ${w.number} 號<small style="color:#fde68a;">×${w.count}</small></span>`,
          )
          .join('')
      : '<span style="font-size:14px;font-weight:700;color:rgba(255,255,255,.55);">點擊手機未開格可許願喊號</span>'

    const recentHtml = recent.length > 0
      ? recent
          .map(
            (n) => `<div style="width:46px;height:46px;border-radius:999px;background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.3);display:grid;place-items:center;font-size:19px;font-weight:900;">${n}</div>`,
          )
          .join('')
      : '<span style="font-size:14px;opacity:.55;font-weight:700;">開球歷史將顯示於此</span>'

    root.innerHTML = `
      <div style="position:absolute;inset:0;display:flex;flex-direction:column;gap:18px;padding:24px 36px;background:linear-gradient(155deg,rgba(15,23,42,0.52) 0%,rgba(30,27,75,0.44) 55%,rgba(15,23,42,0.58) 100%);color:#fff;font-family:system-ui,-apple-system,sans-serif;box-sizing:border-box;overflow:hidden;">
        <!-- 頂部 HUD -->
        <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;padding-right:76px;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <span style="background:linear-gradient(135deg,#f59e0b,#ea580c);color:#0f172a;font-weight:900;padding:8px 18px;border-radius:999px;font-size:20px;box-shadow:0 6px 20px rgba(245,158,11,.35);">🎱 多人賓果大作戰</span>
            <span style="background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.18);backdrop-filter:blur(8px);padding:8px 14px;border-radius:999px;font-weight:800;font-size:16px;">${engine.boardSize}×${engine.boardSize} 賓果卡</span>
            <span style="background:rgba(16,185,129,.22);border:1px solid rgba(16,185,129,.45);color:#a7f3d0;padding:8px 14px;border-radius:999px;font-weight:800;font-size:16px;">目標 ${engine.targetLines} 條連線</span>
            <span style="background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.18);padding:8px 14px;border-radius:999px;font-weight:800;font-size:16px;">已開 ${engine.calledNumbers.length} / ${engine.maxNumber} 球</span>
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            ${!isFinished ? `<div style="font-size:20px;font-weight:900;padding:8px 16px;border-radius:14px;background:rgba(15,23,42,.58);border:1px solid rgba(251,191,36,.4);color:#fde68a;">${countText}</div>` : ''}
            ${!isFinished && engine.poolRemaining > 0 ? '<button data-act="call_next" data-testid="bingo-host-call" style="cursor:pointer;border:none;border-radius:14px;padding:10px 18px;font-size:16px;font-weight:900;background:#10b981;color:#0f172a;box-shadow:0 6px 18px rgba(16,185,129,.35);">🎲 立即開號</button>' : ''}
            ${!isFinished ? '<button data-act="finish" style="cursor:pointer;border:1px solid rgba(255,255,255,.28);border-radius:14px;padding:10px 14px;font-size:14px;font-weight:800;background:rgba(255,255,255,.1);color:#fff;">立即結算</button>' : ''}
          </div>
        </div>

        ${isFinished ? `
          <div style="text-align:center;font-size:clamp(22px,2.4vw,34px);font-weight:900;padding:14px 24px;border-radius:20px;background:rgba(251,191,36,.22);border:2px solid #fbbf24;color:#fef3c7;">
            🎉 BINGO 結算！冠軍：${escapeHtml(winner?.name ?? '—')}（${winner?.lines ?? 0} 條連線・${winner?.score ?? 0} 分）
          </div>
        ` : ''}

        <!-- 主內容三欄玻璃擬態舞台 -->
        <div style="flex:1;min-height:0;display:grid;grid-template-columns:minmax(270px,0.95fr) minmax(380px,1.35fr) minmax(290px,1fr);gap:20px;align-items:stretch;">
          <!-- 左：最新號碼球 -->
          <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:24px;border-radius:28px;background:rgba(15,23,42,0.44);border:1px solid rgba(255,255,255,0.16);backdrop-filter:blur(12px);">
            <div style="font-size:18px;font-weight:900;letter-spacing:2px;color:#fde68a;">${latest !== null ? '最新開出號碼' : '開球倒數準備'}</div>
            <div style="position:relative;width:210px;height:210px;display:grid;place-items:center;">
              <div style="position:absolute;inset:-8px;border-radius:999px;border:3px dashed rgba(251,191,36,.5);animation:pb-spin 18s linear infinite;"></div>
              <div style="width:196px;height:196px;border-radius:999px;display:grid;place-items:center;font-size:${latest !== null ? '92px' : '54px'};font-weight:900;color:${latest !== null ? '#0f172a' : '#e2e8f0'};background:${latest !== null ? 'radial-gradient(circle at 32% 28%,#ffffff 0%,#fef08a 18%,#f59e0b 58%,#c2410c 100%)' : 'radial-gradient(circle at 32% 28%,rgba(148,163,184,.5) 0%,rgba(51,65,85,.7) 65%,rgba(15,23,42,.9) 100%)'};box-shadow:0 20px 50px rgba(0,0,0,.55),0 0 42px ${latest !== null ? 'rgba(251,191,36,.6)' : 'rgba(56,189,248,.25)'};${shouldPop ? 'animation:pb-pop .45s cubic-bezier(.18,.8,.3,1.35);' : ''}">
                ${latest !== null ? latest : `${Math.max(0, Math.ceil(engine.nextCallIn))}`}
              </div>
            </div>
            <div style="display:flex;align-items:center;justify-content:center;gap:10px;min-height:48px;">${recentHtml}</div>
            <div style="width:100%;border-top:1px solid rgba(255,255,255,.12);padding-top:14px;display:flex;flex-direction:column;align-items:center;gap:10px;">
              <div style="font-size:13px;font-weight:800;color:#f0abfc;">全場許願想喊熱號</div>
              <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:8px;">${wishChips}</div>
            </div>
          </div>

          <!-- 中：已開號碼牆 -->
          <div style="display:flex;flex-direction:column;justify-content:center;gap:14px;padding:24px;border-radius:28px;background:rgba(15,23,42,0.44);border:1px solid rgba(255,255,255,0.16);backdrop-filter:blur(12px);">
            <div style="display:flex;align-items:center;justify-content:space-between;">
              <span style="font-size:18px;font-weight:900;color:#bae6fd;">📋 已開號碼牆</span>
              <span style="font-size:14px;font-weight:700;color:rgba(255,255,255,.65);">剩餘 ${engine.poolRemaining} 顆</span>
            </div>
            <div style="flex:1;min-height:0;display:grid;place-items:center;">
              <div style="width:100%;max-width:${engine.boardSize === 5 ? '500px' : '440px'};display:grid;grid-template-columns:repeat(${engine.boardSize},minmax(0,1fr));gap:${engine.boardSize === 5 ? '14px' : '18px'};">
                ${wallBalls}
              </div>
            </div>
          </div>

          <!-- 右：即時連線排行榜 -->
          <div style="display:flex;flex-direction:column;gap:12px;padding:22px;border-radius:28px;background:rgba(15,23,42,0.44);border:1px solid rgba(255,255,255,0.16);backdrop-filter:blur(12px);overflow:hidden;">
            <div style="display:flex;align-items:center;justify-content:space-between;">
              <span style="font-size:18px;font-weight:900;color:#a7f3d0;">🏆 即時連線排行</span>
              <span style="font-size:13px;font-weight:800;color:#fde68a;">+10/格・+100/線</span>
            </div>
            <div style="flex:1;min-height:0;display:flex;flex-direction:column;gap:10px;overflow-y:auto;">
              ${rankRows}
            </div>
          </div>
        </div>
      </div>
    `
  }

  function finishNow() {
    if (finished) return
    finished = true
    engine.forceFinish()
    syncPlayers()
    render()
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
      backdrop = mountPartyBackdrop(ctx, {
        bgA: [0.06, 0.09, 0.24],
        bgB: [0.22, 0.07, 0.34],
        accent: [0.98, 0.72, 0.22],
      })
      styleEl = document.createElement('style')
      styleEl.textContent = `
        @keyframes pb-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        @keyframes pb-pop { 0% { transform: scale(0.45); opacity: 0.4; } 70% { transform: scale(1.1); } 100% { transform: scale(1); opacity: 1; } }
      `
      ctx.stage.appendChild(styleEl)
      root = document.createElement('div')
      root.style.cssText = 'position:absolute;inset:0;z-index:10;'
      ctx.stage.appendChild(root)
      ctx.addListener(root, 'click', (e: MouseEvent) => {
        const target = (e.target as HTMLElement | null)?.closest('[data-act]') as HTMLElement | null
        const act = target?.dataset.act
        if (act) handleAction(act)
      })
      render()
    },
    start() {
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
