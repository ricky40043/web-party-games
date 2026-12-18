import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { BGM_TRACKS, bgmLoop, pickBgmTrack } from './bgm-tracks'

describe('背景音樂曲目', () => {
  it('30 首歌的檔案都在、拍速與調性合理', () => {
    expect(BGM_TRACKS).toHaveLength(30)
    for (const t of BGM_TRACKS) {
      expect(existsSync(resolve(__dirname, '../../public/media/music', t.file)), t.file).toBe(true)
      expect(t.bpm).toBeGreaterThan(60)
      expect(t.bpm).toBeLessThan(200)
      expect(t.major).toBeGreaterThanOrEqual(0)
      expect(t.major).toBeLessThan(12)
    }
  })

  it('循環點對齊整小節，且在歌曲長度內', () => {
    for (const t of BGM_TRACKS) {
      const { start, end } = bgmLoop(t)
      const bars = ((end - start) * t.bpm) / 60 / 4
      expect(Math.abs(bars - Math.round(bars))).toBeLessThan(1e-6)
      expect(end).toBeLessThanOrEqual(t.duration)
      expect(end - start).toBeGreaterThan(20)
    }
  })

  it('要跟著唱的遊戲只挑調性清楚的歌，隨機會挑到不同的歌', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 200; i++) {
      const r = (i + 0.5) / 200
      seen.add(pickBgmTrack(() => r).id)
      expect(pickBgmTrack(() => r, true).keyConfidence).toBeGreaterThanOrEqual(0.7)
    }
    expect(seen.size).toBe(30)
  })
})
