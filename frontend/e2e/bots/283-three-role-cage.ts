import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const dist=(a:any,b:any)=>Math.hypot(a.x-b.x,a.z-b.z)
 const move=async(a:any,b:any)=>{const x=a.x-b.x,z=a.z-b.z,m=Math.max(.35,Math.hypot(x,z));await stick.move(x/m,z/m)}
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(p.id===d.solo){const q=d.cage;await move({x:Math.max(-4.7,Math.min(4.7,p.x+(p.x-q.x)*2+Math.sin(d.now+i))),z:Math.max(-4.7,Math.min(4.7,p.z+(p.z-q.z)*2+Math.cos(d.now+i)))},p);if(dist(q,p)<2)await action()}else{const q=d.players.find(v=>v.id===d.solo),r=d.roles[p.id];const dx=q.x-d.cage.x,dz=q.z-d.cage.z;await stick.move([0,3].includes(r)?Math.max(-1,Math.min(1,dx)):0,[1,3,4].includes(r)?Math.max(-1,Math.min(1,dz)):0);if([2,3,4].includes(r)&&dist(q,d.cage)<.65&&d.now>=d.readyAt)await action()}}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
