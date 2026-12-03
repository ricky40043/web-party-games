import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { createParty, resumeBots, startWithPlaylist, stopBots, sleep, type Bot } from '../helpers'
import { capture, confirmHardware, fps, height, sample, webglSelector, width } from './frames'
import { encode, verifyCover, verifyVideo } from './encode'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '../../..')
const output = process.env.MEDIA_OUTPUT_DIR ? resolve(process.env.MEDIA_OUTPUT_DIR) : join(root, 'frontend/public/media')
const manifest = JSON.parse(readFileSync(join(root, 'frontend/src/gameMedia.json'), 'utf8')) as Record<string, { is3D: boolean }>
const sourceRevision = process.env.MEDIA_SOURCE_SHA || execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
const catalog = JSON.parse(readFileSync(join(root, 'backend/internal/catalog/games.json'), 'utf8')) as { games: { gameId: string; number: number; implementationStatus: string }[] }
const playable = new Set(catalog.games.filter(g => g.implementationStatus === 'done').map(g => g.gameId))
const maxNumber = Math.max(...catalog.games.map(g => g.number))
const requested = process.env.GAMES?.split(',').map(value => value.trim()).filter(Boolean)
const range = process.env.MEDIA_RANGE?.match(/^(\d{1,3})-(\d{1,3})$/)
const players = Number(process.env.PLAYERS ?? 4)
const coverOnly = process.env.COVER_ONLY === '1'
const mode = process.env.FORCE === '1' ? 'force' : process.env.MEDIA_MODE ?? 'resume'
const priority = ['099-snow-brawl', '105-castle-crash', '109-triple-challenge']
const stageCount: Record<number, number> = {
  47: 2, 64: 2, 69: 3, 93: 2, 94: 2, 95: 2, 96: 2, 97: 2, 98: 2, 99: 2, 100: 2, 105: 3, 109: 3, 110: 2, 112: 4,
}
const quietGames = new Set([8, 9, 10, 20, 23, 24, 25, 45, 46, 47, 48, 49, 50, 51, 52, 53, 56, 58, 109])

if (process.env.MEDIA_RANGE && (!range || +range[1] < 1 || +range[2] > maxNumber || +range[1] > +range[2])) {
  throw new Error(`MEDIA_RANGE 必須為 1～${maxNumber} 的有效範圍`)
}
if (![4, 8].includes(players)) throw new Error('PLAYERS 必須為 4 或 8')
if (!['force', 'resume', 'missing', 'failed'].includes(mode)) throw new Error('不支援的 MEDIA_MODE')
if (!/^[0-9a-f]{40}$/.test(sourceRevision)) throw new Error('錄製版本必須是完整 Git commit SHA')

function paths(id: string) {
  return {
    cover: join(output, 'covers', id + '.jpg'),
    mp4: join(output, 'previews', id + '.mp4'),
    webm: join(output, 'previews', id + '.webm'),
    proof: join(output, 'recordings', id + '.json'),
    coverProof: join(output, 'recordings', id + '.cover.json'),
    attempt: join(output, 'recordings', id + '.attempt.json'),
  }
}

function readRecord(path: string) {
  try { return JSON.parse(readFileSync(path, 'utf8')) } catch { return null }
}

function fileSize(path: string) {
  return existsSync(path) ? statSync(path).size : 0
}

function writeRecord(path: string, record: object) {
  const temp = path + '.tmp'
  writeFileSync(temp, JSON.stringify(record, null, 2) + '\n')
  renameSync(temp, path)
}

const ids = Object.keys(manifest).filter(id => manifest[id].is3D && playable.has(id))
const ordered = requested ? requested.map(value => {
  const match = ids.find(id => id === value || /^\d{1,3}$/.test(value) && +id.slice(0, 3) === +value)
  if (!match) throw new Error(`找不到 3D 遊戲 ${value}`)
  return match
}) : range ? ids : [...priority.filter(id => ids.includes(id)), ...ids.filter(id => !priority.includes(id))]

