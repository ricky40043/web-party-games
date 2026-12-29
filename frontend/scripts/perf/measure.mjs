// 大螢幕效能量測：載入時間、每秒畫面數與最慢 1%、draw call、記憶體。
//
//   node scripts/perf/measure.mjs --build-only            只打包，不開瀏覽器
//   node scripts/perf/measure.mjs --scan --out scan.json  每款 2 秒，依負擔排序，用來挑最重的幾款
//   node scripts/perf/measure.mjs --ids 101,104 --players 4,8 --seconds 20 --runs 2 --out base.json
//   加 --root <另一份 frontend> 可用同一套腳本量舊版，做前後對照。
//
// 執行時電腦上不要跑別的東西；每款都開全新瀏覽器，載入時間才是冷快取。
import { execFileSync } from 'node:child_process'
import { createReadStream, existsSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { loadavg, tmpdir } from 'node:os'
import { dirname, extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const here = dirname(fileURLToPath(import.meta.url))
const { values: o } = parseArgs({
  options: {
    root: { type: 'string', default: resolve(here, '../..') },
    ids: { type: 'string', default: '' },
    players: { type: 'string', default: '4,8' },
    seconds: { type: 'string', default: '20' },
    runs: { type: 'string', default: '1' },
    quality: { type: 'string', default: 'high' },
    cast: { type: 'string', default: 'broadside-54,vroid-sunshine,broadside-100,broadside-1103,anya,conan,cc-sakura,drive-red' },
    out: { type: 'string', default: '' },
    scan: { type: 'boolean', default: false },
    /** countdown：照正式流程，3 秒倒數一到就開始，不等素材到齊 */
    start: { type: 'string', default: 'settled' },
    'max-load': { type: 'string', default: '8' },
    'build-only': { type: 'boolean', default: false },
  },
})
const root = resolve(o.root)
const require = createRequire(join(here, '../../package.json'))
const work = mkdtempSync(join(tmpdir(), 'wpg-perf-'))
process.on('exit', () => rmSync(work, { recursive: true, force: true }))
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1))

const { build } = await import(require.resolve('vite').replace(/index\.cjs$/, 'dist/node/index.js'))
await build({
  root,
  configFile: join(root, 'vite.config.ts'),
  logLevel: 'error',
  build: {
    outDir: work, emptyOutDir: true, copyPublicDir: false, chunkSizeWarningLimit: 1e5,
    rollupOptions: { input: { perf: join(here, 'harness.ts') }, output: { entryFileNames: 'perf.js' } },
  },
})
const css = readdirSync(join(work, 'assets')).filter((f) => /^perf.*\.css$/.test(f))
writeFileSync(join(work, 'index.html'), `<!doctype html><meta charset="utf-8">${css.map((f) => `<link rel="stylesheet" href="/assets/${f}">`).join('')}
<style>html,body{margin:0;background:#000}#stage{position:relative;width:1920px;height:1080px;overflow:hidden}</style><div id="stage"></div><script type="module" src="/perf.js"></script>`)

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' }
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/$/, '/index.html')
  const file = [join(work, path), join(root, 'public', path)].find((f) => existsSync(f) && statSync(f).isFile())
  if (!file || path.includes('..')) return void res.writeHead(404).end()
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'content-length': statSync(file).size })
  createReadStream(file).pipe(res)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const url = `http://127.0.0.1:${server.address().port}/`

if (o['build-only']) {
  const page = await fetch(url), js = await fetch(url + 'perf.js')
  console.log(`build ok；index ${page.status}、perf.js ${js.status}，樣式 ${css.length} 份`)
  process.exit(page.ok && js.ok ? 0 : 1)
}

