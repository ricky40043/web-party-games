#!/usr/bin/env node
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { defaultOutput, frontend, inspectMedia, manifestPath, mediaOutput, planRecordings, root, videoMatchesRevision } from './media-inventory.mjs'

const usage = `用法 ./record-media.sh [選項]
  --covers-only       只補缺少或未驗收的封面
  --videos-only       只錄影片，保留既有封面
  --refresh           搭配 --videos-only，更新非目前 Git 版本的影片
  --retry             重試有失敗紀錄且尚未通過的項目
  --game 113,114      指定遊戲 ID 或編號，可多次指定
  --range 113-125     指定編號範圍
  --report            顯示素材進度
  --commit            將本輪已驗收的新素材提交到本機新分支
  --help              顯示用法`

function commandAvailable(command) {
  try {
    execFileSync('/bin/bash', ['-c', 'command -v -- "$1"', 'record-media', command], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

function kill(child, signal = 'SIGTERM', group = false) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return
  try {
    if (group) process.kill(-child.pid, signal)
    else child.kill(signal)
  } catch (error) {
    if (error.code !== 'ESRCH') throw error
  }
}

function closed(child) {
  return new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('close', code => resolve(code ?? 1))
  })
}

function acquireLock(base) {
  const lock = join(base, 'lock')
  try {
    mkdirSync(lock)
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error(`有另一個錄製程序正在使用此工作目錄（${lock}）`)
    throw error
  }
  return () => rmSync(lock, { recursive: true, force: true })
}

function assertCommitScope(output) {
  if (output !== defaultOutput) throw new Error('--commit 需要使用專案的正式素材目錄')
  if (execFileSync('git', ['status', '--porcelain', '--', 'frontend/public/media', 'frontend/src/gameMedia.json'], { cwd: root, encoding: 'utf8' }).trim() ||
      execFileSync('git', ['diff', '--cached', '--name-only'], { cwd: root, encoding: 'utf8' }).trim()) {
    throw new Error('--commit 需要乾淨的素材目錄與 Git 暫存區，才能只提交本輪素材')
  }
}

