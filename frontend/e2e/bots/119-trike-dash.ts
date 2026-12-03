import {roundOver,sleep,tap,type Bot} from '../helpers'
const bot:Bot=async(page,i)=>{while(!(await roundOver(page))){const t=page.getByTestId('toggle-fallback');if(await t.count()&&(await t.textContent())?.includes('改用按鍵操作'))await t.click({timeout:1000}).catch(()=>{});await tap(page,'btn-shake').catch(()=>{});await sleep(200+i*50)}}
export default bot
