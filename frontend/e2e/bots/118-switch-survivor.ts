import {roundOver,sleep,tap,type Bot} from '../helpers'
const bot:Bot=async(page,i)=>{while(!(await roundOver(page))){const p=await page.getByTestId('controller-prompt').textContent({timeout:500}).catch(()=>null);if(p?.includes('輪到你')){const b=page.locator('[data-testid^="btn-"]').filter({hasText:'開關'});const count=await b.count();if(count){const idx=Math.floor(Math.random()*count);const id=await b.nth(idx).getAttribute('data-testid');if(id)await tap(page,id).catch(()=>{})}}await sleep(300+i*30)}}
export default bot
