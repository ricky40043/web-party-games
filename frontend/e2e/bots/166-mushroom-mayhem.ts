import {roundOver,sleep,tap,botJoystick,type Bot} from '../helpers'
const bot:Bot=async(page,i,host)=>{const stick=await botJoystick(page),c=host.locator('canvas[data-render-engine="webgl"]').first();try{while(!(await roundOver(page))){const raw=await c.getAttribute('data-preview-mush',{timeout:500}).catch(()=>null);if(raw){const d=JSON.parse(raw),p=d.players[i];if(p&&!p.out){const dist=(v:{x:number;y:number})=>Math.hypot(v.x-p.x,v.y-p.y),others=d.players.filter((v:{id:string;out:boolean})=>v.id!==p.id&&!v.out)
 let q:{x:number;y:number}|null=null
 if(d.giant===p.id)q=others.sort((a:{x:number;y:number},b:{x:number;y:number})=>dist(a)-dist(b))[0]
 else if(d.giant){const g=d.players.find((v:{id:string})=>v.id===d.giant)
  // 巨人只會直衝：站到離它兩軸都遠的角落；同一條線上先側移
  if(g){const ax=p.x-g.x,ay=p.y-g.y,side=(v:number,at:number)=>(v||(i%2?1:-1))>0?(at>6?-1:1):(at<-6?1:-1);q=Math.abs(ax)<Math.abs(ay)?{x:p.x+side(ax,p.x)*3,y:p.y}:{x:p.x,y:p.y+side(ay,p.y)*3}}}
 // 道具或方塊只讓最近的兩人去，其他人留在外圈散開，免得擠成一團被巨人一次撞光
 else{const near=(b:{x:number;y:number})=>others.filter((v:{x:number;y:number})=>Math.hypot(v.x-b.x,v.y-b.y)<dist(b)).length<2
  const goals=(d.power?[d.power]:d.blocks.filter((b:{broken:boolean})=>!b.broken)).filter(near).sort((a:{x:number;y:number},b:{x:number;y:number})=>dist(a)-dist(b))
  const angle=i*2*Math.PI/d.players.length;q=goals[0]??{x:Math.cos(angle)*5.5,y:Math.sin(angle)*5.5}}
 if(q){const x=q.x-p.x,y=q.y-p.y,n=Math.max(1,Math.hypot(x,y));await stick.move(x/n,-y/n);if(Math.hypot(x,y)<1.1&&!d.giant&&!d.power)await tap(page,'btn-action').catch(()=>{})}}}await sleep(100+i*9)}}finally{await stick.release()}}
export default bot
