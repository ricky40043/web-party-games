import { expect, type Page } from '@playwright/test'

export const width = 960
export const height = 540
export const fps = 30
export const webglSelector = '[data-testid="game-layer"] canvas[data-render-engine="webgl"]'

export async function confirmHardware(page: Page, selector?: string): Promise<string> {
  const renderer = await page.evaluate((selector) => {
    const canvas = selector ? document.querySelector<HTMLCanvasElement>(selector) : document.createElement('canvas')
    const gl = canvas?.getContext('webgl2')
    const info = gl?.getExtension('WEBGL_debug_renderer_info')
    if (!gl || gl.isContextLost() || !info) return ''
    return String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))
  }, selector)
  const confirmed = process.platform === 'darwin' || process.env.MEDIA_GL === 'metal'
    ? /ANGLE Metal Renderer: Apple/i.test(renderer)
    : /NVIDIA|AMD Radeon|Intel.*(Graphics|Mesa)|Apple/i.test(renderer)
  if (!confirmed || /swiftshader|llvmpipe|softpipe|software/i.test(renderer)) {
    throw new Error(`無法確認 WebGL 硬體 GPU（${renderer || '無 renderer 資訊'}）`)
  }
  return renderer
}

type Frame = { time: number; data: Buffer }
type Quality = {
  captureSeconds: number
  rawFrames: number
  uniqueFrames: number
  effectiveFps: number
  duplicateRatio: number
  longestFreezeMs: number
  longestSourceGapMs: number
  outputFrames: number
}

export async function capture(host: Page, duration: number, stage?: number): Promise<Frame[]> {
  const selector = webglSelector + (stage === undefined ? '' : `[data-preview-stage="${stage}"]`)
  if (stage === undefined) {
    await expect(host.locator(selector).first()).toBeVisible()
  } else {
    await host.locator(`${selector}, [data-testid="next-round"]`).first().waitFor({ state: 'visible', timeout: 125_000 })
    if (!(await host.locator(selector).first().isVisible())) throw new Error(`結算前未進入必要階段 ${stage}`)
  }
  const cdp = await host.context().newCDPSession(host)
  const frames: Frame[] = []
  const onFrame = (event: { data: string; metadata: { timestamp?: number }; sessionId: number }) => {
    void cdp.send('Page.screencastFrameAck', { sessionId: event.sessionId }).catch(() => {})
    if (event.metadata.timestamp === undefined) return
    const time = event.metadata.timestamp * 1000
    if (!frames.length || time > frames.at(-1)!.time) frames.push({ time, data: Buffer.from(event.data, 'base64') })
  }
  cdp.on('Page.screencastFrame', onFrame)
  let lastPlaying = 0
  try {
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: width, maxHeight: height, everyNthFrame: 1 })
    const started = Date.now()
    while (Date.now() - started < duration) {
      const playing = await host.evaluate((selector) =>
        document.visibilityState === 'visible' &&
        Boolean(document.querySelector(selector)) &&
        !document.querySelector('[data-testid="countdown"], [data-testid="paused"], [data-testid="next-round"], [data-preview-podium]'), selector)
      if (!playing) break
      lastPlaying = Date.now()
      await new Promise(resolve => setTimeout(resolve, 65))
    }
  } finally {
    await cdp.send('Page.stopScreencast').catch(() => {})
    cdp.off('Page.screencastFrame', onFrame)
    await cdp.detach().catch(() => {})
  }
  return frames.filter(frame => frame.time <= lastPlaying)
}

export function sample(source: Frame[], allowQuiet: boolean) {
  const start = source[0]?.time ?? 0
  const elapsed = (source.at(-1)?.time ?? start) - start
  const unique = source.filter((frame, index) => index === 0 || !frame.data.equals(source[index - 1].data))
  let longestSourceGapMs = 0
  let longestFreezeMs = 0
  for (let index = 1; index < source.length; index++) {
    longestSourceGapMs = Math.max(longestSourceGapMs, source[index].time - source[index - 1].time)
  }

  const frames: Buffer[] = []
  const times: number[] = []
  for (let index = 0, nearest = 0; index < Math.floor(elapsed * fps / 1000); index++) {
    const time = start + (index + 0.5) * 1000 / fps
    while (nearest + 1 < source.length && time - source[nearest].time >= source[nearest + 1].time - time) nearest++
    frames.push(source[nearest].data)
    times.push(time)
  }

  let duplicates = 0
  let dynamicFrames = 0
  let quietMs = 0
  let dynamicFreezeMs = 0
  for (let index = 0; index < frames.length;) {
    let next = index + 1
    while (next < frames.length && frames[index].equals(frames[next])) next++
    const frozen = (next - index - 1) * 1000 / fps
    longestFreezeMs = Math.max(longestFreezeMs, frozen)
    // These games explicitly include static prompts. A stable picture can only be
    // excluded when the compositor still delivers frames during the hold.
    const quiet = allowQuiet && frozen >= 333 &&
      source.filter(frame => frame.time >= times[index] && frame.time <= times[next - 1]).length >= frozen * 0.027
    if (quiet) quietMs += (next - index) * 1000 / fps
    else {
      dynamicFrames += next - index
      duplicates += next - index - 1
      dynamicFreezeMs = Math.max(dynamicFreezeMs, frozen)
    }
    index = next
  }
  const dynamicSeconds = Math.max(0, elapsed - quietMs) / 1000
  const quality: Quality & { dynamicSeconds: number; quietSeconds: number; dynamicFreezeMs: number } = {
    captureSeconds: elapsed / 1000,
    rawFrames: source.length,
    uniqueFrames: unique.length,
    effectiveFps: dynamicSeconds ? Math.max(0, unique.length - 1) / dynamicSeconds : 0,
    duplicateRatio: dynamicFrames ? duplicates / dynamicFrames : 1,
    longestFreezeMs,
    longestSourceGapMs,
    outputFrames: frames.length,
    dynamicSeconds,
    quietSeconds: quietMs / 1000,
    dynamicFreezeMs,
  }
  return { frames, quality }
}
