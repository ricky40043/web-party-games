import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { allReady, createParty, resumeBots, startWithPlaylist, stopBots, sleep, type Bot } from '../helpers'
import { capture, confirmHardware, fps, height, sample, webglSelector, width } from './frames'
import { encode, verifyCover, verifyVideo } from './encode'
import { checksum, clipPasses, fileSize, mediaOutput, planRecordings, readRecord, root } from '../../../scripts/media-inventory.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const output = mediaOutput()
const sourceRevision = process.env.MEDIA_SOURCE_SHA || execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
const quality = process.env.MEDIA_QUALITY ?? 'medium'
if (!['low', 'medium'].includes(quality)) throw new Error('MEDIA_QUALITY 必須為 low 或 medium')
const players = Number(process.env.PLAYERS ?? 4)
// 固定 2 男 2 女（8 人時 4 男 4 女）VRoid 3D 新角色陣容，髮色與服裝色系鮮明不撞色
const MEDIA_CAST = [
  'drive-red',       // 男 1：紅髮劍士
  'vroid-victoria',  // 女 1：Victoria Rubin
  'drive-teal',      // 男 2：藍綠髮少年
  'vroid-vivi',      // 女 2：Vivi
  'drive-blond',     // 男 3：金髮少年
  'vroid-shino',     // 女 3：千駄ヶ谷篠
  'vroid-sunshine',  // 男 4：Sunshine
  'vroid-vita',      // 女 4：Vita
] as const
const coverOnly = process.env.COVER_ONLY === '1'
const mode = process.env.FORCE === '1' ? 'force' : process.env.MEDIA_MODE ?? 'resume'
const stageCount: Record<number, number> = {
  47: 2, 64: 2, 69: 3, 93: 2, 94: 2, 95: 2, 96: 2, 97: 2, 98: 2, 99: 2, 100: 2, 105: 3, 109: 3, 110: 2, 112: 4,
}
const singleStageMaxMs: Partial<Record<number, number>> = { 179: 18_000 } // 套娃換位到第 15 秒才開放作答。
const shortRoundGames = new Set([63, 178, 229])
const quietGames = new Set([8, 9, 10, 20, 23, 24, 25, 45, 46, 47, 48, 49, 50, 51, 52, 53, 56, 58, 109])

if (![4, 8].includes(players)) throw new Error('PLAYERS 必須為 4 或 8')
if (!/^[0-9a-f]{40}$/.test(sourceRevision)) throw new Error('錄製版本必須是完整 Git commit SHA')

function writeRecord(path: string, record: object) {
  const temp = path + '.tmp'
  writeFileSync(temp, JSON.stringify(record, null, 2) + '\n')
  renameSync(temp, path)
}

const { jobs } = planRecordings({
  output, requested: process.env.GAMES, range: process.env.MEDIA_RANGE, coversOnly: coverOnly, mode,
  videosOnly: process.env.VIDEO_ONLY === '1', videoRevision: process.env.WPG_MEDIA_VIDEO_REVISION,
})

for (const folder of ['covers', 'previews', 'recordings']) mkdirSync(join(output, folder), { recursive: true })

