import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const dist=(a:any,b:any)=>Math.hypot(a.x-b.x,a.z-b.z)
 const move=async(a:any,b:any)=>{const x=a.x-b.x,z=a.z-b.z,m=Math.max(.35,Math.hypot(x,z));await stick.move(x/m,z/m)}
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(p.id===d.solo){const direction=d.pending.some((q:any)=>Math.abs(q.x-p.x)<2)?(p.x>0?-1:1):Math.sin(d.now*1.7);await stick.move(direction,0)}else{const runner=d.players.find((q:any)=>q.id===d.solo);const index=d.crew.indexOf(p.id);if(index===0){await stick.move(Math.max(-1,Math.min(1,(runner.x-d.crabX)/2)),0);if(d.crew.length<=2)await action()}else await action()}}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