const { chromium } = require('@playwright/test')
// 含顯示卡配置的貼圖與緩衝（macOS 的 footprint）；RSS 不含這些，會低估很多
const footprint = (pids) => pids.reduce((sum, pid) => {
  try {
    const m = execFileSync('footprint', ['-p', String(pid)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).match(/Footprint:\s*([\d.]+)\s*(KB|MB|GB)/)
    return m ? sum + Number(m[1]) * { KB: 1 / 1024, MB: 1, GB: 1024 }[m[2]] : NaN
  } catch { return NaN }
}, 0)
// 同時在搶 CPU 的其他程式（不含自己開的瀏覽器），用來判斷這筆數字能不能信
const others = (mine) => execFileSync('ps', ['-Ao', 'pid=,%cpu=,comm='], { encoding: 'utf8' }).trim().split('\n')
  .map((l) => l.trim().match(/^(\d+)\s+([\d.]+)\s+(.*)$/)).filter((m) => m && Number(m[2]) > 25 && !mine.includes(Number(m[1])))
  .map((m) => `${m[3].split('/').pop()} ${Math.round(m[2])}%`)
// 別的工作在搶 CPU 時先等；等 3 分鐘還是太高就照量，load1 會留在紀錄裡
async function calm() {
  for (let i = 0; i < 36 && loadavg()[0] > Number(o['max-load']); i++) await new Promise((r) => setTimeout(r, 5000))
  return +loadavg()[0].toFixed(1)
}
async function measure(id, players, seconds) {
  const loadBefore = await calm()
  const browser = await chromium.launch({ headless: true, channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--autoplay-policy=no-user-gesture-required'] })
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
    const missing = []
    page.on('response', (r) => r.status() >= 400 && missing.push(new URL(r.url()).pathname))
    await page.goto(`${url}?quality=${o.quality}`)
    await page.waitForFunction(() => window.ready, null, { timeout: 60000 })
    const full = id && (await page.evaluate((k) => window.games.find((g) => g.startsWith(k)), id))
    if (!full) return await page.evaluate(() => window.games)
    const cdp = await page.context().newCDPSession(page)
    const heap = async () => {
      await cdp.send('HeapProfiler.collectGarbage')
      return Math.round((await cdp.send('Runtime.getHeapUsage')).usedSize / 1048576)
    }
    const heapBeforeMb = await heap()
    const run = await Promise.race([
      page.evaluate(([a, b, c, d, e, f]) => window.measure(a, b, c, d, e, f), [full, players, seconds, o.cast.split(','), o.start === 'countdown' ? 0 : o.scan ? 800 : 3000, o.start === 'countdown']),
      new Promise((_, no) => setTimeout(() => no(new Error('逾時')), 90000 + seconds * 1000)),
    ])
    if (/swiftshader|llvmpipe|software/i.test(run.renderer)) throw new Error(`沒有用到顯示卡（${run.renderer}），數字不能用`)
    const heapMb = await heap()
    const { processInfo } = await (await browser.newBrowserCDPSession()).send('SystemInfo.getProcessInfo')
    const of = (type) => Math.round(footprint(processInfo.filter((p) => p.type === type).map((p) => p.id)))
    const memory = { heapBeforeMb, heapMb, rendererMb: of('renderer'), gpuMb: of('GPU') }
    const left = await page.evaluate(() => window.finish())
    const { intervals, ...rest } = run
    return { ...rest, ...stats(intervals), ...memory, heapAfterMb: await heap(), texturesAfter: left.textures, buffersAfter: left.buffers, missing: [...new Set(missing)], loadBefore, load1: +loadavg()[0].toFixed(1), others: others([process.pid, ...processInfo.map((p) => p.id)]),
      stalls: stalls(intervals) }
  } finally {
    await browser.close()
  }
}
// 與 src/sdk/perf-stats.ts 同一份算法（該檔有單元測試），直接載入，不另外抄一份
const { transformWithEsbuild } = await import(require.resolve('vite').replace(/index\.cjs$/, 'dist/node/index.js'))
const source = await (await import('node:fs/promises')).readFile(join(here, '../../src/sdk/perf-stats.ts'), 'utf8')
const { code } = await transformWithEsbuild(source, 'perf-stats.ts')
const { frameStats: stats } = await import('data:text/javascript,' + encodeURIComponent(code))

// 超過 50 ms 的停頓發生在量測開始後第幾秒
function stalls(intervals) {
  let t = 0
  return intervals.flatMap((ms) => ((t += ms), ms > 50 ? [`${(t / 1000).toFixed(1)}s:${Math.round(ms)}ms`] : [])).slice(0, 12)
}
const rows = []
const save = () => o.out && writeFileSync(o.out, JSON.stringify(rows, null, 1))
const line = (r) => console.log(r.error ? `${r.id} ${r.players}人 失敗：${r.error}`
  : `${r.id} ${r.players}人 載入${(r.loadMs / 1000).toFixed(1)}s fps${r.fps} 最慢1%${r.low1} 最卡${r.worstMs}ms cpu${r.cpuMs}ms draw${r.drawCalls} 三角形${Math.round(r.triangles / 1000)}k JS${r.heapMb}MB GPU程序${r.gpuMb}MB${r.ended ? '（量測中已結束）' : ''}${r.settled ? '' : '（資產未就緒）'}${r.errors.length ? ' 錯誤：' + r.errors[0] : ''}`)
const ids = o.ids ? o.ids.split(',') : o.scan ? (await measure('', 4, 1)).map((g) => g.slice(0, 3)) : []
if (!ids.length) { console.error('請給 --ids 或 --scan'); process.exit(1) }
const counts = o.scan ? [8] : o.players.split(',').map(Number)
for (let k = 0; k < Number(o.runs); k++)
  for (const id of ids)
    for (const n of counts) {
      let r
      try { r = await measure(id, n, o.scan ? 2 : Number(o.seconds)) } catch (e) { r = { id, players: n, error: String(e).slice(0, 200) } }
      rows.push({ run: k + 1, ...r }); line(r); save()
    }
if (o.scan) {
  console.log('\n最重的 20 款（主執行緒時間、draw call、三角形各自排名相加）')
  const ok = rows.filter((r) => !r.error)
  const rank = (key) => new Map([...ok].sort((a, b) => b[key] - a[key]).map((r, i) => [r.id, i]))
  const ranks = ['cpuMs', 'drawCalls', 'triangles'].map(rank)
  const sum = (r) => ranks.reduce((a, m) => a + m.get(r.id), 0)
  ok.sort((a, b) => sum(a) - sum(b)).slice(0, 20).forEach(line)
}
process.exit(0)
