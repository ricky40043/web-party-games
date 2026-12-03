import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'
import { fps, height, width } from './frames'

const ffmpeg = process.env.FFMPEG ?? 'ffmpeg'
const ffprobe = process.env.FFPROBE ?? 'ffprobe'

export function encode(frames: Buffer[], path: string, codecOptions: string[], quality: number) {
  const child = spawn(ffmpeg, [
    '-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', 'pipe:0',
    '-vf', 'scale=in_range=full:out_range=tv,format=yuv420p', '-color_range', 'tv', '-pix_fmt', 'yuv420p', '-an', '-threads', '4', '-crf', String(quality), ...codecOptions, path,
  ])
  let errors = ''
  child.stderr.on('data', chunk => { errors += chunk })
  const result = new Promise<void>((resolve, reject) => {
    child.on('error', reject)
    child.on('close', code => code === 0 ? resolve() : reject(new Error(`FFmpeg (${code})：${errors}`)))
  })
  return Promise.all([result, pipeline(Readable.from(frames), child.stdin)])
}

function probe(path: string) {
  return JSON.parse(execFileSync(ffprobe, [
    '-v', 'error', '-show_streams', '-show_format', '-of', 'json', path,
  ], { encoding: 'utf8' }))
}

export function verifyCover(path: string) {
  const { streams: [image] } = probe(path)
  if (image?.codec_name !== 'mjpeg' || image.width !== width || image.height !== height) {
    throw new Error('封面不是 960 × 540 JPG')
  }
  verifyVisible(path, 0)
}

export function verifyVideo(path: string, codec: string, expectedFrames: number) {
  const { streams, format } = probe(path)
  const [video] = streams
  const [numerator, denominator] = (video?.avg_frame_rate ?? '').split('/').map(Number)
  const outputFps = numerator / denominator
  const seconds = Number(format.duration)
  if (streams.length !== 1 || video.width !== width || video.height !== height ||
      video.codec_name !== codec || video.pix_fmt !== 'yuv420p' || outputFps !== fps ||
      Math.abs(seconds - expectedFrames / fps) > 0.05 || (video.nb_frames && Number(video.nb_frames) !== expectedFrames)) {
    throw new Error(`輸出規格不符（${codec}）：${JSON.stringify({ video, seconds, expectedFrames })}`)
  }
  verifyVisible(path, 0.07)
  return {
    codec, width, height, outputFps, seconds, bytes: statSync(path).size,
    sha256: createHash('sha256').update(readFileSync(path)).digest('hex'),
  }
}

function verifyVisible(path: string, blackSeconds: number) {
  const result = spawnSync(ffmpeg, [
    '-v', 'info', '-i', path, '-vf', `blackdetect=d=${blackSeconds}:pic_th=0.98`, '-an', '-f', 'null', '-',
  ], { encoding: 'utf8' })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error('無法解碼素材')
  if (/black_start:/.test(result.stderr)) throw new Error('素材包含黑畫面')
}
