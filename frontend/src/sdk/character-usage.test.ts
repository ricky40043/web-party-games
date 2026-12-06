import {expect,it} from 'vitest'
import {characterForGame,gameRoster,SUNSHINE_ID,SUNSHINE_GAME} from './character-usage'
it('allows only the reviewed race; sanitizes all other runtime rosters without mutating the selection',()=>{
 const p={id:'p',name:'A',character:SUNSHINE_ID,avatar:'☀️',emoji:'☀️',color:'red',hex:'#f00'}
 expect(characterForGame(SUNSHINE_ID,SUNSHINE_GAME)).toBe(SUNSHINE_ID)
 for(const game of ['005-hammer-nails','114-boomerang','295-waterway-scooters','future','']) {
  expect(gameRoster([p],game)[0]).toMatchObject({id:'p',character:'bunny',emoji:'🐰'})
  expect(p.character).toBe(SUNSHINE_ID)
 }
 expect(characterForGame('cat','future')).toBe('cat')
 expect(gameRoster([p],SUNSHINE_GAME)[0]).toBe(p)
})
