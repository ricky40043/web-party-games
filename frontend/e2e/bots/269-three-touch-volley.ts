import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const dist=(a:any,b:any)=>Math.hypot(a.x-b.x,a.z-b.z)
 const move=async(a:any,b:any)=>{const x=a.x-b.x,z=a.z-b.z,m=Math.max(.35,Math.hypot(x,z));await stick.move(x/m,z/m)}
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){const b=d.ball,s=d.teamOf[p.id],own=b.toZ>0?0:1;if(own===s&&d.now>=d.serveAt){await move({x:b.toX,z:b.toZ},p);if(b.end-d.now<.5&&dist(b,p)<1.1){await stick.move(0,s===0?-1:1);await action()}}else await move({x:(i%3-1)*1.2,z:s===0?2.8:-2.8},p)}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
