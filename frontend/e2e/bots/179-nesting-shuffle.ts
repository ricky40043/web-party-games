import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(240)
 const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const dist=(a:any,b:any)=>Math.hypot(a.x-b.x,a.z-b.z)
 const move=async(a:any,b:any)=>{const x=a.x-b.x,z=a.z-b.z,m=Math.max(.35,Math.hypot(x,z));await stick.move(x/m,z/m)}
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 let lastX=NaN
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(d.now>=15&&p.answered<0){const target=d.order.indexOf(d.target);const x=target-2;if(Math.abs(p.x-x)<.4){await stick.release();/* 畫面有延遲：確定停穩在這一格才確認 */if(p.x===lastX&&p.cursor===target)await action()}else await stick.move(Math.max(-.6,Math.min(.6,(x-p.x)*.8)),0);lastX=p.x}}}await sleep(105+i*8)}}finally{await stick.release()}
}
export default bot
