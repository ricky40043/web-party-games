import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const dist=(a:any,b:any)=>Math.hypot(a.x-b.x,a.z-b.z)
 const move=async(a:any,b:any)=>{const x=a.x-b.x,z=a.z-b.z,m=Math.max(.35,Math.hypot(x,z));await stick.move(x/m,z/m)}
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(p.id===d.solo){const o=d.obstacles.find((q:any)=>!q.hit&&q.at>d.distance&&q.at-d.distance<6);if(o){await stick.move(o.x<=0?.8:-.8,-1);if(o.at-d.distance<2.4)await action()}else await stick.move(-p.x*.5,-1)}else{if(Math.hypot(p.x,p.z)>.4)await move({x:0,z:0},p);else{await stick.release();await action()}}}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
