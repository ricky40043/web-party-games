import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const dist=(a:any,b:any)=>Math.hypot(a.x-b.x,a.z-b.z)
 const move=async(a:any,b:any)=>{const x=a.x-b.x,z=a.z-b.z,m=Math.max(.35,Math.hypot(x,z));await stick.move(x/m,z/m)}
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){const b=d.boards[p.id];if(p.out)await stick.release();else if(b.held.length){const color=b.held[0].color;const candidates=b.cols.map((c:any[],j:number)=>({j,n:c.filter(v=>v.color===color).length,open:c.length+b.held.length<=9})).filter((q:any)=>q.open).sort((a:any,b:any)=>b.n-a.n);const q=candidates[0];if(q){if(b.cx===q.j){await stick.release();await action()}else await stick.move(Math.sign(q.j-b.cx),0)}}else{const c=b.cols[b.cx],q=c[b.cy];if(q&&!q.star){await stick.release();await action()}else if(c.some((v:any)=>!v.star)){await stick.move(0,b.cy>0?1:-1)}else await stick.move(b.cx===5?-1:1,0)}}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
