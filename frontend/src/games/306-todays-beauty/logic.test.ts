import { describe, expect, it } from 'vitest'
import type { RosterPlayer } from '@/sdk/types'
import { BEAUTY_QUESTIONS, BeautyEngine, GROUP_COOP_BONUS, filterQuestionsByMode, isSafePhotoUrl } from './logic'

function makePlayers(count: number): RosterPlayer[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `玩家${i + 1}`,
    avatar: '📸',
    color: 'pink',
    hex: '#ec4899',
    character: 'bunny',
    emoji: '📸',
  }))
}

describe('306-todays-beauty logic', () => {
  it('載入完整 94 題（單人 72 + 團體 22，團體題皆含火柴人站位 SVG）', () => {
    expect(BEAUTY_QUESTIONS.length).toBe(94)
    const solo = filterQuestionsByMode(0)
    const group = filterQuestionsByMode(1)
    expect(solo.length).toBe(72)
    expect(group.length).toBe(22)
    for (const q of group) {
      expect(q.exampleSvg).toContain('<svg')
    }
  })

  it('投稿、重拍覆蓋與全員交件自動進入評選', () => {
    const engine = new BeautyEngine(makePlayers(2), { playMode: 0, questionCount: 2, captureSeconds: 30 }, () => 0.1)
    const qid = engine.currentQuestion.id
    expect(engine.submitPhoto('p1', qid, 'ph1', '/api/photos/ph1', 1000)).toBe(true)
    expect(engine.phase).toBe('capturing')
    expect(engine.submitPhoto('p1', qid, 'ph1b', '/api/photos/ph1b', 1500)).toBe(true)
    expect(engine.submissions.get('p1')?.photoId).toBe('ph1b')
    expect(engine.submitPhoto('p2', qid, 'ph2', '/api/photos/ph2', 2000)).toBe(true)
    expect(engine.phase).toBe('judging')
  })

  it('房主點選/取消 1–5 名計分並累積得獎照片牆', () => {
    const engine = new BeautyEngine(makePlayers(3), { playMode: 1, questionCount: 1, captureSeconds: 30 }, () => 0)
    const qid = engine.currentQuestion.id
    engine.submitPhoto('p1', qid, 'a', '/api/photos/a', 100)
    engine.submitPhoto('p2', qid, 'b', '/api/photos/b', 200)
    engine.submitPhoto('p3', qid, 'c', '/api/photos/c', 300)
    expect(engine.phase).toBe('judging')

    expect(engine.toggleRank('p2')).toBe(true)
    expect(engine.toggleRank('p1')).toBe(true)
    expect(engine.toggleRank('p2')).toBe(true) // 取消 p2 -> p1 變第一
    expect(engine.toggleRank('p3')).toBe(true) // p3 變第二
    expect(engine.toggleGroupBonus()).toBe(true)

    expect(engine.confirmJudging()).toBe(true)
    expect(engine.phase).toBe('gallery')
    expect(engine.hallOfFame).toHaveLength(1)
    expect(engine.hallOfFame[0].playerId).toBe('p1')
    expect(engine.scores.get('p1')).toBe(100 + GROUP_COOP_BONUS)
    expect(engine.scores.get('p3')).toBe(80 + GROUP_COOP_BONUS)
    expect(engine.scores.get('p2')).toBe(GROUP_COOP_BONUS)

    engine.finish()
    const res = engine.getResult()
    expect(res.details?.p1).toContain('奪冠 1 次')
  })

  it('拒絕外部或危險照片 URL，只允許 /api/photos/ 與試玩模式 blob:', () => {
    expect(isSafePhotoUrl('/api/photos/abc-123', false)).toBe(true)
    expect(isSafePhotoUrl('/api/photos/../secret', false)).toBe(false)
    expect(isSafePhotoUrl('https://evil.example/a.jpg', false)).toBe(false)
    expect(isSafePhotoUrl('javascript:alert(1)', true)).toBe(false)
    expect(isSafePhotoUrl('data:image/png;base64,AAAA', true)).toBe(false)
    expect(isSafePhotoUrl('blob:http://localhost/123', false)).toBe(false)
    expect(isSafePhotoUrl('blob:http://localhost/123', true)).toBe(true)

    const prod = new BeautyEngine(makePlayers(2), { playMode: 0 }, () => 0, false)
    expect(prod.submitPhoto('p1', prod.currentQuestion.id, 'bad', 'https://evil.example/x.jpg', 1)).toBe(false)
    expect(prod.submitPhoto('p1', prod.currentQuestion.id, 'bad2', 'blob:http://localhost/1', 1)).toBe(false)
    expect(prod.submitPhoto('p1', prod.currentQuestion.id, 'ok', '/api/photos/ok-1', 1)).toBe(true)

    const practice = new BeautyEngine(makePlayers(2), { playMode: 0 }, () => 0, true)
    expect(practice.submitPhoto('p1', practice.currentQuestion.id, 'ok', 'blob:http://localhost/1', 1)).toBe(true)
  })
})
