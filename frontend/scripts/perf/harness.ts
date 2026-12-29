// 由 measure.mjs 打包後在瀏覽器執行；真實時間、真實資產，不用虛擬時鐘。
import '@/style.css'
import { catalogById } from '@/catalog'
import { GameRuntime } from '@/sdk/runtime'
import { PartyCharacter } from '@/sdk/three/characters'
import { hostQuality } from '@/sdk/three/quality'
import { hostArtStyle } from '@/sdk/three/art-style'

const W = window as any
const Q = new URLSearchParams(location.search)
hostQuality.setMode((Q.get('quality') ?? 'high') as any)
hostArtStyle.setGlobalStyle('detailed' as any)
const loaders = Object.fromEntries(
  Object.entries(import.meta.glob<any>('/src/games/*/index.ts')).map(([p, l]) => [p.split('/').at(-2)!, l]),
)
W.games = Object.keys(loaders).filter((k) => k !== 'registry').sort()

// 直接數 WebGL 呼叫，任何引擎或自建 renderer 都算得到
const gl = { calls: 0, triangles: 0, textures: 0, buffers: 0, renderer: '' }
const G = WebGL2RenderingContext.prototype as any
const wrap = (name: string, before: (...a: any[]) => void) => {
  const f = G[name]
  G[name] = function (...a: any[]) {
    before(...a)
    return f.apply(this, a)
  }
}
const count = (mode: number, n: number, instances = 1) => {
  gl.calls++
  if (mode === 4) gl.triangles += (n / 3) * instances
  else if (mode === 5 || mode === 6) gl.triangles += Math.max(0, n - 2) * instances
}
wrap('drawArrays', (m, _f, n) => count(m, n))
wrap('drawElements', (m, n) => count(m, n))
wrap('drawArraysInstanced', (m, _f, n, i) => count(m, n, i))
wrap('drawElementsInstanced', (m, n, _t, _o, i) => count(m, n, i))
wrap('createTexture', () => gl.textures++)
wrap('deleteTexture', (t) => t && gl.textures--)
wrap('createBuffer', () => gl.buffers++)
wrap('deleteBuffer', (b) => b && gl.buffers--)

// 停頓的來源：同一張畫面裡編譯了幾支著色器、上傳了幾張貼圖與多少頂點資料、各花主執行緒多久
const cause = { programs: 0, compileMs: 0, textures: 0, texMs: 0, bufferKB: 0 }
const timed = (names: string[], add: (ms: number, args: any[]) => void) => {
  for (const name of names) {
    const f = G[name]
    if (!f) continue
    G[name] = function (...a: any[]) {
      const s = performance.now()
      const out = f.apply(this, a)
      add(performance.now() - s, a)
      return out
    }
  }
}
timed(['linkProgram'], (ms) => { cause.programs++; cause.compileMs += ms })
// 查詢結果會等編譯完成，真正的等待時間在這裡
timed(['getProgramParameter', 'getProgramInfoLog', 'getShaderInfoLog', 'getUniformLocation', 'getActiveUniform', 'getActiveAttrib'], (ms) => { cause.compileMs += ms })
timed(['texImage2D', 'texSubImage2D', 'texImage3D', 'texSubImage3D', 'compressedTexSubImage2D', 'generateMipmap'], (ms, a) => { if (a.length > 1) cause.textures++; cause.texMs += ms })
timed(['bufferData'], (_ms, a) => { cause.bufferKB += (a[1]?.byteLength ?? 0) / 1024 })
const takeCause = () => {
  const c = { programs: cause.programs, compileMs: Math.round(cause.compileMs), textures: cause.textures, texMs: Math.round(cause.texMs), bufferKB: Math.round(cause.bufferKB) }
  cause.programs = cause.compileMs = cause.textures = cause.texMs = cause.bufferKB = 0
  return c
}

const chars = new Set<any>()
const update = PartyCharacter.prototype.update
PartyCharacter.prototype.update = function (this: any, dt: number) {
  chars.add(this)
  return update.call(this, dt)
}

