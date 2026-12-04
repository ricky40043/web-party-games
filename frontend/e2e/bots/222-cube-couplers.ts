import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{
 await sleep(250);const stick=await botJoystick(page),canvas=host.locator('canvas[data-render-engine="webgl"]').first()
 const action=async()=>{await tap(page,'btn-action').catch(()=>{})}
 try{while(!(await roundOver(page))){const raw=await canvas.getAttribute('data-preview-batch',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p){const s=d.puzzles[d.teamOf[p.id]],h=d.half[p.id],a=h===0?s.a:s.b,b=h===0?s.b:s.a,sign=h===0?-1:1,mod=(v:number)=>(v%4+4)%4;const x=mod(b[0]+sign*s.target[0]-a[0]),z=mod(b[1]+sign*s.target[1]-a[1]);if(d.now<s.at||s.score>=3||!x&&!z)await stick.release();else await stick.move(x?(x<=2?1:-1):0,x?0:(z<=2?1:-1))}}await sleep(115+i*7)}}finally{await stick.release()}
}
export default bot
