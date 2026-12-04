import {roundOver,sleep,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const dist=(a:any,b:any)=>Math.hypot(a.x-b.x,a.z-b.z)
 const move=async(a:any,b:any)=>{const x=a.x-b.x,z=a.z-b.z,m=Math.max(.35,Math.hypot(x,z));await stick.move(x/m,z/m)}
 
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(p.id===d.solo)await stick.move(Math.sin(d.now*.85)>0?1:-1,0);else if(p.out)await stick.release();else{const points=Array.from({length:12},(_,j)=>({x:Math.cos(j*Math.PI/6)*4,z:Math.sin(j*Math.PI/6)*4}));const q=points.filter(q=>d.holes.every((h:any)=>dist(q,h)>h.r+.45)).sort((a,b)=>dist(a,p)-dist(b,p))[0];if(q&&dist(q,p)>.3)await move(q,p);else await stick.release()}}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
