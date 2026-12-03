import {roundOver,sleep,tap,type Bot} from '../helpers'
const bot:Bot=async(page,index,host)=>{
 const canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 let previous=-1
 while(!(await roundOver(page))){
  const raw=await canvas.getAttribute('data-preview-pitch',{timeout:500}).catch(()=>null)
  if(raw){const p=JSON.parse(raw) as {now:number;impact:number|null;pitch:number|null};if(p.pitch!==null&&p.pitch!==previous&&p.impact!==null&&p.impact-p.now<.1+index*.015&&p.impact-p.now>-.12){previous=p.pitch;await tap(page,'btn-main').catch(()=>{})}}
  await sleep(45)
 }
}
export default bot
