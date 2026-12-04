import {roundOver,sleep,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const dist=(a:any,b:any)=>Math.hypot(a.x-b.x,a.z-b.z)
 const move=async(a:any,b:any)=>{const x=a.x-b.x,z=a.z-b.z,m=Math.max(.35,Math.hypot(x,z));await stick.move(x/m,z/m)}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(d.carry[p.id]>=0){await move(Math.abs(p.x)>3.25?{x:p.x<0?-3.0:3.0,z:0}:{x:0,z:0},p)}else{const free=d.crystals.filter(q=>!q.gone&&!q.owner),basic=free.find(q=>q.gate<0);if(basic)await move(basic,p);else{const q=free.find(q=>q.gate>=0);if(q){const h=d.players.findIndex(v=>v.id===p.id),pad=d.pads[q.gate];if(h===0)await move(pad,p);else if(d.open[q.gate]){const dest=Math.abs(p.x)<3.25?{x:q.gate===0?-3.5:3.5,z:0}:q;await move(dest,p)}else await move({x:q.gate===0?-2.9:2.9,z:0},p)}}}}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
