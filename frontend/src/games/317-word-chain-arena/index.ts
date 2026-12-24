import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import {
  PASS_SCORE,
  themeLabel,
  WordChainEngine,
  type WordChainPublicSnapshot,
} from './logic'

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch
  ))
}

const STYLE_ID = 'wc-stage-styles'

function ensureStyles(container: HTMLElement) {
  if (container.querySelector(`#${STYLE_ID}`)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = `
    @keyframes wc-pop {
      0% { transform: scale(0.72) translateY(8px); opacity: 0; }
      70% { transform: scale(1.06) translateY(-2px); opacity: 1; }
      100% { transform: scale(1) translateY(0); opacity: 1; }
    }
    @keyframes wc-urgent-pulse {
      0%, 100% { transform: scale(1); filter: brightness(1); }
      50% { transform: scale(1.035); filter: brightness(1.18); }
    }
    @keyframes wc-edge-alert {
      0%, 100% { opacity: 0.35; }
      50% { opacity: 0.88; }
    }
    @keyframes wc-topic-in {
      0% { transform: translateY(-10px) scale(0.96); opacity: 0.4; }
      100% { transform: translateY(0) scale(1); opacity: 1; }
    }
    .wc-btn:active { transform: translateY(2px) scale(0.98) !important; }
    .wc-btn:hover { filter: brightness(1.09); }
    .wc-btn:disabled { opacity: 0.45; cursor: not-allowed; filter: none; }
  `
  container.appendChild(style)
}

function create(ctx: GameContext): MiniGame {
  const engine = new WordChainEngine(
    ctx.players,
    {
      inputMode: ctx.options?.inputMode ?? 0,
      theme: ctx.options?.theme ?? 2,
      turnSeconds: ctx.options?.turnSeconds ?? 12,
      rounds: ctx.options?.rounds ?? 3,
    },
    ctx.random,
  )

  const isXmasTheme = engine.theme === 1
  const accentHex = isXmasTheme ? '#fbbf24' : '#ff4d9e'
  const accentSecondaryHex = isXmasTheme ? '#34d399' : '#4bc8ff'

  let backdrop: ReturnType<typeof mountPartyBackdrop> | null = null
  let root: HTMLElement | null = null
  let finished = false
  let lastTickWholeSec = Math.ceil(engine.remainingSec)
  let lastPlayerSyncAt = 0
  let lastTopicId = ''

  // 穩定的 DOM 節點參考（避免倒數更新重建按鈕造成點擊遺失）
  let elRoundBadge: HTMLElement | null = null
  let elStreakBadge: HTMLElement | null = null
  let elEventBanner: HTMLElement | null = null
  let elAlertEdge: HTMLElement | null = null
  let elTopicCard: HTMLElement | null = null
  let elTopicGroup: HTMLElement | null = null
  let elTopicTitle: HTMLElement | null = null
  let elTopicHint: HTMLElement | null = null
  let elTurnBox: HTMLElement | null = null
  let elTurnAvatar: HTMLElement | null = null
  let elTurnLabel: HTMLElement | null = null
  let elTurnName: HTMLElement | null = null
  let elTurnSub: HTMLElement | null = null
  let elTimerNum: HTMLElement | null = null
  let elTimerBar: HTMLElement | null = null
  let elTimerHint: HTMLElement | null = null
  let elBubbleCount: HTMLElement | null = null
  let elBubbleStreak: HTMLElement | null = null
  let elBubbleWall: HTMLElement | null = null
  let elSidebarTitle: HTMLElement | null = null
  let elSidebarBody: HTMLElement | null = null
  let btnPass: HTMLButtonElement | null = null
  let btnSkip: HTMLButtonElement | null = null
  let btnMiss: HTMLButtonElement | null = null
  let btnFinish: HTMLButtonElement | null = null

  function syncPlayers() {
    for (const p of ctx.players) {
      ctx.sendToPlayers({ wordChainView: engine.playerView(p.id) }, [p.id])
    }
    lastPlayerSyncAt = ctx.gameTime()
  }

  function playPassSfx() {
    ctx.audio.beep(660, 0.06, 'triangle', 0.12)
    ctx.after(0.055, () => {
      if (!finished) ctx.audio.beep(988, 0.09, 'sine', 0.11)
    })
  }

  function playSkipSfx() {
    ctx.audio.whoosh()
  }

  function playMissSfx() {
    ctx.audio.fail()
    ctx.audio.beep(145, 0.34, 'sawtooth', 0.14)
  }

  function updateTimerDom(snap: WordChainPublicSnapshot) {
    if (!elTimerNum || !elTimerBar || !elTimerHint || !elAlertEdge) return
    const secCeil = Math.max(0, Math.ceil(snap.remainingSec))
    const pct = snap.turnSeconds > 0 ? Math.max(0, Math.min(100, (snap.remainingSec / snap.turnSeconds) * 100)) : 0
    const isUrgent = snap.phase === 'playing' && (snap.timerExpired || secCeil <= 3)
    const isWarn = snap.phase === 'playing' && !isUrgent && secCeil <= Math.ceil(snap.turnSeconds * 0.45)

    elTimerNum.textContent = snap.phase === 'finished' ? 'END' : snap.timerExpired ? '0' : `${secCeil}`
    elTimerNum.style.color = isUrgent ? '#fda4af' : isWarn ? '#fde047' : '#ffffff'
    elTimerNum.style.animation = isUrgent ? 'wc-urgent-pulse 0.5s ease-in-out infinite' : 'none'

    elTimerBar.style.width = `${snap.phase === 'finished' ? 0 : pct}%`
    elTimerBar.style.background = isUrgent
      ? 'linear-gradient(90deg, #ef4444, #fb7185)'
      : isWarn
        ? 'linear-gradient(90deg, #f59e0b, #fde047)'
        : isXmasTheme
          ? 'linear-gradient(90deg, #10b981, #fbbf24)'
          : 'linear-gradient(90deg, #4bc8ff, #ff4d9e)'

    if (snap.phase === 'finished') {
      elTimerHint.textContent = '🏁 本局已結束・最終成績已結算'
      elTimerHint.style.color = '#fde68a'
    } else if (snap.timerExpired) {
      elTimerHint.textContent = '⏰ 時間到！請主持人點「接詞成功」或「逾時記失誤」繼續'
      elTimerHint.style.color = '#fecdd3'
    } else if (isUrgent) {
      elTimerHint.textContent = '🔥 倒數衝刺！快喊出不重複的詞語！'
      elTimerHint.style.color = '#fda4af'
    } else {
      elTimerHint.textContent = `限時 ${snap.turnSeconds} 秒・每接一詞 +${PASS_SCORE} 分`
      elTimerHint.style.color = 'rgba(255,255,255,0.78)'
    }

    elAlertEdge.style.opacity = isUrgent ? '1' : '0'
    elAlertEdge.style.animation = isUrgent ? 'wc-edge-alert 0.75s ease-in-out infinite' : 'none'
  }

  function renderState() {
    if (!root) return
    const snap = engine.publicSnapshot()
    const isFinished = snap.phase === 'finished'

    if (elRoundBadge) {
      elRoundBadge.textContent = `第 ${snap.round} / ${snap.totalRounds} 輪`
    }
    if (elStreakBadge) {
      elStreakBadge.textContent = `🔥 連勝 ${snap.streak}`
      elStreakBadge.style.borderColor = snap.streak >= 3 ? 'rgba(251,146,60,0.85)' : 'rgba(255,255,255,0.18)'
      elStreakBadge.style.background = snap.streak >= 3 ? 'rgba(234,88,12,0.34)' : 'rgba(15,23,42,0.52)'
    }

    // 主題卡
    if (elTopicGroup && elTopicTitle && elTopicHint && elTopicCard) {
      const lengthTag = snap.category.lengthHint
        ? `　<span style="display:inline-flex;padding:2px 10px;border-radius:999px;background:rgba(251,191,36,0.22);border:1px solid rgba(251,191,36,0.55);color:#fef08a;font-size:13px;font-weight:900;">⚡ ${escapeHtml(snap.category.lengthHint)}</span>`
        : ''
      elTopicGroup.innerHTML = `${escapeHtml(snap.category.icon)} ${escapeHtml(snap.category.group)}・${escapeHtml(themeLabel(snap.theme))}${lengthTag}`
      elTopicTitle.textContent = snap.category.title
      elTopicHint.textContent = snap.category.hint

      if (lastTopicId !== snap.category.id) {
        lastTopicId = snap.category.id
        elTopicCard.style.animation = 'none'
        void elTopicCard.offsetWidth
        elTopicCard.style.animation = 'wc-topic-in 0.35s cubic-bezier(0.16,1,0.3,1)'
      }
    }

    // 輪到誰
    if (elTurnBox && elTurnAvatar && elTurnLabel && elTurnName && elTurnSub) {
      if (isFinished) {
        const champ = snap.standings[0]
        elTurnBox.style.borderColor = '#facc15'
        elTurnBox.style.boxShadow = '0 0 32px rgba(250,204,21,0.32)'
        elTurnAvatar.textContent = champ?.emoji ?? '🏆'
        elTurnAvatar.style.background = champ?.hex ?? '#f59e0b'
        elTurnLabel.textContent = 'FINAL CHAMPION'
        elTurnName.textContent = champ ? `${champ.name}（${champ.score} 分）` : '結算完成'
        elTurnSub.textContent = `共接出 ${snap.totalWordCount} 個詞語・最高連勝 ${snap.maxStreak} 棒`
      } else {
        elTurnBox.style.borderColor = snap.timerExpired ? '#fb7185' : snap.currentPlayerHex
        elTurnBox.style.boxShadow = snap.timerExpired
          ? '0 0 34px rgba(244,63,94,0.48)'
          : `0 0 28px ${snap.currentPlayerHex}52`
        elTurnAvatar.textContent = snap.currentPlayerEmoji
        elTurnAvatar.style.background = snap.currentPlayerHex
        elTurnLabel.textContent = snap.isSoloHost ? '🎤 單機主持模式・目前輪次' : '⚡ 目前輪到'
        elTurnName.textContent = snap.isSoloHost ? `現場玩家（${snap.currentPlayerName}）` : snap.currentPlayerName
        elTurnSub.textContent = snap.inputMode === 0
          ? '大聲喊出一個不重複詞彙，再按「接詞成功・下一位」'
          : '在手機輸入不重複詞彙送出，或由主持人協助判定'
      }
    }

    // 最新事件提示條
    if (elEventBanner) {
      const ev = snap.lastEvent
      if (ev) {
        elEventBanner.textContent = ev.text
        elEventBanner.style.color = ev.kind === 'miss' || ev.kind === 'timeout'
          ? '#fecdd3'
          : ev.kind === 'pass'
            ? '#bbf7d0'
            : ev.kind === 'skip'
              ? '#bae6fd'
              : '#fde68a'
      }
    }

    // 主持按鈕可用狀態
    if (btnPass) btnPass.disabled = isFinished
    if (btnSkip) btnSkip.disabled = isFinished
    if (btnMiss) btnMiss.disabled = isFinished
    if (btnFinish) btnFinish.disabled = isFinished

    // 已接詞泡泡牆
    if (elBubbleCount) elBubbleCount.textContent = `本輪已接 ${snap.roundWords.length} 詞（累計 ${snap.totalWordCount}）`
    if (elBubbleStreak) elBubbleStreak.textContent = `連勝 ${snap.streak} ｜ 最高 ${snap.maxStreak}`
    if (elBubbleWall) {
      if (snap.roundWords.length === 0) {
        elBubbleWall.innerHTML = `<span style="font-size:15px;font-weight:700;color:rgba(255,255,255,0.52);padding:8px 4px;">${
          snap.inputMode === 1
            ? '等待首位玩家從手機輸入詞語…'
            : '喊出符合分類的詞彙後按下「接詞成功・下一位」累積泡泡牆！'
        }</span>`
      } else {
        const latestId = snap.roundWords[snap.roundWords.length - 1]?.id
        const bubbles = snap.roundWords.slice(-30).reverse().map((w) => {
          const isLatest = w.id === latestId
          const anim = isLatest ? 'animation:wc-pop 0.3s cubic-bezier(0.16,1,0.3,1);' : ''
          return `
            <span style="display:inline-flex;align-items:center;gap:6px;padding:7px 13px;border-radius:999px;background:${
              isLatest ? `${w.hex}38` : 'rgba(15,23,42,0.62)'
            };border:1.5px solid ${isLatest ? w.hex : `${w.hex}80`};font-size:${isLatest ? '16px' : '15px'};font-weight:800;color:#fff;box-shadow:0 4px 14px rgba(0,0,0,0.22);${anim}">
              <span style="font-size:14px;">${escapeHtml(w.emoji)}</span>
              <span>${escapeHtml(w.text)}</span>
              <span style="font-size:11px;font-weight:700;color:rgba(255,255,255,0.65);">${escapeHtml(w.playerName)}</span>
            </span>`
        }).join('')
        elBubbleWall.innerHTML = bubbles
      }
    }

    // 右側排行榜 / 單機主持戰況
    if (elSidebarTitle && elSidebarBody) {
      if (snap.isSoloHost) {
        const solo = snap.standings[0]
        elSidebarTitle.textContent = '🎤 現場主持戰況'
        elSidebarBody.innerHTML = `
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <div style="padding:14px 12px;border-radius:16px;background:rgba(15,23,42,0.56);border:1px solid rgba(52,211,153,0.4);text-align:center;">
              <div style="font-size:12px;font-weight:800;color:#6ee7b7;">總得分</div>
              <div style="font-family:ui-monospace,monospace;font-size:34px;font-weight:900;color:#fef08a;line-height:1.15;">${solo?.score ?? 0}</div>
            </div>
            <div style="padding:14px 12px;border-radius:16px;background:rgba(15,23,42,0.56);border:1px solid rgba(75,200,255,0.4);text-align:center;">
              <div style="font-size:12px;font-weight:800;color:#7dd3fc;">累計接詞</div>
              <div style="font-family:ui-monospace,monospace;font-size:34px;font-weight:900;color:#fff;line-height:1.15;">${solo?.passes ?? 0}</div>
            </div>
            <div style="padding:14px 12px;border-radius:16px;background:rgba(15,23,42,0.56);border:1px solid rgba(251,146,60,0.45);text-align:center;">
              <div style="font-size:12px;font-weight:800;color:#fdba74;">🔥 目前 / 最高連勝</div>
              <div style="font-family:ui-monospace,monospace;font-size:26px;font-weight:900;color:#fff;line-height:1.3;">${snap.streak} / ${snap.maxStreak}</div>
            </div>
            <div style="padding:14px 12px;border-radius:16px;background:rgba(15,23,42,0.56);border:1px solid rgba(244,63,94,0.45);text-align:center;">
              <div style="font-size:12px;font-weight:800;color:#fda4af;">失誤次數</div>
              <div style="font-family:ui-monospace,monospace;font-size:34px;font-weight:900;color:#fda4af;line-height:1.15;">${solo?.misses ?? 0}</div>
            </div>
          </div>
          <div style="padding:12px 14px;border-radius:16px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);font-size:13px;font-weight:700;color:rgba(255,255,255,0.86);line-height:1.65;">
            <div style="font-weight:900;color:#fde68a;margin-bottom:4px;">📺 單機投影聚會主持說明</div>
            <div>• 已進行主題數：<strong>${snap.topicsPlayed}</strong> 題</div>
            <div>• 倒數歸零不會自動結束，請放心帶現場朋友接龍！</div>
            <div>• 鍵盤快鍵：<span style="color:#86efac;">Space</span> 接詞成功、<span style="color:#7dd3fc;">S</span> 換主題、<span style="color:#fda4af;">M</span> 記失誤</div>
          </div>
          <div style="padding:12px 14px;border-radius:16px;background:rgba(16,185,129,0.12);border:1px solid rgba(52,211,153,0.32);font-size:13px;font-weight:700;color:#d1fae5;line-height:1.55;">
            💡 想多人各拿手機計分？只要從大廳讓 2～8 位朋友掃碼加入，即可自動切換為多人對戰模式！
          </div>
        `
      } else {
        const compact = snap.standings.length >= 6
        elSidebarTitle.textContent = '🏆 即時排行榜'
        elSidebarBody.innerHTML = snap.standings.map((row) => {
          const rankIcon = row.rank === 1 ? '🥇' : row.rank === 2 ? '🥈' : row.rank === 3 ? '🥉' : `${row.rank}`
          const cardStyle = row.isCurrent
            ? `border:2px solid ${row.hex};background:rgba(255,255,255,0.14);box-shadow:0 0 18px ${row.hex}44;`
            : row.rank === 1 && row.score > 0
              ? 'border:1px solid rgba(250,204,21,0.48);background:rgba(250,204,21,0.1);'
              : 'border:1px solid rgba(255,255,255,0.12);background:rgba(15,23,42,0.44);'
          return `
            <div style="display:flex;align-items:center;gap:9px;padding:${compact ? '6px 10px' : '9px 12px'};border-radius:14px;${cardStyle}${row.online ? '' : 'opacity:0.48;'}">
              <span style="width:22px;text-align:center;font-size:${compact ? '13px' : '15px'};font-weight:900;color:#fde68a;flex:none;">${rankIcon}</span>
              <span style="width:${compact ? '28px' : '34px'};height:${compact ? '28px' : '34px'};border-radius:999px;background:${row.hex};display:grid;place-items:center;font-size:${compact ? '15px' : '18px'};flex:none;">${escapeHtml(row.emoji)}</span>
              <div style="flex:1;min-width:0;display:flex;align-items:center;gap:6px;">
                <span style="font-size:${compact ? '14px' : '16px'};font-weight:900;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(row.name)}</span>
                ${row.isCurrent ? '<span style="font-size:10px;font-weight:900;padding:1px 6px;border-radius:999px;background:#facc15;color:#111827;flex:none;">輪到</span>' : ''}
                ${!row.online ? '<span style="font-size:10px;font-weight:800;padding:1px 6px;border-radius:999px;background:rgba(148,163,184,0.3);color:#e2e8f0;flex:none;">離線</span>' : ''}
              </div>
              <span style="font-size:11px;font-weight:800;color:rgba(255,255,255,0.72);white-space:nowrap;">✅${row.passes} ❌${row.misses}</span>
              <span style="font-family:ui-monospace,monospace;font-size:${compact ? '16px' : '19px'};font-weight:900;color:#fef08a;min-width:44px;text-align:right;">${row.score}</span>
            </div>`
        }).join('')
      }
    }

    updateTimerDom(snap)
  }

  function finishNow() {
    if (finished) return
    finished = true
    engine.forceFinish()
    syncPlayers()
    renderState()
    ctx.audio.victory()
    ctx.audio.finish()
    ctx.end()
  }

  function handleHostAction(action: string) {
    if (finished) return
    if (action === 'pass') {
      const res = engine.hostPass()
      if (res.ok) {
        lastTickWholeSec = Math.ceil(engine.remainingSec)
        playPassSfx()
        syncPlayers()
        renderState()
      }
    } else if (action === 'skip') {
      const res = engine.hostSkipTopic()
      if (res.ok) {
        lastTickWholeSec = Math.ceil(engine.remainingSec)
        playSkipSfx()
        syncPlayers()
        renderState()
      }
    } else if (action === 'miss') {
      const res = engine.hostMiss('miss')
      if (res.ok) {
        playMissSfx()
        if (res.finished) {
          finishNow()
        } else {
          lastTickWholeSec = Math.ceil(engine.remainingSec)
          syncPlayers()
          renderState()
        }
      }
    } else if (action === 'finish') {
      finishNow()
    }
  }

  function buildStageDom(container: HTMLElement) {
    const modeLabel = engine.isSoloHost ? '🎤 單機主持' : `👥 ${ctx.players.length} 人連線`
    const inputBadge = engine.inputMode === 0 ? '🗣️ 口頭交棒' : '⌨️ 打字防重複'
    const bgTint = isXmasTheme
      ? 'radial-gradient(circle at 22% 24%,rgba(22,163,74,0.18),rgba(8,22,16,0.48) 54%,rgba(14,8,14,0.62) 100%)'
      : 'radial-gradient(circle at 22% 24%,rgba(255,61,145,0.16),rgba(14,12,30,0.48) 54%,rgba(8,8,20,0.62) 100%)'

    container.innerHTML = `
      <div id="wc-alert-edge" style="position:absolute;inset:0;pointer-events:none;z-index:1;opacity:0;box-shadow:inset 0 0 88px rgba(244,63,94,0.68);transition:opacity 0.25s;"></div>
      <div style="position:relative;z-index:2;width:100%;height:100%;display:flex;flex-direction:column;gap:12px;padding:18px 26px 20px;box-sizing:border-box;color:#fff;font-family:system-ui,-apple-system,'PingFang TC','Noto Sans TC',sans-serif;background:${bgTint};overflow:hidden;">
        <!-- 頂部狀態列（右側預留 76px 避開系統齒輪按鈕） -->
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding-right:76px;flex:none;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span style="background:${isXmasTheme ? 'linear-gradient(135deg,#dc2626,#15803d)' : 'linear-gradient(135deg,#ff3d91,#7c3aed)'};color:#fff;font-weight:900;padding:7px 16px;border-radius:999px;font-size:18px;box-shadow:0 4px 16px rgba(0,0,0,0.34);">🔗 詞語接龍</span>
            <span style="background:rgba(15,23,42,0.52);border:1px solid rgba(255,255,255,0.18);backdrop-filter:blur(8px);padding:6px 13px;border-radius:999px;font-weight:800;font-size:14px;">${modeLabel}</span>
            <span id="wc-round-badge" style="background:rgba(15,23,42,0.52);border:1px solid rgba(255,255,255,0.18);backdrop-filter:blur(8px);padding:6px 13px;border-radius:999px;font-weight:800;font-size:14px;"></span>
            <span style="background:rgba(15,23,42,0.52);border:1px solid rgba(255,255,255,0.18);backdrop-filter:blur(8px);padding:6px 13px;border-radius:999px;font-weight:800;font-size:14px;color:${accentHex};">${escapeHtml(themeLabel(engine.theme))}</span>
            <span style="background:rgba(15,23,42,0.52);border:1px solid rgba(255,255,255,0.18);backdrop-filter:blur(8px);padding:6px 13px;border-radius:999px;font-weight:800;font-size:14px;color:#bae6fd;">${inputBadge}</span>
          </div>
          <span id="wc-streak-badge" style="background:rgba(15,23,42,0.52);border:1px solid rgba(255,255,255,0.18);backdrop-filter:blur(8px);padding:6px 14px;border-radius:999px;font-weight:900;font-size:15px;color:#fde68a;"></span>
        </div>

        <!-- 主舞台雙欄 -->
        <div style="flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1.65fr) minmax(300px,0.85fr);gap:16px;align-items:stretch;">
          <!-- 左側核心舞台 -->
          <div style="display:flex;flex-direction:column;gap:12px;padding:18px 22px;border-radius:28px;background:rgba(15,23,42,0.44);border:1.5px solid rgba(255,255,255,0.16);backdrop-filter:blur(12px);min-height:0;overflow:hidden;">
            <!-- 超大分類主題卡 -->
            <div id="wc-topic-card" style="flex:none;width:100%;padding:16px 24px;border-radius:22px;background:${
              isXmasTheme
                ? 'linear-gradient(135deg,rgba(220,38,38,0.28),rgba(22,101,52,0.34))'
                : 'linear-gradient(135deg,rgba(255,61,145,0.24),rgba(79,70,229,0.28))'
            };border:2px solid ${accentHex}88;text-align:center;box-shadow:0 10px 28px rgba(0,0,0,0.28);box-sizing:border-box;">
              <div id="wc-topic-group" style="font-size:14px;font-weight:900;letter-spacing:0.1em;color:#fde68a;display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:4px;"></div>
              <div id="wc-topic-title" style="margin-top:4px;font-size:clamp(30px,3.8vw,52px);font-weight:900;line-height:1.18;color:#fff;text-shadow:0 4px 20px rgba(0,0,0,0.48);"></div>
              <div id="wc-topic-hint" style="margin-top:4px;font-size:14px;font-weight:700;color:rgba(255,255,255,0.82);"></div>
            </div>

            <!-- 輪次與限時倒數進度條 -->
            <div id="wc-turn-box" style="flex:none;display:flex;flex-direction:column;gap:10px;padding:13px 18px;border-radius:20px;background:rgba(15,23,42,0.58);border:2px solid ${accentSecondaryHex};box-sizing:border-box;transition:border-color 0.2s,box-shadow 0.2s;">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;">
                <div style="display:flex;align-items:center;gap:12px;min-width:0;">
                  <div id="wc-turn-avatar" style="width:54px;height:54px;border-radius:999px;display:grid;place-items:center;font-size:30px;flex:none;box-shadow:0 6px 16px rgba(0,0,0,0.36);"></div>
                  <div style="min-width:0;">
                    <div id="wc-turn-label" style="font-size:12px;font-weight:900;letter-spacing:0.1em;color:#fde68a;"></div>
                    <div id="wc-turn-name" style="font-size:clamp(20px,2.4vw,30px);font-weight:900;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></div>
                    <div id="wc-turn-sub" style="font-size:12px;font-weight:700;color:rgba(255,255,255,0.76);"></div>
                  </div>
                </div>
                <div style="display:flex;align-items:baseline;gap:4px;flex:none;text-align:right;">
                  <span id="wc-timer-num" style="font-family:ui-monospace,monospace;font-size:clamp(40px,4.5vw,58px);font-weight:900;line-height:1;min-width:72px;text-align:right;text-shadow:0 0 22px rgba(255,255,255,0.22);"></span>
                  <span style="font-size:15px;font-weight:900;color:rgba(255,255,255,0.68);">秒</span>
                </div>
              </div>
              <div style="width:100%;height:14px;border-radius:999px;background:rgba(255,255,255,0.12);overflow:hidden;border:1px solid rgba(255,255,255,0.12);">
                <div id="wc-timer-bar" style="height:100%;width:100%;border-radius:999px;transition:width 0.1s linear,background 0.2s;"></div>
              </div>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:12px;font-weight:800;">
                <span id="wc-timer-hint"></span>
                <span id="wc-event-banner" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:55%;text-align:right;"></span>
              </div>
            </div>

            <!-- 大螢幕超大主持按鈕列（單機／聚會投影必備，節點穩定不重建） -->
            <div style="flex:none;display:grid;grid-template-columns:1.85fr 1fr 1.15fr 0.85fr;gap:10px;">
              <button type="button" class="wc-btn" data-testid="wc-host-pass" data-act="pass" style="cursor:pointer;min-height:60px;border:2px solid rgba(167,243,208,0.8);border-radius:16px;padding:10px 16px;font-size:clamp(16px,1.65vw,21px);font-weight:900;color:#052e16;background:linear-gradient(135deg,#4ade80,#10b981);box-shadow:0 8px 22px rgba(16,185,129,0.38);white-space:nowrap;">
                ✅ 接詞成功・下一位
              </button>
              <button type="button" class="wc-btn" data-testid="wc-host-skip" data-act="skip" style="cursor:pointer;min-height:60px;border:1.5px solid rgba(125,211,252,0.65);border-radius:16px;padding:10px 12px;font-size:clamp(14px,1.35vw,17px);font-weight:900;color:#e0f2fe;background:linear-gradient(135deg,rgba(14,165,233,0.46),rgba(79,70,229,0.46));box-shadow:0 6px 18px rgba(14,165,233,0.24);white-space:nowrap;">
                🔄 換主題
              </button>
              <button type="button" class="wc-btn" data-testid="wc-host-miss" data-act="miss" style="cursor:pointer;min-height:60px;border:1.5px solid rgba(253,164,175,0.7);border-radius:16px;padding:10px 12px;font-size:clamp(14px,1.35vw,17px);font-weight:900;color:#fff;background:linear-gradient(135deg,#f43f5e,#be123c);box-shadow:0 6px 18px rgba(244,63,94,0.3);white-space:nowrap;">
                ⏰ 逾時記失誤
              </button>
              <button type="button" class="wc-btn" data-testid="wc-host-finish" data-act="finish" style="cursor:pointer;min-height:60px;border:1.5px solid rgba(253,224,71,0.6);border-radius:16px;padding:10px 12px;font-size:clamp(14px,1.35vw,17px);font-weight:900;color:#fef9c3;background:rgba(15,23,42,0.68);box-shadow:0 6px 16px rgba(0,0,0,0.26);white-space:nowrap;">
                🏁 結算
              </button>
            </div>

            <!-- 已接詞泡泡牆 -->
            <div style="flex:1;min-height:110px;display:flex;flex-direction:column;gap:8px;padding:12px 16px;border-radius:20px;background:rgba(15,23,42,0.46);border:1px solid rgba(255,255,255,0.14);overflow:hidden;">
              <div style="flex:none;display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:900;color:#fde68a;">
                <span id="wc-bubble-count"></span>
                <span id="wc-bubble-streak" style="color:${accentSecondaryHex};"></span>
              </div>
              <div id="wc-bubble-wall" style="flex:1;min-height:0;display:flex;flex-wrap:wrap;align-content:flex-start;gap:8px;overflow-y:auto;padding-right:4px;"></div>
            </div>
          </div>

          <!-- 右側即時排行榜 / 單機主持戰況 -->
          <div style="display:flex;flex-direction:column;gap:10px;padding:16px 18px;border-radius:26px;background:rgba(15,23,42,0.48);border:1px solid rgba(255,255,255,0.16);backdrop-filter:blur(12px);min-height:0;overflow:hidden;">
            <div style="flex:none;display:flex;align-items:center;justify-content:space-between;">
              <span id="wc-sidebar-title" style="font-size:16px;font-weight:900;color:#fde68a;"></span>
              <span style="font-size:12px;font-weight:800;color:#86efac;">成功 +${PASS_SCORE}</span>
            </div>
            <div id="wc-sidebar-body" style="flex:1;min-height:0;display:flex;flex-direction:column;gap:8px;overflow-y:auto;"></div>
          </div>
        </div>
      </div>
    `

    elAlertEdge = container.querySelector('#wc-alert-edge')
    elRoundBadge = container.querySelector('#wc-round-badge')
    elStreakBadge = container.querySelector('#wc-streak-badge')
    elEventBanner = container.querySelector('#wc-event-banner')
    elTopicCard = container.querySelector('#wc-topic-card')
    elTopicGroup = container.querySelector('#wc-topic-group')
    elTopicTitle = container.querySelector('#wc-topic-title')
    elTopicHint = container.querySelector('#wc-topic-hint')
    elTurnBox = container.querySelector('#wc-turn-box')
    elTurnAvatar = container.querySelector('#wc-turn-avatar')
    elTurnLabel = container.querySelector('#wc-turn-label')
    elTurnName = container.querySelector('#wc-turn-name')
    elTurnSub = container.querySelector('#wc-turn-sub')
    elTimerNum = container.querySelector('#wc-timer-num')
    elTimerBar = container.querySelector('#wc-timer-bar')
    elTimerHint = container.querySelector('#wc-timer-hint')
    elBubbleCount = container.querySelector('#wc-bubble-count')
    elBubbleStreak = container.querySelector('#wc-bubble-streak')
    elBubbleWall = container.querySelector('#wc-bubble-wall')
    elSidebarTitle = container.querySelector('#wc-sidebar-title')
    elSidebarBody = container.querySelector('#wc-sidebar-body')
    btnPass = container.querySelector('[data-testid="wc-host-pass"]')
    btnSkip = container.querySelector('[data-testid="wc-host-skip"]')
    btnMiss = container.querySelector('[data-testid="wc-host-miss"]')
    btnFinish = container.querySelector('[data-testid="wc-host-finish"]')
  }

  return {
    initialize() {
      backdrop = mountPartyBackdrop(
        ctx,
        isXmasTheme
          ? { bgA: [0.04, 0.14, 0.09], bgB: [0.22, 0.06, 0.09], accent: [0.98, 0.78, 0.25] }
          : { bgA: [0.08, 0.05, 0.18], bgB: [0.22, 0.07, 0.28], accent: [1.0, 0.28, 0.62] },
      )
      root = document.createElement('div')
      root.style.cssText = 'position:absolute;inset:0;z-index:10;'
      ensureStyles(root)
      const content = document.createElement('div')
      content.style.cssText = 'position:absolute;inset:0;'
      buildStageDom(content)
      root.appendChild(content)
      ctx.stage.appendChild(root)

      ctx.addListener(root, 'click', (e: MouseEvent) => {
        const btn = (e.target as HTMLElement | null)?.closest('[data-act]') as HTMLElement | null
        if (btn?.dataset.act) handleHostAction(btn.dataset.act)
      })

      ctx.addListener(window, 'keydown', (e: KeyboardEvent) => {
        if (finished || e.repeat) return
        const tag = (e.target as HTMLElement | null)?.tagName
        if (tag && ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(tag)) return
        if (e.code === 'Space') {
          e.preventDefault()
          handleHostAction('pass')
        } else if (e.code === 'KeyS') {
          e.preventDefault()
          handleHostAction('skip')
        } else if (e.code === 'KeyM') {
          e.preventDefault()
          handleHostAction('miss')
        }
      })

      renderState()
    },
    start() {
      ctx.audio.go()
      syncPlayers()
      renderState()
    },
    onPlayerInput(input: PlayerInput) {
      if (finished) return
      if (input.inputType === 'pass' || (input.inputType === 'press' && engine.inputMode === 0)) {
        const res = engine.submitPass(input.playerId)
        if (res.ok) {
          lastTickWholeSec = Math.ceil(engine.remainingSec)
          playPassSfx()
          syncPlayers()
          renderState()
        }
        return
      }
      if (input.inputType === 'word' || input.inputType === 'answer') {
        const res = engine.submitWord(input.playerId, input.inputData?.text)
        if (res.ok) {
          lastTickWholeSec = Math.ceil(engine.remainingSec)
          playPassSfx()
          syncPlayers()
          renderState()
        } else {
          ctx.audio.beep(190, 0.08, 'sawtooth', 0.07)
          ctx.sendToPlayers({ wordChainView: engine.playerView(input.playerId) }, [input.playerId])
        }
      }
    },
    update(dt: number) {
      if (finished) return
      if (ctx.gameTime() >= ctx.duration - 2) {
        finishNow()
        return
      }

      const ev = engine.tick(dt)
      if (ev === 'finished') {
        playMissSfx()
        finishNow()
        return
      }
      if (ev === 'timeout-hold') {
        playMissSfx()
        syncPlayers()
        renderState()
        return
      }
      if (ev === 'timeout-miss') {
        lastTickWholeSec = Math.ceil(engine.remainingSec)
        playMissSfx()
        syncPlayers()
        renderState()
        return
      }

      const snap = engine.publicSnapshot()
      updateTimerDom(snap)

      const wholeSec = Math.ceil(engine.remainingSec)
      if (wholeSec !== lastTickWholeSec && wholeSec > 0) {
        lastTickWholeSec = wholeSec
        if (wholeSec <= 3) {
          ctx.audio.beep(880, 0.09, 'sawtooth', 0.1)
        } else {
          ctx.audio.beep(480, 0.04, 'triangle', 0.04)
        }
      }

      // 每 0.5 秒同步一次手機端倒數，避免過度廣播
      if (ctx.gameTime() - lastPlayerSyncAt >= 0.5) {
        syncPlayers()
      }
    },
    pause() {},
    resume() {},
    onPlayerDisconnected(playerId: string) {
      const changed = engine.setOnline(playerId, false)
      syncPlayers()
      if (changed) {
        lastTickWholeSec = Math.ceil(engine.remainingSec)
      }
      renderState()
    },
    onPlayerReconnected(playerId: string) {
      engine.setOnline(playerId, true)
      syncPlayers()
      renderState()
    },
    getResult(): GameResult | null {
      if (!finished) return null
      return engine.getResult()
    },
    destroy() {
      root?.remove()
      root = null
      elRoundBadge = null
      elStreakBadge = null
      elEventBanner = null
      elAlertEdge = null
      elTopicCard = null
      elTopicGroup = null
      elTopicTitle = null
      elTopicHint = null
      elTurnBox = null
      elTurnAvatar = null
      elTurnLabel = null
      elTurnName = null
      elTurnSub = null
      elTimerNum = null
      elTimerBar = null
      elTimerHint = null
      elBubbleCount = null
      elBubbleStreak = null
      elBubbleWall = null
      elSidebarTitle = null
      elSidebarBody = null
      btnPass = null
      btnSkip = null
      btnMiss = null
      btnFinish = null
      backdrop?.destroy()
      backdrop = null
    },
  }
}

export default defineGame({
  gameId: '317-word-chain-arena',
  instructions: [
    '每輪抽出一個主題分類（一般／聖誕快手／混合），依序輪到每位玩家在限時內說出或輸入不重複詞彙',
    '支援 1 人單機大螢幕主持與 2～8 人連線雙模式：接詞成功 +20 分並重置倒數，大螢幕提供超大主持按鈕',
    '口頭模式喊完詞彙按下大按鈕交棒；打字模式自動檢查非空與防重複，並累積大螢幕詞語泡泡牆',
  ],
  thumbnail: '🔗',
  controller: { type: 'single-button', wordChainPad: true },
  scoring: { unit: '分' },
  create,
})