async function main() {
  const { values } = parseArgs({ options: {
    'covers-only': { type: 'boolean' }, 'videos-only': { type: 'boolean' }, refresh: { type: 'boolean' },
    retry: { type: 'boolean' }, report: { type: 'boolean' },
    game: { type: 'string', multiple: true }, range: { type: 'string' }, commit: { type: 'boolean' }, help: { type: 'boolean' },
  } })
  if (values.help) {
    console.log(usage)
    return 0
  }
  if (values.report && (values.commit || values.retry)) throw new Error('--report 無法搭配 --commit 或 --retry')
  const output = mediaOutput()
  const requested = values.game?.join(',')
  const { range } = values
  const coversOnly = values['covers-only']
  const videosOnly = values['videos-only']
  if (coversOnly && videosOnly) throw new Error('--covers-only 和 --videos-only 只能選一個')
  if (values.refresh && !videosOnly) throw new Error('--refresh 需要搭配 --videos-only')
  const revision = () => execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
  const videoRevision = values.refresh ? revision() : undefined
  const mode = values.retry ? 'failed' : 'resume'
  const reportEnv = { ...process.env, GAMES: requested, MEDIA_RANGE: range, COVER_ONLY: coversOnly ? '1' : undefined,
    VIDEO_ONLY: videosOnly ? '1' : undefined, WPG_MEDIA_VIDEO_REVISION: videoRevision }

  if (values.report) {
    execFileSync(process.execPath, [join(root, 'scripts/report-game-media.mjs')], { cwd: root, env: reportEnv, stdio: 'inherit' })
    return 0
  }
  if (process.platform !== 'darwin') throw new Error('正式錄製需要 macOS 與 Metal GPU')
  if (values.commit) assertCommitScope(output)

  const cache = join(root, '.record-media')
  mkdirSync(cache, { recursive: true })
  const unlock = acquireLock(cache)
  let temp
  let server
  let serverClosed
  let caffeinate
  let active
  let interrupted = 0
  let interruptTimer
  let jobs = []
  let status = 0
  const runId = new Date().toISOString().replace(/[:.]/g, '-')
  const logDir = join(cache, runId + '-' + process.pid)
  const log = join(logDir, 'recording.log')

  function print(message) {
    console.log(message)
    appendFileSync(log, message + '\n')
  }

  async function run(command, args, { cwd = root, env = process.env, stdout = true } = {}) {
    if (interrupted) throw new Error('錄製已中斷')
    const child = spawn(command, args, { cwd, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
    active = child
    child.stdout.on('data', chunk => {
      appendFileSync(log, chunk)
      if (stdout) process.stdout.write(chunk)
    })
    child.stderr.on('data', chunk => {
      appendFileSync(log, chunk)
      process.stderr.write(chunk)
    })
    try {
      return await closed(child)
    } finally {
      clearTimeout(interruptTimer)
      active = undefined
    }
  }

  async function checked(command, args, options) {
    if (await run(command, args, options)) throw new Error(`${command} ${args.join(' ')} 執行失敗`)
  }

  function interrupt(signal) {
    if (interrupted) return
    interrupted = signal === 'SIGINT' ? 130 : 143
    if (active) {
      kill(active, signal)
      const child = active
      interruptTimer = setTimeout(() => kill(child, 'SIGKILL', true), 10_000)
      interruptTimer.unref()
    }
  }

  const sigint = () => interrupt('SIGINT')
  const sigterm = () => interrupt('SIGTERM')
  process.on('SIGINT', sigint)
  process.on('SIGTERM', sigterm)

  try {
    mkdirSync(logDir)
    const plan = planRecordings({ output, requested, range, coversOnly, videosOnly, videoRevision, mode })
    jobs = plan.jobs
    print(`掃描 ${plan.inventory.length} 款已實作遊戲，待錄製 ${jobs.length} 款`)
    if (range && !plan.inventory.length) throw new Error(`指定範圍 ${range} 沒有可錄製遊戲`)
    if (jobs.length) {
      caffeinate = spawn('/usr/bin/caffeinate', ['-i', '-w', String(process.pid)], { stdio: 'ignore' })
      caffeinate.on('error', error => print(`無法啟用防睡眠（${error.message}）`))

      const ffmpeg = process.env.FFMPEG || 'ffmpeg'
      const ffprobe = process.env.FFPROBE || 'ffprobe'
      const missingGo = !commandAvailable('go')
      const missingFFmpeg = !commandAvailable(ffmpeg) || !commandAvailable(ffprobe)
      if (missingGo || missingFFmpeg) {
        if (!commandAvailable('brew')) throw new Error('需要 Homebrew 才能自動安裝缺少的 Go 或 FFmpeg')
        await checked('brew', ['install', ...(missingGo ? ['go'] : []), ...(missingFFmpeg ? ['ffmpeg'] : [])])
      }
      const encoders = execFileSync(ffmpeg, ['-hide_banner', '-encoders'], { encoding: 'utf8' })
      if (!/\blibx264\b/.test(encoders) || !/\blibvpx-vp9\b/.test(encoders)) {
        throw new Error('FFmpeg 需要支援 libx264 與 libvpx-vp9')
      }
      execFileSync(ffprobe, ['-version'], { stdio: 'ignore' })
      const lockDigest = createHash('sha256').update(readFileSync(join(frontend, 'package-lock.json'))).digest('hex')
      const stamp = join(frontend, 'node_modules/.record-media-lock')
      const playwright = join(frontend, 'node_modules/@playwright/test/cli.js')
      if (!existsSync(playwright) || !existsSync(stamp) || readFileSync(stamp, 'utf8') !== lockDigest) {
        await checked('npm', ['ci', '--no-audit'], { cwd: frontend })
        writeFileSync(stamp, lockDigest)
      }
      const executable = execFileSync(process.execPath, ['-p', "require('playwright').chromium.executablePath()"], { cwd: frontend, encoding: 'utf8' }).trim()
      if (!existsSync(executable)) await checked(process.execPath, [playwright, 'install', 'chromium'], { cwd: frontend })

      await checked(process.execPath, [join(root, 'scripts/gen-game-media.mjs')])
      temp = mkdtempSync(join(tmpdir(), 'wpg-record-media-'))
      await checked('npm', ['run', 'build', '--', '--outDir', join(temp, 'static')], {
        cwd: frontend, env: { ...process.env, VITE_WS_URL: '' }, stdout: false,
      })
      await checked('go', ['build', '-o', join(temp, 'party'), './cmd'], { cwd: join(root, 'backend') })

      const addressFile = join(temp, 'address')
      const serverLog = join(logDir, 'server.log')
      server = spawn(join(temp, 'party'), [], {
        cwd: temp, env: { ...process.env, ENV: 'production', MAX_PLAYERS_PER_ROOM: '8', WPG_MEDIA_ADDRESS_FILE: addressFile },
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      serverClosed = closed(server).catch(error => { appendFileSync(serverLog, String(error)); return 1 })
      for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => appendFileSync(serverLog, chunk))
      let base
      for (let attempt = 0; attempt < 60 && !interrupted && server.exitCode === null; attempt++) {
        if (existsSync(addressFile)) {
          const address = readFileSync(addressFile, 'utf8').trim()
          try {
            const response = await fetch(address + '/api/health', { signal: AbortSignal.timeout(1000) })
            if (response.ok && (await response.json()).status === 'ok') { base = address; break }
          } catch { /* 監聽已建立，等待 HTTP 開始服務 */ }
        }
        await delay(200)
      }
      if (!base) throw new Error(`錄製伺服器未通過健康檢查（${serverLog}）`)
      print(`錄製伺服器 ${base}，單一 Chromium worker，每局 4 名 Bot`)

      const sourceRevision = videoRevision ?? revision()
      status = await run(process.execPath, [playwright, 'test', '-c', 'playwright.media.config.ts'], {
        cwd: frontend,
        env: {
          ...reportEnv, BASE: base, MEDIA_GL: 'metal', PLAYERS: '4', FORCE: '0',
          MEDIA_MODE: mode, GAMES: jobs.map(job => job.game.gameId).join(','), MEDIA_RANGE: undefined,
          MEDIA_SOURCE_SHA: sourceRevision, MEDIA_OUTPUT_DIR: output, WPG_MEDIA_PROGRESS: '1',
          WPG_MEDIA_TEST_RESULTS: join(logDir, 'playwright'),
        },
      })
    }
  } catch (error) {
    status = 1
    if (existsSync(logDir)) print(error.message)
    else console.error(error.message)
  } finally {
    try {
      kill(server)
      if (serverClosed) await serverClosed
      kill(caffeinate)
      if (temp) rmSync(temp, { recursive: true, force: true })

      // 同步發布清單，包含本輪在中斷前已經保存的結果。
      execFileSync(process.execPath, [join(root, 'scripts/gen-game-media.mjs')], { cwd: root, stdio: 'inherit' })
      const reportPath = join(logDir, 'report.md')
      try {
        const report = execFileSync(process.execPath, [join(root, 'scripts/report-game-media.mjs'), '--check-manifest'], {
          cwd: root, env: reportEnv, encoding: 'utf8',
        })
        writeFileSync(reportPath, report)
      } catch (error) {
        if (error.stdout) writeFileSync(reportPath, error.stdout)
        throw error
      }
      const saved = jobs.map(job => ({ job, result: inspectMedia(job.game, output) }))
      const successful = saved.filter(({ job, result }) =>
        (!job.replaceCover || result.hasCover) && (!job.recordVideo || videoMatchesRevision(result, videoRevision)))
      if (jobs.length) print(`本輪完成 ${successful.length} 款，尚未通過 ${jobs.length - successful.length} 款`)
      print(`驗收報告 ${reportPath}\n錄製紀錄 ${log}`)

      if (!interrupted && values.commit) {
        const files = saved.flatMap(({ job, result }) => [
          ...(job.replaceCover && result.hasCover ? [job.files.cover, job.files.coverProof] : []),
          ...(job.recordVideo && videoMatchesRevision(result, videoRevision) ? [job.files.mp4, job.files.webm, job.files.proof] : []),
        ])
        if (files.length) {
          const branch = 'media/recording-' + runId + '-' + process.pid
          await checked('git', ['switch', '-c', branch])
          await checked('git', ['add', '--', ...[...files, manifestPath].map(path => relative(root, path))])
          await checked('git', ['commit', '-m', 'media: 更新已驗收的遊戲封面與玩法影片'])
          print(`已提交到本機分支 ${branch}`)
        }
      }
    } catch (error) {
      console.error(error.message)
      status = 1
    } finally {
      unlock()
      process.off('SIGINT', sigint)
      process.off('SIGTERM', sigterm)
    }
  }

  return interrupted || status
}

try {
  process.exitCode = await main()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
