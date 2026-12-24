import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import {
  PASS_SCORE,
  RhythmWordChainEngine,
  type ChainEventBanner,
} from './logic'

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch
  ))
}

const STYLE_ID = 'rc-stage-styles'

function ensureStyles(container: HTMLElement) {
  if (container.querySelector(`#${STYLE_ID}`)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = `
    @keyframes rc-ring-spin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
    @keyframes rc-ring-spin-rev {
      from { transform: rotate(360deg); }
      to { transform: rotate(0deg); }
    }
    @keyframes rc-beat-pop {
      0% { transform: scale(1.14); box-shadow: 0 0 65px rgba(255,138,31,0.92), inset 0 0 28px rgba(255,224,107,0.65); }
      100% { transform: scale(1); box-shadow: 0 0 32px rgba(255,49,95,0.38), inset 0 0 12px rgba(255,255,255,0.12); }
    }
    @keyframes rc-beat-pop-heavy {
      0% { transform: scale(1.22); box-shadow: 0 0 92px rgba(255,224,107,0.98), 0 0 120px rgba(255,49,95,0.68), inset 0 0 36px rgba(255,255,255,0.72); }
      100% { transform: scale(1); box-shadow: 0 0 40px rgba(255,138,31,0.42), inset 0 0 14px rgba(255,255,255,0.14); }
    }
    @keyframes rc-beat-pop-warn {
      0% { transform: scale(1.18); box-shadow: 0 0 82px rgba(255,49,95,0.96), inset 0 0 30px rgba(255,138,31,0.58); }
      100% { transform: scale(1); box-shadow: 0 0 36px rgba(255,49,95,0.48), inset 0 0 12px rgba(255,255,255,0.14); }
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
      0% { transform: translateY(-6px) scale(0.96); opacity: 0.65; }
      100% { transform: translateY(0) scale(1); opacity: 1; }
    }
  `
  container.appendChild(style)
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
  let contentEl: HTMLElement | null = null
  let finished = false
  let lastFlashKind: 'none' | 'downbeat' | 'pass' | 'miss' = 'none'
  let lastRenderedEventId = 0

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
    if (!contentEl) return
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
      const lampSize = snap.answerBeats >= 8 ? 30 : 38
      const bg = isNow
        ? (n === 1 ? 'linear-gradient(135deg,#fff5a8,#ff8a1f)' : n === snap.answerBeats ? 'linear-gradient(135deg,#fda4af,#e11d48)' : 'linear-gradient(135deg,#fed7aa,#f97316)')
        : isPassed
          ? 'rgba(255,138,31,0.34)'
          : 'rgba(15,23,42,0.58)'
      const border = isNow
        ? '2.5px solid #fff'
        : isPassed
          ? '1.5px solid rgba(255,224,107,0.55)'
          : '1.5px solid rgba(255,255,255,0.22)'
      const shadow = isNow
        ? (n === snap.answerBeats ? '0 0 22px rgba(244,63,94,0.85)' : '0 0 22px rgba(255,138,31,0.85)')
        : 'none'
      const textColor = isNow ? '#2b0908' : isPassed ? '#fef08a' : 'rgba(255,255,255,0.5)'
      return `
        <div style="width:${lampSize}px;height:${lampSize}px;border-radius:999px;display:grid;place-items:center;font-size:${snap.answerBeats >= 8 ? '14px' : '17px'};font-weight:900;background:${bg};border:${border};box-shadow:${shadow};color:${textColor};transform:${isNow ? 'scale(1.16)' : 'scale(1)'};">
          ${n}
        </div>`
    }).join('')

    let flashColor = ''
    if (lastFlashKind === 'pass') flashColor = 'rgba(16,185,129,0.55)'
    else if (lastFlashKind === 'miss') flashColor = 'rgba(244,63,94,0.68)'
    else if (lastFlashKind === 'downbeat') flashColor = 'rgba(255,180,66,0.36)'
    const flashOverlay = flashColor
      ? `<div style="position:absolute;inset:0;pointer-events:none;z-index:25;background:radial-gradient(circle,${flashColor} 0%,rgba(0,0,0,0) 72%);animation:rc-flash-wash 0.34s ease-out forwards;"></div>`
      : ''
    lastFlashKind = 'none'

    const isFreshEvent = Boolean(snap.lastEvent && snap.lastEvent.id !== lastRenderedEventId)
    if (snap.lastEvent) lastRenderedEventId = snap.lastEvent.id
    const eventHtml = snap.lastEvent
      ? (() => {
          const ep = eventPalette(snap.lastEvent)
          return `
            <div style="display:inline-flex;align-items:center;gap:8px;max-width:100%;padding:6px 16px;border-radius:999px;background:${ep.bg};border:1.5px solid ${ep.border};color:${ep.color};font-size:14px;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;${isFreshEvent ? 'animation:rc-banner-in 0.24s ease-out;' : ''}">
              <span>${ep.icon}</span>
              <span>${escapeHtml(snap.lastEvent.text)}</span>
            </div>`
        })()
      : '<div style="height:31px;display:flex;align-items:center;font-size:13px;font-weight:700;color:rgba(255,255,255,0.55);">跟著節拍燈號唸出詞彙，在倒數拍數內過關下一棒！</div>'

    // 已接龍詞牆
    const wallEntries = snap.topicWords.slice(-20).reverse()
    const wallHtml = wallEntries.map((entry) => `
      <span style="display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;background:rgba(15,23,42,0.68);border:1.5px solid ${entry.hex}aa;font-size:14px;font-weight:800;color:#fff;box-shadow:0 4px 12px rgba(0,0,0,0.28);animation:rc-pill-in 0.22s ease-out;">
        <span style="width:9px;height:9px;border-radius:999px;background:${entry.hex};flex:none;"></span>
        <span>${snap.inputMode === 1 ? escapeHtml(entry.text) : `${escapeHtml(entry.emoji)} ${escapeHtml(entry.text)}`}</span>
        ${entry.hostAssisted ? '<span style="font-size:10px;color:#fde68a;">主持</span>' : ''}
      </span>
    `).join('')

    // 右側順位表或單機成績卡
    const soloStats = snap.standings[0]
    let rightPanelBody = ''
    if (snap.isSolo) {
      rightPanelBody = `
        <div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:12px;padding:14px;border-radius:20px;background:rgba(255,138,31,0.12);border:1.5px solid rgba(255,224,107,0.38);">
          <div style="display:flex;align-items:center;gap:12px;">
            <div style="width:52px;height:52px;border-radius:999px;background:${soloStats?.hex ?? '#ff8a1f'};display:grid;place-items:center;font-size:28px;box-shadow:0 6px 18px rgba(0,0,0,0.35);flex:none;">${escapeHtml(soloStats?.emoji ?? '🥁')}</div>
            <div style="min-width:0;">
              <div style="font-size:12px;font-weight:900;letter-spacing:0.12em;color:#fde68a;">單機大螢幕主持模式</div>
              <div style="font-size:22px;font-weight:900;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(soloStats?.name ?? '現場挑戰')}</div>
            </div>
          </div>
          <div style="font-size:13px;font-weight:700;color:rgba(255,255,255,0.82);line-height:1.55;">
            單人模式不會因拍數歸零強制失敗！<br>
            每次點擊 <strong style="color:#fde68a;">過關下一棒</strong> 累加 <strong style="color:#86efac;">+${PASS_SCORE} 分</strong>、連擊與接龍次數。
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <div style="padding:10px;border-radius:14px;background:rgba(15,23,42,0.56);border:1px solid rgba(255,255,255,0.12);text-align:center;">
              <div style="font-size:11px;font-weight:800;color:#fde68a;">總得分</div>
              <div style="font-family:ui-monospace,monospace;font-size:26px;font-weight:900;color:#fff;">${soloStats?.score ?? snap.chainCount * PASS_SCORE}</div>
            </div>
            <div style="padding:10px;border-radius:14px;background:rgba(15,23,42,0.56);border:1px solid rgba(255,255,255,0.12);text-align:center;">
              <div style="font-size:11px;font-weight:800;color:#6ee7b7;">總接龍</div>
              <div style="font-family:ui-monospace,monospace;font-size:26px;font-weight:900;color:#fff;">${snap.chainCount}</div>
            </div>
          </div>
        </div>`
    } else {
      const compact = snap.standings.length >= 6
      rightPanelBody = `
        <div style="flex:1;min-height:0;display:flex;flex-direction:column;gap:${compact ? '6px' : '8px'};overflow-y:auto;">
          ${snap.standings.map((row) => {
            const rankBadge = row.rank === 1 ? '🥇' : row.rank === 2 ? '🥈' : row.rank === 3 ? '🥉' : `${row.rank}`
            const cardStyle = row.isActive
              ? 'border:2.5px solid #ffe06b;background:rgba(255,138,31,0.28);box-shadow:0 0 22px rgba(255,138,31,0.48);'
              : row.rank === 1 && row.score > 0
                ? 'border:1px solid rgba(250,204,21,0.55);background:rgba(250,204,21,0.14);'
                : 'border:1px solid rgba(255,255,255,0.12);background:rgba(15,23,42,0.48);'
            return `
              <div style="display:flex;align-items:center;gap:9px;padding:${compact ? '6px 10px' : '9px 12px'};border-radius:14px;${cardStyle}${row.online ? '' : 'opacity:0.5;'}">
                <span style="width:22px;text-align:center;font-size:${compact ? '13px' : '15px'};font-weight:900;color:#fde68a;flex:none;">${rankBadge}</span>
                <span style="width:${compact ? '28px' : '34px'};height:${compact ? '28px' : '34px'};border-radius:999px;background:${row.hex};display:grid;place-items:center;font-size:${compact ? '15px' : '18px'};flex:none;">${escapeHtml(row.emoji)}</span>
                <div style="flex:1;min-width:0;display:flex;align-items:center;gap:6px;">
                  <span style="font-size:${compact ? '14px' : '16px'};font-weight:900;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(row.name)}</span>
                  ${row.isActive ? '<span style="font-size:10px;font-weight:900;padding:2px 7px;border-radius:999px;background:#ffe06b;color:#2b0908;flex:none;">NOW</span>' : ''}
                  ${!row.online ? '<span style="font-size:10px;font-weight:800;padding:1px 6px;border-radius:999px;background:rgba(148,163,184,0.3);color:#e2e8f0;flex:none;">離線</span>' : ''}
                </div>
                <span style="font-size:11px;font-weight:800;color:${row.misses > 0 ? '#fda4af' : 'rgba(255,255,255,0.45)'};white-space:nowrap;">×${row.misses}</span>
                <span style="font-family:ui-monospace,monospace;font-size:${compact ? '16px' : '18px'};font-weight:900;color:#fef08a;min-width:44px;text-align:right;">${row.score}</span>
              </div>`
          }).join('')}
        </div>`
    }

    const activeTurnBadge = isFinished
      ? `
        <div style="display:flex;align-items:center;gap:12px;padding:10px 20px;border-radius:18px;background:rgba(15,23,42,0.7);border:2px solid #facc15;box-shadow:0 0 26px rgba(250,204,21,0.35);">
          <span style="font-size:28px;">🏆</span>
          <div>
            <div style="font-size:12px;font-weight:900;color:#fde68a;">本局結算完成</div>
            <div style="font-size:20px;font-weight:900;color:#fff;">
              ${snap.standings[0] ? `${escapeHtml(snap.standings[0].emoji)} ${escapeHtml(snap.standings[0].name)}・${snap.standings[0].score} 分` : `共接龍 ${snap.chainCount} 次`}
            </div>
          </div>
        </div>`
      : `
        <div style="display:flex;align-items:center;gap:14px;padding:10px 18px;border-radius:18px;background:rgba(15,23,42,0.62);border:2px solid ${snap.activePlayerHex};box-shadow:0 0 24px ${snap.activePlayerHex}55;max-width:100%;">
          <div style="width:48px;height:48px;border-radius:999px;background:${snap.activePlayerHex};display:grid;place-items:center;font-size:26px;flex:none;box-shadow:0 4px 14px rgba(0,0,0,0.35);">${escapeHtml(snap.activePlayerEmoji)}</div>
          <div style="min-width:0;">
            <div style="font-size:11px;font-weight:900;letter-spacing:0.14em;color:#fde68a;">${snap.isSolo ? '⚡ 單機節奏接龍' : '⚡ 目前輪到接龍'}</div>
            <div style="font-size:clamp(18px,2.1vw,26px);font-weight:900;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(snap.activePlayerName)}</div>
          </div>
        </div>`

    contentEl.innerHTML = `
      ${flashOverlay}
      <div style="position:relative;z-index:2;width:100%;height:100%;display:flex;flex-direction:column;gap:12px;padding:16px 24px 18px;box-sizing:border-box;color:#fff;font-family:system-ui,-apple-system,'PingFang TC','Noto Sans TC',sans-serif;background:radial-gradient(circle at 38% 36%,rgba(255,138,31,0.14) 0%,rgba(20,10,24,0.44) 55%,rgba(8,5,14,0.62) 100%);overflow:hidden;">
        <!-- 頂部狀態列（右側預留 76px 避開系統齒輪） -->
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding-right:76px;flex:none;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span style="background:linear-gradient(135deg,#ffe06b,#ff8a1f 55%,#ff315f);color:#260908;font-weight:900;padding:7px 16px;border-radius:999px;font-size:18px;box-shadow:0 4px 18px rgba(255,138,31,0.45);">🥁 節奏接龍</span>
            <span style="background:rgba(15,23,42,0.58);border:1px solid rgba(255,255,255,0.2);backdrop-filter:blur(8px);padding:6px 13px;border-radius:999px;font-weight:800;font-size:14px;color:#fde68a;">${snap.isSolo ? '🎮 單機主持' : `👥 ${snap.standings.length} 人連線`}</span>
            <span style="background:rgba(15,23,42,0.58);border:1px solid rgba(255,255,255,0.2);backdrop-filter:blur(8px);padding:6px 13px;border-radius:999px;font-weight:800;font-size:14px;color:#fff;">🎵 ${snap.bpm} BPM</span>
            <span style="background:rgba(15,23,42,0.58);border:1px solid rgba(255,255,255,0.2);backdrop-filter:blur(8px);padding:6px 13px;border-radius:999px;font-weight:800;font-size:14px;color:#bae6fd;">⏱ ${snap.answerBeats} 拍內</span>
            <span style="background:rgba(15,23,42,0.58);border:1px solid rgba(255,255,255,0.2);backdrop-filter:blur(8px);padding:6px 13px;border-radius:999px;font-weight:800;font-size:14px;color:#fbcfe8;">${snap.inputMode === 0 ? '🗣️ 口頭／主持' : '⌨️ 手機打字'}</span>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex:none;">
            <span style="background:rgba(255,138,31,0.26);border:1.5px solid rgba(255,224,107,0.68);padding:6px 14px;border-radius:999px;font-weight:900;font-size:15px;color:#fef08a;">🔥 連擊 ×${snap.combo}</span>
          </div>
        </div>

        <!-- 主舞台雙欄 -->
        <div style="flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1.68fr) minmax(300px,0.82fr);gap:16px;align-items:stretch;">
          <!-- 左側中央舞台 -->
          <div style="display:flex;flex-direction:column;align-items:center;justify-content:space-between;gap:10px;padding:16px 22px;border-radius:28px;background:rgba(15,23,42,0.44);border:1.5px solid rgba(255,255,255,0.16);backdrop-filter:blur(12px);min-height:0;overflow:hidden;">
            <!-- 超大主題卡 -->
            <div style="width:100%;padding:12px 22px;border-radius:22px;background:linear-gradient(135deg,rgba(255,138,31,0.24),rgba(255,49,95,0.22));border:2px solid rgba(255,224,107,0.52);text-align:center;box-shadow:0 10px 28px rgba(0,0,0,0.28);box-sizing:border-box;flex:none;">
              <div style="font-size:12px;font-weight:900;letter-spacing:0.16em;color:#fde68a;">
                第 ${snap.topicIndex} 題・${escapeHtml(snap.topic.pack)}
              </div>
              <div style="margin-top:3px;font-size:clamp(30px,4vw,52px);font-weight:900;line-height:1.15;color:#fff;text-shadow:0 4px 20px rgba(255,138,31,0.45);">
                ${escapeHtml(snap.topic.icon)} ${escapeHtml(snap.topic.text)}
              </div>
              <div style="margin-top:2px;font-size:15px;font-weight:800;color:#ffe6c3;">
                「一想到 ${escapeHtml(snap.topic.text)}，我就想到⋯⋯」
              </div>
            </div>

            <!-- 節拍脈動圈＋當前輪到玩家 -->
            <div style="display:flex;align-items:center;justify-content:center;gap:32px;width:100%;flex-wrap:wrap;flex:none;">
              <div style="position:relative;width:154px;height:154px;display:grid;place-items:center;flex:none;">
                <div style="position:absolute;inset:-14px;border-radius:999px;border:2px dashed rgba(255,138,31,0.58);animation:rc-ring-spin 10s linear infinite;pointer-events:none;"></div>
                <div style="position:absolute;inset:-26px;border-radius:999px;border:2px dashed rgba(255,49,95,0.34);animation:rc-ring-spin-rev 14s linear infinite;pointer-events:none;"></div>
                <div style="position:relative;width:142px;height:142px;border-radius:999px;display:flex;flex-direction:column;align-items:center;justify-content:center;background:${beatCoreBg};border:4px solid rgba(255,255,255,0.82);color:#260908;animation:${beatAnimName} 0.36s cubic-bezier(0.16,1,0.3,1);">
                  <div style="font-size:11px;font-weight:900;letter-spacing:0.14em;opacity:0.86;">${isFinished ? 'DONE' : isDownbeat ? 'DOWNBEAT' : isLastBeat ? 'LAST BEAT' : 'BEAT'}</div>
                  <div style="font-family:ui-monospace,monospace;font-size:58px;font-weight:900;line-height:0.95;">${isFinished ? '🏁' : snap.currentBeat}</div>
                  <div style="font-size:12px;font-weight:900;">${isFinished ? '結束' : `剩 ${snap.remainingBeats} 拍`}</div>
                </div>
              </div>

              <div style="display:flex;flex-direction:column;align-items:flex-start;gap:12px;min-width:240px;max-width:440px;">
                <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                  ${beatLampsHtml}
                </div>
                ${activeTurnBadge}
                ${eventHtml}
              </div>
            </div>

            <!-- 已接龍詞牆 -->
            <div style="width:100%;display:flex;flex-direction:column;gap:7px;padding:10px 14px;border-radius:18px;background:rgba(15,23,42,0.5);border:1px solid rgba(255,255,255,0.14);min-height:74px;max-height:112px;overflow:hidden;box-sizing:border-box;flex:none;">
              <div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;font-weight:900;letter-spacing:0.08em;color:#fde68a;">
                <span>🏷️ 已接龍詞牆（本題 ${snap.topicChainCount} 次・累計 ${snap.chainCount} 次）</span>
                <span>${snap.inputMode === 1 ? '本題嚴禁重複' : '現場口頭／按鈕過關'}</span>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;overflow-y:auto;">
                ${wallHtml || '<span style="font-size:13px;font-weight:700;color:rgba(255,255,255,0.52);">還沒開始接龍，跟著重拍喊出第一個答案吧！</span>'}
              </div>
            </div>

            <!-- 大螢幕主持超大按鈕列 -->
            <div style="width:100%;display:grid;grid-template-columns:1.55fr 1fr 1.1fr 0.85fr;gap:10px;flex:none;">
              <button type="button" data-act="pass" data-testid="rc-host-pass" ${isFinished ? 'disabled' : ''} style="cursor:${isFinished ? 'default' : 'pointer'};min-height:66px;border-radius:18px;border:2.5px solid rgba(255,245,168,0.88);background:linear-gradient(135deg,#ffe06b 0%,#ff8a1f 55%,#f97316 100%);color:#260908;font-size:clamp(18px,1.8vw,24px);font-weight:900;box-shadow:0 10px 26px rgba(255,138,31,0.45);opacity:${isFinished ? '0.45' : '1'};white-space:nowrap;">
                🥁 過關下一棒
              </button>
              <button type="button" data-act="skip" data-testid="rc-host-skip" ${isFinished ? 'disabled' : ''} style="cursor:${isFinished ? 'default' : 'pointer'};min-height:66px;border-radius:18px;border:2px solid rgba(186,230,253,0.68);background:linear-gradient(135deg,#0284c7,#2563eb);color:#fff;font-size:clamp(16px,1.5vw,21px);font-weight:900;box-shadow:0 8px 20px rgba(37,99,235,0.38);opacity:${isFinished ? '0.45' : '1'};white-space:nowrap;">
                🔄 換一題
              </button>
              <button type="button" data-act="miss" data-testid="rc-host-miss" ${isFinished ? 'disabled' : ''} style="cursor:${isFinished ? 'default' : 'pointer'};min-height:66px;border-radius:18px;border:2px solid rgba(253,164,175,0.72);background:linear-gradient(135deg,#e11d48,#9f1239);color:#fff;font-size:clamp(16px,1.5vw,21px);font-weight:900;box-shadow:0 8px 20px rgba(225,29,72,0.42);opacity:${isFinished ? '0.45' : '1'};white-space:nowrap;">
                💥 掉拍記失誤
              </button>
              <button type="button" data-act="finish" data-testid="rc-host-finish" ${isFinished ? 'disabled' : ''} style="cursor:${isFinished ? 'default' : 'pointer'};min-height:66px;border-radius:18px;border:2px solid rgba(255,255,255,0.35);background:rgba(15,23,42,0.72);color:#fef08a;font-size:clamp(16px,1.5vw,21px);font-weight:900;backdrop-filter:blur(8px);opacity:${isFinished ? '0.45' : '1'};white-space:nowrap;">
                🏁 結算
              </button>
            </div>
          </div>

          <!-- 右側得分／連擊欄 -->
          <div style="display:flex;flex-direction:column;gap:10px;padding:16px 18px;border-radius:26px;background:rgba(15,23,42,0.48);border:1px solid rgba(255,255,255,0.16);backdrop-filter:blur(12px);min-height:0;overflow:hidden;">
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;flex:none;">
              <div style="padding:9px 8px;border-radius:14px;background:rgba(255,138,31,0.18);border:1px solid rgba(255,224,107,0.36);text-align:center;">
                <div style="font-size:11px;font-weight:800;color:#fde68a;">連擊</div>
                <div style="font-family:ui-monospace,monospace;font-size:22px;font-weight:900;color:#fff;">×${snap.combo}</div>
              </div>
              <div style="padding:9px 8px;border-radius:14px;background:rgba(16,185,129,0.16);border:1px solid rgba(110,231,183,0.36);text-align:center;">
                <div style="font-size:11px;font-weight:800;color:#a7f3d0;">最佳</div>
                <div style="font-family:ui-monospace,monospace;font-size:22px;font-weight:900;color:#fff;">×${snap.bestCombo}</div>
              </div>
              <div style="padding:9px 8px;border-radius:14px;background:rgba(225,29,72,0.18);border:1px solid rgba(253,164,175,0.36);text-align:center;">
                <div style="font-size:11px;font-weight:800;color:#fecdd3;">失誤</div>
                <div style="font-family:ui-monospace,monospace;font-size:22px;font-weight:900;color:#fff;">${snap.totalMisses}</div>
              </div>
            </div>

            <div style="display:flex;align-items:center;justify-content:space-between;flex:none;">
              <span style="font-size:15px;font-weight:900;color:#fde68a;">${snap.isSolo ? '🎤 挑戰紀錄' : '🏆 即時排行榜'}</span>
              <span style="font-size:12px;font-weight:800;color:#86efac;">每過關 +${PASS_SCORE}</span>
            </div>

            ${rightPanelBody}

            <div style="flex:none;padding:9px 12px;border-radius:14px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.1);font-size:11px;font-weight:700;color:rgba(255,255,255,0.75);line-height:1.45;">
              快捷鍵：空白鍵＝過關下一棒 ｜ S＝換一題 ｜ X＝掉拍記失誤
            </div>
          </div>
        </div>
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
      root = document.createElement('div')
      root.style.cssText = 'position:absolute;inset:0;z-index:10;'
      ensureStyles(root)
      contentEl = document.createElement('div')
      contentEl.style.cssText = 'position:absolute;inset:0;'
      root.appendChild(contentEl)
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
    update(dt: number) {
      if (finished) return
      if (ctx.gameTime() >= ctx.duration - 2) {
        finishNow()
        return
      }
      const outcome = engine.tick(dt)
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
      contentEl = null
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