function sameGameVersion(id: string, revision: unknown) {
  if (revision === sourceRevision) return true
  if (typeof revision !== 'string' || !/^[0-9a-f]{40}$/.test(revision)) return false
  try {
    execFileSync('git', ['diff', '--quiet', revision, sourceRevision, '--',
      `frontend/src/games/${id}`, 'frontend/src/sdk', 'frontend/src/controllers', 'frontend/src/components/HostStage.vue',
      'frontend/src/stores/socket.ts', 'backend/internal/catalog/games.json', 'frontend/package-lock.json',
    ], { cwd: root, stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

const games = [...new Set(ordered)].filter(id => {
  const number = Number(id.slice(0, 3))
  if (range && (number < +range[1] || number > +range[2])) return false
  const files = paths(id)
  if (mode === 'force') return true
  if (mode === 'missing') return !fileSize(files.cover) || (!coverOnly && !fileSize(files.mp4) && !fileSize(files.webm))
  const cover = readRecord(files.coverProof)
  const proof = readRecord(files.proof)
  const hasCover = cover?.version === 2 && sameGameVersion(id, cover.sourceRevision) && fileSize(files.cover) === cover.bytes
  const qualified = hasCover && (coverOnly || (proof?.version === 2 && proof.complete &&
    sameGameVersion(id, proof.sourceRevision) && fileSize(files.mp4) === proof.mp4?.bytes &&
    fileSize(files.webm) === proof.webm?.bytes))
  if (mode === 'failed') return !qualified && readRecord(files.attempt)?.complete === false
  return !qualified
})

for (const folder of ['covers', 'previews', 'recordings']) mkdirSync(join(output, folder), { recursive: true })

for (const id of games) {
  test(`3D 玩法錄製 ${id}`, async ({ browser }) => {
    const number = Number(id.slice(0, 3))
    const count = stageCount[number] ?? 1
    const stages = Array.from({ length: count }, (_, index) => index + 1)
    const files = paths(id)
    const replaceCover = mode !== 'missing' || !fileSize(files.cover)
    const recordVideo = !coverOnly && (mode !== 'missing' || (!fileSize(files.mp4) && !fileSize(files.webm)))
    const temp = { cover: files.cover + '.tmp.jpg', mp4: files.mp4 + '.tmp.mp4', webm: files.webm + '.tmp.webm' }
    const clips: (ReturnType<typeof sample>['quality'] & { take: number; stage: number })[] = []
    const capturedStages: number[] = []
    const notes: string[] = []
    const frames: Buffer[] = []
    const coverCandidates: Buffer[] = []
    const capturedAt = new Date().toISOString()
    let renderer = ''
    let inputCount = 0
    const activePlayers = new Set<string>()
    let coverComplete = !replaceCover
    const answerSeconds = number === 47 ? 4 : undefined
    let failureReason = ''
    let gameplayError: unknown
    const playerCount = number === 76 ? 8 : players
    try {
      const party = await createParty(browser, playerCount, { width, height }, page => {
        page.on('websocket', socket => socket.on('framereceived', ({ payload }) => {
          if (typeof payload !== 'string' || !payload.includes('PLAYER_INPUT')) return
          const message = JSON.parse(payload)
          if (message.type === 'PLAYER_INPUT' && typeof message.data?.playerId === 'string') {
            inputCount++
            activePlayers.add(message.data.playerId)
          }
        }))
      })
      const { host } = party
      const botErrors: string[] = []
      host.on('pageerror', error => notes.push(error.message))
      await host.exposeFunction('reportMediaContextLoss', () => { notes.push('WebGL context loss') })
      let botTasks: Promise<void>[] = []
      try {
        await host.addStyleTag({ content: '[data-testid=host-topbar]{visibility:hidden!important}' })
        await host.evaluate(() => {
          document.documentElement.dataset.mediaCapture = ''
          // 共用頒獎 HUD 在房間切換到結算前就會畫出來，提早標記以排除。
          const fillText = CanvasRenderingContext2D.prototype.fillText
          CanvasRenderingContext2D.prototype.fillText = function (...args) {
            if (args[0] === '完整排名' && this.canvas.closest('[data-testid="game-layer"]')) {
              this.canvas.dataset.previewPodium = 'true'
            }
            fillText.apply(this, args)
          }
          document.addEventListener('webglcontextlost', () => {
            ;(window as unknown as { reportMediaContextLoss(): void }).reportMediaContextLoss()
          }, true)
        })
        await startWithPlaylist(party, [id])
        if (answerSeconds !== undefined) {
          const answerTime = host.getByTestId(`stroop-seconds-${answerSeconds}`)
          await answerTime.click()
          await expect(answerTime).toHaveAttribute('aria-pressed', 'true')
        }
        const bot = (await import(`../bots/${id}.ts`)).default as Bot
        const maxTakes = number === 63 && recordVideo ? 2 : 1
        for (let take = 1; take <= maxTakes; take++) {
          await host.evaluate(take => { document.documentElement.dataset.previewTake = String(take) }, take)
          await host.bringToFront()
          await host.getByTestId('begin-round').click()
          await expect(host.getByTestId('pause')).toBeAttached({ timeout: 15_000 })
          await expect(host.locator(webglSelector).first()).toBeVisible()
          renderer = await confirmHardware(host, webglSelector)
          botTasks = party.players.map((page, index) => bot(page, index, host)
            .catch(error => { if (!page.isClosed()) botErrors.push(`Bot ${index + 1}：${String(error)}`) }))
          await sleep(count === 1 && number !== 63 ? 850 : 200)
          if (!recordVideo) {
            if (count > 1) await expect(host.locator(`${webglSelector}[data-preview-stage="1"]`).first()).toBeVisible()
            await sleep(1700)
            await expect(host.locator('[data-preview-podium]')).toHaveCount(0)
            coverCandidates.push(await host.getByTestId('game-layer').screenshot({ type: 'jpeg', quality: 90 }))
            break
          } else {
            for (const stage of stages) {
              const duration = number === 109 ? [6800, 8200, 8000][stage - 1]
                : count === 1 ? Math.min(12_400, 15_300 - frames.length * 1000 / fps) : Math.floor(15_300 / count)
              const source = await capture(host, duration, count > 1 ? stage : undefined)
              const clip = sample(source, quietGames.has(number))
              clips.push({ ...clip.quality, take, stage })
              if (clip.quality.captureSeconds >= 1 && !capturedStages.includes(stage)) capturedStages.push(stage)
              frames.push(...clip.frames)
              for (const fraction of [0.55, 0.74, 0.34]) {
                const candidate = source[Math.floor(source.length * fraction)]
                if (candidate) coverCandidates.push(candidate.data)
              }
              console.log(`[${id}] 第 ${take} 局／階段 ${stage} ${JSON.stringify(clip.quality)}`)
            }
          }
          if (take >= maxTakes || frames.length >= fps * 10) break
          // 063 很快淘汰時，補錄同組玩家的一次正式重賽，保留兩局的不同走位。
          await host.getByTestId('next-round').click({ timeout: 22_000 })
          stopBots(party.players)
          await Promise.allSettled(botTasks)
          resumeBots(party.players)
          await host.getByTestId('rematch').click()
        }
      } catch (error) {
        gameplayError = error
      } finally {
        stopBots(party.players)
        await Promise.allSettled(party.contexts.map(context => context.close()))
        await Promise.allSettled(botTasks)
        notes.push(...botErrors)
      }

      if (renderer && replaceCover && !notes.includes('WebGL context loss')) {
        for (const candidate of coverCandidates) {
          writeFileSync(temp.cover, candidate)
          try {
            verifyCover(temp.cover)
          } catch (error) {
            console.warn(`[${id}] 封面候選：${String(error)}`)
            continue
          }
          renameSync(temp.cover, files.cover)
          writeRecord(files.coverProof, { version: 2, gameId: id, renderer, sourceRevision, capturedAt, width, height, bytes: fileSize(files.cover) })
          coverComplete = true
          break
        }
      }

      if (gameplayError) throw gameplayError
      if (notes.length) throw new Error(notes.join(' ／ '))
      if (!coverComplete) throw new Error('未能擷取有效的實拍封面')
      if (!recordVideo) return
      if (activePlayers.size < 2) throw new Error('主畫面未收到至少兩名 Bot 的實際控制輸入')
      if (capturedStages.length !== count || frames.length < fps * 10) throw new Error('必要階段不足或總玩法片段少於 10 秒')
      if (clips.some(clip => clip.effectiveFps < 27 || clip.duplicateRatio > 0.10 ||
        clip.dynamicFreezeMs > 150 || clip.longestSourceGapMs > 150)) {
        throw new Error('來源畫格未通過 27 FPS、重複率 10% 或 150 毫秒停格門檻')
      }

      await encode(frames, temp.mp4, ['-c:v', 'libx264', '-preset', 'veryfast', '-movflags', '+faststart'], 23)
      if (fileSize(temp.mp4) > 2_000_000) {
        await encode(frames, temp.mp4, ['-c:v', 'libx264', '-preset', 'veryfast', '-movflags', '+faststart'], 26)
      }
      await encode(frames, temp.webm, ['-c:v', 'libvpx-vp9', '-b:v', '0', '-deadline', 'realtime', '-cpu-used', '6', '-row-mt', '1'], 33)
      const mp4 = verifyVideo(temp.mp4, 'h264', frames.length)
      const webm = verifyVideo(temp.webm, 'vp9', frames.length)
      renameSync(temp.mp4, files.mp4)
      renameSync(temp.webm, files.webm)
      writeRecord(files.proof, {
        version: 2, gameId: id, complete: true, renderer, sourceRevision, capturedAt, playerCount,
        captureMethod: 'cdp-screencast', answerSeconds, requiredStages: stages, capturedStages, inputCount, activePlayers: activePlayers.size, clips, mp4, webm,
        notes, failureReason: null,
      })
      rmSync(files.attempt, { force: true })
      console.log(`[通過] ${id} ${mp4.seconds.toFixed(2)} 秒，${mp4.bytes} bytes`)
    } catch (error) {
      failureReason = error instanceof Error ? error.message : String(error)
      throw error
    } finally {
      if (failureReason) writeRecord(files.attempt, {
        version: 2, gameId: id, complete: false, coverComplete, renderer, sourceRevision, capturedAt,
        playerCount, captureMethod: 'cdp-screencast', answerSeconds, requiredStages: stages, capturedStages, inputCount, activePlayers: activePlayers.size, clips, notes, failureReason,
      })
      for (const path of Object.values(temp)) rmSync(path, { force: true })
    }
  })
}

if (!games.length) test('選取的遊戲都已完成或無符合條件的遊戲', () => {})
