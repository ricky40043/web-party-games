import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const PULL:Record<string,[number,number]>={left:[-1,0],right:[1,0],down:[0,1]}
/** 先推到提示方向再按抽布；紅布不按。校正結束後手機版面會移動，所以每拍重新量搖桿位置 */
const bot:Bot=async(page,i,host)=>{
 await sleep(250);let stick=await botJoystick(page),round=-1;const canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(PULL[d.dir]&&d.round!==round){round=d.round;stick=await botJoystick(page).catch(()=>stick);await stick.move(...PULL[d.dir])}if(d.kind!=='trap'&&p.answered!==d.round&&Math.abs(d.now-d.target)<.13)await action()}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
