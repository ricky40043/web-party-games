import { roundOver, sleep, type Bot } from '../helpers'
const bot: Bot = async (page, i) => {
  while (!(await roundOver(page))) {
    const toggle=page.getByTestId('toggle-fallback')
    if(await toggle.count() && (await toggle.textContent())?.includes('改用按鍵操作')) await toggle.click({timeout:1000}).catch(()=>{})
    const btn=page.getByTestId('btn-swing')
    if(await btn.count()){
      await btn.dispatchEvent('pointerdown',{pointerId:1,isPrimary:true,button:0},{timeout:1000}).catch(()=>{})
      await sleep(330+(i%4)*75)
      await btn.dispatchEvent('pointerup',{pointerId:1,isPrimary:true,button:0},{timeout:1000}).catch(()=>{})
    }
    await sleep(1800+i*80)
  }
}
export default bot
