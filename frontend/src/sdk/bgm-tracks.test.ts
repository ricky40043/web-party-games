import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { BGM_TRACKS, bgmLoop, moodForBpm, pickBgmTrack, type BgmMood } from './bgm-tracks'

describe('背景音樂曲目', () => {
  it('30 首歌的檔案都在、拍速、調性、情緒與響度補償合理', () => {
    const validMoods = new Set<BgmMood>(['chill', 'party', 'groove', 'intense'])
    expect(BGM_TRACKS).toHaveLength(30)
    for (const t of BGM_TRACKS) {
      expect(existsSync(resolve(__dirname, '../../public/media/music', t.file)), t.file).toBe(true)
      expect(t.bpm).toBeGreaterThan(60)
      expect(t.bpm).toBeLessThan(200)
      expect(t.major).toBeGreaterThanOrEqual(0)
      expect(t.major).toBeLessThan(12)
      expect(validMoods.has(t.mood), t.id).toBe(true)
      expect(t.gain, t.id).toBeGreaterThanOrEqual(0.7)
      expect(t.gain, t.id).toBeLessThanOrEqual(1.25)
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

  it('依 BPM 或 mood 挑選對應情緒池，且排除近期播過的歌曲', () => {
    expect(moodForBpm(104)).toBe('chill')
    expect(moodForBpm(128)).toBe('party')
    expect(moodForBpm(138)).toBe('groove')
    expect(moodForBpm(150)).toBe('intense')

    for (let i = 0; i < 20; i++) {
      const r = (i + 0.5) / 20
      expect(pickBgmTrack(() => r, false, { bpm: 104 }).mood).toBe('chill')
      expect(['party', 'chill']).toContain(pickBgmTrack(() => r, false, { bpm: 128 }).mood)
      expect(['intense', 'groove']).toContain(pickBgmTrack(() => r, false, { bpm: 150 }).mood)
    }

    const recent = BGM_TRACKS.filter((t) => t.mood === 'chill').slice(0, 6).map((t) => t.id)
    for (let i = 0; i < 20; i++) {
      const r = (i + 0.5) / 20
      const picked = pickBgmTrack(() => r, false, { mood: 'chill', recentIds: recent })
      expect(picked.mood).toBe('chill')
      expect(recent).not.toContain(picked.id)
    }
    // 全部被排除時仍能安全回退，不會回傳 undefined
    const allChill = BGM_TRACKS.filter((t) => t.mood === 'chill').map((t) => t.id)
    expect(pickBgmTrack(() => 0.3, false, { mood: 'chill', recentIds: allChill }).mood).toBe('chill')
  })
})
