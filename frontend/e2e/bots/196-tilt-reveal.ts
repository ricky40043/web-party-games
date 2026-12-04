import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const dist=(a:any,b:any)=>Math.hypot(a.x-b.x,a.z-b.z)
 const move=async(a:any,b:any)=>{const x=a.x-b.x,z=a.z-b.z,m=Math.max(.35,Math.hypot(x,z));await stick.move(x/m,z/m)}
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){const b=d.boards[p.id];if(b.finish>=0){await stick.release()}else{const points=b.revealed.map((v:boolean,j:number)=>v?null:{x:j%4-1.5,z:Math.floor(j/4)-1.5}).filter(Boolean);const q=points.sort((a:any,b2:any)=>dist(a,b)-dist(b2,b))[0];if(q)await move({x:Math.max(-1.8,Math.min(1.8,(q.x-b.x)*2-b.vx*.8)),z:Math.max(-1.8,Math.min(1.8,(q.z-b.z)*2-b.vz*.8))},p)}}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
