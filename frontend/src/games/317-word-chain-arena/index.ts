import { championLabel } from '@/sdk/ranks'
import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import { ensurePartyStageStyles } from '@/sdk/party-stage'
import {
  escapePartyHtml,
  renderAvatarHtml,
  renderSpotlightCardHtml,
  type PartyAvatarPlayer,
} from '@/sdk/party-avatar'
import {
  PASS_SCORE,
  themeLabel,
  WordChainEngine,
  type WordChainPublicSnapshot,
} from './logic'

const STYLE_ID = 'wc-stage-styles'

function ensureStyles() {
  ensurePartyStageStyles()
  if (typeof document === 'undefined' || !document.head) return
  if (document.getElementById(STYLE_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = `
    .wc-alert-edge {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 6;
      opacity: 0;
      box-shadow: inset 0 0 84px rgba(244,63,94,0.68);
      transition: opacity 0.25s;
    }
    .wc-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.58fr) minmax(240px, 0.88fr);
      gap: 12px;
      width: 100%;
      align-items: stretch;
    }
    .wc-stage-card {
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-width: 0;
    }
    .wc-topic-card {
      width: 100%;
      padding: 10px 16px;
      border-radius: 18px;
      text-align: center;
      box-shadow: 0 8px 24px rgba(0,0,0,0.26);
    }
    .wc-topic-title {
      margin-top: 2px;
      font-size: clamp(22px, 3.2vw, 40px);
      font-weight: 900;
      line-height: 1.18;
      color: #fff;
      text-shadow: 0 4px 16px rgba(0,0,0,0.48);
      word-break: break-word;
    }
    .wc-turn-box {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 10px 12px;
      border-radius: 16px;
      background: rgba(15,23,42,0.58);
      border: 2px solid rgba(255,255,255,0.2);
      transition: border-color 0.2s, box-shadow 0.2s;
    }
    .wc-turn-top {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
      gap: 12px;
    }
    .wc-timer-col {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      justify-content: center;
      min-width: 72px;
      flex-shrink: 0;
    }
    .wc-timer-num {
      font-family: ui-monospace, monospace;
      font-size: clamp(32px, 4vw, 48px);
      font-weight: 900;
      line-height: 1;
      text-align: right;
      text-shadow: 0 0 20px rgba(255,255,255,0.22);
    }
    .wc-wall {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 8px 12px;
      border-radius: 14px;
      background: rgba(15,23,42,0.48);
      border: 1px solid rgba(255,255,255,0.14);
      max-height: 100px;
      overflow: hidden;
    }
    .wc-wall-list {
      display: flex;
      flex-wrap: wrap;
      align-content: flex-start;
      gap: 6px;
      overflow-y: auto;
    }
    .wc-side-card {
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-width: 0;
      min-height: 0;
      max-height: 100%;
      overflow: hidden;
    }
    .wc-standing-list {
      flex: 1 1 auto;
      min-height: 0;
      max-height: none;
      display: flex;
      flex-direction: column;
      gap: 6px;
      overflow-y: auto;
    }
    .wc-standing-dense {
      gap: 5px;
    }
    .wc-standing-card {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 9px;
      border-radius: 12px;
    }
    .wc-standing-name {
      font-size: 14px;
      font-weight: 900;
      color: #fff;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .wc-standing-meta {
      flex-shrink: 0;
      white-space: nowrap;
    }
    .wc-footer-inner {
      display: flex;
      flex-direction: column;
      gap: 6px;
      width: 100%;
    }
    .wc-btn {
      cursor: pointer;
      min-width: 104px;
      min-height: 40px;
      flex: 1 1 auto;
      border-radius: 12px;
      padding: 8px 12px;
      font-size: 14px;
      font-weight: 900;
      white-space: nowrap;
      transition: transform 0.12s ease, filter 0.12s ease;
    }
    .wc-btn:active { transform: translateY(1px) scale(0.98) !important; }
    .wc-btn:hover { filter: brightness(1.08); }
    .wc-btn:disabled { opacity: 0.45; cursor: not-allowed; filter: none; }
    .wc-roster-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 9px 3px 4px;
      border-radius: 999px;
      border: 1px solid rgba(255,255,255,0.14);
      background: rgba(15,23,42,0.62);
      font-size: 12px;
      font-weight: 800;
      color: #f8fafc;
      white-space: nowrap;
      min-width: 0;
      max-width: clamp(138px, 11.5cqw, 210px);
    }
    .wc-roster-name {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .wc-roster-score {
      flex-shrink: 0;
      color: #fde68a;
      font-family: ui-monospace, monospace;
    }
    @container party-stage (min-width: 720px) {
      .wc-root .ps-header { padding-right: var(--ps-safe-top); }
    }
    @container party-stage (max-height: 580px) {
      .wc-topic-card { padding: 7px 12px; }
      .wc-topic-title { font-size: clamp(20px, 2.8vw, 32px); }
      .wc-wall { max-height: 76px; padding: 6px 10px; }
      .wc-standing-list { max-height: 220px; }
    }
    @container party-stage (max-width: 560px) {
      .wc-grid {
        grid-template-columns: minmax(0, 1fr);
        gap: 8px;
      }
      .wc-turn-top {
        grid-template-columns: minmax(0, 1fr);
        gap: 8px;
      }
      .wc-timer-col {
        flex-direction: row;
        align-items: baseline;
        justify-content: center;
        gap: 4px;
      }
      .wc-standing-list { max-height: 200px; }
    }
    @container party-stage (min-width: 1180px) and (min-height: 680px) {
      .wc-root .ps-header { padding-top: 12px; padding-bottom: 12px; padding-left: 20px; }
      .wc-root .ps-header .ps-badge { font-size: clamp(16px, 1.2cqw, 20px); padding: 6px 14px; }
      .wc-root .ps-center { max-width: min(95%, 1600px); }
      .wc-grid { grid-template-columns: minmax(0, 1.56fr) minmax(300px, 0.92fr); gap: 18px; }
      .wc-topic-card { padding: clamp(12px, 1.9cqh, 20px) 22px; }
      .wc-topic-title { font-size: clamp(32px, 3.2cqw, 52px); }
      .wc-turn-box { padding: clamp(12px, 1.9cqh, 18px) 18px; gap: 10px; }
      .wc-timer-num { font-size: clamp(42px, 4cqw, 62px); }
      .wc-wall { max-height: clamp(92px, 17cqh, 150px); padding: 10px 14px; }
      .wc-standing-list { max-height: none; gap: 8px; }
      .wc-standing-dense { gap: 5px; }
      .wc-btn { min-height: clamp(44px, 6.2cqh, 54px); font-size: clamp(16px, 1.25cqw, 20px); }
      .wc-roster-chip { font-size: clamp(14px, 1.05cqw, 17px); max-width: clamp(138px, 11.5cqw, 210px); }
    }
    /* 1280×720、1366×768 也符合上面的大螢幕規則，緊湊尺寸要放在它後面才會生效 */
    @container party-stage (min-width: 1180px) and (min-height: 680px) and (max-height: 860px) {
      .wc-side-card { padding: 8px 10px; gap: 5px; }
      .wc-standing-dense { gap: 3px; }
      .wc-standing-dense .wc-standing-card { padding: 4px 8px; gap: 6px; border-radius: 10px; }
      .wc-standing-dense .pa-avatar { width: 26px !important; height: 26px !important; }
      .wc-standing-dense .wc-standing-name { font-size: 13px; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .wc-roster-chip { padding: 2px 7px 2px 4px; gap: 4px; }
      .wc-root .wc-turn-box .pa-spotlight-hero .pa-spotlight-portrait { height: 60px; max-width: 84px; }
      .wc-roster-chip .pa-avatar { width: 26px !important; height: 26px !important; }
    }
    /* 1024×576：8 人清單不限高，改用緊湊列距 */
    @container party-stage (min-width: 900px) and (min-height: 480px) and (max-height: 580px) {
      .wc-side-card { padding: 8px 10px; gap: 5px; }
      .wc-standing-list { max-height: none; }
      .wc-standing-dense { gap: 2px; }
      .wc-standing-dense .wc-standing-card { padding: 2px 8px; gap: 6px; border-radius: 9px; }
      .wc-standing-dense .pa-avatar { width: 22px !important; height: 22px !important; }
      .wc-standing-dense .wc-standing-name { font-size: 13px; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    }
    @keyframes wc-pop {
      0% { transform: scale(0.76) translateY(6px); opacity: 0; }
      100% { transform: scale(1) translateY(0); opacity: 1; }
    }
    @keyframes wc-urgent-pulse {
      0%, 100% { transform: scale(1); filter: brightness(1); }
      50% { transform: scale(1.04); filter: brightness(1.18); }
    }
    @keyframes wc-edge-alert {
      0%, 100% { opacity: 0.35; }
      50% { opacity: 0.88; }
    }
    @keyframes wc-topic-in {
      0% { transform: translateY(-8px) scale(0.97); opacity: 0.45; }
      100% { transform: translateY(0) scale(1); opacity: 1; }
    }
  `
  document.head.appendChild(style)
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
  let lastSpotlightKey = ''
  let lastBubbleTopicId = ''
  let lastLatestWordId = -1
  let lastSidebarMode = ''
  let lastRosterKey = ''
  const bubbleNodes = new Map<number, HTMLElement>()
  const sidebarRowNodes = new Map<string, HTMLElement>()
  const sidebarRowKeys = new Map<string, string>()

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
  let elTurnSpotlight: HTMLElement | null = null
  let elTimerNum: HTMLElement | null = null
  let elTimerBar: HTMLElement | null = null
  let elTimerHint: HTMLElement | null = null
  let elBubbleCount: HTMLElement | null = null
  let elBubbleStreak: HTMLElement | null = null
  let elBubbleWall: HTMLElement | null = null
  let elSidebarTitle: HTMLElement | null = null
  let elSidebarBody: HTMLElement | null = null
  let elRosterStrip: HTMLElement | null = null
  let btnPass: HTMLButtonElement | null = null
  let btnSkip: HTMLButtonElement | null = null
  let btnMiss: HTMLButtonElement | null = null
  let btnFinish: HTMLButtonElement | null = null

  function avatarPlayer(id: string | undefined, fallback: { name: string; emoji?: string; hex?: string }): PartyAvatarPlayer {
    const matched = id ? ctx.players.find((p) => p.id === id) : undefined
    if (matched) return matched
    return {
      id,
      name: fallback.name,
      emoji: fallback.emoji,
      hex: fallback.hex,
    }
  }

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
    ctx.audio.beep(145, 0.3, 'triangle', 0.12)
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
      elTimerHint.textContent = '⏰ 時間到！請點「接詞成功」或「逾時失誤」繼續'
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
      elRoundBadge.textContent = snap.closing && snap.phase === 'playing' ? '補齊最後一圈' : `第 ${snap.round} / ${snap.totalRounds} 輪`
    }
    if (elStreakBadge) {
      elStreakBadge.textContent = `🔥 連勝 ${snap.streak}`
      elStreakBadge.style.borderColor = snap.streak >= 3 ? 'rgba(251,146,60,0.85)' : 'rgba(255,255,255,0.18)'
      elStreakBadge.style.background = snap.streak >= 3 ? 'rgba(234,88,12,0.34)' : 'rgba(15,23,42,0.68)'
    }

    // 主題卡
    if (elTopicGroup && elTopicTitle && elTopicHint && elTopicCard) {
      const lengthTag = snap.category.lengthHint
        ? ` <span style="display:inline-flex;padding:1px 8px;border-radius:999px;background:rgba(251,191,36,0.22);border:1px solid rgba(251,191,36,0.55);color:#fef08a;font-size:11px;font-weight:900;">⚡ ${escapePartyHtml(snap.category.lengthHint)}</span>`
        : ''
      elTopicGroup.innerHTML = `${escapePartyHtml(snap.category.icon)} ${escapePartyHtml(snap.category.group)}・${escapePartyHtml(themeLabel(snap.theme))}${lengthTag}`
      elTopicTitle.textContent = snap.category.title
      elTopicHint.textContent = snap.category.hint

      if (lastTopicId !== snap.category.id) {
        lastTopicId = snap.category.id
        elTopicCard.style.animation = 'none'
        void elTopicCard.offsetWidth
        elTopicCard.style.animation = 'wc-topic-in 0.35s cubic-bezier(0.16,1,0.3,1)'
      }
    }

    // 輪到誰聚光卡（只在狀態切換時重建 DOM）
    if (elTurnBox && elTurnSpotlight) {
      const champ = snap.standings[0]
      const spotlightKey = `${snap.phase}|${snap.closing}|${snap.currentPlayerId}|${snap.timerExpired}|${snap.totalWordCount}|${snap.maxStreak}|${champ?.id ?? ''}|${champ?.score ?? 0}`
      elTurnBox.style.borderColor = isFinished
        ? '#facc15'
        : snap.timerExpired
          ? '#fb7185'
          : snap.currentPlayerHex
      elTurnBox.style.boxShadow = isFinished
        ? '0 0 24px rgba(250,204,21,0.3)'
        : snap.timerExpired
          ? '0 0 26px rgba(244,63,94,0.44)'
          : `0 0 20px ${snap.currentPlayerHex}44`

      if (spotlightKey !== lastSpotlightKey) {
        lastSpotlightKey = spotlightKey
        if (isFinished) {
          const champPlayer = avatarPlayer(champ?.id, {
            name: champ?.name ?? '結算完成',
            emoji: champ?.emoji ?? '🏆',
            hex: champ?.hex ?? '#f59e0b',
          })
          elTurnSpotlight.innerHTML = renderSpotlightCardHtml(champPlayer, {
            label: championLabel(snap.standings, '🏆 最終冠軍'),
            subtitle: `共接出 ${snap.totalWordCount} 詞・最高連勝 ${snap.maxStreak} 棒`,
            badge: champ ? `${champ.score} 分` : '完成',
            view: 'full',
            layout: 'hero',
            size: 'sm',
            accentColor: '#facc15',
            glow: true,
          })
        } else {
          const turnPlayer = avatarPlayer(snap.currentPlayerId, {
            name: snap.currentPlayerName,
            emoji: snap.currentPlayerEmoji,
            hex: snap.currentPlayerHex,
          })
          elTurnSpotlight.innerHTML = renderSpotlightCardHtml(turnPlayer, {
            label: snap.closing ? '🔗 補齊最後一圈' : '🔗 輪到接詞',
            subtitle: snap.inputMode === 0
              ? '喊出不重複詞彙後，按「接詞成功」交棒'
              : '手機輸入不重複詞彙送出',
            badge: snap.isSoloHost ? '主持' : '輪到',
            view: 'full',
            layout: 'hero',
            size: 'sm',
            accentColor: snap.timerExpired ? '#fb7185' : (snap.currentPlayerHex || accentSecondaryHex),
            glow: true,
          })
        }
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
    if (btnFinish) {
      btnFinish.disabled = isFinished
      btnFinish.textContent = snap.closing && !isFinished ? '🏁 立即結束' : '🏁 結算'
    }

    // 已接詞泡泡牆（增量 prepend，既有泡泡不重建也不重播 wc-pop，保留 scrollTop）
    if (elBubbleCount) elBubbleCount.textContent = `本輪已接 ${snap.roundWords.length} 詞（累計 ${snap.totalWordCount}）`
    if (elBubbleStreak) elBubbleStreak.textContent = `連勝 ${snap.streak} ｜ 最高 ${snap.maxStreak}`
    if (elBubbleWall) {
      const savedWallScroll = elBubbleWall.scrollTop
      if (snap.roundWords.length === 0 || lastBubbleTopicId !== snap.category.id) {
        lastBubbleTopicId = snap.category.id
        lastLatestWordId = -1
        bubbleNodes.clear()
        elBubbleWall.innerHTML = ''
      }
      if (snap.roundWords.length === 0) {
        elBubbleWall.innerHTML = `<span data-wc-empty style="font-size:12px;font-weight:700;color:rgba(255,255,255,0.52);padding:2px;">${
          snap.inputMode === 1
            ? '等待首位玩家從手機輸入詞語…'
            : '喊出符合分類的詞彙後按下「接詞成功」累積泡泡牆！'
        }</span>`
      } else {
        elBubbleWall.querySelector('[data-wc-empty]')?.remove()
        const visible = snap.roundWords.slice(-30)
        const keepIds = new Set(visible.map((w) => w.id))
        const latestId = visible[visible.length - 1]?.id ?? -1
        for (const [id, node] of bubbleNodes) {
          if (!keepIds.has(id)) {
            node.remove()
            bubbleNodes.delete(id)
          }
        }
        if (lastLatestWordId !== latestId && bubbleNodes.has(lastLatestWordId)) {
          const prevLatest = bubbleNodes.get(lastLatestWordId)!
          prevLatest.style.background = 'rgba(15,23,42,0.62)'
          if (prevLatest.dataset.hex) prevLatest.style.border = `1.5px solid ${prevLatest.dataset.hex}80`
        }
        for (const w of visible) {
          if (bubbleNodes.has(w.id)) continue
          const isLatest = w.id === latestId
          const span = document.createElement('span')
          span.dataset.wcWordId = String(w.id)
          span.dataset.hex = w.hex
          span.style.cssText = `display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:999px;background:${
            isLatest ? `${escapePartyHtml(w.hex)}38` : 'rgba(15,23,42,0.62)'
          };border:1.5px solid ${isLatest ? escapePartyHtml(w.hex) : `${escapePartyHtml(w.hex)}80`};font-size:13px;font-weight:800;color:#fff;${isLatest ? 'animation:wc-pop 0.3s cubic-bezier(0.16,1,0.3,1);' : ''}`
          span.innerHTML = `<span style="font-size:12px;">${escapePartyHtml(w.emoji)}</span><span>${escapePartyHtml(w.text)}</span><span style="font-size:10px;font-weight:700;color:rgba(255,255,255,0.65);">${escapePartyHtml(w.playerName)}</span>`
          bubbleNodes.set(w.id, span)
          elBubbleWall.prepend(span)
        }
        lastLatestWordId = latestId
      }
      elBubbleWall.scrollTop = savedWallScroll
    }

    // 右側排行榜 / 單機主持戰況（複用節點並保留 scrollTop）
    if (elSidebarTitle && elSidebarBody) {
      const sidebarBody = elSidebarBody
      const savedSideScroll = sidebarBody.scrollTop
      if (snap.isSoloHost) {
        lastSidebarMode = 'solo'
        sidebarRowNodes.clear()
        sidebarRowKeys.clear()
        const solo = snap.standings[0]
        const soloPlayer = avatarPlayer(solo?.id, {
          name: solo?.name ?? '現場主持隊',
          emoji: solo?.emoji ?? '🎤',
          hex: solo?.hex ?? '#f59e0b',
        })
        elSidebarTitle.textContent = '🎤 現場主持戰況'
        elSidebarBody.innerHTML = `
          <div style="display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:12px;background:rgba(15,23,42,0.56);border:1px solid rgba(255,255,255,0.12);">
            ${renderAvatarHtml(soloPlayer, { size: 36, glow: true })}
            <div style="min-width:0;">
              <div style="font-size:13px;font-weight:900;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapePartyHtml(soloPlayer.name)}</div>
              <div style="font-size:11px;font-weight:700;color:#fde68a;">已進行 ${snap.topicsPlayed} 個主題</div>
            </div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
            <div style="padding:8px;border-radius:12px;background:rgba(15,23,42,0.56);border:1px solid rgba(52,211,153,0.4);text-align:center;">
              <div style="font-size:10px;font-weight:800;color:#6ee7b7;">總得分</div>
              <div style="font-family:ui-monospace,monospace;font-size:24px;font-weight:900;color:#fef08a;line-height:1.15;">${solo?.score ?? 0}</div>
            </div>
            <div style="padding:8px;border-radius:12px;background:rgba(15,23,42,0.56);border:1px solid rgba(75,200,255,0.4);text-align:center;">
              <div style="font-size:10px;font-weight:800;color:#7dd3fc;">累計接詞</div>
              <div style="font-family:ui-monospace,monospace;font-size:24px;font-weight:900;color:#fff;line-height:1.15;">${solo?.passes ?? 0}</div>
            </div>
            <div style="padding:8px;border-radius:12px;background:rgba(15,23,42,0.56);border:1px solid rgba(251,146,60,0.45);text-align:center;">
              <div style="font-size:10px;font-weight:800;color:#fdba74;">🔥 連勝/最高</div>
              <div style="font-family:ui-monospace,monospace;font-size:20px;font-weight:900;color:#fff;line-height:1.25;">${snap.streak}/${snap.maxStreak}</div>
            </div>
            <div style="padding:8px;border-radius:12px;background:rgba(15,23,42,0.56);border:1px solid rgba(244,63,94,0.45);text-align:center;">
              <div style="font-size:10px;font-weight:800;color:#fda4af;">失誤次數</div>
              <div style="font-family:ui-monospace,monospace;font-size:24px;font-weight:900;color:#fda4af;line-height:1.15;">${solo?.misses ?? 0}</div>
            </div>
          </div>
          <div style="padding:8px 10px;border-radius:12px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);font-size:11px;font-weight:700;color:rgba(255,255,255,0.82);line-height:1.45;">
            快鍵：Space 成功 ｜ S 換題 ｜ M 失誤（倒數歸零不自動結束）
          </div>`
      } else {
        elSidebarTitle.textContent = '🏆 即時排行榜'
        if (lastSidebarMode !== 'multi') {
          lastSidebarMode = 'multi'
          elSidebarBody.innerHTML = ''
          sidebarRowNodes.clear()
          sidebarRowKeys.clear()
        }
        const activeIds = new Set<string>()
        elSidebarBody.classList.toggle('wc-standing-dense', snap.standings.length >= 7)
        snap.standings.forEach((row, idx) => {
          activeIds.add(row.id)
          const rKey = `${row.rank}|${row.score}|${row.passes}|${row.misses}|${row.isCurrent}|${row.online}`
          let node = sidebarRowNodes.get(row.id)
          if (!node || sidebarRowKeys.get(row.id) !== rKey) {
            const rankIcon = row.rank === 1 ? '🥇' : row.rank === 2 ? '🥈' : row.rank === 3 ? '🥉' : `${row.rank}`
            const pObj = avatarPlayer(row.id, { name: row.name, emoji: row.emoji, hex: row.hex })
            const cardStyle = row.isCurrent
              ? `border:2px solid ${escapePartyHtml(row.hex)};background:rgba(255,255,255,0.14);box-shadow:0 0 14px ${escapePartyHtml(row.hex)}44;`
              : row.rank === 1 && row.score > 0
                ? 'border:1px solid rgba(250,204,21,0.48);background:rgba(250,204,21,0.1);'
                : 'border:1px solid rgba(255,255,255,0.12);background:rgba(15,23,42,0.44);'
            const tmp = document.createElement('div')
            tmp.innerHTML = `
              <div class="wc-standing-card" style="${cardStyle}${row.online ? '' : 'opacity:0.55;'}">
                <span style="width:20px;text-align:center;font-size:13px;font-weight:900;color:#fde68a;flex:none;">${rankIcon}</span>
                ${renderAvatarHtml(pObj, { size: 36, glow: row.isCurrent, grayscale: !row.online })}
                <div style="flex:1;min-width:0;display:flex;align-items:center;gap:5px;">
                  <span class="wc-standing-name">${escapePartyHtml(row.name)}</span>
                  ${row.isCurrent ? '<span style="font-size:10px;font-weight:900;padding:1px 6px;border-radius:999px;background:#facc15;color:#111827;flex:none;">輪到</span>' : ''}
                  ${!row.online ? '<span style="font-size:10px;font-weight:800;padding:1px 5px;border-radius:999px;background:rgba(148,163,184,0.3);color:#e2e8f0;flex:none;">離線</span>' : ''}
                </div>
                <span class="wc-standing-meta" style="font-size:11px;font-weight:800;color:rgba(255,255,255,0.72);">✅${row.passes} ❌${row.misses}</span>
                <span class="wc-standing-meta" style="font-family:ui-monospace,monospace;font-size:16px;font-weight:900;color:#fef08a;min-width:36px;text-align:right;">${row.score}</span>
              </div>`.trim()
            const fresh = tmp.firstElementChild as HTMLElement
            if (!node) {
              node = fresh
              sidebarRowNodes.set(row.id, node)
              sidebarBody.appendChild(node)
            } else {
              node.setAttribute('style', fresh.getAttribute('style') ?? '')
              node.innerHTML = fresh.innerHTML
            }
            sidebarRowKeys.set(row.id, rKey)
          }
          node.style.order = String(idx)
        })
        for (const [id, node] of sidebarRowNodes) {
          if (!activeIds.has(id)) {
            node.remove()
            sidebarRowNodes.delete(id)
            sidebarRowKeys.delete(id)
          }
        }
      }
      elSidebarBody.scrollTop = savedSideScroll
    }

    // 底部頭像列
    if (elRosterStrip) {
      const rosterKey = snap.standings.map((r) => `${r.id}:${r.score}:${r.isCurrent}:${r.online}`).join('|')
      if (rosterKey !== lastRosterKey) {
        lastRosterKey = rosterKey
        elRosterStrip.innerHTML = snap.standings.map((row) => {
          const pObj = avatarPlayer(row.id, { name: row.name, emoji: row.emoji, hex: row.hex })
          return `
            <div class="wc-roster-chip" style="${row.isCurrent ? `border-color:${escapePartyHtml(row.hex)};background:rgba(255,255,255,0.16);` : ''}">
              ${renderAvatarHtml(pObj, { size: 36, glow: row.isCurrent, grayscale: !row.online })}
              <span class="wc-roster-name">${escapePartyHtml(row.name)}</span>
              <span class="wc-roster-score">${row.score}</span>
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
    ctx.audio.stopBgm?.()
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
        if (engine.phase === 'finished') return finishNow()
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
      if (engine.requestFinish()) return finishNow()
      lastTickWholeSec = Math.ceil(engine.remainingSec)
      syncPlayers()
      renderState()
    }
  }

  function buildStageDom(container: HTMLElement) {
    const modeLabel = engine.isSoloHost ? '🎤 單機主持' : `👥 ${ctx.players.length} 人連線`
    const inputBadge = engine.inputMode === 0 ? '🗣️ 口頭交棒' : '⌨️ 打字防重複'
    const bgTint = isXmasTheme
      ? 'radial-gradient(circle at 22% 24%,rgba(22,163,74,0.18),rgba(8,22,16,0.48) 54%,rgba(14,8,14,0.62) 100%)'
      : 'radial-gradient(circle at 22% 24%,rgba(255,61,145,0.16),rgba(14,12,30,0.48) 54%,rgba(8,8,20,0.62) 100%)'

    container.className = 'ps-root wc-root'
    container.style.cssText = `position:absolute;inset:0;z-index:2;background:${bgTint};`
    container.innerHTML = `
      <div id="wc-alert-edge" class="wc-alert-edge"></div>
      <header class="ps-header">
        <div class="ps-header-group">
          <span class="ps-badge" style="background:${isXmasTheme ? 'linear-gradient(135deg,#dc2626,#15803d)' : 'linear-gradient(135deg,#ff3d91,#7c3aed)'};color:#fff;font-size:14px;padding:4px 12px;box-shadow:0 4px 14px rgba(0,0,0,0.34);">🔗 詞語接龍</span>
          <span class="ps-badge" style="background:rgba(15,23,42,0.68);border:1px solid rgba(255,255,255,0.18);">${modeLabel}</span>
          <span id="wc-round-badge" class="ps-badge" style="background:rgba(15,23,42,0.68);border:1px solid rgba(255,255,255,0.18);"></span>
          <span class="ps-badge" style="background:rgba(15,23,42,0.68);border:1px solid rgba(255,255,255,0.18);color:${accentHex};">${escapePartyHtml(themeLabel(engine.theme))}</span>
          <span class="ps-badge" style="background:rgba(15,23,42,0.68);border:1px solid rgba(255,255,255,0.18);color:#bae6fd;">${inputBadge}</span>
        </div>
        <div class="ps-header-group">
          <span id="wc-streak-badge" class="ps-badge" style="background:rgba(15,23,42,0.68);border:1px solid rgba(255,255,255,0.18);color:#fde68a;"></span>
        </div>
      </header>
      <main class="ps-main">
        <div class="ps-center">
          <div class="wc-grid">
            <div class="ps-card wc-stage-card">
              <div id="wc-topic-card" class="wc-topic-card" style="background:${
                isXmasTheme
                  ? 'linear-gradient(135deg,rgba(220,38,38,0.28),rgba(22,101,52,0.34))'
                  : 'linear-gradient(135deg,rgba(255,61,145,0.24),rgba(79,70,229,0.28))'
              };border:1.5px solid ${accentHex}88;">
                <div id="wc-topic-group" style="font-size:12px;font-weight:900;letter-spacing:0.08em;color:#fde68a;display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:4px;"></div>
                <div id="wc-topic-title" class="wc-topic-title"></div>
                <div id="wc-topic-hint" style="margin-top:2px;font-size:12px;font-weight:700;color:rgba(255,255,255,0.82);"></div>
              </div>

              <div id="wc-turn-box" class="wc-turn-box">
                <div class="wc-turn-top">
                  <div id="wc-turn-spotlight" style="min-width:0;width:100%;"></div>
                  <div class="wc-timer-col">
                    <span id="wc-timer-num" class="wc-timer-num"></span>
                    <span style="font-size:12px;font-weight:900;color:rgba(255,255,255,0.72);">秒</span>
                  </div>
                </div>
                <div style="width:100%;height:12px;border-radius:999px;background:rgba(255,255,255,0.12);overflow:hidden;border:1px solid rgba(255,255,255,0.12);">
                  <div id="wc-timer-bar" style="height:100%;width:100%;border-radius:999px;transition:width 0.1s linear,background 0.2s;"></div>
                </div>
                <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 10px;font-size:11px;font-weight:800;">
                  <span id="wc-timer-hint"></span>
                  <span id="wc-event-banner" style="max-width:100%;word-break:break-word;"></span>
                </div>
              </div>

              <div class="wc-wall">
                <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px;font-size:11px;font-weight:900;color:#fde68a;">
                  <span id="wc-bubble-count"></span>
                  <span id="wc-bubble-streak" style="color:${accentSecondaryHex};"></span>
                </div>
                <div id="wc-bubble-wall" class="wc-wall-list"></div>
              </div>
            </div>

            <div class="ps-card wc-side-card">
              <div style="display:flex;align-items:center;justify-content:flex-start;gap:10px;">
                <span id="wc-sidebar-title" style="font-size:14px;font-weight:900;color:#fde68a;"></span>
                <span style="font-size:11px;font-weight:800;color:#86efac;">成功 +${PASS_SCORE}</span>
              </div>
              <div id="wc-sidebar-body" class="wc-standing-list"></div>
            </div>
          </div>
        </div>
      </main>
      <footer class="ps-footer">
        <div class="wc-footer-inner">
          <div class="ps-actions">
            <button type="button" class="ps-btn wc-btn" data-testid="wc-host-pass" data-act="pass" style="border:2px solid rgba(167,243,208,0.8);color:#052e16;background:linear-gradient(135deg,#4ade80,#10b981);box-shadow:0 6px 18px rgba(16,185,129,0.34);">✅ 接詞成功</button>
            <button type="button" class="ps-btn wc-btn" data-testid="wc-host-skip" data-act="skip" style="border:1.5px solid rgba(125,211,252,0.65);color:#e0f2fe;background:linear-gradient(135deg,rgba(14,165,233,0.52),rgba(79,70,229,0.52));">🔄 換主題</button>
            <button type="button" class="ps-btn wc-btn" data-testid="wc-host-miss" data-act="miss" style="border:1.5px solid rgba(253,164,175,0.7);color:#fff;background:linear-gradient(135deg,#f43f5e,#be123c);">⏰ 逾時失誤</button>
            <button type="button" class="ps-btn wc-btn" data-testid="wc-host-finish" data-act="finish" style="border:1.5px solid rgba(253,224,71,0.6);color:#fef9c3;background:rgba(15,23,42,0.74);">🏁 結算</button>
          </div>
          <div id="wc-roster-strip" class="ps-roster-strip"></div>
        </div>
      </footer>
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
    elTurnSpotlight = container.querySelector('#wc-turn-spotlight')
    elTimerNum = container.querySelector('#wc-timer-num')
    elTimerBar = container.querySelector('#wc-timer-bar')
    elTimerHint = container.querySelector('#wc-timer-hint')
    elBubbleCount = container.querySelector('#wc-bubble-count')
    elBubbleStreak = container.querySelector('#wc-bubble-streak')
    elBubbleWall = container.querySelector('#wc-bubble-wall')
    elSidebarTitle = container.querySelector('#wc-sidebar-title')
    elSidebarBody = container.querySelector('#wc-sidebar-body')
    elRosterStrip = container.querySelector('#wc-roster-strip')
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
      ensureStyles()

      root = document.createElement('div')
      buildStageDom(root)
      ctx.stage.appendChild(root)

      ctx.addListener(root, 'click', (e: MouseEvent) => {
        const btn = (e.target as HTMLElement | null)?.closest('[data-act]') as HTMLElement | null
        // 按鈕常駐後滑鼠點過會留著焦點，空白鍵會變成再按同一顆；鍵盤操作（detail=0）保留焦點
        if (e.detail > 0) btn?.blur()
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
      ctx.audio.startBgm?.(128, { mood: 'party', volume: 0.44 })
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
          if (engine.phase === 'finished') return finishNow()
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
          if (engine.phase === 'finished') return finishNow()
          syncPlayers()
          renderState()
        } else {
          ctx.audio.beep(190, 0.08, 'triangle', 0.08)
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

      engine.timeLeft = ctx.duration - 2 - ctx.gameTime()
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
          ctx.audio.beep(880, 0.08, 'triangle', 0.09)
        } else {
          ctx.audio.beep(480, 0.04, 'triangle', 0.04)
        }
      }

      // 每 0.5 秒同步一次手機端倒數，避免過度廣播
      if (ctx.gameTime() - lastPlayerSyncAt >= 0.5) {
        syncPlayers()
      }
    },
    pause() { ctx.audio.pauseBgm?.() },
    resume() { ctx.audio.resumeBgm?.() },
    onPlayerDisconnected(playerId: string) {
      const changed = engine.setOnline(playerId, false)
      if (engine.phase === 'finished') return finishNow()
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
      ctx.audio.stopBgm?.()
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
      elTurnSpotlight = null
      elTimerNum = null
      elTimerBar = null
      elTimerHint = null
      elBubbleCount = null
      elBubbleStreak = null
      elBubbleWall = null
      elSidebarTitle = null
      elSidebarBody = null
      elRosterStrip = null
      btnPass = null
      btnSkip = null
      btnMiss = null
      btnFinish = null
      bubbleNodes.clear()
      sidebarRowNodes.clear()
      sidebarRowKeys.clear()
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
    '第一棒由抽籤決定，結束時每人出棒次數相同：最後一輪失誤、時間快到或主持人按結算後，還少的人會先補齊再結算',
    '口頭模式喊完詞彙按下大按鈕交棒；打字模式自動檢查非空與防重複，並累積大螢幕詞語泡泡牆',
  ],
  thumbnail: '🔗',
  controller: { type: 'single-button', wordChainPad: true },
  scoring: { unit: '分' },
  create,
})
