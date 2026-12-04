import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(d.settled)await stick.release();else{const s=d.teamOf[p.id],r=d.roles[p.id];if(d.choices[s][r]>=0)await stick.release();else{let found=[0,0];outer:for(let a=0;a<8;a++)for(let b=0;b<8;b++)if((d.shapes[0][a]|d.shapes[1][b])===d.target&&(d.choices[s][0]<0||d.choices[s][0]===a)&&(d.choices[s][1]<0||d.choices[s][1]===b)){found=[a,b];break outer}const target=found[r];if(p.cursor===target){await stick.release();await action()}else await stick.move(1,0)}}}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