// 只量遊戲每張畫面的主執行緒時間：包住所有 rAF callback
let work = 0
const raf = window.requestAnimationFrame.bind(window)
window.requestAnimationFrame = (f) =>
  raf((t) => {
    const s = performance.now()
    try {
      f(t)
    } finally {
      work += performance.now() - s
    }
  })

let lastResource = 0
new PerformanceObserver(() => (lastResource = performance.now())).observe({ entryTypes: ['resource'] })
const frame = () => new Promise<number>((r) => raf(r))
const NAMES = ['小晴', '阿杰', '路克', '米米', '薇薇', '大寶', '小安', '阿星']
const COLORS = ['red', 'blue', 'yellow', 'green', 'purple', 'orange', 'pink', 'cyan']
const HEX = ['#ea666f', '#5ca5e7', '#e6c34f', '#6cc69a', '#a855f7', '#fb923c', '#f472b6', '#22d3ee']

let rt: any
/** 開一局、等資產就緒、暖機，再量 seconds 秒。遊戲留著，讓外面量記憶體；之後呼叫 finish()。 */
W.measure = async (id: string, want: number, seconds: number, cast: string[], warm = 3000, countdown = false) => {
  const stage = document.getElementById('stage')!
  const errors: string[] = []
  addEventListener('error', (e) => errors.push(e.message))
  addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)))
  const t0 = performance.now()
  const def = (await loaders[id]()).default
  const meta = catalogById[id] as any
  const n = Math.max(meta?.minPlayers ?? 2, Math.min(want, meta?.maxPlayers ?? 8))
  const players: any = Array.from({ length: n }, (_, i) => ({
    id: 'p' + i, name: NAMES[i], avatar: '', color: COLORS[i], hex: HEX[i], character: cast[i % cast.length], emoji: '',
  }))
  const phone: any = {}
  rt = new GameRuntime({
    game: def, roundId: 'perf-' + id, practice: false, players, stage, onResult: () => {},
    sendToPlayers: (s: any, to: any) => { for (const p of to ?? players.map((x: any) => x.id)) phone[p] = { ...phone[p], ...s } },
  } as any)
  await rt.init()
  const initMs = Math.round(performance.now() - t0)
  const causes: any[] = []
  const note = (now: number, ms: number, phase: string) => { const c = takeCause(); if (ms > 50) causes.push({ at: Math.round(now - origin) / 1000, ms: Math.round(ms), work: Math.round(work), phase, ...c }) }
  // 倒數期間（init 之後到開始）的停頓另外記成 prepWorstMs
  let origin = performance.now(), prev = origin, prepWorstMs = 0
  const prepFrame = async () => {
    await frame()
    const now = performance.now()
    prepWorstMs = Math.max(prepWorstMs, now - prev)
    note(now, now - prev, 'prep'); work = 0
    prev = now
  }
  takeCause()
  // 就緒：角色模型與場景資產都不在載入中，且 1 秒沒有新檔案。扣掉這段等待。
  let settled = false
  // countdown 模式照正式流程：開局 3 秒倒數一到就開始，不等素材到齊，也沒有暖機。
  if (countdown) while (performance.now() - t0 < 3000) await prepFrame()
  else while (performance.now() - t0 < 60000) {
    await prepFrame()
    const busy = [...chars].some((c) => c.modelQuality === 'loading') || [...stage.querySelectorAll('canvas')].some((c) => c.dataset.detailedScene === 'loading')
    if (busy) lastResource = performance.now()
    else if (performance.now() - Math.max(lastResource, t0) > 1000) { settled = true; break }
  }
  const loadMs = Math.round(Math.max(lastResource, t0) - t0)
  rt.gate = 'done'
  rt.musicUnlocked = true
  rt.lastFrame = null
  rt.start()

  const ct = def.controller
  let seq = 0
  const send = (p: string, inputType: string, inputData: any, continuous = false) =>
    rt.input({ playerId: p, gameId: id, roundId: 'perf-' + id, sequenceNumber: ++seq, timestamp: Date.now(), serverTs: Date.now(), inputType, continuous, inputData })
  let tick = 0
  const bots = setInterval(() => {
    tick++
    players.forEach((p: any, i: number) => {
      const a = Math.floor(tick / 22 + i * 0.37) * 2.4 + i * 1.7
      const x = Math.cos(a), y = Math.sin(a), beat = (tk(i, 4) % 13) === 0
      const buttons = (phone[p.id]?.buttons ?? ct.buttons ?? []).map((b: any) => b.id)
      if (ct.type === 'joystick') { send(p.id, 'axis', { x, y }, true); if (beat) send(p.id, 'press', { id: 'a' }) }
      else if (ct.type === 'tilt') send(p.id, 'tilt', { x: x * 0.7, y: y * 0.7 }, true)
      else if (ct.type === 'multi-button') { if (beat && buttons.length) send(p.id, 'press', { id: buttons[(tick + i) % buttons.length] }) }
      else if (ct.type === 'shake') { if (tick % 3 === 0) send(p.id, 'shake', { power: 0.6 }) }
      else if (ct.type === 'swing') { if (beat) send(p.id, 'swing', { dir: ['down', 'left', 'right', 'up'][tick % 4], power: 0.7 }) }
      else if (ct.type === 'rhythm') { if (beat) send(p.id, 'beat', { lane: tick % (ct.lanes ?? 1) }) }
      else if (ct.type === 'touchpad') send(p.id, 'drag', { x: 0.5 + x * 0.35, y: 0.5 + y * 0.35, down: 1, angle: tick / 8 }, true)
      else if (beat) send(p.id, 'press', {})
      else if (tk(i, 4) % 13 === 6) send(p.id, 'release', {})
    })
  }, 50)
  const tk = (i: number, k: number) => tick + i * k

  // 暖機（預設 3 秒）：編譯著色器、首次上傳貼圖的停頓另外記成 startupWorstMs
  let last = performance.now(), startupWorstMs = 0
  origin = last
  takeCause()
  for (const end = last + warm; last < end; ) {
    await frame()
    const now = performance.now()
    startupWorstMs = Math.max(startupWorstMs, now - last)
    note(now, now - last, 'warm'); work = 0
    last = now
  }
  const intervals: number[] = [], works: number[] = [], calls: number[] = [], tris: number[] = []
  gl.calls = gl.triangles = work = 0
  for (const end = last + seconds * 1000; last < end; ) {
    await frame()
    const now = performance.now()
    note(now, now - last, rt.ended ? 'ended' : 'play')
    intervals.push(now - last); works.push(work); calls.push(gl.calls); tris.push(gl.triangles)
    gl.calls = gl.triangles = work = 0
    last = now
  }
  clearInterval(bots)
  if (!gl.renderer) {
    const c = document.createElement('canvas').getContext('webgl2')!
    gl.renderer = String(c.getParameter(c.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? c.RENDERER))
    c.getExtension('WEBGL_lose_context')?.loseContext()
  }
  const avg = (xs: number[]) => Math.round((xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length)) * 10) / 10
  return {
    id, players: n, settled, initMs, loadMs, prepWorstMs: Math.round(prepWorstMs), startupWorstMs: Math.round(startupWorstMs), intervals,
    causes, cpuMs: avg(works), drawCalls: Math.round(avg(calls)), drawCallsMax: Math.max(0, ...calls), triangles: Math.round(avg(tris)),
    textures: gl.textures, buffers: gl.buffers, characters: chars.size,
    /** 沒跑到量測結束就分出勝負的話，後段量到的是結算畫面 */
    ended: !!rt.ended, renderer: gl.renderer, tier: hostQuality.profile.tier, errors: [...new Set(errors)].slice(0, 5),
  }
}
W.finish = async () => {
  rt?.destroy()
  rt = null
  chars.clear()
  await frame(); await frame()
  return { textures: gl.textures, buffers: gl.buffers }
}
W.ready = true