for (const { game, files, replaceCover, recordVideo } of jobs) {
  const { gameId: id, name, number } = game
  test(`${id} ${name}`, async ({ browser }) => {
    const count = stageCount[number] ?? 1
    const stages = Array.from({ length: count }, (_, index) => index + 1)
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
    const cast = MEDIA_CAST.slice(0, process.env.PLAYERS ? players : number === 76 ? 8 : players)
    let roomPlayers: { id: string; character: string; connected: boolean }[] = []
    let coverComplete = !replaceCover
    const answerSeconds = number === 47 ? 4 : undefined
    let failureReason = ''
    let gameplayError: unknown
    const playerCount = cast.length
    try {
      if (!existsSync(join(here, '../bots', id + '.ts'))) throw new Error(`缺少手機 Bot（${id}.ts）`)
      const party = await createParty(browser, playerCount, { width, height }, async page => {
        await page.addInitScript(quality => localStorage.setItem('wpg_quality_host', quality), quality)
        page.on('websocket', socket => socket.on('framereceived', ({ payload }) => {
          if (typeof payload !== 'string') return
          if (!payload.includes('PLAYER_INPUT') && !payload.includes('ROOM_UPDATED')) return
          const message = JSON.parse(payload)
          if (message.type === 'ROOM_UPDATED' && Array.isArray(message.data?.snapshot?.players)) {
            roomPlayers = message.data.snapshot.players
          }
          if (message.type === 'PLAYER_INPUT' && typeof message.data?.playerId === 'string') {
            inputCount++
            activePlayers.add(message.data.playerId)
          }
        }))
      }, cast)
      const { host } = party
      const botErrors: string[] = []
      host.on('pageerror', error => notes.push(error.message))
      await host.exposeFunction('reportMediaContextLoss', () => { notes.push('WebGL context loss') })
      let botTasks: Promise<void>[] = []
      try {
        await expect.poll(() => roomPlayers.filter(player => player.connected).map(player => player.character),
          { message: '主持人收到的選角順序必須符合錄影名單' }).toEqual(cast)
        const playerIds = new Set(roomPlayers.map(player => player.id).filter(Boolean))
        expect(playerIds.size, '每位錄影 Bot 必須有獨立玩家身分').toBe(playerCount)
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
          if ((await answerTime.count()) > 0) {
            await answerTime.click()
            await expect(answerTime).toHaveAttribute('aria-pressed', 'true')
          }
        }
        const bot = (await import(`../bots/${id}.ts`)).default as Bot
        const maxTakes = count === 1 && recordVideo ? 5 : 1
        for (let take = 1; take <= maxTakes; take++) {
          await host.evaluate(take => { document.documentElement.dataset.previewTake = String(take) }, take)
          await host.bringToFront()
          await host.getByTestId('begin-round').click()
          // The pause button now lives inside a closed settings menu; wait for the
          // actual game canvas instead of a control that is not mounted by default.
          await expect(host.locator(webglSelector).first()).toBeVisible({ timeout: 30_000 })
          await expect(host.getByTestId('countdown')).toBeHidden({ timeout: 15_000 })
          renderer = await confirmHardware(host, webglSelector)
          botTasks = party.players.map((page, index) => bot(page, index, host)
            .catch(error => { if (!page.isClosed()) botErrors.push(`Bot ${index + 1}：${String(error)}`) }))
          await sleep(count === 1 && !shortRoundGames.has(number) ? 850 : 200)
          if (!recordVideo) {
            if (count > 1) await expect(host.locator(`${webglSelector}[data-preview-stage="1"]`).first()).toBeVisible()
            await sleep(1700)
            await expect(host.locator('[data-preview-podium]')).toHaveCount(0)
            coverCandidates.push(await host.getByTestId('game-layer').screenshot({ type: 'jpeg', quality: 90 }))
            break
          } else {
            for (const stage of stages) {
              const limit = singleStageMaxMs[number] ?? 15_300
              const duration = number === 109 ? [6800, 8200, 8000][stage - 1]
                : count === 1 ? Math.min(singleStageMaxMs[number] ?? 12_400, limit - frames.length * 1000 / fps) : Math.floor(15_300 / count)
              const source = await capture(host, duration, count > 1 ? stage : undefined)
              const clip = sample(source, quietGames.has(number))
              clips.push({ ...clip.quality, take, stage })
              if (clip.quality.captureSeconds >= 1 && !capturedStages.includes(stage)) capturedStages.push(stage)
              frames.push(...clip.frames)
              if (replaceCover) {
                for (const fraction of [0.55, 0.74, 0.34]) {
                  const candidate = source[Math.floor(source.length * fraction)]
                  if (candidate) coverCandidates.push(candidate.data)
                }
              }
              console.log(`[${id}] 第 ${take} 局／階段 ${stage} ${JSON.stringify(clip.quality)}`)
            }
          }
          if (take >= maxTakes || frames.length >= fps * 10) break
          // 短局結算後，用同一組玩家正常重賽，補足動態玩法長度。
          await host.getByTestId('next-round').click({ timeout: 22_000 })
          stopBots(party.players)
          await Promise.allSettled(botTasks)
          resumeBots(party.players)
          await host.getByTestId('to-lobby').click()
          await allReady(party)
          await host.getByTestId('start-match').click()
          await expect(host.getByTestId('instructions')).toBeVisible()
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
          writeRecord(files.coverProof, { version: 2, gameId: id, renderer, sourceRevision, capturedAt, width, height, bytes: fileSize(files.cover), sha256: checksum(files.cover) })
          coverComplete = true
          break
        }
      }

      if (gameplayError) throw gameplayError
      if (notes.length) throw new Error(notes.join(' ／ '))
      if (!coverComplete) throw new Error('未能擷取有效的實拍封面')
      if (!recordVideo) {
        if (readRecord(files.attempt)?.operation === 'cover') rmSync(files.attempt, { force: true })
        console.log(`[通過] ${id} 封面`)
        return
      }
      if (activePlayers.size < 2) throw new Error('主畫面未收到至少兩名 Bot 的實際控制輸入')
      if (capturedStages.length !== count || frames.length < fps * 10) throw new Error('必要階段不足或總玩法片段少於 10 秒')
      if (clips.some(clip => !clipPasses(clip))) {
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
        version: 2, gameId: id, complete: true, renderer, sourceRevision, capturedAt, quality, playerCount, cast,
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
        version: 2, gameId: id, complete: false, operation: recordVideo ? 'video' : 'cover', coverComplete, renderer, sourceRevision, capturedAt, quality,
        playerCount, cast, captureMethod: 'cdp-screencast', answerSeconds, requiredStages: stages, capturedStages, inputCount, activePlayers: activePlayers.size, clips, notes, failureReason,
      })
      for (const path of Object.values(temp)) rmSync(path, { force: true })
    }
  })
}

if (!jobs.length) test('選取的遊戲都已完成或無符合條件的遊戲', () => {})
