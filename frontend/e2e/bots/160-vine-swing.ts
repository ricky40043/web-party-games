import {roundOver,sleep,tap,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{const c=host.locator('canvas[data-render-engine="webgl"]').first();while(!(await roundOver(page))){const raw=await c.getAttribute('data-preview-vine',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw) as {players:{index:number;last:number|null;stunUntil:number}[];now:number},p=d.players[i];if(p&&p.index<10&&d.now>=p.stunUntil&&(p.last===null||d.now-p.last>.3)&&Math.sin(Math.PI*d.now+(p.index%3)*.07)>.84)await tap(page,'btn-main').catch(()=>{})}await sleep(65+i*7)}}
export default bot
