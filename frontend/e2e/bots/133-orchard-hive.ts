import {roundOver,sleep,tap,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 const canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 while(!(await roundOver(page))){
  const raw=await canvas.getAttribute('data-preview-orchard',{timeout:500}).catch(()=>null)
  if(raw){const d=JSON.parse(raw) as {current:number;phase:string;die:number;queue:number[]};if(d.current===i&&d.phase==='choose'&&(d.die===1||d.queue[1]!==4))await tap(page,'btn-main').catch(()=>{})}
  await sleep(160+i*11)
 }
}
export default bot
