import { defineGame, type GameContext, type GameResult, type MiniGame, type PlayerInput } from '@/sdk'
import { mountPartyBackdrop } from '@/sdk/party-backdrop'
import { BeautyEngine, GROUP_COOP_BONUS, RANK_POINTS } from './logic'
import { clearPracticePhotos } from './practice-photos'

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch))
}

const MEDALS = ['🥇 1st', '🥈 2nd', '🥉 3rd', '4️⃣ 4th', '5️⃣ 5th']

function create(ctx: GameContext): MiniGame {
  const engine = new BeautyEngine(
    ctx.players,
    {
      playMode: ctx.options?.playMode ?? 2,
      questionCount: ctx.options?.questionCount ?? 3,
      captureSeconds: ctx.options?.captureSeconds ?? 45,
    },
    ctx.random,
    ctx.practice,
  )

  let root: HTMLElement | null = null
  let backdrop: ReturnType<typeof mountPartyBackdrop> | null = null
  let lastSec = -1
  let finished = false
  let zoomUrl: string | null = null

  function syncPlayers() {
    for (const p of ctx.players) {
      ctx.sendToPlayers({ beautyView: engine.playerView(p.id) }, [p.id])
    }
  }

  function render() {
    if (!root) return
    const q = engine.currentQuestion
    const nowMs = ctx.now()
    const subs = [...engine.submissions.values()].sort((a, b) => a.submittedAt - b.submittedAt)
    const featured = engine.featuredPlayerId ? engine.submissions.get(engine.featuredPlayerId) : null
    const showPopup = engine.phase === 'capturing' && featured && nowMs < featured.featuredUntil

    let actions = ''
    if (engine.phase === 'capturing') {
      actions = '<button data-act="skip" style="cursor:pointer;border:none;border-radius:14px;padding:12px 18px;font-size:16px;font-weight:900;background:#8b5cf6;color:#fff;">換一題</button>'
        + '<button data-act="judge" style="cursor:pointer;border:none;border-radius:14px;padding:12px 20px;font-size:16px;font-weight:900;background:#f59e0b;color:#0f172a;">截止開始評選</button>'
    } else if (engine.phase === 'judging') {
      if (q.mode === 'group') {
        actions += `<button data-act="coop" style="cursor:pointer;border:2px solid ${engine.groupBonus ? '#34d399' : 'rgba(255,255,255,.3)'};border-radius:14px;padding:10px 16px;font-size:15px;font-weight:900;background:${engine.groupBonus ? 'rgba(16,185,129,.35)' : 'rgba(255,255,255,.1)'};color:#fff;">${engine.groupBonus ? '✅ ' : ''}全場合作 +${GROUP_COOP_BONUS}</button>`
      }
      actions += `<button data-act="confirm" style="cursor:pointer;border:none;border-radius:14px;padding:12px 22px;font-size:16px;font-weight:900;background:#10b981;color:#0f172a;">${engine.questionIndex >= engine.opts.questionCount ? '確認並看照片牆' : '確認並下一題 →'}</button>`
    } else if (engine.phase === 'gallery') {
      actions = '<button data-act="finish" style="cursor:pointer;border:none;border-radius:14px;padding:12px 22px;font-size:16px;font-weight:900;background:#fbbf24;color:#0f172a;">🏆 結算成績</button>'
    }

    let bodyHtml = ''
    if (engine.phase === 'capturing') {
      const center = showPopup && featured
        ? `<div style="background:#fff;color:#0f172a;border-radius:24px;padding:18px 18px 24px;box-shadow:0 24px 60px rgba(0,0,0,.55);max-width:520px;width:100%;text-align:center;">
            <img src="${escapeHtml(featured.url)}" style="width:100%;max-height:420px;object-fit:contain;border-radius:16px;background:#0f172a;" />
            <div style="margin-top:12px;font-size:28px;font-weight:900;">✨ ${escapeHtml(featured.playerName)} 新投稿！</div>
          </div>`
        : q.exampleSvg
          ? `<div style="background:rgba(15,23,42,.75);border:2px solid rgba(244,114,182,.45);border-radius:24px;padding:16px 24px;text-align:center;max-width:640px;width:100%;">
              <div style="font-size:16px;font-weight:800;color:#fbcfe8;margin-bottom:8px;">👥 團體示範站位圖</div>
              <div style="width:100%;max-width:480px;margin:0 auto;">${q.exampleSvg}</div>
            </div>`
          : `<div style="text-align:center;font-size:28px;font-weight:900;color:#fbcfe8;">📱 請拿起手機自拍上傳！<div style="font-size:18px;font-weight:700;opacity:.8;margin-top:10px;">照片會即時彈出於大螢幕中央</div></div>`

      const thumbs = subs
        .map(
          (s) => `<div style="display:flex;flex-direction:column;align-items:center;gap:4px;background:rgba(255,255,255,.1);padding:8px;border-radius:14px;width:116px;">
            <img src="${escapeHtml(s.url)}" style="width:96px;height:72px;object-fit:cover;border-radius:10px;background:#0f172a;" />
            <div style="font-size:13px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100px;">${escapeHtml(s.playerName)}</div>
          </div>`,
        )
        .join('')

      bodyHtml = `
        <div style="flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;">
          ${center}
        </div>
        <div style="display:flex;align-items:center;justify-content:center;gap:12px;min-height:110px;flex-wrap:wrap;">
          ${thumbs || '<div style="font-size:18px;opacity:.6;font-weight:700;">尚未收到照片投稿…</div>'}
        </div>`
    } else if (engine.phase === 'judging') {
      const grid = subs
        .map((s) => {
          const rIdx = engine.rankedIds.indexOf(s.playerId)
          const badge = rIdx >= 0 ? `<div style="position:absolute;top:10px;left:10px;background:#fbbf24;color:#0f172a;font-weight:900;padding:6px 14px;border-radius:999px;font-size:18px;box-shadow:0 6px 16px rgba(0,0,0,.35);">${MEDALS[rIdx]}（+${RANK_POINTS[rIdx]}）</div>` : ''
          return `<div data-pick="${escapeHtml(s.playerId)}" style="cursor:pointer;position:relative;display:flex;flex-direction:column;gap:8px;background:rgba(255,255,255,.1);border:4px solid ${rIdx >= 0 ? '#fbbf24' : 'rgba(255,255,255,.18)'};border-radius:20px;padding:12px;min-height:0;">
            ${badge}
            <button data-zoom="${escapeHtml(s.url)}" style="position:absolute;top:10px;right:10px;cursor:pointer;border:none;border-radius:999px;width:36px;height:36px;background:rgba(15,23,42,.75);color:#fff;font-size:18px;">🔍</button>
            <img src="${escapeHtml(s.url)}" style="width:100%;flex:1;min-height:160px;max-height:360px;object-fit:contain;border-radius:14px;background:#0f172a;" />
            <div style="text-align:center;font-size:20px;font-weight:900;">${escapeHtml(s.playerName)}</div>
          </div>`
        })
        .join('')
      bodyHtml = `
        <div style="text-align:center;font-size:20px;font-weight:800;color:#fde68a;">👆 房主點擊照片依序頒發 1–5 名（再點一次可取消）</div>
        <div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px;overflow-y:auto;">
          ${grid || '<div style="grid-column:1/-1;display:grid;place-items:center;font-size:26px;opacity:.7;">本題沒有收到投稿照片</div>'}
        </div>`
    } else {
      const sorted = [...ctx.players].sort((a, b) => (engine.scores.get(b.id) ?? 0) - (engine.scores.get(a.id) ?? 0))
      const wall = engine.hallOfFame
        .map(
          (c) => `<div style="background:#fff;color:#0f172a;border-radius:18px;padding:12px 12px 16px;display:flex;flex-direction:column;gap:8px;">
            <img src="${escapeHtml(c.url)}" style="width:100%;height:220px;object-fit:contain;border-radius:12px;background:#0f172a;" />
            <div style="font-size:14px;font-weight:800;color:#db2777;">第 ${c.questionIndex} 題・${escapeHtml(c.questionText)}</div>
            <div style="font-size:20px;font-weight:900;">🥇 ${escapeHtml(c.playerName)}</div>
          </div>`,
        )
        .join('')
      const ranks = sorted
        .map((p, i) => `<div style="display:flex;align-items:center;gap:10px;padding:8px 14px;border-radius:14px;background:rgba(255,255,255,.1);font-weight:900;"><span>#${i + 1}</span><span style="flex:1;">${escapeHtml(p.name)}</span><span style="color:#fde68a;">${engine.scores.get(p.id) ?? 0} 分</span></div>`)
        .join('')
      bodyHtml = `
        <div style="flex:1;min-height:0;display:grid;grid-template-columns:1fr 320px;gap:20px;">
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px;align-content:start;overflow-y:auto;">
            ${wall || '<div style="grid-column:1/-1;text-align:center;font-size:24px;opacity:.7;padding:40px;">尚無冠軍照片</div>'}
          </div>
          <div style="background:rgba(255,255,255,.08);border-radius:20px;padding:16px;display:flex;flex-direction:column;gap:8px;">
            <div style="font-size:22px;font-weight:900;color:#fde68a;">🏆 總積分榜</div>
            ${ranks}
            <div style="margin-top:auto;text-align:center;font-size:15px;opacity:.75;">${Math.ceil(engine.galleryTimer)} 秒後自動結算</div>
          </div>
        </div>`
    }

    const zoomOverlay = zoomUrl
      ? `<div data-act="close_zoom" style="position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.88);display:grid;place-items:center;padding:32px;cursor:pointer;">
          <img src="${escapeHtml(zoomUrl)}" style="max-width:92vw;max-height:88vh;border-radius:16px;object-fit:contain;" />
        </div>`
      : ''

    root.innerHTML = `
      <div style="position:absolute;inset:0;display:flex;flex-direction:column;gap:16px;padding:24px 36px;background:linear-gradient(135deg,rgba(48,12,36,0.40) 0%,rgba(15,23,42,0.34) 100%);color:#fff;font-family:system-ui,-apple-system,sans-serif;box-sizing:border-box;overflow:hidden;text-shadow:0 2px 10px rgba(0,0,0,0.45);">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding-right:76px;">
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
            <span style="background:#ec4899;color:#fff;font-weight:900;padding:8px 18px;border-radius:999px;font-size:20px;">📸 今日我最美</span>
            <span style="background:rgba(255,255,255,.15);padding:8px 16px;border-radius:999px;font-weight:800;font-size:17px;">第 ${engine.questionIndex}/${engine.opts.questionCount} 題・${q.mode === 'group' ? '團體合體' : '單人挑戰'}</span>
            <span style="background:rgba(56,189,248,.22);color:#bae6fd;padding:8px 16px;border-radius:999px;font-weight:800;font-size:17px;">已交 ${engine.submissions.size}/${ctx.players.length}</span>
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            ${engine.phase === 'capturing' ? `<div style="font-size:28px;font-weight:900;padding:6px 16px;border-radius:14px;background:${engine.remainingSec <= 10 ? '#e11d48' : 'rgba(255,255,255,.14)'};min-width:74px;text-align:center;">${Math.ceil(engine.remainingSec)}s</div>` : ''}
            ${actions}
          </div>
        </div>

        <div style="text-align:center;font-size:clamp(26px,3vw,42px);font-weight:900;line-height:1.25;">${escapeHtml(q.text)}</div>
        ${bodyHtml}
      </div>
      ${zoomOverlay}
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
    if (act === 'close_zoom') {
      zoomUrl = null
      render()
      return
    }
    if (act === 'skip' && engine.skipQuestion()) {
      ctx.audio.whoosh()
    } else if (act === 'judge') {
      engine.enterJudging()
      ctx.audio.go()
    } else if (act === 'coop') {
      engine.toggleGroupBonus()
      ctx.audio.tick()
    } else if (act === 'confirm') {
      engine.confirmJudging()
      ctx.audio.score()
    } else if (act === 'finish') {
      finishNow()
      return
    }
    syncPlayers()
    render()
  }

  return {
    initialize() {
      backdrop = mountPartyBackdrop(ctx, {
        bgA: [0.26, 0.05, 0.18],
        bgB: [0.12, 0.08, 0.26],
        accent: [0.93, 0.30, 0.62],
      })
      root = document.createElement('div')
      root.style.cssText = 'position:absolute;inset:0;z-index:10;'
      ctx.stage.appendChild(root)
      ctx.addListener(root, 'click', (e: MouseEvent) => {
        const target = e.target as HTMLElement | null
        const zoomBtn = target?.closest('[data-zoom]') as HTMLElement | null
        if (zoomBtn?.dataset.zoom) {
          zoomUrl = zoomBtn.dataset.zoom
          render()
          return
        }
        const actBtn = target?.closest('[data-act]') as HTMLElement | null
        if (actBtn?.dataset.act) {
          handleAction(actBtn.dataset.act)
          return
        }
        const pickCard = target?.closest('[data-pick]') as HTMLElement | null
        if (pickCard?.dataset.pick && engine.toggleRank(pickCard.dataset.pick)) {
          ctx.audio.tick()
          render()
        }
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
      if (input.inputType === 'photo_submit') {
        const d = input.inputData ?? {}
        if (engine.submitPhoto(input.playerId, Number(d.questionId), String(d.photoId ?? ''), String(d.url ?? ''), ctx.now())) {
          ctx.audio.score()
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
      const sec = engine.phase === 'capturing' ? Math.ceil(engine.remainingSec) : engine.phase === 'gallery' ? Math.ceil(engine.galleryTimer) : -1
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
      if (ctx.practice) clearPracticePhotos()
      root?.remove()
      root = null
      backdrop?.destroy()
      backdrop = null
    },
  }
}

export default defineGame({
  gameId: '306-todays-beauty',
  instructions: [
    '大螢幕與手機顯示拍照題目（團體題附火柴人站位示範圖），用手機開相機自拍上傳',
    '新投稿會彈出於大螢幕中央 3 秒，收桌後由房主點擊照片依序頒發 1–5 名（團體題可另加全場合作分）',
    '最後展示本局「得獎照片牆」與總積分排行榜；照片僅存於記憶體，關房自動釋放',
  ],
  thumbnail: '📸',
  controller: { type: 'single-button', beautyCam: true },
  scoring: { unit: '分' },
  create,
})
