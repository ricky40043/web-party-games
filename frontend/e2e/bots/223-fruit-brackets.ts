import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 const grid=async(target:number,cursor:number,cols:number)=>{if(target===cursor){await stick.release();await action()}else{const x=target%cols-cursor%cols,z=Math.floor(target/cols)-Math.floor(cursor/cols);await stick.move(x?Math.sign(x):0,x?0:Math.sign(z))}}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(!d.settled){const role=d.roles[p.id],side=d.teamOf[p.id];if(role>=0){let at=-1;for(let y=0;y<4&&at<0;y++)for(let x=0;x<5&&at<0;x++){const k=y*6+x;if([d.board[k],d.board[k+1],d.board[k+6],d.board[k+7]].every((v,j)=>v===d.pattern[j]))at=k}if(at>=0){const target=at+(role?7:0);if(d.locks[side][role]===target)await stick.release();else await grid(target,p.cursor,6)}}}else await stick.release()}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
