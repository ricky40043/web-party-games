import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(p.out)await stick.release();else{const b=d.boards[p.id],q=d.pairs[p.id];const options=b.map((col,x)=>({x,n:col.filter(Boolean).length,match:col[9]===q.colors[0]?1:0})).sort((a,b)=>a.n-b.n||b.match-a.match);const target=options[0].x;if(q.x!==target)await stick.move(Math.sign(target-q.x),0);else{await stick.move(0,-1);if((i+Math.floor(d.now))%4===0)await action()}}}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
