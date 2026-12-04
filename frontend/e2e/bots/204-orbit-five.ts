import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const dist=(a:any,b:any)=>Math.hypot(a.x-b.x,a.z-b.z)
 const move=async(a:any,b:any)=>{const x=a.x-b.x,z=a.z-b.z,m=Math.max(.35,Math.hypot(x,z));await stick.move(x/m,z/m)}
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){const b=d.boards[p.id];if(p.out)await stick.release();else{const choices=b.cells.map((c:number[],j:number)=>({j,n:c.filter(v=>v===b.next).length+b.cells[(j+7)%8].filter((v:number)=>v===b.next).length+b.cells[(j+1)%8].filter((v:number)=>v===b.next).length,open:c.includes(-1)})).filter((v:any)=>v.open).sort((a:any,b:any)=>b.n-a.n);if(choices.length){const q=choices[0].j,delta=(q-b.cursor+8)%8;if(delta===0){await stick.release();await action()}else await stick.move(delta<=4?1:-1,0)}}}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
