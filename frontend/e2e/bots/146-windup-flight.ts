import {roundOver,sleep,tap,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{const c=host.locator('canvas[data-render-engine="webgl"]').first();while(!(await roundOver(page))){const raw=await c.getAttribute('data-preview-wind',{timeout:500}).catch(()=>null);if(raw&&JSON.parse(raw).now<10){await tap(page,'btn-a').catch(()=>{});await tap(page,'btn-b').catch(()=>{})}await sleep(100+i*8)}}
export default bot
