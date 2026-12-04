import {roundOver,sleep,tap,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{const c=host.locator('canvas[data-render-engine="webgl"]').first(),keys=['a','b','y','x'];while(!(await roundOver(page))){const raw=await c.getAttribute('data-preview-spin',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw) as {players:{next:number}[];now:number};if(d.now%6>=1&&d.now%6<5&&d.players[i])await tap(page,'btn-'+keys[d.players[i].next]).catch(()=>{})}await sleep(80+i*7)}}
export default bot
