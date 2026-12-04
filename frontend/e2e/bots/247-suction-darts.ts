import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const dist=(a:any,b:any)=>Math.hypot(a.x-b.x,a.z-b.z)
 const move=async(a:any,b:any)=>{const x=a.x-b.x,z=a.z-b.z,m=Math.max(.35,Math.hypot(x,z));await stick.move(x/m,z/m)}
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(p.id===d.solo){const q=d.darts.find(v=>dist(v,p)<1.5);await move(q?{x:p.x+(p.x-q.x)*2,z:p.z+(p.z-q.z)*2}:{x:Math.cos(d.now*.8)*3.6,z:Math.sin(d.now*.8)*3.6},p)}else{const q=d.players.find(v=>v.id===d.solo);if(q){await move(q,p);if(dist(q,p)<.65)await action()}}}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
