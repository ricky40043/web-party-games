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
  RhythmWordChainEngine,
  type ChainEventBanner,
} from './logic'

const STYLE_ID = 'rc-stage-styles'

function ensureStyles() {
  ensurePartyStageStyles()
  if (typeof document === 'undefined' || !document.head) return
  if (document.getElementById(STYLE_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = `
    .rc-root {
      background: radial-gradient(circle at 38% 36%, rgba(255,138,31,0.14) 0%, rgba(20,10,24,0.44) 55%, rgba(8,5,14,0.62) 100%);
    }
    .rc-fx {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 6;
    }
    .rc-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.62fr) minmax(240px, 0.86fr);
      gap: 12px;
      width: 100%;
      height: 100%;
      min-height: 0;
      align-items: stretch;
    }
    .rc-stage-card {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      min-width: 0;
      min-height: 0;
      overflow-y: auto;
    }
    .rc-topic-card {
      width: 100%;
      padding: 10px 16px;
      border-radius: 18px;
      background: linear-gradient(135deg, rgba(255,138,31,0.24), rgba(255,49,95,0.22));
      border: 1.5px solid rgba(255,224,107,0.52);
      text-align: center;
      box-shadow: 0 8px 24px rgba(0,0,0,0.26);
    }
    .rc-topic-title {
      margin-top: 2px;
      font-size: clamp(22px, 3.2vw, 40px);
      font-weight: 900;
      line-height: 1.16;
      color: #fff;
      text-shadow: 0 4px 18px rgba(255,138,31,0.45);
      word-break: break-word;
    }
    .rc-middle-row {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      align-items: center;
      gap: 16px;
      width: 100%;
    }
    .rc-beat-col {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    .rc-beat-orb-wrap {
      position: relative;
      width: 126px;
      height: 126px;
      display: grid;
      place-items: center;
      flex-shrink: 0;
    }
    .rc-beat-orb {
      position: relative;
      width: 112px;
      height: 112px;
      border-radius: 999px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      border: 3.5px solid rgba(255,255,255,0.84);
      color: #260908;
    }
    .rc-beat-num {
      font-family: ui-monospace, monospace;
      font-size: 46px;
      font-weight: 900;
      line-height: 0.95;
    }
    .rc-lamps {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 6px;
    }
    .rc-turn-col {
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-width: 0;
      width: 100%;
    }
    .rc-wall {
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 8px 12px;
      border-radius: 14px;
      background: rgba(15,23,42,0.5);
      border: 1px solid rgba(255,255,255,0.14);
      max-height: 92px;
      overflow: hidden;
    }
    .rc-wall-list {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      overflow-y: auto;
    }
    .rc-side-card {
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-width: 0;
      min-height: 0;
      overflow-y: auto;
    }
    .rc-standing-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
      overflow-y: auto;
      max-height: 250px;
    }
    .rc-footer-inner {
      display: flex;
      flex-direction: column;
      gap: 6px;
      width: 100%;
    }
    .rc-action-btn {
      cursor: pointer;
      min-width: 104px;
      min-height: 40px;
      flex: 1 1 auto;
      border-radius: 12px;
      padding: 8px 12px;
      font-size: 14px;
      font-weight: 900;
      white-space: nowrap;
    }
    .rc-action-btn:disabled {
      cursor: default;
      opacity: 0.45;
    }
    .rc-roster-chip {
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
    }
    @container party-stage (min-width: 720px) {
      .rc-root .ps-header { padding-right: var(--ps-safe-top); }
    }
    @container party-stage (max-height: 580px) {
      .rc-topic-card { padding: 7px 12px; }
      .rc-topic-title { font-size: clamp(20px, 2.8vw, 32px); }
      .rc-beat-orb-wrap { width: 108px; height: 108px; }
      .rc-beat-orb { width: 96px; height: 96px; }
      .rc-beat-num { font-size: 40px; }
      .rc-wall { max-height: 70px; padding: 6px 10px; }
      .rc-standing-list { max-height: 190px; }
    }
    @container party-stage (max-height: 480px) {
      .rc-stage-card { gap: 6px; padding: 8px 10px; }
      .rc-topic-card { padding: 5px 10px; }
      .rc-topic-title { font-size: clamp(18px, 2.4vw, 26px); }
      .rc-beat-orb-wrap { width: 84px; height: 84px; }
      .rc-beat-orb { width: 74px; height: 74px; }
      .rc-beat-num { font-size: 30px; }
      .rc-wall { max-height: 50px; padding: 4px 10px; }
    }
    @container party-stage (max-width: 560px) {
      .rc-grid {
        grid-template-columns: minmax(0, 1fr);
        gap: 8px;
      }
      .rc-middle-row {
        grid-template-columns: minmax(0, 1fr);
        justify-items: center;
        gap: 8px;
      }
      .rc-beat-orb-wrap { width: 106px; height: 106px; }
      .rc-beat-orb { width: 94px; height: 94px; }
      .rc-beat-num { font-size: 38px; }
      .rc-standing-list { max-height: 180px; }
    }
    @keyframes rc-ring-spin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
    @keyframes rc-ring-spin-rev {
      from { transform: rotate(360deg); }
      to { transform: rotate(0deg); }
    }
    @keyframes rc-beat-pop {
      0% { transform: scale(1.12); box-shadow: 0 0 48px rgba(255,138,31,0.88), inset 0 0 22px rgba(255,224,107,0.6); }
      100% { transform: scale(1); box-shadow: 0 0 24px rgba(255,49,95,0.36), inset 0 0 10px rgba(255,255,255,0.12); }
    }
    @keyframes rc-beat-pop-heavy {
      0% { transform: scale(1.18); box-shadow: 0 0 68px rgba(255,224,107,0.95), 0 0 90px rgba(255,49,95,0.62), inset 0 0 28px rgba(255,255,255,0.68); }
      100% { transform: scale(1); box-shadow: 0 0 32px rgba(255,138,31,0.4), inset 0 0 12px rgba(255,255,255,0.14); }
    }
    @keyframes rc-beat-pop-warn {
      0% { transform: scale(1.15); box-shadow: 0 0 60px rgba(255,49,95,0.92), inset 0 0 24px rgba(255,138,31,0.55); }
      100% { transform: scale(1); box-shadow: 0 0 28px rgba(255,49,95,0.44), inset 0 0 10px rgba(255,255,255,0.14); }
    }
    @keyframes rc-flash-wash {
      0% { opacity: 0.42; }
      100% { opacity: 0; }
    }
    @keyframes rc-pill-in {
      0% { transform: scale(0.76) translateY(6px); opacity: 0; }
      100% { transform: scale(1) translateY(0); opacity: 1; }
    }
    @keyframes rc-banner-in {
      0% { transform: translateY(-4px) scale(0.96); opacity: 0.65; }
      100% { transform: translateY(0) scale(1); opacity: 1; }
    }
  `
  document.head.appendChild(style)
}

function eventPalette(event: ChainEventBanner): { bg: string; border: string; color: string; icon: string } {
  if (event.kind === 'pass') {
    return {
      bg: 'rgba(16,185,129,0.24)',
      border: 'rgba(110,231,183,0.72)',
      color: '#d1fae5',
      icon: '✅',
    }
  }
  if (event.kind === 'miss') {
    return {
      bg: 'rgba(225,29,72,0.32)',
      border: 'rgba(251,113,133,0.82)',
      color: '#ffe4e6',
      icon: '💥',
    }
  }
  return {
    bg: 'rgba(245,158,11,0.24)',
    border: 'rgba(253,224,71,0.68)',
    color: '#fef3c7',
    icon: '🔄',
  }
}

function create(ctx: GameContext): MiniGame {
  const engine = new RhythmWordChainEngine(
    ctx.players,
    {
      bpm: ctx.options?.bpm ?? 100,
      answerBeats: ctx.options?.answerBeats ?? 4,
      inputMode: ctx.options?.inputMode ?? 0,
    },
    ctx.random,
  )

  let backdrop: ReturnType<typeof mountPartyBackdrop> | null = null
  let root: HTMLElement | null = null
  let fxEl: HTMLElement | null = null
  let headerEl: HTMLElement | null = null
  let centerEl: HTMLElement | null = null
  let footerEl: HTMLElement | null = null
  let finished = false
  let lastNow: number | null = null
  let lastFlashKind: 'none' | 'downbeat' | 'pass' | 'miss' = 'none'
  let lastRenderedEventId = 0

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
      ctx.sendToPlayers({ rhythmChainView: engine.playerView(p.id) }, [p.id])
    }
  }

  function playBeatAudio(isDownbeat: boolean, isLastBeat: boolean) {
    if (isDownbeat) {
      ctx.audio.beep(108, 0.15, 'triangle', 0.24)
      ctx.audio.beep(66, 0.18, 'sine', 0.22)
    } else {
      ctx.audio.tick()
      ctx.audio.beep(
        isLastBeat ? 880 : 620,
        0.055,
        'triangle',
        isLastBeat ? 0.16 : 0.1,
      )
    }
  }

  function playPassAudio() {
    ctx.audio.success()
    ctx.audio.beep(784, 0.08, 'triangle', 0.14)
    ctx.after(0.06, () => {
      if (!finished) ctx.audio.beep(1046, 0.1, 'sine', 0.12)
    })
  }

  function playMissAudio() {
    ctx.audio.fail()
    ctx.audio.beep(140, 0.24, 'sawtooth', 0.16)
  }

  function playSkipAudio() {
    ctx.audio.beep(520, 0.06, 'sine', 0.1)
    ctx.after(0.055, () => {
      if (!finished) ctx.audio.beep(660, 0.08, 'triangle', 0.1)
    })
  }

  function render() {
    if (!fxEl || !headerEl || !centerEl || !footerEl) return
    const snap = engine.publicSnapshot()
    const isFinished = snap.phase === 'finished'
    const isDownbeat = snap.currentBeat === 1
    const isLastBeat = snap.currentBeat === snap.answerBeats
    const beatAnimName = isFinished
      ? 'none'
      : isDownbeat
        ? 'rc-beat-pop-heavy'
        : isLastBeat
          ? 'rc-beat-pop-warn'
          : 'rc-beat-pop'
    const beatCoreBg = isFinished
      ? 'radial-gradient(circle, #fde68a 0%, #f59e0b 55%, #b45309 100%)'
      : isDownbeat
        ? 'radial-gradient(circle, #fff7b8 0%, #ff9d26 52%, #ff315f 100%)'
        : isLastBeat
          ? 'radial-gradient(circle, #ffe0e6 0%, #ff315f 58%, #9f1239 100%)'
          : 'radial-gradient(circle, #ffd599 0%, #ff7a18 56%, #b91c4d 100%)'

    const beatLampsHtml = Array.from({ length: snap.answerBeats }, (_, idx) => {
      const n = idx + 1
      const isNow = !isFinished && n === snap.currentBeat
      const isPassed = !isFinished && n < snap.currentBeat
      const lampSize = snap.answerBeats >= 8 ? 24 : 30
      const bg = isNow
        ? (n === 1 ? 'linear-gradient(135deg,#fff5a8,#ff8a1f)' : n === snap.answerBeats ? 'linear-gradient(135deg,#fda4af,#e11d48)' : 'linear-gradient(135deg,#fed7aa,#f97316)')
        : isPassed
          ? 'rgba(255,138,31,0.34)'
          : 'rgba(15,23,42,0.58)'
      const border = isNow
        ? '2px solid #fff'
        : isPassed
          ? '1.5px solid rgba(255,224,107,0.55)'
          : '1.5px solid rgba(255,255,255,0.22)'
      const shadow = isNow
        ? (n === snap.answerBeats ? '0 0 16px rgba(244,63,94,0.85)' : '0 0 16px rgba(255,138,31,0.85)')
        : 'none'
      const textColor = isNow ? '#2b0908' : isPassed ? '#fef08a' : 'rgba(255,255,255,0.5)'
      return `
        <div style="width:${lampSize}px;height:${lampSize}px;border-radius:999px;display:grid;place-items:center;font-size:${snap.answerBeats >= 8 ? '12px' : '14px'};font-weight:900;background:${bg};border:${border};box-shadow:${shadow};color:${textColor};transform:${isNow ? 'scale(1.12)' : 'scale(1)'};">
          ${n}
        </div>`
    }).join('')

    let flashColor = ''
    if (lastFlashKind === 'pass') flashColor = 'rgba(16,185,129,0.52)'
    else if (lastFlashKind === 'miss') flashColor = 'rgba(244,63,94,0.62)'
    else if (lastFlashKind === 'downbeat') flashColor = 'rgba(255,180,66,0.32)'
    fxEl.innerHTML = flashColor
      ? `<div style="position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle,${flashColor} 0%,rgba(0,0,0,0) 72%);animation:rc-flash-wash 0.34s ease-out forwards;"></div>`
      : ''
    lastFlashKind = 'none'

    // 頂部狀態列
    headerEl.innerHTML = `
      <div class="ps-header-group">
        <span class="ps-badge" style="background:linear-gradient(135deg,#ffe06b,#ff8a1f 55%,#ff315f);color:#260908;font-size:14px;padding:4px 12px;box-shadow:0 4px 14px rgba(255,138,31,0.42);">🥁 節奏接龍</span>
        <span class="ps-badge" style="background:rgba(15,23,42,0.68);border:1px solid rgba(255,255,255,0.2);color:#fde68a;">${snap.isSolo ? '🎮 單機主持' : `👥 ${snap.standings.length} 人連線`}</span>
        <span class="ps-badge" style="background:rgba(15,23,42,0.68);border:1px solid rgba(255,255,255,0.2);color:#fff;">🎵 ${snap.bpm} BPM</span>
        <span class="ps-badge" style="background:rgba(15,23,42,0.68);border:1px solid rgba(255,255,255,0.2);color:#bae6fd;">⏱ ${snap.answerBeats} 拍內</span>
        <span class="ps-badge" style="background:rgba(15,23,42,0.68);border:1px solid rgba(255,255,255,0.2);color:#fbcfe8;">${snap.inputMode === 0 ? '🗣️ 口頭' : '⌨️ 打字'}</span>
      </div>
      <div class="ps-header-group">
        <span class="ps-badge" style="background:rgba(255,138,31,0.28);border:1.5px solid rgba(255,224,107,0.68);color:#fef08a;">🔥 連擊 ×${snap.combo}</span>
      </div>`

    const isFreshEvent = Boolean(snap.lastEvent && snap.lastEvent.id !== lastRenderedEventId)
    if (snap.lastEvent) lastRenderedEventId = snap.lastEvent.id
    const eventHtml = snap.lastEvent
      ? (() => {
          const ep = eventPalette(snap.lastEvent)
          return `
            <div style="display:inline-flex;align-items:center;gap:6px;max-width:100%;padding:5px 12px;border-radius:999px;background:${ep.bg};border:1.5px solid ${ep.border};color:${ep.color};font-size:12px;font-weight:900;${isFreshEvent ? 'animation:rc-banner-in 0.24s ease-out;' : ''}">
              <span style="flex:none;">${ep.icon}</span>
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapePartyHtml(snap.lastEvent.text)}</span>
            </div>`
        })()
      : '<div style="font-size:12px;font-weight:700;color:rgba(255,255,255,0.62);text-align:center;">跟著節拍燈號唸出詞彙，在倒數拍數內過關下一棒！</div>'

    // 當前接龍者／冠軍聚光登場卡（單人模式也顯示主角本尊立繪）
    const activeTurnSpotlight = (() => {
      if (isFinished) {
        const champRow = snap.standings[0]
        const champ = avatarPlayer(champRow?.id, {
          name: champRow?.name ?? '本局結束',
          emoji: champRow?.emoji ?? '🏆',
          hex: champRow?.hex ?? '#facc15',
        })
        return renderSpotlightCardHtml(champ, {
          label: championLabel(snap.standings, '🏆 本局結算冠軍'),
          subtitle: champRow ? `${champRow.score} 分｜最佳連擊 ×${champRow.bestCombo}` : `共接龍 ${snap.chainCount} 次`,
          badge: champRow ? `${champRow.score} 分` : '完成',
          view: 'full',
          layout: 'hero',
          size: 'sm',
          accentColor: '#facc15',
          glow: true,
        })
      }
      const turnPlayer = avatarPlayer(snap.activePlayerId, {
        name: snap.activePlayerName,
        emoji: snap.activePlayerEmoji,
        hex: snap.activePlayerHex,
      })
      return renderSpotlightCardHtml(turnPlayer, {
        label: '🎤 輪到接龍',
        subtitle: snap.isSolo ? '單機挑戰・跟著拍點接龍' : `剩 ${snap.remainingBeats} 拍・連擊 ×${snap.combo}`,
        badge: `第 ${snap.currentBeat}/${snap.answerBeats} 拍`,
        view: 'full',
        layout: 'hero',
        size: 'sm',
        accentColor: snap.activePlayerHex || '#ff8a1f',
        glow: true,
      })
    })()

    // 已接龍詞牆
    const wallEntries = snap.topicWords.slice(-20).reverse()
    const wallHtml = wallEntries.map((entry) => `
      <span style="display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:999px;background:rgba(15,23,42,0.68);border:1.5px solid ${escapePartyHtml(entry.hex)}aa;font-size:12px;font-weight:800;color:#fff;animation:rc-pill-in 0.22s ease-out;">
        <span style="width:8px;height:8px;border-radius:999px;background:${escapePartyHtml(entry.hex)};flex:none;"></span>
        <span>${snap.inputMode === 1 ? escapePartyHtml(entry.text) : `${escapePartyHtml(entry.emoji)} ${escapePartyHtml(entry.text)}`}</span>
        ${entry.hostAssisted ? '<span style="font-size:10px;color:#fde68a;">主持</span>' : ''}
      </span>`).join('')

    // 右側排行榜或單機成績卡（皆附真實 3D 頭像）
    const soloStats = snap.standings[0]
    let rightPanelBody = ''
    if (snap.isSolo) {
      const soloPlayer = avatarPlayer(soloStats?.id, {
        name: soloStats?.name ?? '現場挑戰',
        emoji: soloStats?.emoji ?? '🥁',
        hex: soloStats?.hex ?? '#ff8a1f',
      })
      rightPanelBody = `
        <div style="display:flex;flex-direction:column;gap:8px;padding:10px;border-radius:14px;background:rgba(255,138,31,0.12);border:1px solid rgba(255,224,107,0.36);">
          <div style="display:flex;align-items:center;gap:10px;min-width:0;">
            ${renderAvatarHtml(soloPlayer, { size: 36, glow: true })}
            <div style="min-width:0;">
              <div style="font-size:11px;font-weight:900;color:#fde68a;">單機大螢幕主持模式</div>
              <div style="font-size:15px;font-weight:900;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapePartyHtml(soloPlayer.name)}</div>
            </div>
          </div>
          <div style="font-size:12px;font-weight:700;color:rgba(255,255,255,0.82);line-height:1.45;">
            單人模式不會因拍數歸零強制失敗！每次點擊 <strong style="color:#fde68a;">過關下一棒</strong> 累加 <strong style="color:#86efac;">+${PASS_SCORE} 分</strong>。
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
            <div style="padding:7px;border-radius:10px;background:rgba(15,23,42,0.56);border:1px solid rgba(255,255,255,0.12);text-align:center;">
              <div style="font-size:10px;font-weight:800;color:#fde68a;">總得分</div>
              <div style="font-family:ui-monospace,monospace;font-size:22px;font-weight:900;color:#fff;">${soloStats?.score ?? snap.chainCount * PASS_SCORE}</div>
            </div>
            <div style="padding:7px;border-radius:10px;background:rgba(15,23,42,0.56);border:1px solid rgba(255,255,255,0.12);text-align:center;">
              <div style="font-size:10px;font-weight:800;color:#6ee7b7;">總接龍</div>
              <div style="font-family:ui-monospace,monospace;font-size:22px;font-weight:900;color:#fff;">${snap.chainCount}</div>
            </div>
          </div>
        </div>`
    } else {
      rightPanelBody = `
        <div class="rc-standing-list">
          ${snap.standings.map((row) => {
            const rankBadge = row.rank === 1 ? '🥇' : row.rank === 2 ? '🥈' : row.rank === 3 ? '🥉' : `${row.rank}`
            const pObj = avatarPlayer(row.id, { name: row.name, emoji: row.emoji, hex: row.hex })
            const cardStyle = row.isActive
              ? 'border:2px solid #ffe06b;background:rgba(255,138,31,0.28);box-shadow:0 0 16px rgba(255,138,31,0.44);'
              : row.rank === 1 && row.score > 0
                ? 'border:1px solid rgba(250,204,21,0.55);background:rgba(250,204,21,0.14);'
                : 'border:1px solid rgba(255,255,255,0.12);background:rgba(15,23,42,0.48);'
            return `
              <div style="display:flex;align-items:center;gap:8px;padding:6px 9px;border-radius:12px;${cardStyle}${row.online ? '' : 'opacity:0.55;'}">
                <span style="width:20px;text-align:center;font-size:13px;font-weight:900;color:#fde68a;flex:none;">${rankBadge}</span>
                ${renderAvatarHtml(pObj, { size: 36, glow: row.isActive, grayscale: !row.online })}
                <div style="flex:1;min-width:0;display:flex;align-items:center;gap:5px;">
                  <span style="font-size:14px;font-weight:900;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapePartyHtml(row.name)}</span>
                  ${row.isActive ? '<span style="font-size:10px;font-weight:900;padding:1px 6px;border-radius:999px;background:#ffe06b;color:#2b0908;flex:none;">NOW</span>' : ''}
                  ${!row.online ? '<span style="font-size:10px;font-weight:800;padding:1px 5px;border-radius:999px;background:rgba(148,163,184,0.3);color:#e2e8f0;flex:none;">離線</span>' : ''}
                </div>
                <span style="font-size:11px;font-weight:800;color:${row.misses > 0 ? '#fda4af' : 'rgba(255,255,255,0.45)'};white-space:nowrap;">×${row.misses}</span>
                <span style="font-family:ui-monospace,monospace;font-size:15px;font-weight:900;color:#fef08a;min-width:36px;text-align:right;">${row.score}</span>
              </div>`
          }).join('')}
        </div>`
    }

    centerEl.innerHTML = `
      <div class="rc-grid">
        <div class="ps-card rc-stage-card">
          <div class="rc-topic-card">
            <div style="font-size:11px;font-weight:900;letter-spacing:0.12em;color:#fde68a;">
              第 ${snap.topicIndex} 題・${escapePartyHtml(snap.topic.pack)}
            </div>
            <div class="rc-topic-title">
              ${escapePartyHtml(snap.topic.icon)} ${escapePartyHtml(snap.topic.text)}
            </div>
            <div style="margin-top:2px;font-size:12px;font-weight:800;color:#ffe6c3;">
              「一想到 ${escapePartyHtml(snap.topic.text)}，我就想到⋯⋯」
            </div>
          </div>

          <div class="rc-middle-row">
            <div class="rc-beat-col">
              <div class="rc-beat-orb-wrap">
                <div style="position:absolute;inset:-6px;border-radius:999px;border:2px dashed rgba(255,138,31,0.58);animation:rc-ring-spin 10s linear infinite;pointer-events:none;"></div>
                <div style="position:absolute;inset:-12px;border-radius:999px;border:1.5px dashed rgba(255,49,95,0.34);animation:rc-ring-spin-rev 14s linear infinite;pointer-events:none;"></div>
                <div class="rc-beat-orb" style="background:${beatCoreBg};animation:${beatAnimName} 0.36s cubic-bezier(0.16,1,0.3,1);">
                  <div style="font-size:10px;font-weight:900;letter-spacing:0.08em;opacity:0.86;">${isFinished ? 'DONE' : isDownbeat ? 'DOWN' : isLastBeat ? 'LAST' : 'BEAT'}</div>
                  <div class="rc-beat-num">${isFinished ? '🏁' : snap.currentBeat}</div>
                  <div style="font-size:11px;font-weight:900;">${isFinished ? '結束' : `剩 ${snap.remainingBeats} 拍`}</div>
                </div>
              </div>
              <div class="rc-lamps">${beatLampsHtml}</div>
            </div>

            <div class="rc-turn-col">
              ${activeTurnSpotlight}
              ${eventHtml}
            </div>
          </div>

          <div class="rc-wall">
            <div style="display:flex;align-items:center;justify-content:space-between;font-size:11px;font-weight:900;color:#fde68a;">
              <span>🏷️ 已接龍詞牆（本題 ${snap.topicChainCount}・累計 ${snap.chainCount}）</span>
              <span>${snap.inputMode === 1 ? '本題嚴禁重複' : '現場口頭／按鈕過關'}</span>
            </div>
            <div class="rc-wall-list">
              ${wallHtml || '<span style="font-size:12px;font-weight:700;color:rgba(255,255,255,0.52);">還沒開始接龍，跟著重拍喊出第一個答案吧！</span>'}
            </div>
          </div>
        </div>

        <div class="ps-card rc-side-card">
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;">
            <div style="padding:6px 4px;border-radius:10px;background:rgba(255,138,31,0.18);border:1px solid rgba(255,224,107,0.36);text-align:center;">
              <div style="font-size:10px;font-weight:800;color:#fde68a;">連擊</div>
              <div style="font-family:ui-monospace,monospace;font-size:18px;font-weight:900;color:#fff;">×${snap.combo}</div>
            </div>
            <div style="padding:6px 4px;border-radius:10px;background:rgba(16,185,129,0.16);border:1px solid rgba(110,231,183,0.36);text-align:center;">
              <div style="font-size:10px;font-weight:800;color:#a7f3d0;">最佳</div>
              <div style="font-family:ui-monospace,monospace;font-size:18px;font-weight:900;color:#fff;">×${snap.bestCombo}</div>
            </div>
            <div style="padding:6px 4px;border-radius:10px;background:rgba(225,29,72,0.18);border:1px solid rgba(253,164,175,0.36);text-align:center;">
              <div style="font-size:10px;font-weight:800;color:#fecdd3;">失誤</div>
              <div style="font-family:ui-monospace,monospace;font-size:18px;font-weight:900;color:#fff;">${snap.totalMisses}</div>
            </div>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
            <span style="font-size:14px;font-weight:900;color:#fde68a;">${snap.isSolo ? '🎤 挑戰紀錄' : '🏆 即時排行榜'}</span>
            <span style="font-size:11px;font-weight:800;color:#86efac;">每過關 +${PASS_SCORE}</span>
          </div>

          ${rightPanelBody}

          <div style="padding:6px 9px;border-radius:10px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.1);font-size:11px;font-weight:700;color:rgba(255,255,255,0.74);">
            快鍵：Space 過關 ｜ S 換題 ｜ X 失誤
          </div>
        </div>
      </div>`

    // 底部列：4 顆主持操作按鈕 + 角色頭像條
    const rosterHtml = snap.standings.map((row) => {
      const pObj = avatarPlayer(row.id, { name: row.name, emoji: row.emoji, hex: row.hex })
      return `
        <div class="rc-roster-chip" style="${row.isActive ? 'border-color:#ffe06b;background:rgba(255,138,31,0.28);' : ''}">
          ${renderAvatarHtml(pObj, { size: 36, glow: row.isActive, grayscale: !row.online })}
          <span>${escapePartyHtml(row.name)}</span>
          <span style="color:#fde68a;font-family:ui-monospace,monospace;">${row.score}</span>
        </div>`
    }).join('')

    footerEl.innerHTML = `
      <div class="rc-footer-inner">
        <div class="ps-actions">
          <button type="button" data-act="pass" data-testid="rc-host-pass" class="ps-btn rc-action-btn" ${isFinished ? 'disabled' : ''} style="border:2px solid rgba(255,245,168,0.88);background:linear-gradient(135deg,#ffe06b 0%,#ff8a1f 55%,#f97316 100%);color:#260908;box-shadow:0 6px 18px rgba(255,138,31,0.38);">🥁 過關下一棒</button>
          <button type="button" data-act="skip" data-testid="rc-host-skip" class="ps-btn rc-action-btn" ${isFinished ? 'disabled' : ''} style="border:1.5px solid rgba(186,230,253,0.68);background:linear-gradient(135deg,#0284c7,#2563eb);color:#fff;">🔄 換一題</button>
          <button type="button" data-act="miss" data-testid="rc-host-miss" class="ps-btn rc-action-btn" ${isFinished ? 'disabled' : ''} style="border:1.5px solid rgba(253,164,175,0.72);background:linear-gradient(135deg,#e11d48,#9f1239);color:#fff;">💥 掉拍失誤</button>
          <button type="button" data-act="finish" data-testid="rc-host-finish" class="ps-btn rc-action-btn" ${isFinished ? 'disabled' : ''} style="border:1.5px solid rgba(255,255,255,0.35);background:rgba(15,23,42,0.76);color:#fef08a;">🏁 結算</button>
        </div>
        ${rosterHtml ? `<div class="ps-roster-strip">${rosterHtml}</div>` : ''}
      </div>`
  }

  function finishNow() {
    if (finished) return
    finished = true
    engine.forceFinish()
    syncPlayers()
    render()
    ctx.audio.victory()
    ctx.audio.finish()
    ctx.end()
  }

  function handleHostAction(act: string) {
    if (finished) return
    if (act === 'pass') {
      const res = engine.hostPass()
      if (res.ok) {
        lastFlashKind = 'pass'
        playPassAudio()
        syncPlayers()
        render()
      }
      return
    }
    if (act === 'skip') {
      const res = engine.hostSkipTopic()
      if (res.ok) {
        playSkipAudio()
        syncPlayers()
        render()
      }
      return
    }
    if (act === 'miss') {
      const res = engine.hostMiss()
      if (res.ok) {
        lastFlashKind = 'miss'
        playMissAudio()
        syncPlayers()
        render()
      }
      return
    }
    if (act === 'finish') {
      finishNow()
    }
  }

  return {
    initialize() {
      backdrop = mountPartyBackdrop(ctx, {
        bgA: [0.11, 0.04, 0.14],
        bgB: [0.29, 0.06, 0.14],
        accent: [1.0, 0.52, 0.14],
      })
      ensureStyles()

      root = document.createElement('div')
      root.className = 'ps-root rc-root'
      root.style.cssText = 'position:absolute;inset:0;z-index:2;'

      fxEl = document.createElement('div')
      fxEl.className = 'rc-fx'

      headerEl = document.createElement('header')
      headerEl.className = 'ps-header'

      const mainEl = document.createElement('main')
      mainEl.className = 'ps-main'

      centerEl = document.createElement('div')
      centerEl.className = 'ps-center'
      mainEl.appendChild(centerEl)

      footerEl = document.createElement('footer')
      footerEl.className = 'ps-footer'

      root.appendChild(fxEl)
      root.appendChild(headerEl)
      root.appendChild(mainEl)
      root.appendChild(footerEl)
      ctx.stage.appendChild(root)

      ctx.addListener(root, 'click', (e: MouseEvent) => {
        const btn = (e.target as HTMLElement | null)?.closest('[data-act]') as HTMLElement | null
        if (btn?.dataset.act) handleHostAction(btn.dataset.act)
      })

      ctx.addListener(window, 'keydown', (e: KeyboardEvent) => {
        if (finished || e.repeat) return
        const tag = (document.activeElement as HTMLElement | null)?.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
        if (e.code === 'Space') {
          e.preventDefault()
          handleHostAction('pass')
        } else if (e.key.toLowerCase() === 's') {
          e.preventDefault()
          handleHostAction('skip')
        } else if (e.key.toLowerCase() === 'x') {
          e.preventDefault()
          handleHostAction('miss')
        }
      })

      render()
    },
    start() {
      lastNow = null
      ctx.audio.go()
      lastFlashKind = 'downbeat'
      playBeatAudio(true, false)
      syncPlayers()
      render()
    },
    onPlayerInput(input: PlayerInput) {
      if (finished) return
      if (input.inputType === 'pass' || (input.inputType === 'press' && engine.inputMode === 0)) {
        const res = engine.submitPass(input.playerId)
        if (res.ok) {
          lastFlashKind = 'pass'
          playPassAudio()
          syncPlayers()
          render()
        }
        return
      }
      if (input.inputType === 'answer') {
        const res = engine.submitAnswer(input.playerId, input.inputData?.text)
        if (res.ok) {
          lastFlashKind = 'pass'
          playPassAudio()
          syncPlayers()
          render()
        } else {
          ctx.audio.beep(185, 0.08, 'sawtooth', 0.08)
          ctx.sendToPlayers({ rhythmChainView: engine.playerView(input.playerId) }, [input.playerId])
        }
      }
    },
    update(dt: number, now: number) {
      if (finished) return
      if (ctx.gameTime() >= ctx.duration - 2) {
        finishNow()
        return
      }
      const realDt = lastNow === null ? dt : Math.max(0, Math.min(1, now - lastNow))
      lastNow = now
      const outcome = engine.tick(realDt)
      if (!outcome.advancedBeat) return

      if (outcome.timedOut) {
        lastFlashKind = 'miss'
        playMissAudio()
      } else {
        if (outcome.isDownbeat) lastFlashKind = 'downbeat'
        playBeatAudio(outcome.isDownbeat, outcome.isLastBeat)
      }
      syncPlayers()
      render()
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
      fxEl = null
      headerEl = null
      centerEl = null
      footerEl = null
      backdrop?.destroy()
      backdrop = null
    },
  }
}

export default defineGame({
  gameId: '315-rhythm-word-chain',
  instructions: [
    '支援 1 人單機大螢幕主持與 2～8 人連線雙模式！跟著 BPM 鼓點與節拍燈號輪流接龍。',
    '口頭模式：喊出符合主題的答案後按過關下一棒（大螢幕也能主持點擊）；打字模式：輸入本題不重複的詞送出！',
    '每過關一次 +100 分並累加連擊！多人模式超過作答拍數記失誤換下一位；單機模式可不中斷一直挑戰最高連擊。',
  ],
  thumbnail: '🥁',
  controller: { type: 'single-button', rhythmChainPad: true },
  scoring: { unit: '分' },
  create,
})
