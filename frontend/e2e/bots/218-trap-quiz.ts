import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 const grid=async(target:number,cursor:number,cols:number)=>{if(target===cursor){await stick.release();await action()}else{const x=target%cols-cursor%cols,z=Math.floor(target/cols)-Math.floor(cursor/cols);await stick.move(x?Math.sign(x):0,x?0:Math.sign(z))}}
 let prevRound=-1
 const seen=new Set<number>()
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(prevRound!==d.round){prevRound=d.round;seen.clear()}if(d.phase<5&&d.shown>=0){const key=Math.floor(d.phase*10);if(!seen.has(key))seen.add(key)}if(p.out)await stick.release();else if(p.id===d.solo&&d.phase>=5&&d.phase<9){await grid(i%3,p.cursor,3)}else if(p.id!==d.solo&&d.phase>=9&&d.phase<14){await grid((i+d.round)%5,p.cursor,3)}else await stick.release()}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
