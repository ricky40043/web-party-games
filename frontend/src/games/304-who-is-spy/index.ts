import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import { SpyEngine, type SpyRole } from './logic'

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch))
}

const ROLE_BADGE: Record<SpyRole, { label: string; bg: string }> = {
  civilian: { label: '平民', bg: '#10b981' },
  spy: { label: '臥底', bg: '#f43f5e' },
  blank: { label: '白板', bg: '#f59e0b' },
}

const PHASE_LABEL: Record<string, string> = {
  reveal_words: '查看底牌',
  speaking: '輪流發言',
  voting: '匿名投票',
  vote_result: '開票結果',
  finished: '真相揭曉',
}

function create(ctx: GameContext): MiniGame {
  const engine = new SpyEngine(
    ctx.players,
    {
      spyCount: ctx.options?.spyCount ?? 1,
      blankCount: ctx.options?.blankCount ?? 0,
      speakSeconds: ctx.options?.speakSeconds ?? 30,
    },
    ctx.random,
  )

  let root: HTMLElement | null = null
  let backdrop: ReturnType<typeof mountPartyBackdrop> | null = null
  let lastSec = -1
  let finished = false

  function syncPlayers() {
    for (const p of ctx.players) {
      ctx.sendToPlayers({ spyView: engine.playerView(p.id) }, [p.id])
    }
  }

  function render() {
    if (!root) return
    const speakerId = engine.currentSpeakerId()
    const isFinished = engine.phase === 'finished'
    const vr = engine.lastVoteResult

    let actions = ''
    if (engine.phase === 'reveal_words') {
      actions = '<button data-act="start_speak" style="cursor:pointer;border:none;border-radius:14px;padding:12px 20px;font-size:16px;font-weight:900;background:#10b981;color:#0f172a;">開始發言</button>'
    } else if (engine.phase === 'speaking') {
      actions = '<button data-act="skip_speak" style="cursor:pointer;border:none;border-radius:14px;padding:12px 18px;font-size:16px;font-weight:900;background:#f59e0b;color:#0f172a;">跳過此人</button>'
        + '<button data-act="force_vote" style="cursor:pointer;border:none;border-radius:14px;padding:12px 18px;font-size:16px;font-weight:900;background:#f43f5e;color:#fff;">直接投票</button>'
    } else if (engine.phase === 'voting') {
      actions = '<button data-act="end_vote" style="cursor:pointer;border:none;border-radius:14px;padding:12px 18px;font-size:16px;font-weight:900;background:#f43f5e;color:#fff;">結束投票</button>'
    } else if (engine.phase === 'vote_result') {
      actions = `<button data-act="next_round" style="cursor:pointer;border:none;border-radius:14px;padding:12px 20px;font-size:16px;font-weight:900;background:#10b981;color:#0f172a;">${engine.winner ? '揭曉結果' : '下一輪發言'}</button>`
    }
    if (!isFinished) {
      actions += '<button data-act="finish" style="cursor:pointer;border:1px solid rgba(255,255,255,.25);border-radius:14px;padding:10px 14px;font-size:14px;font-weight:800;background:rgba(255,255,255,.1);color:#fff;">立即結算</button>'
    }

    const cards = engine.seats
      .map((s) => {
        const isSpeaker = engine.phase === 'speaking' && s.id === speakerId
        const voted = engine.phase === 'voting' && engine.votes.has(s.id)
        const votesGot = (engine.phase === 'vote_result' || isFinished) ? (vr?.tally[s.id] ?? 0) : 0
        const border = isSpeaker
          ? 'border:3px solid #fbbf24;box-shadow:0 0 28px rgba(251,191,36,.45);'
          : !s.alive
            ? 'border:2px solid rgba(244,63,94,.45);opacity:.55;'
            : 'border:2px solid rgba(255,255,255,.18);'
        const badge = isFinished
          ? `<span style="background:${ROLE_BADGE[s.role].bg};color:#0f172a;font-weight:900;padding:4px 12px;border-radius:999px;font-size:14px;">${ROLE_BADGE[s.role].label}${s.role === 'blank' ? '' : `・${escapeHtml(s.word)}`}</span>`
          : !s.alive
            ? '<span style="background:rgba(244,63,94,.3);color:#fecdd3;font-weight:800;padding:4px 12px;border-radius:999px;font-size:14px;">💀 已出局</span>'
            : isSpeaker
              ? '<span style="background:#fbbf24;color:#0f172a;font-weight:900;padding:4px 12px;border-radius:999px;font-size:14px;">🎤 發言中</span>'
              : voted
                ? '<span style="background:rgba(56,189,248,.3);color:#bae6fd;font-weight:800;padding:4px 12px;border-radius:999px;font-size:14px;">🗳️ 已投票</span>'
                : engine.phase === 'reveal_words' && s.ready
                  ? '<span style="background:rgba(16,185,129,.3);color:#a7f3d0;font-weight:800;padding:4px 12px;border-radius:999px;font-size:14px;">✅ 已看牌</span>'
                  : '<span style="opacity:.6;font-size:14px;font-weight:700;">等待中</span>'
        return `
          <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:22px 18px;border-radius:24px;background:rgba(255,255,255,.08);${border}">
            <div style="width:54px;height:54px;border-radius:999px;background:${s.hex};display:grid;place-items:center;font-size:26px;font-weight:900;color:#0f172a;">${s.isAI ? '🤖' : escapeHtml(s.name.slice(0, 1))}</div>
            <div style="font-size:24px;font-weight:900;text-align:center;">${escapeHtml(s.name)}</div>
            ${badge}
            ${isSpeaker && s.speechNote ? `<div style="font-size:16px;color:#fde68a;background:rgba(251,191,36,.12);padding:8px 14px;border-radius:12px;text-align:center;">「${escapeHtml(s.speechNote)}」</div>` : ''}
            ${votesGot > 0 ? `<div style="font-size:18px;font-weight:900;color:#fda4af;">獲 ${votesGot} 票</div>` : ''}
          </div>`
      })
      .join('')

    let banner = ''
    if (engine.phase === 'vote_result' && vr) {
      const target = vr.eliminatedId ? engine.seat(vr.eliminatedId) : null
      banner = target
        ? `🗳️ 本輪淘汰：${escapeHtml(target.name)}${vr.forcedBreakTie ? '（連續平票隨機淘汰）' : ''}`
        : '⚖️ 投票平手！本輪無人淘汰'
    } else if (isFinished) {
      banner = `${engine.winner === 'civilian' ? '🎉 平民陣營勝利！' : '🕵️ 臥底陣營勝利！'}　平民詞：${escapeHtml(engine.civilianWord)}　／　臥底詞：${escapeHtml(engine.spyWord)}`
    } else if (engine.phase === 'reveal_words') {
      banner = '📱 請各自在手機上偷看底牌，不要被旁邊看到！'
    } else if (engine.phase === 'speaking') {
      const cur = engine.seat(speakerId)
      banner = `🎤 輪到「${escapeHtml(cur?.name ?? '')}」發言，說完請按手機「發言完畢」`
    } else if (engine.phase === 'voting') {
      banner = `🗳️ 請在手機上匿名投票淘汰最可疑的人（${engine.votes.size}/${engine.aliveSeats().length}）`
    }

    root.innerHTML = `
      <div style="position:absolute;inset:0;display:flex;flex-direction:column;gap:22px;padding:28px 40px;background:linear-gradient(135deg,rgba(24,10,48,0.42) 0%,rgba(2,6,23,0.34) 100%);color:#fff;font-family:system-ui,-apple-system,sans-serif;box-sizing:border-box;overflow:hidden;text-shadow:0 2px 10px rgba(0,0,0,0.45);">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;padding-right:76px;">
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
            <span style="background:#f43f5e;color:#fff;font-weight:900;padding:8px 18px;border-radius:999px;font-size:20px;">🕵️ 誰是臥底</span>
            <span style="background:rgba(255,255,255,.14);padding:8px 16px;border-radius:999px;font-weight:800;font-size:18px;">第 ${engine.round} 輪・${PHASE_LABEL[engine.phase] ?? ''}</span>
            <span style="background:rgba(251,191,36,.2);color:#fde68a;padding:8px 16px;border-radius:999px;font-weight:800;font-size:18px;">提示分類：${escapeHtml(engine.wordPair.category)}</span>
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            ${!isFinished ? `<div style="font-size:28px;font-weight:900;padding:6px 16px;border-radius:16px;background:rgba(255,255,255,.14);min-width:74px;text-align:center;">${Math.ceil(engine.remainingSec)}s</div>` : ''}
            ${actions}
          </div>
        </div>

        <div style="text-align:center;font-size:clamp(22px,2.4vw,34px);font-weight:900;padding:16px 24px;border-radius:20px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.15);">
          ${banner}
        </div>

        <div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:18px;align-content:center;">
          ${cards}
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

  function handleAction(act: string) {
    if (finished) return
    switch (act) {
      case 'start_speak':
        engine.startSpeaking()
        ctx.audio.go()
        break
      case 'skip_speak':
        engine.advanceSpeaker()
        ctx.audio.tick()
        break
      case 'force_vote':
        engine.startVoting()
        ctx.audio.whoosh()
        break
      case 'end_vote':
        engine.tallyVotes()
        ctx.audio.score()
        break
      case 'next_round':
        if (engine.nextRoundOrFinish()) {
          finishNow()
          return
        }
        ctx.audio.go()
        break
      case 'finish':
        finishNow()
        return
    }
    syncPlayers()
    render()
  }

  return {
    initialize() {
      backdrop = mountPartyBackdrop(ctx, {
        bgA: [0.12, 0.05, 0.24],
        bgB: [0.05, 0.08, 0.18],
        accent: [0.95, 0.25, 0.42],
      })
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
      let changed = false
      if (input.inputType === 'ready') changed = engine.markReady(input.playerId)
      else if (input.inputType === 'done_speaking') changed = engine.doneSpeaking(input.playerId)
      else if (input.inputType === 'vote') changed = engine.castVote(input.playerId, String(input.inputData?.targetId ?? ''))
      if (changed) {
        if (engine.phase === 'vote_result') ctx.audio.score()
        else ctx.audio.tick()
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
        if (engine.phase === 'finished') {
          finishNow()
          return
        }
        syncPlayers()
        render()
        return
      }
      const sec = Math.ceil(engine.remainingSec)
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
      backdrop?.destroy()
      backdrop = null
    },
  }
}

export default defineGame({
  gameId: '304-who-is-spy',
  instructions: [
    '系統從 800 組台灣詞庫私密發牌：平民同詞、臥底相似詞、白板無詞（2 人自動補 AI）',
    '所有人先偷看手機底牌，再依序發言描述詞彙（切記別講太明顯）',
    '全場匿名投票淘汰最可疑對象：臥底與白板全滅則平民勝，反之人數追平則臥底勝',
  ],
  thumbnail: '🕵️',
  controller: { type: 'multi-button', spyPad: true },
  scoring: { unit: '分' },
  create,
})
