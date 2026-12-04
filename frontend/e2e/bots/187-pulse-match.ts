import {roundOver,sleep,tap,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{const canvas=host.locator('canvas[data-render-engine="webgl"]').first();await sleep(250+i*35);while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(d.phase>=5&&d.phase<9&&p.answered!==d.round)await tap(page,'btn-'+d.target).catch(()=>{})}}await sleep(110+i*6)}}
export default bot
