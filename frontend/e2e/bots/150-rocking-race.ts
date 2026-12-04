import {roundOver,sleep,tap,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{const c=host.locator('canvas[data-render-engine="webgl"]').first();while(!(await roundOver(page))){const raw=await c.getAttribute('data-preview-rock',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw) as {players:{lastKey:string|null;stamina:number;speed:number;exhausted:boolean}[]},p=d.players[i];if(p&&!p.exhausted&&p.stamina>12&&p.speed<9)await tap(page,'btn-'+(p.lastKey==='left'?'right':'left')).catch(()=>{})}await sleep(130+i*8)}}
export default bot
