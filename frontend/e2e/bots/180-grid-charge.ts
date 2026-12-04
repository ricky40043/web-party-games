import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(240)
 const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const dist=(a:any,b:any)=>Math.hypot(a.x-b.x,a.z-b.z)
 const move=async(a:any,b:any)=>{const x=a.x-b.x,z=a.z-b.z,m=Math.max(.35,Math.hypot(x,z));await stick.move(x/m,z/m)}
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){let x=0,z=0;for(const w of d.waves){if(d.now-w.start>=0&&d.now-w.start<1.6){if(w.axis===0&&Math.abs(p.x-w.lane)<1.3)x+=p.x>=w.lane?1:-1;if(w.axis===1&&Math.abs(p.z-w.lane)<1.3)z+=p.z>=w.lane?1:-1}}if(Math.abs(p.x)>5)x=-Math.sign(p.x);if(Math.abs(p.z)>5)z=-Math.sign(p.z);await stick.move(Math.max(-1,Math.min(1,x)),Math.max(-1,Math.min(1,z)))}}await sleep(105+i*8)}}finally{await stick.release()}
}
export default bot
