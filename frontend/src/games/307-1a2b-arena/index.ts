import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import { Arena1A2BEngine } from './logic'

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch))
}

function hitBadgeStyle(a: number, b: number, digits: number, hasGuess: boolean): string {
  if (!hasGuess) return 'background:rgba(148,163,184,0.22);color:#cbd5e1;'
  if (a === digits) return 'background:linear-gradient(135deg,#10b981,#06b6d4);color:#0f172a;'
  if (a >= digits - 1) return 'background:rgba(244,63,94,0.85);color:#fff;'
  if (a >= 1) return 'background:rgba(245,158,11,0.88);color:#0f172a;'
  if (b >= 2) return 'background:rgba(14,165,233,0.78);color:#0f172a;'
  return 'background:rgba(71,85,105,0.78);color:#f1f5f9;'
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

  let backdrop: ReturnType<typeof mountPartyBackdrop> | null = null
  let root: HTMLElement | null = null
  let lastBroadcastSec = -1
  let finished = false

  function remainingGameSec(): number {
    return Math.max(0, ctx.duration - ctx.gameTime())
  }

  function syncPlayers() {
    const rem = remainingGameSec()
    for (const p of ctx.players) {
      ctx.sendToPlayers({ arena1a2bView: engine.playerView(p.id, rem) }, [p.id])
    }
  }

  function render() {
    if (!root) return
    const cards = engine.publicBoard()
    const isSetup = engine.phase === 'setup'
    const isEnded = engine.phase === 'ended'
    const timerVal = isSetup ? Math.ceil(engine.setupRemainingSec) : Math.ceil(remainingGameSec())
    const timerWarn = !isEnded && timerVal <= 10
    const ruleLabel = `${engine.digits} 位數・${engine.allowDuplicate ? '可重複' : '不重複'}`
    const phaseLabel = isSetup ? '秘密出題中' : isEnded ? '最終結算' : '即時破解戰'

    const gridCols = cards.length <= 2 ? '1fr 1fr' : cards.length <= 4 ? 'repeat(2, minmax(0, 1fr))' : 'repeat(auto-fit, minmax(230px, 1fr))'

    const playerCardsHtml = cards
      .map((c) => {
        const cardBorder = c.solved
          ? 'border:2px solid rgba(52,211,153,0.92);background:rgba(6,78,59,0.52);'
          : isSetup && c.secretReady
            ? 'border:2px solid rgba(56,189,248,0.8);background:rgba(12,74,110,0.48);'
            : 'border:1px solid rgba(148,163,184,0.3);background:rgba(15,23,42,0.52);'
        const statusChip = isSetup
          ? c.secretReady
            ? '<span style="background:rgba(16,185,129,0.85);color:#0f172a;padding:4px 10px;border-radius:999px;font-size:13px;font-weight:900;">🔒 已鎖定</span>'
            : '<span style="background:rgba(245,158,11,0.28);color:#fde68a;padding:4px 10px;border-radius:999px;font-size:13px;font-weight:900;">⌨️ 設定中</span>'
          : c.solved
            ? `<span style="background:#34d399;color:#0f172a;padding:4px 10px;border-radius:999px;font-size:13px;font-weight:900;">🎉 已破解</span>`
            : `<span style="background:rgba(255,255,255,0.14);color:#e2e8f0;padding:4px 10px;border-radius:999px;font-size:13px;font-weight:800;">推理中</span>`

        const mainStats = isSetup
          ? `<div style="display:flex;align-items:center;justify-content:space-between;margin-top:8px;font-size:14px;color:#cbd5e1;">
               <span>將猜測：<strong style="color:${c.targetHex};">${escapeHtml(c.targetName)}</strong></span>
               <span style="opacity:${c.online ? '1' : '0.5'};">${c.online ? '連線中' : '離線'}</span>
             </div>`
          : `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:10px;">
               <div>
                 <div style="font-size:12px;color:#94a3b8;font-weight:700;">猜測次數</div>
                 <div style="font-size:28px;font-weight:900;line-height:1.1;color:#f8fafc;">${c.guessCount}</div>
               </div>
               <div style="text-align:center;">
                 <div style="font-size:12px;color:#94a3b8;font-weight:700;">最佳命中</div>
                 <div style="margin-top:2px;padding:4px 12px;border-radius:12px;font-size:22px;font-weight:900;${hitBadgeStyle(c.bestA, c.bestB, engine.digits, c.hasGuess)}">${c.bestText}</div>
               </div>
               <div style="text-align:right;">
                 <div style="font-size:12px;color:#94a3b8;font-weight:700;">得分</div>
                 <div style="font-size:24px;font-weight:900;color:#fde68a;">${c.score}</div>
               </div>
             </div>
             <div style="display:flex;align-items:center;justify-content:space-between;margin-top:10px;font-size:13px;color:#cbd5e1;border-top:1px solid rgba(255,255,255,0.12);padding-top:8px;">
               <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">→ 猜 ${escapeHtml(c.targetName)}</span>
               <span>${isEnded && c.secretReveal ? `秘密：<strong style="color:#fde68a;letter-spacing:0.14em;">${escapeHtml(c.secretReveal)}</strong>` : `被猜 ${c.attackerGuessCount} 次`}</span>
             </div>`

        return `
          <div style="border-radius:20px;padding:16px 18px;backdrop-filter:blur(10px);box-shadow:0 10px 28px rgba(0,0,0,0.28);${cardBorder}">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
              <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                <span style="display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:10px;background:${c.rank === 1 && !isSetup ? '#fbbf24' : 'rgba(255,255,255,0.14)'};color:${c.rank === 1 && !isSetup ? '#0f172a' : '#f8fafc'};font-weight:900;font-size:14px;flex:none;">${isSetup ? escapeHtml(c.emoji) : c.rank === 1 ? '👑' : `#${c.rank}`}</span>
                <span style="width:12px;height:12px;border-radius:999px;background:${c.hex};flex:none;"></span>
                <span style="font-size:19px;font-weight:900;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(c.name)}</span>
              </div>
              ${statusChip}
            </div>
            ${mainStats}
          </div>`
      })
      .join('')

    const feedHtml = engine.liveFeed.length === 0
      ? '<div style="text-align:center;color:#94a3b8;font-size:14px;font-weight:700;padding:24px 8px;">尚無猜測紀錄<br/>公開動態只顯示 xAyB，不洩漏數字</div>'
      : engine.liveFeed
          .slice(0, 10)
          .map(
            (entry) => `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-radius:12px;background:${entry.solved ? 'rgba(16,185,129,0.28)' : 'rgba(255,255,255,0.08)'};font-size:14px;">
                <div style="display:flex;align-items:center;gap:6px;min-width:0;">
                  <span style="width:10px;height:10px;border-radius:999px;background:${entry.hex};flex:none;"></span>
                  <span style="font-weight:800;color:#f8fafc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(entry.playerName)}</span>
                  <span style="font-size:12px;color:#94a3b8;">#${entry.guessCount}</span>
                </div>
                <span style="padding:2px 8px;border-radius:999px;font-size:13px;font-weight:900;flex:none;${hitBadgeStyle(entry.a, entry.b, engine.digits, true)}">${entry.solved ? `破解 ${entry.a}A0B` : `${entry.a}A${entry.b}B`}</span>
              </div>`,
          )
          .join('')

    const hostButtons = isSetup
      ? `<button data-act="fill-secrets" data-testid="a1b-host-fill" style="cursor:pointer;border:1px solid rgba(251,191,36,0.6);border-radius:12px;padding:10px 14px;font-size:14px;font-weight:900;background:rgba(245,158,11,0.24);color:#fde68a;">🎲 隨機補完設定</button>
         <button data-act="start-guessing" data-testid="a1b-host-start" style="cursor:pointer;border:none;border-radius:12px;padding:10px 16px;font-size:14px;font-weight:900;background:linear-gradient(135deg,#22d3ee,#34d399);color:#0f172a;">▶ 直接開戰</button>`
      : isEnded
        ? ''
        : `${ctx.practice ? '<button data-act="auto-guess" style="cursor:pointer;border:none;border-radius:12px;padding:10px 14px;font-size:14px;font-weight:900;background:#8b5cf6;color:#fff;">🤖 電腦猜一輪</button>' : ''}
           <button data-act="finish" data-testid="a1b-host-finish" style="cursor:pointer;border:1px solid rgba(251,113,133,0.6);border-radius:12px;padding:10px 16px;font-size:14px;font-weight:900;background:rgba(244,63,94,0.28);color:#ffe4e6;">🏁 結束結算</button>`

    root.innerHTML = `
      <div style="position:absolute;inset:0;display:flex;flex-direction:column;gap:16px;padding:24px 36px;background:linear-gradient(155deg,rgba(9,14,32,0.52),rgba(20,12,42,0.44));color:#fff;font-family:system-ui,-apple-system,sans-serif;box-sizing:border-box;overflow:hidden;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;padding-right:76px;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <span style="background:linear-gradient(135deg,#22d3ee,#3b82f6);color:#0f172a;font-weight:900;padding:7px 16px;border-radius:999px;font-size:19px;">🔐 1A2B 猜數字競技場</span>
            <span style="background:rgba(255,255,255,0.14);backdrop-filter:blur(8px);padding:7px 14px;border-radius:999px;font-weight:800;font-size:15px;">${phaseLabel}</span>
            <span style="background:rgba(56,189,248,0.2);color:#bae6fd;padding:7px 14px;border-radius:999px;font-weight:800;font-size:15px;">${ruleLabel}</span>
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <div style="font-size:26px;font-weight:900;min-width:74px;text-align:center;padding:5px 14px;border-radius:14px;background:${timerWarn ? 'rgba(225,29,72,0.9)' : 'rgba(15,23,42,0.56)'};border:1px solid rgba(255,255,255,0.2);">
              ${isEnded ? '完賽' : `${timerVal}s`}
            </div>
            ${hostButtons}
          </div>
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;padding:8px 16px;border-radius:14px;background:rgba(15,23,42,0.44);border:1px solid rgba(255,255,255,0.12);font-size:15px;font-weight:700;color:#cbd5e1;">
          <span>${isSetup ? `請所有玩家在手機秘密設定 ${engine.digits} 位密碼（或點「隨機生成」）` : isEnded ? '恭喜完賽！各玩家秘密密碼已於卡片揭曉' : '環狀配對互猜：先猜中全部 A 且次數越少、速度越快排名越高！'}</span>
          <span style="color:#fde68a;font-weight:900;">${isSetup ? `就緒 ${engine.readyCount}/${cards.length}` : `已破解 ${engine.solvedCount}/${cards.length}`}</span>
        </div>

        <div style="display:flex;gap:18px;flex:1;min-height:0;">
          <div style="flex:1;min-width:0;display:grid;grid-template-columns:${gridCols};gap:14px;align-content:start;overflow-y:auto;padding-right:2px;">
            ${playerCardsHtml}
          </div>

          <div style="width:290px;flex:none;display:flex;flex-direction:column;gap:10px;border-radius:20px;padding:16px;background:rgba(15,23,42,0.54);backdrop-filter:blur(10px);border:1px solid rgba(148,163,184,0.24);min-height:0;">
            <div style="display:flex;align-items:center;gap:8px;font-size:16px;font-weight:900;color:#bae6fd;">
              <span style="width:8px;height:8px;border-radius:999px;background:#f43f5e;"></span>
              即時戰況實況牆
            </div>
            <div style="display:flex;flex-direction:column;gap:7px;overflow-y:auto;flex:1;min-height:0;">
              ${feedHtml}
            </div>
          </div>
        </div>
      </div>
    `
  }

  function finishNow() {
    if (finished) return
    finished = true
    engine.finish()
    syncPlayers()
    render()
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
      backdrop = mountPartyBackdrop(ctx, {
        bgA: [0.06, 0.09, 0.24],
        bgB: [0.16, 0.08, 0.32],
        accent: [0.14, 0.78, 0.92],
      })
      root = document.createElement('div')
      root.style.cssText = 'position:absolute;inset:0;z-index:10;'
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
    pause() {},
    resume() {},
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
      root?.remove()
      root = null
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
