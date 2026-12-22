import { expect, it, vi } from 'vitest'
import type { GameContext, PlayerInput } from '@/sdk'
import game from './index'
import { Logic } from './logic'

it('只有準心的攻方也能瞄準、發射並命中，非參賽者不能輸入', () => {
  const players = [{ id: 'a' }, { id: 'b' }]
  const logic = new Logic(players.map(p => p.id), () => 0, 30)
  const ctx = {
    players, duration: 30, gameId: game.gameId,
    now: () => 1000, inputTime: () => 1000, audio: { hit: vi.fn() },
  } as unknown as GameContext
  const round = game.create(ctx)
  Object.assign(round, { started: true, now: 1, logic })
  const axis = vi.spyOn(logic, 'axis')
  const aim = (playerId: string) => round.onPlayerInput({
    playerId, inputType: 'axis', inputData: { x: 1, y: 0 },
  } as PlayerInput)
  aim('spectator')
  expect(axis).not.toHaveBeenCalled()
  const playerId = logic.crew[0]
  aim(playerId)
  logic.step(.05, 1)
  expect(logic.players[playerId].x).toBeGreaterThan(0)
  round.onPlayerInput({ playerId, inputType: 'press', timestamp: 1000 } as PlayerInput)
  expect(logic.players[playerId].ammo).toBe(4)
  expect(logic.darts[0].owner).toBe(playerId)
  logic.step(.01, 1.61)
  expect(logic.players[logic.solo].hp).toBe(2)
})
