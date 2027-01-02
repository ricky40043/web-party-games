import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){if(!d.locked.includes(p.id)){const valid=d.options.map((v,k)=>({v,k})).filter(q=>q.v.from===d.edge[p.id]);
    // 同入口的人多於橋塊時，只讓最後一塊重複，逐輪輪替優先順序。
    const group = d.players.filter(q => d.edge[q.id] === d.edge[p.id])
    const order = (group.indexOf(p) + d.round) % group.length
    const t = valid[Math.min(order, valid.length - 1)]?.k ?? 0
    if(p.cursor===t){await stick.release();await action()}else await stick.move(1,0)}else await stick.release()}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
