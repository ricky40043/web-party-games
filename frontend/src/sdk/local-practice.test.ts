import { SELECTABLE_CHARACTERS, isSelectableCharacter } from '@/players'
import {describe,it,expect,vi} from 'vitest'
import {practiceRoster,practiceSender,practicePress,practiceRelease,practiceAxis,practiceChoice} from './local-practice'
import type {PlayerInput} from './types'
describe('local practice',()=>{
 it('fills only the required roster, keeps P1 first, and supports eight-player layout checks',()=>{
  const meta={minPlayers:2,maxPlayers:8}
  expect(practiceRoster(meta,1,'主持人').map(p=>p.name)).toEqual(['主持人','P2（虛擬）'])
  expect(practiceRoster(meta,8)).toHaveLength(8)
  expect(practiceRoster(meta,99)).toHaveLength(8)
  expect(new Set(practiceRoster(meta,8).map(p=>p.id)).size).toBe(8)
 })
 it('uses the selected character for P1 and preserves virtual players and fallback',()=>{
  const meta={minPlayers:2,maxPlayers:8}
  const roster=practiceRoster(meta,8,'玩家','naruto')
  expect(roster[0]).toMatchObject({id:'local-1',name:'玩家',character:'naruto'})
  expect(roster.slice(1)).toEqual(practiceRoster(meta,8).slice(1))
  // invalid, procedural-only, and currently hidden characters fall back to the first selectable one; open 3 and all 12 animals are kept
  for(const bad of ['invalid','constructor','sasuke','luffy','tanjiro','usagi','cc-sakura','anya'])expect(practiceRoster(meta,2,'玩家',bad)[0].character).toBe(SELECTABLE_CHARACTERS[0])
  for(const ok of ['conan','rimuru','bunny','bear','cat','frog','fox','penguin','panda','chick','otter','dino','owl','pig'])expect(practiceRoster(meta,2,'玩家',ok)[0].character).toBe(ok)
  for(const p of practiceRoster(meta,8))expect(isSelectableCharacter(p.character)).toBe(true)
 })
 it('uses the game protocol and stops stale input after changing players',()=>{
  vi.useFakeTimers()
  const received:PlayerInput[]=[]
  let active=true
  const sender=practiceSender('test','local-round','local-1',input=>received.push(input),()=>active)
  try{
   practicePress({type:'single-button'},sender)
   practicePress({type:'hold-release'},sender)
   practiceRelease({type:'hold-release'},sender,100)
   practiceRelease({type:'swing',swingDirection:'up'},sender,450)
   practiceChoice({type:'multi-button',buttons:[{id:'left',label:'Left'},{id:'right',label:'Right'}]},{enabled:['right']},sender,0)
   practiceChoice({type:'multi-button',buttons:[{id:'left',label:'Left'},{id:'right',label:'Right'}]},{enabled:['right']},sender,1)
   practiceChoice({type:'rhythm',lanes:2},{},sender,1)
   practiceAxis({type:'tilt'},sender,1,1,true)
   expect(received.map(x=>x.inputType)).toEqual(['press','press','release','swing','press','beat','tilt'])
   expect(received[3].inputData).toEqual({dir:'up',power:.5,fallback:true})
   expect(received[4].inputData).toEqual({id:'right'})
   expect(received[6].inputData).toEqual({x:.71,y:.71})
   expect(received.every(x=>x.playerId==='local-1'&&x.roundId==='local-round')).toBe(true)
   expect(received.map(x=>x.sequenceNumber)).toEqual([1,2,3,4,5,6,7])
   sender.stop();active=false
   practiceAxis({type:'tilt'},sender,0,0,true)
   practicePress({type:'single-button'},sender)
   vi.advanceTimersByTime(1000)
   expect(received).toHaveLength(7)
   expect(vi.getTimerCount()).toBe(0)
  }finally{sender.stop();vi.useRealTimers()}
 })
})
