import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const dist=(a:any,b:any)=>Math.hypot(a.x-b.x,a.z-b.z)
 const move=async(a:any,b:any)=>{const x=a.x-b.x,z=a.z-b.z,m=Math.max(.35,Math.hypot(x,z));await stick.move(x/m,z/m)}
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(p.id===d.solo){const q=d.players.filter((v:any)=>v.id!==p.id).sort((a:any,b:any)=>dist(a,p)-dist(b,p))[0];if(q){const x=p.x-q.x,z=p.z-q.z;await move({x:Math.max(-5,Math.min(5,p.x+x)),z:Math.max(-5,Math.min(5,p.z+z))},p);if(dist(q,p)<1.6)await action()}}else if(!d.diving){const q=d.players.find((v:any)=>v.id===d.solo);if(q)await move(q,p)}else await stick.move(Math.sin(d.now+i),Math.cos(d.now+i))}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
