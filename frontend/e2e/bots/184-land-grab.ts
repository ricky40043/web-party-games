import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(240)
 const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const dist=(a:any,b:any)=>Math.hypot(a.x-b.x,a.z-b.z)
 const move=async(a:any,b:any)=>{const x=a.x-b.x,z=a.z-b.z,m=Math.max(.35,Math.hypot(x,z));await stick.move(x/m,z/m)}
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(p.answered!==d.round){const i=d.areas.map((a,i)=>({a,i})).filter(v=>!d.claims[v.i]).sort((a,b)=>b.a-a.a)[0]?.i;if(i!==undefined){const b=d.rects[i],q={x:b.x+b.w/2,z:b.z+b.h/2};await move(q,p);if(dist(q,p)<.45)await action()}}else await stick.release()}}await sleep(105+i*8)}}finally{await stick.release()}
}
export default bot
