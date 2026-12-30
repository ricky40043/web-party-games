import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);let stick=await botJoystick(page),beat=-1;const canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){const b=d.beat,v=[[0,-1],[0,1],[-1,0],[1,0]][b.dir];if(beat!==d.beatIndex){beat=d.beatIndex;stick=await botJoystick(page).catch(()=>stick)}await stick.move(v[0],v[1]);if(!d.used[p.id].includes(d.beatIndex)&&Math.abs(d.now-b.at)<.15)await action()}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
