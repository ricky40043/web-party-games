import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const dist=(a:any,b:any)=>Math.hypot(a.x-b.x,a.z-b.z)
 const move=async(a:any,b:any)=>{const x=a.x-b.x,z=a.z-b.z,m=Math.max(.35,Math.hypot(x,z));await stick.move(x/m,z/m)}
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(p.out)await stick.release();else{const choices=d.tiles.map((q:any,j:number)=>({...q,x:(j%3-1)*3,z:(Math.floor(j/3)-1)*3})).filter((q:any)=>q.count>=2&&q.openUntil<=d.now);const q=choices.sort((a:any,b:any)=>(dist(a,p)-a.count*.22)-(dist(b,p)-b.count*.22))[0];if(q){if(dist(q,p)>.3)await move(q,p);else await stick.release()}if(d.players.some((v:any)=>v.id!==p.id&&!v.out&&dist(v,p)<1.4))await action()}}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
