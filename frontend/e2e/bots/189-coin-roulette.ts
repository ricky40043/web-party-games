import {roundOver,sleep,tap,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{const canvas=host.locator('canvas[data-render-engine="webgl"]').first();await sleep(250+i*35);while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(d.now-d.jumps[p.id]>.85||d.values[i]>0&&d.now-d.jumps[p.id]>.12)await tap(page,'btn-main').catch(()=>{})}}await sleep(110+i*6)}}
export default bot
