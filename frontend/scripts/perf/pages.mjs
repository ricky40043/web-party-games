// 大廳與手機加入頁的效能量測。先準備好要量的版本（前端 build + 後端執行檔），再指定網址：
//   node scripts/perf/pages.mjs --url http://127.0.0.1:8092 --runs 3 --out pages.json
//
// 大廳：主畫面用真的瀏覽器，玩家用 WebSocket 加入（不開手機瀏覽器，免得互相干擾）。
// 加入頁：390x844 手機、CPU 降速 4 倍；分別量「設定彈窗開著不動」與「一出現就按」。
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { loadavg } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const here = dirname(fileURLToPath(import.meta.url))
const require = createRequire(join(here, '../../package.json'))
const { chromium } = require('@playwright/test')
const { transformWithEsbuild } = await import(require.resolve('vite').replace(/index\.cjs$/, 'dist/node/index.js'))
const { code } = await transformWithEsbuild(readFileSync(join(here, '../../src/sdk/perf-stats.ts'), 'utf8'), 'perf-stats.ts')
const { frameStats } = await import('data:text/javascript,' + encodeURIComponent(code))
const { values: o } = parseArgs({ options: {
  url: { type: 'string' }, runs: { type: 'string', default: '3' }, seconds: { type: 'string', default: '10' },
  players: { type: 'string', default: '2,8' }, only: { type: 'string', default: 'lobby,join' }, out: { type: 'string', default: '' }, 'max-load': { type: 'string', default: '8' },
} })
const CAST = ['broadside-54', 'vroid-sunshine', 'broadside-100', 'broadside-1103', 'anya', 'conan', 'cc-sakura', 'drive-red']
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const calm = async () => { for (let i = 0; i < 36 && loadavg()[0] > Number(o['max-load']); i++) await wait(5000); return +loadavg()[0].toFixed(1) }
const launch = () => chromium.launch({ headless: true, channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu'] })
const MB = (n) => Math.round((n / 1048576) * 10) / 10

/** 記下每個請求真正傳輸的大小，依資料夾分類。 */
async function traffic(page) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.enable')
  const urls = new Map(), done = []
  let open = 0, last = Date.now()
  cdp.on('Network.requestWillBeSent', (e) => { if (/^http/.test(e.request.url)) { if (!urls.has(e.requestId)) open++; urls.set(e.requestId, new URL(e.request.url).pathname) } })
  const end = (e) => { if (urls.has(e.requestId)) { open--; last = Date.now(); if (e.encodedDataLength) done.push([urls.get(e.requestId), e.encodedDataLength]) } }
  cdp.on('Network.loadingFinished', end); cdp.on('Network.loadingFailed', end)
  return {
    cdp,
    quiet: async (ms, limit) => { for (const t = Date.now(); Date.now() - t < limit && (open > 0 || Date.now() - last < ms); ) await wait(50); return last },
    total: () => done.reduce((a, [, n]) => a + n, 0),
    groups: () => { const g = {}; for (const [u, n] of done) { const k = u.split('/').slice(1, 3).join('/').replace(/\.[^/]*$/, ''); const key = u.startsWith('/assets/') ? 'js/css' : k; g[key] = (g[key] ?? 0) + n } return Object.fromEntries(Object.entries(g).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => [k, MB(n)])) },
  }
}
// WebGL 呼叫數與長工作（超過 50 ms 會讓點擊卡住）
const probe = () => {
  const w = window; w.__p = { calls: 0, long: [] }
  for (const n of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) { const f = WebGL2RenderingContext.prototype[n]; WebGL2RenderingContext.prototype[n] = function (...a) { w.__p.calls++; return f.apply(this, a) } }
  new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__p.long.push([Math.round(e.startTime), Math.round(e.duration)]) }).observe({ type: 'longtask', buffered: true })
}
const gpuMb = async (browser) => {
  const { processInfo } = await (await browser.newBrowserCDPSession()).send('SystemInfo.getProcessInfo')
  try {
    const m = execFileSync('footprint', ['-p', String(processInfo.find((p) => p.type === 'GPU').id)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).match(/Footprint:\s*([\d.]+)\s*(KB|MB|GB)/)
    return Math.round(Number(m[1]) * { KB: 1 / 1024, MB: 1, GB: 1024 }[m[2]])
  } catch { return null }
}
async function openRoom(page) {
  await page.goto(o.url)
  await page.getByTestId('create-room').click({ timeout: 30000 })
  return (await page.getByTestId('room-id').textContent({ timeout: 30000 })).trim()
}
function seat(roomId, character) {
  return new Promise((ok, no) => {
    const ws = new (require('ws'))(o.url.replace('http', 'ws') + '/ws', { origin: o.url })
    ws.on('open', () => ws.send(JSON.stringify({ type: 'JOIN_ROOM', data: { roomId, playerName: '', character } })))
    ws.on('message', (m) => { const t = JSON.parse(m).type; if (t === 'JOIN_SUCCESS') ok(ws); else if (t === 'ERROR') no(new Error(String(m))) })
    ws.on('error', no)
    setTimeout(() => no(new Error('加入逾時')), 10000)
  })
}

async function lobby(n) {
  const load1 = await calm(), browser = await launch(), sockets = []
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
    await page.addInitScript(probe)
    const net = await traffic(page), roomId = await openRoom(page)
    const t0 = Date.now()
    const emptyReady = (await net.quiet(1500, 60000)) - t0, emptyMb = MB(net.total())
    for (let i = 0; i < n; i++) sockets.push(await seat(roomId, CAST[i]))
    await net.quiet(2000, 60000); await wait(5000)
    const sample = await page.evaluate((s) => new Promise((done) => {
      const gaps = [], t0 = performance.now(); let last = t0; window.__p.calls = 0; window.__p.long = []
      requestAnimationFrame(function tick() { const now = performance.now(); gaps.push(now - last); last = now; now - t0 < s * 1000 ? requestAnimationFrame(tick) : done({ gaps, calls: window.__p.calls, long: window.__p.long }) })
    }), Number(o.seconds))
    const seen = await page.getByTestId(/^lobby-pose-/).count()
    await page.screenshot({ path: `/tmp/wpg-prev/lobby-${n}.jpg`, type: 'jpeg', quality: 80 })
    return { page: 'lobby', players: n, seen, load1, emptyReadyMs: Math.max(0, emptyReady), emptyMb, totalMb: MB(net.total()), groups: net.groups(), ...frameStats(sample.gaps), callsPerSec: Math.round(sample.calls / Number(o.seconds)), longTaskMs: sample.long.reduce((a, [, d]) => a + d, 0), gpuMb: await gpuMb(browser) }
  } finally { sockets.forEach((s) => s.close()); await browser.close() }
}

