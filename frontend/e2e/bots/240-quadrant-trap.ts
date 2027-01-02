import {roundOver,sleep,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const dist=(a:any,b:any)=>Math.hypot(a.x-b.x,a.z-b.z)
 const move=async(a:any,b:any)=>{const x=a.x-b.x,z=a.z-b.z,m=Math.max(.35,Math.hypot(x,z));await stick.move(x/m,z/m)}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(p.out||d.settled)await stick.release();else{// 紅區每秒轉 1.8 格，第 11 秒鎖定。預留移動時間，避免追著剛離開的紅區跑。
 const t = d.now - d.round * 12
 const turns = Math.floor(Math.min(11, t + .8) * 1.8) - Math.floor(t * 1.8)
 const danger = d.danger.map((v: number) => (v + turns) % 4)
 const q=[0,1,2,3].filter(v=>!danger.includes(v)).map(v=>({x:Math.sin((v+.5)*Math.PI/2)*3.5,z:Math.cos((v+.5)*Math.PI/2)*3.5})).sort((a,b)=>dist(a,p)-dist(b,p))[0];if(q&&dist(q,p)>.2)await move(q,p);else await stick.release()}}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
