import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 let prev=-1,observed:Record<number,any>={}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(prev!==d.round){prev=d.round;observed={}}for(const q of d.visible)if(q.kind>=0)observed[q.i]=q;if(!d.answered.includes(p.id)&&d.phase<11.8){const a=Object.values(observed);let target=-1;if(a.length===d.size){const q=a.find(v=>v.small||a.filter(w=>w.kind===v.kind).length===1);if(q)target=q.i}if(target>=0||d.phase>10){if(target<0)target=i%d.size;if(p.cursor===target){await stick.release();await action()}else await stick.move(1,0)}}else await stick.release()}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
