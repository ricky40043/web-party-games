import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import { ensurePartyStageStyles } from '@/sdk/party-stage'
import { escapePartyHtml, renderAvatarHtml, renderSpotlightCardHtml, type PartyAvatarPlayer } from '@/sdk/party-avatar'
import { NO_VOTE_LIMIT, NO_VOTE_REASON, SpyEngine, type SpyRole, type SpySeat } from './logic'

const STYLE_ID = 'wpg-304-spy-css'

function ensureGameStyles(): void {
  if (typeof document === 'undefined' || !document.head) return
  if (document.getElementById(STYLE_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = `
.spy-stage {
  background: linear-gradient(135deg, rgba(24, 10, 48, 0.44) 0%, rgba(2, 6, 23, 0.38) 100%);
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.45);
}
.spy-header { padding-right: var(--ps-safe-top); }
.spy-title-badge { background: #f43f5e; color: #fff; font-size: 15px; padding: 5px 14px; }
.spy-round-badge { background: rgba(255, 255, 255, 0.14); color: #fff; font-size: 14px; padding: 5px 12px; }
.spy-cat-badge { background: rgba(251, 191, 36, 0.2); color: #fde68a; font-size: 14px; padding: 5px 12px; }
.spy-timer {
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
.spy-btn {
  cursor: pointer;
  border: none;
  border-radius: 12px;
  padding: 7px 14px;
  font-size: 14px;
  font-weight: 900;
}
.spy-btn-green { background: #10b981; color: #0f172a; }
.spy-btn-amber { background: #f59e0b; color: #0f172a; }
.spy-btn-rose { background: #f43f5e; color: #fff; }
.spy-btn-ghost {
  border: 1px solid rgba(255, 255, 255, 0.25);
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
}
.spy-center {
  max-width: 1120px;
  gap: 12px;
}
.spy-banner {
  width: 100%;
  text-align: center;
  font-size: clamp(16px, 2vw, 24px);
  font-weight: 900;
  padding: 10px 16px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.09);
  border: 1px solid rgba(255, 255, 255, 0.16);
}
.spy-spotlight {
  width: min(100%, 560px);
}
.spy-villains-row {
  display: flex;
  flex-wrap: wrap;
  align-items: stretch;
  justify-content: center;
  gap: 10px;
  width: 100%;
}
.spy-villains-row .pa-spotlight {
  flex: 1 1 220px;
  max-width: 340px;
}
.spy-seat-grid {
  width: 100%;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
  gap: 12px;
}
.spy-seat {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 12px 10px;
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.08);
  border: 2px solid rgba(255, 255, 255, 0.18);
  min-width: 0;
}
.spy-seat-speaking {
  border: 2.5px solid #fbbf24;
  box-shadow: 0 0 22px rgba(251, 191, 36, 0.42);
  background: rgba(251, 191, 36, 0.12);
}
.spy-seat-dead {
  border: 2px solid rgba(244, 63, 94, 0.45);
  background: rgba(15, 23, 42, 0.45);
  opacity: 0.72;
}
.spy-seat-name {
  font-size: clamp(13px, 1vw, 15px);
  font-weight: 900;
  line-height: 1.22;
  text-align: center;
  max-width: 100%;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: normal;
  word-break: break-word;
}
.spy-speech-note {
  font-size: 12px;
  color: #fde68a;
  background: rgba(251, 191, 36, 0.14);
  padding: 4px 10px;
  border-radius: 10px;
  text-align: center;
  max-width: 100%;
  word-break: break-word;
}
.spy-votes {
  font-size: 13px;
  font-weight: 900;
  color: #fda4af;
}
.spy-footer-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px 16px;
  font-size: 13px;
  font-weight: 800;
  color: rgba(248, 250, 252, 0.85);
}
@container party-stage (max-height: 580px) {
  .spy-center { gap: 8px; }
  .spy-seat-grid { gap: 10px; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); }
  .spy-seat { padding: 9px 8px; gap: 5px; }
}
@container party-stage (max-width: 560px) {
  .spy-header { padding-right: 52px; }
  .spy-title-badge, .spy-round-badge, .spy-cat-badge { font-size: 12px; padding: 3px 9px; }
  .spy-timer { font-size: 15px; min-width: 48px; padding: 3px 8px; }
  .spy-btn { font-size: 12px; padding: 6px 9px; }
  .spy-seat-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .spy-seat-name { font-size: 14px; }
}
@container party-stage (min-width: 1180px) and (min-height: 680px) {
  .spy-stage .ps-header { padding: 12px 92px 12px 20px; }
  .spy-title-badge { font-size: clamp(18px, 1.35cqw, 22px); padding: 7px 18px; }
  .spy-round-badge, .spy-cat-badge { font-size: clamp(16px, 1.2cqw, 20px); padding: 6px 15px; }
  .spy-timer { font-size: clamp(24px, 1.7cqw, 30px); min-width: 78px; padding: 6px 16px; }
  .spy-btn { font-size: clamp(16px, 1.2cqw, 20px); padding: 9px 18px; }
  .spy-center { max-width: min(94%, 1540px); gap: 16px; }
  .spy-banner { font-size: clamp(24px, 2cqw, 34px); padding: 14px 24px; }
  .spy-spotlight { width: min(100%, 680px); }
  .spy-spotlight .pa-spotlight-portrait .pa-avatar { width: 64px !important; height: 64px !important; }
  .spy-spotlight .pa-spotlight-label { font-size: 14px; }
  .spy-spotlight .pa-spotlight-name { font-size: clamp(20px, 1.5cqw, 26px); }
  .spy-spotlight .pa-spotlight-sub { font-size: clamp(15px, 1.1cqw, 18px); }
  .spy-spotlight .pa-spotlight-badge { font-size: 16px; padding: 5px 13px; }
  .spy-villains-row .pa-spotlight { flex: 1 1 280px; max-width: 440px; }
  .spy-seat-grid { grid-template-columns: repeat(auto-fit, minmax(clamp(270px, 21cqw, 330px), 1fr)); gap: 16px; }
  .spy-seat { padding: 16px 14px; gap: 10px; }
  .spy-seat .pa-avatar { width: 68px !important; height: 68px !important; }
  .spy-seat-name { font-size: clamp(18px, 1.3cqw, 22px); }
  .spy-seat .ps-badge { font-size: clamp(14px, 1cqw, 17px); padding: 4px 12px; }
  .spy-speech-note { font-size: clamp(15px, 1.05cqw, 18px); padding: 6px 12px; }
  .spy-votes { font-size: clamp(16px, 1.15cqw, 19px); }
  .spy-footer-bar { font-size: clamp(16px, 1.2cqw, 20px); }
}
`
  document.head.appendChild(style)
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
  let roundBadgeEl: HTMLElement | null = null
  let catBadgeEl: HTMLElement | null = null
  let timerEl: HTMLElement | null = null
  let btnStartSpeak: HTMLButtonElement | null = null
  let btnSkipSpeak: HTMLButtonElement | null = null
  let btnForceVote: HTMLButtonElement | null = null
  let btnEndVote: HTMLButtonElement | null = null
  let btnNextRound: HTMLButtonElement | null = null
  let btnFinish: HTMLButtonElement | null = null
  let focusHostEl: HTMLElement | null = null
  let seatGridEl: HTMLElement | null = null
  let footerBarEl: HTMLElement | null = null
  let lastFocusKey = ''
  let lastSeatsKey = ''
  let lastFooterKey = ''

  function buildSkeleton() {
    if (!root) return
    root.innerHTML = `
      <header class="ps-header spy-header">
        <div class="ps-header-group">
          <span class="ps-badge spy-title-badge">🕵️ 誰是臥底</span>
          <span class="ps-badge spy-round-badge" data-spy-round></span>
          <span class="ps-badge spy-cat-badge" data-spy-cat></span>
        </div>
        <div class="ps-header-group">
          <div class="spy-timer" data-spy-timer></div>
          <div class="ps-actions" style="width:auto;">
            <button type="button" data-act="start_speak" class="ps-btn spy-btn spy-btn-green" style="display:none;">開始發言</button>
            <button type="button" data-act="skip_speak" class="ps-btn spy-btn spy-btn-amber" style="display:none;">跳過此人</button>
            <button type="button" data-act="force_vote" class="ps-btn spy-btn spy-btn-rose" style="display:none;">直接投票</button>
            <button type="button" data-act="end_vote" class="ps-btn spy-btn spy-btn-rose" style="display:none;">結束投票</button>
            <button type="button" data-act="next_round" class="ps-btn spy-btn spy-btn-green" style="display:none;"></button>
            <button type="button" data-act="finish" class="ps-btn spy-btn spy-btn-ghost" style="display:none;">立即結算</button>
          </div>
        </div>
      </header>
      <main class="ps-main">
        <div class="ps-center spy-center">
          <div data-spy-focus style="display:contents;"></div>
          <div class="spy-seat-grid" data-spy-seats></div>
        </div>
      </main>
      <footer class="ps-footer">
        <div class="spy-footer-bar" data-spy-footer></div>
      </footer>`
    roundBadgeEl = root.querySelector('[data-spy-round]')
    catBadgeEl = root.querySelector('[data-spy-cat]')
    timerEl = root.querySelector('[data-spy-timer]')
    btnStartSpeak = root.querySelector('[data-act="start_speak"]')
    btnSkipSpeak = root.querySelector('[data-act="skip_speak"]')
    btnForceVote = root.querySelector('[data-act="force_vote"]')
    btnEndVote = root.querySelector('[data-act="end_vote"]')
    btnNextRound = root.querySelector('[data-act="next_round"]')
    btnFinish = root.querySelector('[data-act="finish"]')
    focusHostEl = root.querySelector('[data-spy-focus]')
    seatGridEl = root.querySelector('[data-spy-seats]')
    footerBarEl = root.querySelector('[data-spy-footer]')
  }

  function avatarPlayerForSeat(seat: SpySeat): PartyAvatarPlayer {
    if (!seat.isAI) {
      const rp = ctx.player(seat.id)
      if (rp) return rp
    }
    return {
      id: seat.id,
      name: seat.name,
      hex: seat.hex,
      emoji: seat.isAI ? '🤖' : '🕵️',
    }
  }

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
    const aliveCount = engine.aliveSeats().length

    if (roundBadgeEl) roundBadgeEl.textContent = `第 ${engine.round} 輪・${PHASE_LABEL[engine.phase] ?? ''}`
    if (catBadgeEl) catBadgeEl.textContent = `提示分類：${engine.wordPair.category}`
    if (timerEl) {
      timerEl.style.display = isFinished ? 'none' : ''
      timerEl.textContent = `${Math.ceil(engine.remainingSec)}s`
    }
    if (btnStartSpeak) btnStartSpeak.style.display = engine.phase === 'reveal_words' ? '' : 'none'
    if (btnSkipSpeak) btnSkipSpeak.style.display = engine.phase === 'speaking' ? '' : 'none'
    if (btnForceVote) btnForceVote.style.display = engine.phase === 'speaking' ? '' : 'none'
    if (btnEndVote) btnEndVote.style.display = engine.phase === 'voting' ? '' : 'none'
    if (btnNextRound) {
      btnNextRound.style.display = engine.phase === 'vote_result' ? '' : 'none'
      btnNextRound.textContent = engine.winner || engine.draw ? '揭曉結果' : '下一輪發言'
    }
    if (btnFinish) btnFinish.style.display = isFinished ? 'none' : ''

    const seatsKey = `${engine.phase}|${engine.round}|${speakerId ?? ''}|${engine.votes.size}|${engine.seats.map((s) => `${s.id}:${s.alive}:${s.ready}:${s.speechNote ?? ''}:${vr?.tally[s.id] ?? 0}`).join('|')}`
    if (seatGridEl && seatsKey !== lastSeatsKey) {
      lastSeatsKey = seatsKey
      seatGridEl.innerHTML = engine.seats
        .map((s) => {
          const isSpeaker = engine.phase === 'speaking' && s.id === speakerId
          const voted = engine.phase === 'voting' && engine.votes.has(s.id)
          const votesGot = (engine.phase === 'vote_result' || isFinished) ? (vr?.tally[s.id] ?? 0) : 0
          const seatCls = ['spy-seat', isSpeaker ? 'spy-seat-speaking' : !s.alive ? 'spy-seat-dead' : ''].filter(Boolean).join(' ')
          const badge = isFinished
            ? `<span class="ps-badge" style="background:${ROLE_BADGE[s.role].bg};color:#0f172a;text-shadow:none;">${ROLE_BADGE[s.role].label}${s.role === 'blank' ? '' : `・${escapePartyHtml(s.word)}`}</span>`
            : !s.alive
              ? '<span class="ps-badge" style="background:rgba(244,63,94,.32);color:#fecdd3;">💀 已出局</span>'
              : isSpeaker
                ? '<span class="ps-badge" style="background:#fbbf24;color:#0f172a;text-shadow:none;">🎤 發言中</span>'
                : voted
                  ? '<span class="ps-badge" style="background:rgba(56,189,248,.3);color:#bae6fd;">🗳️ 已投票</span>'
                  : engine.phase === 'reveal_words' && s.ready
                    ? '<span class="ps-badge" style="background:rgba(16,185,129,.3);color:#a7f3d0;">✅ 已看牌</span>'
                    : '<span class="ps-badge" style="background:rgba(255,255,255,.08);color:rgba(255,255,255,.72);">等待中</span>'
          const avatarHtml = renderAvatarHtml(avatarPlayerForSeat(s), {
            size: 60,
            view: 'head',
            grayscale: !s.alive,
            glow: isSpeaker,
            ringColor: isSpeaker ? '#fbbf24' : !s.alive ? '#f43f5e' : s.hex,
            badge: s.isAI ? 'AI' : undefined,
          })
          return `
            <div class="${seatCls}">
              ${avatarHtml}
              <div class="spy-seat-name">${escapePartyHtml(s.name)}</div>
              ${badge}
              ${isSpeaker && s.speechNote ? `<div class="spy-speech-note">「${escapePartyHtml(s.speechNote)}」</div>` : ''}
              ${votesGot > 0 ? `<div class="spy-votes">獲 ${votesGot} 票</div>` : ''}
            </div>`
        })
        .join('')
    }

    const focusKey = `${engine.phase}|${engine.round}|${speakerId ?? ''}|${engine.votes.size}|${aliveCount}|${vr?.eliminatedId ?? ''}|${vr?.noVotes ?? false}|${engine.winner ?? ''}|${engine.draw}`
    if (focusHostEl && focusKey !== lastFocusKey) {
      lastFocusKey = focusKey
      let focusHtml = ''
      if (engine.phase === 'vote_result' && vr) {
        const target = vr.eliminatedId ? engine.seat(vr.eliminatedId) : null
        focusHtml = target
          ? renderSpotlightCardHtml(avatarPlayerForSeat(target), {
              label: '本輪淘汰',
              subtitle: vr.forcedBreakTie ? '連續平票隨機淘汰' : `獲得 ${vr.tally[target.id] ?? 0} 票出局`,
              badge: '💀 出局',
              view: 'full',
              layout: 'row',
              size: 'md',
              accentColor: '#f43f5e',
              grayscale: true,
              glow: true,
              className: 'spy-spotlight',
            })
          : `<div class="spy-banner">${engine.draw ? `🤝 ${NO_VOTE_REASON}` : vr.noVotes ? '🗳️ 沒有人投票！下一輪再沒有人投票，本局就以平手結束' : '⚖️ 投票平手！本輪無人淘汰'}</div>`
        if (target && vr.noVotes && !engine.winner) focusHtml += `<div class="spy-banner">${engine.draw ? `🤝 ${NO_VOTE_REASON}` : '🗳️ 這一輪只有電腦投票；下一輪再沒有玩家投票，本局就以平手結束'}</div>`
      } else if (isFinished) {
        const villains = engine.seats.filter((s) => s.role === 'spy' || s.role === 'blank')
        const villainCards = villains
          .map((v) =>
            renderSpotlightCardHtml(avatarPlayerForSeat(v), {
              label: `${ROLE_BADGE[v.role].label}揭曉`,
              subtitle: v.role === 'blank' ? '白板（無底牌詞）' : `底牌：${v.word}`,
              badge: v.alive ? '存活' : `第 ${v.eliminatedRound} 輪出局`,
              view: 'full',
              layout: 'row',
              size: 'sm',
              accentColor: ROLE_BADGE[v.role].bg,
              grayscale: !v.alive,
              glow: v.alive,
            }),
          )
          .join('')
        focusHtml = `
          <div class="spy-banner">
            ${engine.draw ? `🤝 ${NO_VOTE_REASON}` : engine.winner === 'civilian' ? '🎉 平民陣營勝利！' : '🕵️ 臥底陣營勝利！'}　平民詞：${escapePartyHtml(engine.civilianWord)}　／　臥底詞：${escapePartyHtml(engine.spyWord)}
          </div>
          ${villainCards ? `<div class="spy-villains-row">${villainCards}</div>` : ''}`
      } else if (engine.phase === 'reveal_words') {
        focusHtml = '<div class="spy-banner">📱 請各自在手機上偷看底牌，不要被旁邊看到！</div>'
      } else if (engine.phase === 'speaking') {
        const cur = engine.seat(speakerId)
        focusHtml = cur
          ? renderSpotlightCardHtml(avatarPlayerForSeat(cur), {
              label: '輪到發言',
              subtitle: cur.speechNote ? `「${cur.speechNote}」` : '說完請按手機「發言完畢」',
              badge: '🎤 發言中',
              view: 'full',
              layout: 'row',
              size: 'md',
              accentColor: '#fbbf24',
              glow: true,
              className: 'spy-spotlight',
            })
          : '<div class="spy-banner">🎤 輪流發言中…</div>'
      } else if (engine.phase === 'voting') {
        focusHtml = `<div class="spy-banner">🗳️ 請在手機上匿名投票淘汰最可疑的人（${engine.votes.size} / ${aliveCount}）</div>`
      }
      focusHostEl.innerHTML = focusHtml
    }

    const footerKey = `${aliveCount}|${engine.seats.length}|${isFinished}`
    if (footerBarEl && footerKey !== lastFooterKey) {
      lastFooterKey = footerKey
      footerBarEl.innerHTML = `
        <span>存活 ${aliveCount} / ${engine.seats.length} 人</span>
        <span>・</span>
        <span>臥底 ${engine.seats.filter((s) => s.role === 'spy').length} 位${engine.seats.some((s) => s.role === 'blank') ? `・白板 ${engine.seats.filter((s) => s.role === 'blank').length} 位` : ''}</span>
        <span>・</span>
        <span>${isFinished ? '全部底牌已公開' : '切記別把詞彙講得太明顯'}</span>`
    }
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
      ensurePartyStageStyles()
      ensureGameStyles()
      backdrop = mountPartyBackdrop(ctx, {
        bgA: [0.12, 0.05, 0.24],
        bgB: [0.05, 0.08, 0.18],
        accent: [0.95, 0.25, 0.42],
      })
      root = document.createElement('div')
      root.className = 'ps-root spy-stage'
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
      root?.remove()
      root = null
      roundBadgeEl = null
      catBadgeEl = null
      timerEl = null
      btnStartSpeak = null
      btnSkipSpeak = null
      btnForceVote = null
      btnEndVote = null
      btnNextRound = null
      btnFinish = null
      focusHostEl = null
      seatGridEl = null
      footerBarEl = null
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
    `連續 ${NO_VOTE_LIMIT} 輪完全沒有人投票，本局直接以平手結束，全員並列第 1`,
  ],
  thumbnail: '🕵️',
  controller: { type: 'multi-button', spyPad: true },
  scoring: { unit: '分' },
  create,
})
