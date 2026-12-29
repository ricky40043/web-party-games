import { expect, it } from 'vitest'
import type { RoundView } from '@/stores/room'
import { entryTiming, joinedNotice, waitingText } from './lateJoin'

const round = (over: Partial<RoundView>): RoundView => ({
  roundId: 'r', gameId: 'g', index: 0, total: 2, practice: false, phase: 'playing', roster: ['a', 'b'], duration: 30, practiceRun: 0, ...over,
})

it('says when a late player gets to play, for every phase', () => {
  expect(entryTiming('playing', round({ phase: 'instructions', roster: null }))).toBe('this')
  for (const phase of ['countdown', 'playing', 'paused'] as const) {
    expect(entryTiming('playing', round({ phase }))).toBe('next')
    expect(entryTiming('playing', round({ phase, practice: true }))).toBe('afterPractice')
    expect(entryTiming('playing', round({ phase, index: 1 }))).toBe('afterMatch')
    expect(entryTiming('playing', round({ phase, practice: true, index: 1 }))).toBe('afterPractice')
  }
  for (const phase of ['settled', 'aborted'] as const) {
    expect(entryTiming('playing', round({ phase }))).toBe('next')
    expect(entryTiming('playing', round({ phase, index: 1 }))).toBe('afterMatch')
  }
  expect(entryTiming('finished', null)).toBe('afterMatch')
})

it('never promises a next game when there is none', () => {
  expect(joinedNotice('小明', 'next')).toBe('小明 已加入，下一款上場')
  expect(joinedNotice('小明', 'afterMatch')).toBe('小明 已加入，下一場上場')
  expect(waitingText.afterMatch.detail).toContain('沒有下一款')
})
