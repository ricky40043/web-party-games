import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const dist=(a:any,b:any)=>Math.hypot(a.x-b.x,a.z-b.z)
 const move=async(a:any,b:any)=>{const x=a.x-b.x,z=a.z-b.z,m=Math.max(.35,Math.hypot(x,z));await stick.move(x/m,z/m)}
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){const held=d.parcels.filter((q:any)=>!q.gone&&q.owner===p.id);if(held.length>=2||held.length&&d.now>36){await move({x:p.id===d.solo?-5.3:5.3,z:0},p);if(p.id===d.solo&&p.x<-4.5)await action()}else{const parcels=d.parcels.filter((q:any)=>!q.gone&&q.owner!==p.id&&(p.id===d.solo||!q.owner));const points=parcels.map((q:any)=>q.owner?d.players.find((x:any)=>x.id===q.owner):q).filter(Boolean);const q=points.sort((a:any,b:any)=>dist(a,p)-dist(b,p))[0];if(q){await move(q,p);if(p.id===d.solo&&dist(q,p)<.8)await action()}}}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
