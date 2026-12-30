import {roundOver,sleep,botJoystick,type Bot} from '../helpers'
type XY={x:number;y:number}
const DIRS:[number,number][]=[[0,0],[1,0],[-1,0],[0,1],[0,-1]]
/** 巨方塊還要翻幾次才會壓到這一格 */
const turns=(c:XY,q:XY)=>{const gap=(a:number,b:number)=>Math.ceil(Math.max(0,b-a,a-b-1)/2);return gap(c.x,q.x)+gap(c.y,q.y)}
/** 小方塊往前看三步，選離所有巨方塊最遠的走法（搖桿 y 向下為正） */
function escape(p:XY,cubes:XY[]):[number,number]{
 const value=(c:XY,depth:number):number=>{
  if(c.x<0||c.y<0||c.x>11||c.y>11||cubes.some(q=>turns(c,q)===0))return -99
  const near=cubes.map(q=>turns(c,q)).sort((a,b)=>a-b)
  const here=near[0]*4+(near[1]??0)+(near[2]??0)*.5-Math.hypot(c.x-5.5,c.y-5.5)*.15
  return depth?here*.2+Math.max(...DIRS.map(([x,y])=>value({x:c.x+x,y:c.y+y},depth-1))):here
 }
 const best=DIRS.map(d=>({d,v:value({x:p.x+d[0],y:p.y+d[1]},2)})).sort((a,b)=>b.v-a.v)[0].d
 return [best[0],-best[1]]
}
const bot:Bot=async(page,i,host)=>{const stick=await botJoystick(page),c=host.locator('canvas[data-render-engine="webgl"]').first();try{while(!(await roundOver(page))){const raw=await c.getAttribute('data-preview-cube',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i],solo=d.players.find((v:{id:string})=>v.id===d.solo);if(p&&solo){if(p.id===d.solo){await stick.move(...escape(p,d.players.filter((v:{id:string})=>v.id!==p.id)))}else{const x=solo.x-p.x-.5,y=solo.y-p.y-.5;await stick.move(Math.abs(x)>Math.abs(y)?Math.sign(x):0,Math.abs(x)>Math.abs(y)?0:-Math.sign(y))}}}await sleep(100+i*9)}}finally{await stick.release()}}
export default bot
