import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const dist=(a:any,b:any)=>Math.hypot(a.x-b.x,a.z-b.z)
 const move=async(a:any,b:any)=>{const x=a.x-b.x,z=a.z-b.z,m=Math.max(.35,Math.hypot(x,z));await stick.move(x/m,z/m)}
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){const s=p.id===d.solo?0:1,blocks=d.blocks[s],alive=blocks.map((v:boolean,j:number)=>v?j:-1).filter((j:number)=>j>=0);if(alive.length){const q=alive.sort((a:number,b:number)=>dist({x:a%6,z:Math.floor(a/6)},p)-dist({x:b%6,z:Math.floor(b/6)},p))[0];const target={x:q%6,z:Math.floor(q/6)};if(dist(target,p)<.38){await stick.release();await action()}else await move(target,p)}}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
