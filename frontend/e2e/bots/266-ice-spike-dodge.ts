import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const dist=(a:any,b:any)=>Math.hypot(a.x-b.x,a.z-b.z)
 const move=async(a:any,b:any)=>{const x=a.x-b.x,z=a.z-b.z,m=Math.max(.35,Math.hypot(x,z));await stick.move(x/m,z/m)}
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(p.out)await stick.release();else{const q=d.spikes.filter(v=>v.at<=d.now).sort((a,b)=>dist(a,p)-dist(b,p))[0];if(q&&dist(q,p)<2.6){await move({x:Math.max(-4.9,Math.min(4.9,p.x+(p.x-q.x)*2)),z:Math.max(-4.9,Math.min(4.9,p.z+(p.z-q.z)*2))},p);if(dist(q,p)<1.4)await action()}else await move({x:Math.sin(d.now*.65+i)*3.8,z:Math.cos(d.now*.65+i)*3.8},p)}}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
