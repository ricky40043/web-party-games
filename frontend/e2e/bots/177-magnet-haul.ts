import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(240)
 const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const dist=(a:any,b:any)=>Math.hypot(a.x-b.x,a.z-b.z)
 const move=async(a:any,b:any)=>{const x=a.x-b.x,z=a.z-b.z,m=Math.max(.35,Math.hypot(x,z));await stick.move(x/m,z/m)}
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){const q=p.cargo.length>=2?{x:p.homeX,z:p.homeZ}:d.balls.filter(b=>!b.gone&&!b.owner&&b.y<=1.7).sort((a,b)=>dist(a,p)-dist(b,p))[0]??{x:p.homeX,z:p.homeZ};await move(q,p);if(dist(q,p)<1.05)await action()}}await sleep(105+i*8)}}finally{await stick.release()}
}
export default bot
