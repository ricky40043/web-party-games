import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const dist=(a:any,b:any)=>Math.hypot(a.x-b.x,a.z-b.z)
 const move=async(a:any,b:any)=>{const x=a.x-b.x,z=a.z-b.z,m=Math.max(.35,Math.hypot(x,z));await stick.move(x/m,z/m)}
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(p.id===d.solo){const dir=Math.floor(d.now/1.5)%4,v=[[0,-1],[1,0],[0,1],[-1,0]][dir];await stick.move(v[0],v[1]);if(!d.attack||d.now>d.attack.end)await action()}else if(p.out)await stick.release();else{const q=d.attack;let dest={x:Math.sin(d.now*.8+i)*3.8,z:Math.cos(d.now*.8+i)*3.8};if(q&&d.now<q.end){if(q.dir===1||q.dir===3)dest={x:p.x,z:Math.round(p.z/3)*3};else dest={x:Math.round(p.x/3)*3,z:p.z}}await move(dest,p)}}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
