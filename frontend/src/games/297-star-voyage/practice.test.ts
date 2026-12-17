import { describe, expect, it, vi } from 'vitest'
import type { GameContext, PlayerInput } from '@/sdk'
import { drawVoyageTrack } from '@/sdk/custom-tracks'
import voyage from './index'

vi.mock('./host3d', () => ({ VoyageHost3D: class {} }))
vi.mock('@/sdk/draw', () => ({ text: vi.fn() }))

it('plays ten different songs per cycle, preserving reloads and avoiding repeats across cycles', () => {
  sessionStorage.removeItem('wpg.297.shuffle.v1')
  let prev = -1
  for (let cycle = 0; cycle < 5; cycle++) {
    const songs = new Set<number>()
    for (let i = 0; i < 10; i++) {
      const id = cycle+'-'+i
      const track = drawVoyageTrack(id)
      expect(drawVoyageTrack(id)).toBe(track)
      expect(track).not.toBe(prev)
      songs.add(track)
      prev = track
    }
    expect(songs.size).toBe(10)
  }
})

describe('297 practice to scored game', () => {
  function open(practiceCalibrated:Set<string>, practice:boolean, ids=['a','b']) {
    const sendToPlayers=vi.fn()
    const roundId=practice?'trial':'live'
    const game=voyage.create({
      practiceCalibrated, practice, roundId, players:ids.map(id=>({id})),
      sendToPlayers, requestFrame:vi.fn(),
      createCanvas:()=>({canvas:document.createElement('canvas'),g:{clearRect:vi.fn(),fillRect:vi.fn()}}),
    } as unknown as GameContext)
    game.initialize()
    void game.beforeStart!()
    const send=(playerId:string,inputType:string,round=roundId)=>game.onPlayerInput({
      playerId,inputType,roundId,inputData:{round},
    } as PlayerInput)
    return {send,sendToPlayers}
  }
  it('direct play calibrates everyone, stale and incomplete attempts do not transfer',()=>{
    const saved=new Set<string>()
    expect(open(saved,false).sendToPlayers).toHaveBeenCalledWith(expect.objectContaining({voyageGate:true}),['a','b'])
    const trial=open(saved,true)
    trial.send('a','voyage-calibrating')
    trial.send('a','voyage-ready','old')
    trial.send('b','voyage-ready')
    expect(saved.size).toBe(0)
    trial.send('a','voyage-ready')
    expect(open(saved,false).sendToPlayers).toHaveBeenCalledWith(expect.objectContaining({voyageGate:true}),['b'])
    expect(open(saved,false,['a']).sendToPlayers).not.toHaveBeenCalled()
  })
})
