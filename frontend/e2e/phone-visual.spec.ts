import { expect, test, type Page } from '@playwright/test'
import { createParty, startWithPlaylist, sleep } from './helpers'

const pieces = (page: Page) => page.getByTestId('phone-visual-grid').locator('[data-piece]').evaluateAll(els => els.map(e=>e.getAttribute('data-piece')))
const n = Number(process.env.PLAYERS || '2')
async function setup(browser: Parameters<typeof createParty>[0], game: string) {
  const party = await createParty(browser,n,{width:960,height:540})
  try {
    await startWithPlaylist(party,[game])
    await party.host.getByTestId('begin-round').click()
    await expect(party.host.getByTestId('countdown')).toBeHidden({timeout:25000})
    await expect(party.players[0].getByTestId('phone-visual-grid')).toHaveAttribute('data-visual','true')
    return party
  } catch(e) { await Promise.allSettled(party.contexts.map(c=>c.close())); throw e }
}
test('045 圖塊在手機顯示且交換僅影響自己的盤面',async({browser})=>{
  const party=await setup(browser,'045-jigsaw-rush')
  try{
    const [a,b]=party.players
    const initial=await pieces(a),other=await pieces(b)
    expect(initial.length).toBeGreaterThan(1)
    await a.getByTestId('cell-0').dispatchEvent('pointerdown',{pointerType:'touch'})
    await expect(a.getByTestId('cell-0').locator('[data-selected]')).toHaveAttribute('data-selected','true')
    await a.getByTestId('cell-1').dispatchEvent('pointerdown',{pointerType:'touch'})
    await expect.poll(()=>pieces(a)).not.toEqual(initial)
    expect(await pieces(b)).toEqual(other)
  }finally{await Promise.allSettled(party.contexts.map(c=>c.close()))}
})
test('053 手機上的旋轉圖塊隨操作更新',async({browser})=>{
  const party=await setup(browser,'053-rotate-fit')
  try{
    const p=party.players[0],cell=p.getByTestId('cell-0'),tile=cell.locator('[data-rotation]')
    const before=Number(await tile.getAttribute('data-rotation'))
    await cell.dispatchEvent('pointerdown',{pointerType:'touch'})
    await expect.poll(async()=>Number(await tile.getAttribute('data-rotation'))%360).toBe((before+90)%360)
  }finally{await Promise.allSettled(party.contexts.map(c=>c.close()))}
})
test('050 翻牌前不顯示圖案、兩人以上同步翻開結果',async({browser})=>{
  const party=await setup(browser,'050-flip-match')
  try{
    const [a,b]=party.players
    const cells=a.getByTestId('phone-visual-grid').getByTestId('visual-cell')
    await expect(cells.first()).toHaveText('？')
    expect((await cells.allTextContents()).every(x=>x==='？')).toBe(true)
    const turn=(await a.getByTestId('cell-0').getAttribute('aria-disabled'))==='false'?a:party.players[await Promise.all(party.players.map(p=>p.getByTestId('cell-0').getAttribute('aria-disabled'))).then(v=>v.indexOf('false'))]
    expect(turn).toBeDefined()
    await turn.getByTestId('cell-0').dispatchEvent('pointerdown',{pointerType:'touch'})
    await expect(a.getByTestId('cell-0').getByTestId('visual-cell')).not.toHaveText('？')
    await expect(b.getByTestId('cell-0').getByTestId('visual-cell')).toHaveText(await a.getByTestId('cell-0').getByTestId('visual-cell').innerText())
    await expect(a.getByTestId('cell-1').getByTestId('visual-cell')).toHaveText('？')
    await sleep(100)
  }finally{await Promise.allSettled(party.contexts.map(c=>c.close()))}
})
