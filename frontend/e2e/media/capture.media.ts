import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { createParty, resumeBots, startWithPlaylist, stopBots, sleep, type Bot } from '../helpers'

/**
 * 從實際遊戲畫面擷取封面（jpg）與玩法動畫（webm），見 playwright.media.config.ts。
 * 只擷取已經改成 3D 的遊戲：還沒改的畫面之後會換掉，先不拍。
 */
const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '../../..')
const mediaJson = JSON.parse(readFileSync(join(root, 'frontend/src/gameMedia.json'), 'utf8')) as Record<
  string,
  { is3D: boolean; cover: boolean; preview: boolean }
>
const covers = join(root, 'frontend/public/media/covers')
const previews = join(root, 'frontend/public/media/previews')
mkdirSync(covers, { recursive: true })
mkdirSync(previews, { recursive: true })

const games = process.env.GAMES
  ? process.env.GAMES.split(',')
  : Object.entries(mediaJson)
      .filter(([id, m]) => m.is3D && (process.env.FORCE || !m.cover || !m.preview) && existsSync(join(here, '../bots', `${id}.ts`)))
      .map(([id]) => id)

const PLAYERS = Number(process.env.PLAYERS ?? 8)
const WARMUP_MS = 1000 // 倒數結束後稍等一下再錄（生存類太晚錄會只剩頒獎台）
const CLIP_MS = 6000
const FPS = 20
/**
 * 機器人亂玩很快就全部出局的生存類：從倒數就開始錄（開場運鏡＋剛開打），
 * 不然錄到的只剩頒獎台。倒數數字在錄影時隱藏。
 */
const EARLY = new Set((process.env.EARLY ?? '063-falling-floor,075-boulder-escape,081-light-wave').split(','))

/** Playwright 內建的 ffmpeg（只有 mjpeg 解碼、vp9 編碼，剛好夠用） */
function findFfmpeg() {
  if (process.env.FFMPEG) return process.env.FFMPEG
  const base = join(homedir(), 'Library/Caches/ms-playwright')
  const alt = join(homedir(), '.cache/ms-playwright')
  for (const dir of [base, alt]) {
    if (!existsSync(dir)) continue
    for (const d of readdirSync(dir).filter((x) => x.startsWith('ffmpeg')).sort().reverse()) {
      for (const f of ['ffmpeg-mac', 'ffmpeg-linux', 'ffmpeg']) if (existsSync(join(dir, d, f))) return join(dir, d, f)
    }
  }
  return 'ffmpeg'
}
const ffmpeg = findFfmpeg()

async function encode(frames: Buffer[], out: string) {
  await new Promise<void>((resolve, reject) => {
    const p = spawn(ffmpeg, [
      '-y', '-loglevel', 'error',
      '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', 'pipe:0',
      '-vf', 'scale=640:360', '-pix_fmt', 'yuv420p', '-an',
      '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '42', '-deadline', 'good', '-cpu-used', '4',
      out,
    ])
    let err = ''
    p.stderr.on('data', (d) => (err += d))
    p.on('error', reject)
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg ${code}: ${err}`))))
    for (const f of frames) p.stdin.write(f)
    p.stdin.end()
  })
}

test(`擷取 ${games.length} 款封面與動畫：${games.join(', ')}`, async ({ browser }) => {
  test.skip(!games.length, '沒有需要擷取的遊戲')
  const party = await createParty(browser, PLAYERS)
  const { host, players } = party
  // 診斷：一場連錄很多款時，主畫面有沒有重新載入、當掉、或 WebGL context 用完
  host.on('crash', () => console.log('[host crash]'))
  host.on('framenavigated', (f) => f === host.mainFrame() && console.log('[host navigated]', f.url()))
  host.on('console', (m) => /webgl|context/i.test(m.text()) && console.log(`[host ${m.type()}]`, m.text().slice(0, 200)))
  await host.addStyleTag({ content: 'html.capturing [data-testid=host-topbar],html.capturing [data-testid=countdown]{visibility:hidden!important}' })
  await startWithPlaylist(party, games)
  const cdp = await host.context().newCDPSession(host)
  const tmp = join(tmpdir(), `party-media-${Date.now()}`)
  mkdirSync(tmp, { recursive: true })

  for (const [gi, gameId] of games.entries()) {
    const bot = (await import(`../bots/${gameId}.ts`)).default as Bot
    await expect(host.getByTestId('instructions')).toBeVisible({ timeout: 30_000 })
    resumeBots(players)
    await host.getByTestId('begin-round').click()
    await expect(host.getByTestId('countdown')).toBeVisible()
    const bots = Promise.all(players.map((p, i) => bot(p, i, host).catch(() => {})))
    if (!EARLY.has(gameId)) {
      await expect(host.getByTestId('countdown')).toBeHidden({ timeout: 15_000 })
      await sleep(WARMUP_MS)
    }

    // 錄 CLIP_MS 毫秒的畫面
    const shots: { t: number; data: Buffer }[] = []
    const onFrame = (f: { data: string; metadata: { timestamp?: number }; sessionId: number }) => {
      shots.push({ t: (f.metadata.timestamp ?? Date.now() / 1000) * 1000, data: Buffer.from(f.data, 'base64') })
      cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
    }
    await host.evaluate(() => document.documentElement.classList.add('capturing'))
    await sleep(100)
    cdp.on('Page.screencastFrame', onFrame)
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 80, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 })
    await sleep(CLIP_MS)
    await cdp.send('Page.stopScreencast')
    cdp.off('Page.screencastFrame', onFrame)
    await host.evaluate(() => document.documentElement.classList.remove('capturing'))

    if (shots.length >= 3) {
      // 換成固定 FPS：每一格取當下最新的畫面
      const t0 = shots[0].t
      const frames: Buffer[] = []
      for (let k = 0, j = 0; k < (CLIP_MS / 1000) * FPS; k++) {
        const t = t0 + (k * 1000) / FPS
        while (j + 1 < shots.length && shots[j + 1].t <= t) j++
        frames.push(shots[j].data)
      }
      await encode(frames, join(previews, `${gameId}.webm`))
      const raw = join(tmp, `${gameId}.jpg`)
      writeFileSync(raw, shots[Math.floor(shots.length * 0.35)].data)
      execFileSync('sips', ['-Z', '640', '-s', 'format', 'jpeg', '-s', 'formatOptions', '78', raw, '--out', join(covers, `${gameId}.jpg`)], { stdio: 'ignore' })
      console.log(`[${gameId}] ${shots.length} 格畫面 → 封面＋${CLIP_MS / 1000} 秒動畫`)
    } else {
      console.log(`[${gameId}] 只錄到 ${shots.length} 格，略過`)
    }

    // 不用等這款玩完：用主持人的「下一款」直接跳過
    stopBots(players)
    if (await host.getByTestId('end-game').isVisible()) {
      await host.getByTestId('end-game').click()
      await host.locator('button', { hasText: gi === games.length - 1 ? '結束，看總排名' : '結束，下一款' }).click()
    } else {
      // 比較短的遊戲在錄影時就已經玩完了：等結算畫面再按下一款
      await host.getByTestId('next-round').click({ timeout: 60_000 })
    }
    await Promise.race([bots, sleep(5000)])
  }
  await expect(host.getByTestId('final')).toBeVisible({ timeout: 30_000 })
  for (const c of party.contexts) await c.close()
  execFileSync('node', [join(root, 'scripts/gen-game-media.mjs')], { stdio: 'inherit' })
})
