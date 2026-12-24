import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import {
  QADuelEngine,
  REVEAL_SECONDS,
  categoryLabel,
  difficultyLabel,
  teamLabel,
} from './logic'

const LETTERS = ['A', 'B', 'C', 'D'] as const

const OPT_COLORS = [
  { border: 'rgba(251,113,133,.58)', bg: 'rgba(244,63,94,.20)', badge: '#f43f5e' },
  { border: 'rgba(56,189,248,.58)', bg: 'rgba(14,165,233,.20)', badge: '#0ea5e9' },
  { border: 'rgba(251,191,36,.58)', bg: 'rgba(245,158,11,.20)', badge: '#f59e0b' },
  { border: 'rgba(192,132,252,.58)', bg: 'rgba(168,85,247,.20)', badge: '#a855f7' },
] as const

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch))
}

function timerBarColor(ratio: number, isReveal: boolean): string {
  if (isReveal) return 'linear-gradient(90deg,#10b981,#34d399)'
  if (ratio <= 0.3) return 'linear-gradient(90deg,#e11d48,#fb7185)'
  if (ratio <= 0.6) return 'linear-gradient(90deg,#f59e0b,#fde047)'
  return 'linear-gradient(90deg,#06b6d4,#67e8f9,#fde047)'
}

function create(ctx: GameContext): MiniGame {
  const engine = new QADuelEngine(
    ctx.players,
    {
      questionCount: ctx.options?.questionCount ?? 10,
      answerSeconds: ctx.options?.answerSeconds ?? 15,
      teamMode: ctx.options?.teamMode ?? 0,
    },
    ctx.random,
  )

  let backdrop: { canvas: HTMLCanvasElement; destroy: () => void } | null = null
  let root: HTMLElement | null = null
  let lastWholeSec = -1
  let finished = false

  function syncPlayers() {
    for (const p of ctx.players) {
      ctx.sendToPlayers({ qaDuelView: engine.playerView(p.id) }, [p.id])
    }
  }

  function updateTimerVisuals() {
    if (!root) return
    const isReveal = engine.phase === 'reveal'
    const isFinished = engine.phase === 'finished'
    const bar = root.querySelector('[data-el="timer-bar"]') as HTMLElement | null
    const text = root.querySelector('[data-el="timer-text"]') as HTMLElement | null
    const total = isReveal ? REVEAL_SECONDS : engine.opts.answerSeconds
    const remain = isReveal ? engine.revealRemainingSec : engine.remainingSec
    const ratio = isFinished || total <= 0 ? 0 : Math.max(0, Math.min(1, remain / total))
    if (bar) {
      bar.style.width = `${(ratio * 100).toFixed(2)}%`
      bar.style.background = timerBarColor(ratio, isReveal)
    }
    if (text) {
      const whole = Math.ceil(remain)
      if (isFinished) {
        text.textContent = '完成'
      } else if (isReveal) {
        text.textContent = `${whole}s`
      } else {
        text.textContent = `${whole}s`
      }
      text.style.background = !isReveal && !isFinished && whole <= 5
        ? 'rgba(225,29,72,.88)'
        : isReveal
          ? 'rgba(16,185,129,.42)'
          : 'rgba(15,23,42,.56)'
    }
  }

  function buildTopBar(): string {
    const ts = engine.teamSummary()
    if (engine.isTeamMode) {
      const total = ts.redScore + ts.blueScore
      const redPct = total === 0 ? 50 : Math.max(12, Math.min(88, Math.round((ts.redScore / total) * 100)))
      const bluePct = 100 - redPct
      return `
        <div style="display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:14px;padding:12px 18px;border-radius:20px;background:rgba(15,23,42,.56);border:1px solid rgba(255,255,255,.16);backdrop-filter:blur(12px);">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;min-width:0;">
            <div style="display:flex;align-items:center;gap:8px;min-width:0;">
              <span style="width:12px;height:12px;border-radius:999px;background:#fb7185;box-shadow:0 0 12px #f43f5e;flex:none;"></span>
              <span style="font-size:20px;font-weight:900;color:#fecdd3;white-space:nowrap;">紅隊</span>
              <span style="font-size:13px;font-weight:800;color:rgba(255,255,255,.72);white-space:nowrap;">${ts.redCount}人${engine.phase !== 'answering' ? `・本題 ${ts.redRoundCorrect} 對 (+${ts.redRoundPoints})` : ''}</span>
            </div>
            <div style="font-size:30px;font-weight:900;color:#fda4af;font-variant-numeric:tabular-nums;">${ts.redScore}</div>
          </div>

          <div style="display:flex;flex-direction:column;align-items:center;gap:4px;min-width:220px;">
            <div style="display:flex;width:100%;height:14px;border-radius:999px;overflow:hidden;background:rgba(255,255,255,.12);box-shadow:inset 0 0 0 1px rgba(255,255,255,.14);">
              <div style="width:${redPct}%;background:linear-gradient(90deg,#e11d48,#fb7185);transition:width .4s ease;"></div>
              <div style="width:${bluePct}%;background:linear-gradient(90deg,#38bdf8,#0284c7);transition:width .4s ease;"></div>
            </div>
            <div style="font-size:11px;font-weight:900;letter-spacing:.12em;color:#fde68a;">⚡ TEAM DUEL ⚡</div>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;min-width:0;">
            <div style="font-size:30px;font-weight:900;color:#7dd3fc;font-variant-numeric:tabular-nums;">${ts.blueScore}</div>
            <div style="display:flex;align-items:center;gap:8px;min-width:0;">
              <span style="font-size:13px;font-weight:800;color:rgba(255,255,255,.72);white-space:nowrap;">${engine.phase !== 'answering' ? `(+${ts.blueRoundPoints}) 本題 ${ts.blueRoundCorrect} 對・` : ''}${ts.blueCount}人</span>
              <span style="font-size:20px;font-weight:900;color:#bae6fd;white-space:nowrap;">藍隊</span>
              <span style="width:12px;height:12px;border-radius:999px;background:#38bdf8;box-shadow:0 0 12px #0ea5e9;flex:none;"></span>
            </div>
          </div>
        </div>
      `
    }

    const sorted = [...ctx.players].sort((a, b) => (engine.stats.get(b.id)?.score ?? 0) - (engine.stats.get(a.id)?.score ?? 0))
    const maxScore = Math.max(100, ...sorted.map((p) => engine.stats.get(p.id)?.score ?? 0))
    const leaders = sorted.slice(0, Math.min(4, sorted.length)).map((p, idx) => {
      const st = engine.stats.get(p.id)!
      const pct = Math.max(6, Math.round((st.score / maxScore) * 100))
      const crown = idx === 0 && st.score > 0 ? '👑 ' : ''
      return `
        <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:4px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:14px;font-weight:900;">
            <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${crown}${escapeHtml(p.name)}</span>
            <span style="color:#fde68a;font-variant-numeric:tabular-nums;">${st.score}</span>
          </div>
          <div style="height:8px;border-radius:999px;overflow:hidden;background:rgba(255,255,255,.12);">
            <div style="width:${pct}%;height:100%;border-radius:999px;background:${p.hex};transition:width .4s ease;"></div>
          </div>
        </div>
      `
    }).join('')

    return `
      <div style="display:flex;align-items:center;gap:18px;padding:12px 18px;border-radius:20px;background:rgba(15,23,42,.54);border:1px solid rgba(255,255,255,.16);backdrop-filter:blur(12px);">
        <span style="flex:none;font-size:13px;font-weight:900;letter-spacing:.08em;color:#fde68a;padding:4px 10px;border-radius:999px;background:rgba(251,191,36,.16);">🏆 領先榜</span>
        <div style="flex:1;min-width:0;display:flex;align-items:center;gap:18px;">
          ${leaders}
        </div>
      </div>
    `
  }

  function render() {
    if (!root) return
    const q = engine.currentQuestion
    const isReveal = engine.phase !== 'answering'
    const rev = engine.lastReveal
    const total = isReveal ? REVEAL_SECONDS : engine.opts.answerSeconds
    const remain = isReveal ? engine.revealRemainingSec : engine.remainingSec
    const ratio = engine.phase === 'finished' || total <= 0 ? 0 : Math.max(0, Math.min(1, remain / total))

    const optionsHtml = q.options.map((opt, idx) => {
      const style = OPT_COLORS[idx]
      const isCorrect = isReveal && idx === q.correctIndex
      const count = rev?.optionCounts[idx] ?? 0
      const pickDots = isReveal
        ? (rev?.optionPickers[idx] ?? []).map((pid) => {
            const p = ctx.player(pid)
            const t = engine.teamOf(pid)
            const dotColor = t ? (t === 'red' ? '#fb7185' : '#38bdf8') : (p?.hex ?? '#fff')
            return `<span title="${escapeHtml(p?.name ?? '')}" style="width:14px;height:14px;border-radius:999px;background:${dotColor};border:2px solid rgba(255,255,255,.85);display:inline-block;"></span>`
          }).join('')
        : ''

      const cardStyle = isCorrect
        ? 'background:rgba(16,185,129,.42);border:3px solid #6ee7b7;box-shadow:0 0 32px rgba(16,185,129,.45);'
        : isReveal
          ? 'background:rgba(15,23,42,.38);border:2px solid rgba(255,255,255,.12);opacity:.62;'
          : `background:${style.bg};border:2px solid ${style.border};box-shadow:0 8px 24px rgba(0,0,0,.22);`

      return `
        <div style="position:relative;display:flex;align-items:center;gap:16px;padding:18px 22px;border-radius:22px;backdrop-filter:blur(10px);min-height:84px;box-sizing:border-box;${cardStyle}">
          <div style="width:46px;height:46px;border-radius:14px;background:${isCorrect ? '#10b981' : style.badge};display:grid;place-items:center;font-size:22px;font-weight:900;color:#fff;flex:none;box-shadow:0 4px 12px rgba(0,0,0,.28);">
            ${LETTERS[idx]}
          </div>
          <div style="flex:1;min-width:0;font-size:clamp(20px,2vw,30px);font-weight:900;line-height:1.25;color:#fff;">
            ${escapeHtml(opt)}
          </div>
          ${isReveal ? `
            <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;flex:none;">
              ${isCorrect ? '<span style="font-size:13px;font-weight:900;background:#fde047;color:#0f172a;padding:3px 10px;border-radius:999px;">✓ 正解</span>' : ''}
              <div style="display:flex;align-items:center;gap:4px;font-size:14px;font-weight:800;color:rgba(255,255,255,.88);">
                ${pickDots}
                <span style="margin-left:4px;">${count}人</span>
              </div>
            </div>
          ` : ''}
        </div>
      `
    }).join('')

    let revealBannerHtml = ''
    if (isReveal && rev) {
      if (rev.firstCorrectName) {
        const teamBadge = rev.firstCorrectTeam
          ? `<span style="background:${rev.firstCorrectTeam === 'red' ? '#f43f5e' : '#0284c7'};color:#fff;padding:3px 12px;border-radius:999px;font-size:15px;">${teamLabel(rev.firstCorrectTeam)}</span>`
          : ''
        revealBannerHtml = `
          <div style="display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;padding:10px 22px;border-radius:999px;background:rgba(251,191,36,.24);border:2px solid rgba(253,224,71,.7);font-size:20px;font-weight:900;color:#fef08a;">
            <span>⚡ 閃電首答王：</span>
            ${teamBadge}
            <span style="color:#fff;">${escapeHtml(rev.firstCorrectName)}</span>
            <span style="font-size:16px;color:#fde68a;">(+50 閃電獎)</span>
            <span style="font-size:14px;color:rgba(255,255,255,.78);">・ ${engine.phase === 'finished' ? '即將結算' : `${Math.ceil(engine.revealRemainingSec)}s 後下一題`}</span>
          </div>
        `
      } else {
        revealBannerHtml = `
          <div style="display:inline-flex;align-items:center;gap:10px;padding:10px 22px;border-radius:999px;background:rgba(244,63,94,.24);border:2px solid rgba(251,113,133,.55);font-size:19px;font-weight:900;color:#fecdd3;">
            <span>本題無人搶到閃電獎・正解是「${LETTERS[rev.correctIndex]}：${escapeHtml(rev.correctText)}」</span>
            <span style="font-size:14px;color:rgba(255,255,255,.78);">・ ${engine.phase === 'finished' ? '即將結算' : `${Math.ceil(engine.revealRemainingSec)}s 後下一題`}</span>
          </div>
        `
      }
    } else {
      revealBannerHtml = `
        <div style="font-size:18px;font-weight:800;color:rgba(226,232,240,.92);">
          已鎖定 <span style="color:#67e8f9;font-weight:900;">${engine.answers.size}</span> / ${ctx.players.length} 人 ・ 首位答對者額外 <span style="color:#fde047;font-weight:900;">+50 閃電獎</span>
        </div>
      `
    }

    const playerLights = ctx.players.map((p) => {
      const st = engine.stats.get(p.id)!
      const team = engine.teamOf(p.id)
      const hasAnswered = engine.answers.has(p.id)
      const teamStripe = team === 'red'
        ? 'border-top:4px solid #f43f5e;'
        : team === 'blue'
          ? 'border-top:4px solid #0ea5e9;'
          : `border-top:4px solid ${p.hex};`

      let lightColor = '#64748b'
      let statusText = '思考中'
      let cardBg = 'rgba(15,23,42,.50)'
      let glow = 'none'

      if (isReveal) {
        if (st.lastIsFirst) {
          lightColor = '#facc15'
          statusText = `⚡ +${st.lastEarned}`
          cardBg = 'rgba(245,158,11,.28)'
          glow = '0 0 18px rgba(250,204,21,.35)'
        } else if (st.lastCorrect === true) {
          lightColor = '#34d399'
          statusText = `✓ +${st.lastEarned}`
          cardBg = 'rgba(16,185,129,.25)'
        } else if (st.lastChoice !== null) {
          lightColor = '#fb7185'
          statusText = `✗ 選 ${LETTERS[st.lastChoice]}`
          cardBg = 'rgba(244,63,94,.20)'
        } else {
          lightColor = '#94a3b8'
          statusText = '— 未答'
        }
      } else if (hasAnswered) {
        lightColor = '#22d3ee'
        statusText = '已鎖定'
        cardBg = 'rgba(6,182,212,.25)'
        glow = '0 0 16px rgba(34,211,238,.28)'
      }

      const teamTag = team
        ? `<span style="font-size:11px;font-weight:900;padding:1px 7px;border-radius:999px;background:${team === 'red' ? 'rgba(244,63,94,.4)' : 'rgba(14,165,233,.4)'};color:${team === 'red' ? '#fecdd3' : '#bae6fd'};">${teamLabel(team)}</span>`
        : ''

      return `
        <div style="display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:16px;background:${cardBg};border:1px solid rgba(255,255,255,.14);${teamStripe}box-shadow:${glow};backdrop-filter:blur(10px);min-width:0;">
          <span style="width:14px;height:14px;border-radius:999px;background:${lightColor};box-shadow:0 0 10px ${lightColor};flex:none;"></span>
          <div style="flex:1;min-width:0;">
            <div style="display:flex;align-items:center;gap:6px;min-width:0;">
              <span style="font-size:15px;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(p.name)}</span>
              ${teamTag}
            </div>
            <div style="display:flex;align-items:center;gap:6px;font-size:12px;font-weight:800;color:rgba(255,255,255,.8);">
              <span>${statusText}</span>
              ${st.streak >= 2 ? `<span style="color:#fdba74;">🔥${st.streak}</span>` : ''}
            </div>
          </div>
          <div style="font-size:20px;font-weight:900;color:#fde68a;font-variant-numeric:tabular-nums;flex:none;">${st.score}</div>
        </div>
      `
    }).join('')

    root.innerHTML = `
      <div style="position:absolute;inset:0;display:flex;flex-direction:column;gap:16px;padding:24px 36px 26px;background:radial-gradient(circle at 20% 10%,rgba(244,63,94,.20),transparent 42%),radial-gradient(circle at 80% 10%,rgba(14,165,233,.22),transparent 42%),rgba(10,15,30,.36);color:#fff;font-family:system-ui,-apple-system,'PingFang TC','Noto Sans TC',sans-serif;box-sizing:border-box;overflow:hidden;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;padding-right:76px;flex:none;">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <span style="background:linear-gradient(90deg,#f59e0b,#f43f5e);color:#fff;font-weight:900;padding:7px 16px;border-radius:999px;font-size:18px;box-shadow:0 6px 18px rgba(244,63,94,.3);">⚡ 你問我答對決</span>
            <span style="background:rgba(15,23,42,.56);border:1px solid rgba(255,255,255,.16);padding:7px 14px;border-radius:999px;font-weight:800;font-size:16px;">第 ${engine.round} / ${engine.totalRounds} 題</span>
            <span style="background:rgba(56,189,248,.22);color:#bae6fd;border:1px solid rgba(56,189,248,.35);padding:7px 14px;border-radius:999px;font-weight:800;font-size:16px;">${escapeHtml(categoryLabel(q.category))}・${escapeHtml(difficultyLabel(q.difficulty))}</span>
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex:none;">
            <div data-el="timer-text" style="font-size:28px;font-weight:900;min-width:78px;text-align:center;padding:5px 14px;border-radius:16px;border:1px solid rgba(255,255,255,.18);font-variant-numeric:tabular-nums;background:${!isReveal && remain <= 5 ? 'rgba(225,29,72,.88)' : isReveal ? 'rgba(16,185,129,.42)' : 'rgba(15,23,42,.56)'};">
              ${engine.phase === 'finished' ? '完成' : `${Math.ceil(remain)}s`}
            </div>
            ${ctx.practice && engine.phase === 'answering' ? '<button data-act="autofill" style="cursor:pointer;border:none;border-radius:14px;padding:10px 16px;font-size:15px;font-weight:900;background:#8b5cf6;color:#fff;">🤖 電腦作答</button>' : ''}
            ${engine.phase === 'answering'
              ? '<button data-act="reveal" style="cursor:pointer;border:none;border-radius:14px;padding:10px 16px;font-size:15px;font-weight:900;background:#f59e0b;color:#0f172a;">立即揭曉</button>'
              : engine.phase === 'reveal'
                ? `<button data-act="next" style="cursor:pointer;border:none;border-radius:14px;padding:10px 18px;font-size:15px;font-weight:900;background:#10b981;color:#0f172a;">${engine.round >= engine.totalRounds ? '看最終成績' : '下一題 →'}</button>`
                : ''}
          </div>
        </div>

        <div style="flex:none;">${buildTopBar()}</div>

        <div style="flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:18px;padding:20px 28px 24px;border-radius:30px;background:rgba(15,23,42,.52);border:1px solid rgba(255,255,255,.18);backdrop-filter:blur(14px);box-shadow:0 20px 50px rgba(0,0,0,.35);position:relative;overflow:hidden;">
          <div style="position:absolute;top:0;left:0;right:0;height:10px;background:rgba(255,255,255,.1);">
            <div data-el="timer-bar" style="height:100%;width:${(ratio * 100).toFixed(2)}%;background:${timerBarColor(ratio, isReveal)};box-shadow:0 0 18px rgba(253,224,71,.55);"></div>
          </div>

          <div style="text-align:center;font-size:clamp(26px,3vw,46px);font-weight:900;line-height:1.25;text-shadow:0 4px 18px rgba(0,0,0,.4);padding:8px 12px 0;">
            ${escapeHtml(q.question)}
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;width:100%;">
            ${optionsHtml}
          </div>

          <div style="text-align:center;min-height:36px;display:flex;align-items:center;justify-content:center;">
            ${revealBannerHtml}
          </div>
        </div>

        <div style="flex:none;display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;">
          ${playerLights}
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

  function playRevealAudio() {
    if (engine.lastReveal?.firstCorrectId) ctx.audio.score()
    else ctx.audio.fail()
  }

  function handleAction(act: string) {
    if (finished) return
    if (act === 'reveal' && engine.phase === 'answering') {
      engine.reveal()
      playRevealAudio()
      lastWholeSec = -1
      syncPlayers()
      render()
    } else if (act === 'autofill' && engine.phase === 'answering') {
      engine.autoFillUnanswered(ctx.players[0]?.id)
      if (engine.lastReveal) {
        playRevealAudio()
        lastWholeSec = -1
      } else {
        ctx.audio.tick()
      }
      syncPlayers()
      render()
    } else if (act === 'next' && engine.phase === 'reveal') {
      if (engine.nextRound()) {
        finishNow()
      } else {
        lastWholeSec = -1
        ctx.audio.go()
        syncPlayers()
        render()
      }
    }
  }

  return {
    initialize() {
      backdrop = mountPartyBackdrop(ctx, {
        bgA: [0.06, 0.08, 0.22],
        bgB: [0.22, 0.06, 0.24],
        accent: [0.98, 0.65, 0.14],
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
      if (input.inputType === 'answer') {
        const rawChoice = input.inputData?.choiceIndex
        const choiceIndex = typeof rawChoice === 'number' ? rawChoice : Number(rawChoice)
        const wasAnswering = engine.phase === 'answering'
        if (engine.answer(input.playerId, choiceIndex)) {
          if (wasAnswering && engine.phase === 'reveal') {
            playRevealAudio()
            lastWholeSec = -1
          } else {
            ctx.audio.tick()
          }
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
      const event = engine.tick(dt)
      if (event === 'finished') {
        finishNow()
        return
      }
      if (event === 'reveal') {
        playRevealAudio()
        lastWholeSec = -1
        syncPlayers()
        render()
        return
      }
      if (event === 'next') {
        ctx.audio.go()
        lastWholeSec = -1
        syncPlayers()
        render()
        return
      }
      updateTimerVisuals()
      const wholeSec = engine.phase === 'reveal'
        ? Math.ceil(engine.revealRemainingSec)
        : Math.ceil(engine.remainingSec)
      if (wholeSec !== lastWholeSec) {
        lastWholeSec = wholeSec
        if (engine.phase === 'answering' && wholeSec > 0 && wholeSec <= 3) {
          ctx.audio.tick()
        }
        syncPlayers()
        if (engine.phase === 'reveal') render()
      }
    },
    pause() {},
    resume() {},
    onPlayerDisconnected(playerId: string) {
      const wasAnswering = engine.phase === 'answering'
      engine.setOnline(playerId, false)
      if (wasAnswering && engine.phase === 'reveal') {
        playRevealAudio()
        lastWholeSec = -1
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
  gameId: '313-qa-duel',
  instructions: [
    '每題全場同步搶答（A～D 四選一），可選個人對決或紅藍分隊模式',
    '首位答對者獲得額外 +50 閃電獎，一般答對依剩餘時間獲得 100～140 分',
    '答題期間不會提前揭曉對錯，全員作答或倒數結束後統一揭曉，4 秒自動下一題',
  ],
  thumbnail: '⚡',
  controller: { type: 'multi-button', qaDuelPad: true },
  scoring: { unit: '分' },
  create,
})
