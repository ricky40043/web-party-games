import {roundOver,sleep,tap,type Bot} from '../helpers'
const bot:Bot=async(page,i)=>{
 while(!(await roundOver(page))){
  await tap(page,'btn-hold').catch(()=>{})
  await sleep(740+(i%3)*75)
  await page.getByTestId('btn-hold').dispatchEvent('pointerup',{pointerId:1,pointerType:'touch',isPrimary:true,button:0},{timeout:1000}).catch(()=>{})
  await sleep(150+i*12)
 }
}
export default bot
