import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 // 一次只推一格就放手：八人時畫面資料較慢，一直推著會衝過目標格，永遠停不下來
 const step=async(x:number,z:number)=>{await stick.move(x,z);await sleep(110);await stick.release()}
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 const grid=async(target:number,cursor:number,cols:number)=>{if(target===cursor){await stick.release();await action()}else{const x=target%cols-cursor%cols,z=Math.floor(target/cols)-Math.floor(cursor/cols);await step(x?Math.sign(x):0,x?0:Math.sign(z))}}
 let prev=-1,cards:number[]=[],swapped=0
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(prev!==d.round){prev=d.round;cards=[];swapped=0}if(d.initial.length===6){cards=[...d.initial];swapped=0}while(cards.length===6&&swapped<d.swaps.length){const [a,b]=d.swaps[swapped++];[cards[a],cards[b]]=[cards[b],cards[a]]}if(d.phase>=5&&d.phase<9&&!(p.id in d.choices)){const target=cards.indexOf(d.target[p.id]);if(target>=0)await grid(target,p.cursor,3)}else await stick.release()}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
