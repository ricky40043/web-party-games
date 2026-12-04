import { describe, expect, it, vi } from 'vitest'
import { PhoneVisualSync, visibleCards, visibleScratchCells, type PhoneVisual } from './phone-visual'
import type { GameContext } from './types'

const make = () => {
  const sendToPlayers = vi.fn()
  const ctx = { players: [{ id: 'a' }, { id: 'b' }] as GameContext['players'], sendToPlayers }
  return { sync: new PhoneVisualSync(ctx), sendToPlayers }
}
describe('手機圖案同步', () => {
  it('未翻開牌的資料不包含真實圖案或擁有者', () => {
    const cells = visibleCards([{symbol:'秘密A',owner:null},{symbol:'🍎',owner:null},{symbol:'🍓',owner:'a'}], i => i > 0, () => '#ff0000')
    expect(JSON.stringify(cells)).not.toContain('秘密A')
    expect(cells[0].text).toBe('？')
    expect(cells[1].text).toBe('🍎')
    expect(cells[2].muted).toBe(true)
  })
  it('相同畫面合併、內容相同不重送', () => {
    const {sync,sendToPlayers} = make()
    const visual: PhoneVisual = {kind:'text',text:'題目'}
    sync.update(0,()=>visual)
    expect(sendToPlayers).toHaveBeenCalledTimes(1)
    expect(sendToPlayers).toHaveBeenCalledWith({phoneVisual:visual},['a','b'])
    sync.update(1,()=>visual)
    expect(sendToPlayers).toHaveBeenCalledTimes(1)
  })
  it('私人盤面各自送出，不會洩漏其他人的盤面', () => {
    const {sync,sendToPlayers} = make()
    sync.update(0,id=>({kind:'text',text:id}))
    expect(sendToPlayers).toHaveBeenNthCalledWith(1,{phoneVisual:{kind:'text',text:'a'}},['a'])
    expect(sendToPlayers).toHaveBeenNthCalledWith(2,{phoneVisual:{kind:'text',text:'b'}},['b'])
  })
  it('節流但重連可立即補送，清空狀態也會同步', () => {
    const {sync,sendToPlayers} = make()
    sync.update(0,()=>({kind:'text',text:'A'}))
    sync.update(.1,()=>({kind:'text',text:'B'}))
    expect(sendToPlayers).toHaveBeenCalledTimes(1)
    sync.update(.1,()=>({kind:'text',text:'B'}),['b'])
    expect(sendToPlayers).toHaveBeenLastCalledWith({phoneVisual:{kind:'text',text:'B'}},['b'])
    sync.update(.5,()=>null)
    expect(sendToPlayers).toHaveBeenLastCalledWith({phoneVisual:null},['a','b'])
  })
})

it('刮卡邊緣擦除不會提前下放被遮住的符號', () => {
  const mask=new Uint8Array(900).fill(1),cells=Array.from({length:9},(_,i)=>'symbol'+i)
  mask[0]=0
  expect(visibleScratchCells(cells,mask,30)).toEqual(Array(9).fill(null))
  mask[5*30+5]=0
  expect(visibleScratchCells(cells,mask,30)[0]).toBe('symbol0')
  expect(visibleScratchCells(cells,mask,30).slice(1)).toEqual(Array(8).fill(null))
})
it('20 張牌與刮卡遮罩的單次狀態遠低於 16 KiB 限制', () => {
  const cards=visibleCards(Array.from({length:20},()=>({symbol:'🍎',owner:null})),()=>true,()=>undefined)
  const payload=JSON.stringify({phoneVisual:{kind:'grid',rows:4,cols:5,cells:cards},mask:'1'.repeat(900)})
  expect(new TextEncoder().encode(payload).length).toBeLessThan(4096)
})
