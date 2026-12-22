import { expect, it } from 'vitest'
import type { GameContext, PlayerInput } from '@/sdk'
import game from './index'
import { Logic } from './logic'

function harness() {
  const sent: { kind: string; text: string; seq: number }[] = []
  const ctx = {
    inputTime: (i: PlayerInput) => i.timestamp,
    now: () => 0, gameTime: () => 0, player: () => ({ name: 'P1' }),
    sendToPlayers: ({ feedback }: { feedback: typeof sent[number] }) => sent.push(feedback),
  } as unknown as GameContext
  const view = game.create(ctx) as unknown as { logic: Logic; play(i: PlayerInput): void }
  view.logic = new Logic(['a'], () => 0, 36)
  const logic = view.logic
  logic.axis('a', -1, 0)
  const press = (seconds: number) => view.play({ inputType: 'press', playerId: 'a', timestamp: seconds * 1000 } as PlayerInput)
  return { logic, press, sent }
}

it('每次有效抽布僅送一個判定，重複按不會再顯示完美 +0', () => {
  const { logic, press, sent } = harness()
  press(logic.cues[0].at)
  expect(sent).toHaveLength(1)
  expect(sent[0]).toMatchObject({ kind: 'perfect', text: '✨ 完美 +4' })
  press(logic.cues[0].at + .06)
  expect(sent.filter(f => f.kind === 'perfect')).toHaveLength(1)
  expect(logic.players.a.score).toBe(4)
})

it('金杯稍偏仍是 good，零分碰陷阱不顯示虛假的扣分', () => {
  const { logic, press, sent } = harness()
  logic.cues[0].kind = 'trap'
  press(logic.cues[0].at)
  expect(sent[0].text).toContain('陷阱')
  expect(sent[0].text).not.toContain('-2')
  logic.cues[1] = { ...logic.cues[1], kind: 'gold', dir: 'left' }
  press(logic.cues[1].at + .12)
  expect(sent).toHaveLength(2)
  expect(sent[1]).toMatchObject({ kind: 'good', text: '👍 穩住 +3' })
})
