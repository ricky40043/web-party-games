import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = join(dirname(fileURLToPath(import.meta.url)), '..')
export const frontend = join(root, 'frontend')
export const defaultOutput = join(frontend, 'public/media')
export const manifestPath = join(frontend, 'src/gameMedia.json')
export const mediaOutput = () => resolve(process.env.MEDIA_OUTPUT_DIR || defaultOutput)

export function readRecord(path) {
  try { return JSON.parse(readFileSync(path, 'utf8')) } catch { return null }
}

export function fileSize(path) {
  try {
    const file = statSync(path)
    return file.isFile() ? file.size : 0
  } catch {
    return 0
  }
}

export const checksum = path => createHash('sha256').update(readFileSync(path)).digest('hex')

export function gamesInCatalog() {
  const { games } = JSON.parse(readFileSync(join(root, 'backend/internal/catalog/games.json'), 'utf8'))
  return games.filter(game => {
    if (!['done', 'in-progress'].includes(game.implementationStatus)) return false
    if (!/^\d+-[a-z0-9-]+$/.test(game.gameId)) throw new Error(`無效的遊戲 ID ${game.gameId}`)
    return existsSync(join(frontend, 'src/games', game.gameId, 'index.ts'))
  }).sort((a, b) => a.number - b.number)
}

export function mediaPaths(output, id) {
  return {
    cover: join(output, 'covers', id + '.jpg'),
    mp4: join(output, 'previews', id + '.mp4'),
    webm: join(output, 'previews', id + '.webm'),
    proof: join(output, 'recordings', id + '.json'),
    coverProof: join(output, 'recordings', id + '.cover.json'),
    attempt: join(output, 'recordings', id + '.attempt.json'),
  }
}

export function clipPasses(clip) {
  return clip?.effectiveFps >= 27 && clip.duplicateRatio <= 0.10 &&
    clip.longestSourceGapMs <= 150 && clip.dynamicFreezeMs <= 150
}

function matches(path, record, bytes) {
  return Boolean(bytes && bytes === record?.bytes && record.sha256 && checksum(path) === record.sha256)
}

export function inspectMedia(game, output = mediaOutput()) {
  const id = game.gameId
  const files = mediaPaths(output, id)
  const cover = readRecord(files.coverProof)
  const proof = readRecord(files.proof)
  const attempt = readRecord(files.attempt)
  const coverSize = fileSize(files.cover)
  const mp4Size = fileSize(files.mp4)
  const webmSize = fileSize(files.webm)
  const isJpeg = () => {
    const image = readFileSync(files.cover)
    return image[0] === 0xff && image[1] === 0xd8 && image.at(-2) === 0xff && image.at(-1) === 0xd9
  }
  const hasCover = Boolean(cover?.version === 2 && cover.gameId === id && cover.bytes &&
    cover.width === 960 && cover.height === 540 && cover.bytes === coverSize &&
    (cover.sha256 ? matches(files.cover, cover, coverSize) : isJpeg()))
  const validOutput = (video, codec) =>
    video?.codec === codec && video.width === 960 && video.height === 540 &&
    video.outputFps === 30 && video.seconds >= 10
  const hasVideo = Boolean(proof?.version === 2 && proof.gameId === id && proof.complete === true &&
    Array.isArray(proof.requiredStages) && proof.requiredStages.length &&
    Array.isArray(proof.capturedStages) && proof.requiredStages.every(stage => proof.capturedStages.includes(stage)) &&
    Array.isArray(proof.clips) && proof.clips.length && proof.clips.every(clipPasses) && proof.activePlayers >= 2 &&
    validOutput(proof.mp4, 'h264') && validOutput(proof.webm, 'vp9') &&
    matches(files.mp4, proof.mp4, mp4Size) && matches(files.webm, proof.webm, webmSize))
  return { game, files, cover, proof, attempt, coverSize, mp4Size, webmSize, hasCover, hasVideo }
}

export function selectGames(games, { requested, range } = {}) {
  let selected = games
  if (requested !== undefined) {
    const values = requested.split(',').map(value => value.trim()).filter(Boolean)
    if (!values.length) throw new Error('請提供遊戲 ID 或編號')
    const matches = values.map(value => {
      const game = games.find(entry => entry.gameId === value || /^\d+$/.test(value) && entry.number === Number(value))
      if (!game) throw new Error(`找不到已實作且可錄製的遊戲 ${value}`)
      return game
    })
    selected = [...new Set(matches)]
  }
  if (range !== undefined) {
    const match = /^(\d+)-(\d+)$/.exec(range)
    const [first, last] = match ? match.slice(1).map(Number) : []
    if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first < 1 || first > last) {
      throw new Error('範圍格式為起始編號-結束編號，例如 113-125')
    }
    selected = selected.filter(game => game.number >= first && game.number <= last)
  }
  return selected
}

export const videoMatchesRevision = (item, revision) =>
  item.hasVideo && (!revision || item.proof.sourceRevision === revision)

export function planRecordings({ output = mediaOutput(), requested, range, coversOnly, videosOnly, videoRevision, mode = 'resume' } = {}) {
  if (!['resume', 'missing', 'force', 'failed'].includes(mode)) throw new Error('不支援的 MEDIA_MODE')
  const inventory = selectGames(gamesInCatalog(), { requested, range }).map(game => inspectMedia(game, output))
  const jobs = inventory.flatMap(item => {
    if (mode === 'failed' && item.attempt?.complete !== false) return []
    const replaceCover = !videosOnly && (mode === 'force' || (mode === 'missing' ? !item.coverSize : !item.hasCover))
    const recordVideo = !coversOnly && (mode === 'force' || (mode === 'missing'
      ? !item.mp4Size || !item.webmSize : !videoMatchesRevision(item, videoRevision)))
    if (!replaceCover && !recordVideo) return []
    return [{ game: item.game, files: item.files, replaceCover, recordVideo }]
  })
  return { inventory, jobs }
}

export function makeManifest(inventory) {
  return Object.fromEntries(inventory.map(({ game, coverSize, mp4Size, webmSize, hasVideo, proof }) => {
    const dir = join(frontend, 'src/games', game.gameId)
    const thumbnail = readFileSync(join(dir, 'index.ts'), 'utf8').match(/thumbnail:\s*['"]([^'"]+)['"]/)?.[1] ?? '🎮'
    const is3D = hasVideo || readdirSync(dir).some(file => /\.(ts|js)$/.test(file) && !file.endsWith('.test.ts') &&
      /from ['"]three['"]|sdk\/three|PartyThreeEngine/.test(readFileSync(join(dir, file), 'utf8')))
    const formats = [...(mp4Size ? ['mp4'] : []), ...(webmSize ? ['webm'] : [])]
    return [game.gameId, {
      thumbnail, is3D, cover: Boolean(coverSize), preview: formats.length > 0, formats,
      preview3D: hasVideo,
      ...(hasVideo ? { quality: {
        version: proof.version, seconds: proof.mp4.seconds, outputFps: proof.mp4.outputFps, sourceRevision: proof.sourceRevision,
      } } : {}),
    }]
  }))
}
