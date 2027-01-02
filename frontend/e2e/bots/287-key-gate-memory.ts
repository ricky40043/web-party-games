import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 // 一次只推一格就放手：八人時畫面資料較慢，一直推著會衝過目標格，永遠停不下來
 const step=async(x:number,z:number)=>{await stick.move(x,z);await sleep(110);await stick.release()}
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(d.current===p.id){let target=0;if(d.pick<0){let found=false;for(let k=0;k<d.keyCount&&!found;k++)for(let j=0;j<d.closed.length;j++)if(!d.closed[j]&&!d.failed.includes(k+':'+j)){target=k;found=true;break}}else target=d.closed.findIndex((v,j)=>!v&&!d.failed.includes(d.pick+':'+j));if(target<0)target=0;if(p.cursor===target){await stick.release();await action()}else{const n=d.pick<0?d.keyCount:d.closed.length;await step((target-p.cursor+n)%n<=n/2?1:-1,0)}}else await stick.release()}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