async function joinPage(mode) {
  const load1 = await calm(), hostBrowser = await launch(), browser = await launch()
  try {
    const host = await hostBrowser.newPage(), roomId = await openRoom(host)
    await host.evaluate(() => { window.requestAnimationFrame = () => 0 }) // 房主畫面停掉重畫，不干擾手機
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, permissions: ['accelerometer', 'gyroscope'] })
    const page = await ctx.newPage()
    await page.addInitScript(probe)
    const net = await traffic(page)
    await net.cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    const t0 = Date.now(), since = () => Date.now() - t0
    await page.goto(`${o.url}/join/${roomId}`, { waitUntil: 'commit' })
    const skip = page.getByRole('button', { name: '先用觸控' })
    await skip.waitFor({ timeout: 60000 })
    const modalMs = since(), r = { page: 'join', mode, load1, modalMs }
    if (mode === 'idle') {
      await net.quiet(1500, 60000); await wait(3000)
      r.mbWhileModalOpen = MB(net.total()); r.groups = net.groups()
    } else {
      await skip.click({ timeout: 60000 }); await skip.waitFor({ state: 'detached', timeout: 60000 })
      r.dismissMs = since() - modalMs
      const at = since()
      await page.getByTestId('join-btn').click({ timeout: 60000 })
      await page.waitForURL(/\/play\//, { timeout: 60000 })
      r.joinMs = since() - at; r.totalMs = since(); r.mb = MB(net.total())
    }
    const long = await page.evaluate(() => window.__p.long)
    r.longTasks = long.length; r.longestMs = Math.max(0, ...long.map(([, d]) => d)); r.blockedMs = long.reduce((a, [, d]) => a + Math.max(0, d - 50), 0)
    return r
  } finally { await browser.close(); await hostBrowser.close() }
}

const rows = []
for (let k = 1; k <= Number(o.runs); k++) {
  const jobs = [...(o.only.includes('lobby') ? o.players.split(',').map((n) => () => lobby(+n)) : []), ...(o.only.includes('join') ? ['idle', 'press'].map((m) => () => joinPage(m)) : [])]
  for (const job of jobs) {
    let r; try { r = await job() } catch (e) { r = { error: String(e).slice(0, 300) } }
    rows.push({ run: k, ...r }); console.log(JSON.stringify(rows.at(-1))); if (o.out) writeFileSync(o.out, JSON.stringify(rows, null, 1))
  }
}
process.exit(0)
