import {roundOver,sleep,tap,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 const canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 while(!(await roundOver(page))){
  const raw=await canvas.getAttribute('data-preview-leaf',{timeout:500}).catch(()=>null)
  if(raw){const p=(JSON.parse(raw) as {next:number;busy:boolean}[])[i];if(p&&!p.busy&&p.next)await tap(page,p.next===-1?'btn-left':'btn-right').catch(()=>{})}
  await sleep(110+i*19)
 }
}
export default bot
