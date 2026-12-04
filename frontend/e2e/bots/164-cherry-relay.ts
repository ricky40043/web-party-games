import {roundOver,sleep,tap,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{const c=host.locator('canvas[data-render-engine="webgl"]').first();while(!(await roundOver(page))){const raw=await c.getAttribute('data-preview-cherry',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw) as {players:{team:'red'|'blue';active:boolean}[];ready:Record<string,boolean>},p=d.players[i];if(p?.active&&d.ready[p.team])await tap(page,'btn-main').catch(()=>{})}await sleep(75+i*7)}}
export default bot
