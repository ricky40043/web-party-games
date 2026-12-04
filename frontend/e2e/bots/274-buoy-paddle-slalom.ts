import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){const q=d.boats[d.teamOf[p.id]],near=[...d.buoys,d.fish].find(v=>v.z>q.z&&v.z-q.z<5&&Math.abs(v.x-q.x)<1.4);const target=near?(near.x>=q.x?-1:1):Math.abs(q.x)>.8?-Math.sign(q.x):0;const side=target===0?-Math.sign(q.angle||1):target;if(d.players.filter(v=>d.teamOf[v.id]===d.teamOf[p.id]).length===1){await stick.move(side,0);await action()}else if(side===d.sides[p.id]||Math.abs(q.angle)<.15)await action()}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
