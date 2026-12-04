import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const dist=(a:any,b:any)=>Math.hypot(a.x-b.x,a.z-b.z)
 const move=async(a:any,b:any)=>{const x=a.x-b.x,z=a.z-b.z,m=Math.max(.35,Math.hypot(x,z));await stick.move(x/m,z/m)}
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){const side=d.teamOf[p.id],s=d.teams[side],members=d.players.filter((v:any)=>d.teamOf[v.id]===side).map((v:any)=>v.id),active=members[s.turn%members.length];if(s.stage===0){if(active===p.id)await action()}else if(s.stage===1){const passenger=members.find((j:string)=>!s.crossed.includes(j));if(passenger===p.id&&!s.ride)await action();if(s.ride&&(members.length===1||passenger!==p.id))await stick.move(1,0);else await stick.release()}else if(s.stage===2){if(!s.crossed.includes(p.id)){const q=s.found?s.pipe:Math.floor(d.now*1.3+i)%5;if(q===d.pipeCursor[p.id]){await stick.release();await action()}else await stick.move((q-d.pipeCursor[p.id]+5)%5<=2?1:-1,0)}}else if(s.stage===3&&active===p.id){await stick.move(s.foot===0?-1:1,0);await sleep(85);await action()}}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
