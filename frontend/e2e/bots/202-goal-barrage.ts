import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const dist=(a:any,b:any)=>Math.hypot(a.x-b.x,a.z-b.z)
 const move=async(a:any,b:any)=>{const x=a.x-b.x,z=a.z-b.z,m=Math.max(.35,Math.hypot(x,z));await stick.move(x/m,z/m)}
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(p.id===d.solo){const q=d.shots.filter((v:any)=>!v.gone).sort((a:any,b:any)=>a.land-b.land)[0];if(q){if(Math.abs(q.x-p.x)>.3)await stick.move(Math.sign(q.x-p.x),0);else await stick.release();if(q.high&&q.land-d.now<.35)await action()}}else{const goalie=d.players.find((v:any)=>v.id===d.solo);if(d.charge[p.id]>=0&&d.now-d.charge[p.id]>.4+i*.06)await action();else if(d.charge[p.id]<0){const target=goalie.x>0?-3.9:3.9;if(Math.abs(p.x-target)<.5){await stick.release();await action()}else await stick.move(Math.sign(target-p.x),0)}}}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
