import { nearest } from '@/sdk/nearest'
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:0))
type P={x:number;y:number;dx:number;dy:number;level:number;score:number;outUntil:number}
type Item={x:number;y:number;level:number;kind:number}
export class Logic{
 ids:string[];players:Record<string,P>;items:Item[]=[];duration:number;random:()=>number;next=0;now=0;wide=5
 constructor(ids:string[],random:()=>number,duration:number,readonly spawnMs=0.68){this.ids=ids;this.random=random;this.duration=duration;this.wide=Math.max(5,ids.length-1)*.9;this.players=Object.fromEntries(ids.map((id,i)=>[id,{x:i===0?0:(i-ids.length/2)*1.2,y:0,dx:0,dy:0,level:i===0?0:1,score:0,outUntil:0}]))}
 axis(id:string,x:number,y:number){const p=this.players[id];if(p){p.dx=clamp(x,-1,1);p.dy=clamp(y,-1,1)}}
 press(_id:string,_now:number){return false}
 step(dt:number,now:number){this.now=now;if(now>=this.duration)return;if(now>=this.next){this.next=now+this.spawnMs;for(let i=0;i<this.ids.length;i++){const level=i===0?0:1,width=level?this.wide:2.4;this.items.push({x:(this.random()-.5)*width*1.8,y:4.3,level,kind:this.random()<.2?0:this.random()<.18?5:1})}}for(const id of this.ids){const p=this.players[id];if(p.outUntil){if(now<p.outUntil)continue;p.outUntil=0;p.x=p.y=0}const n=Math.max(1,Math.hypot(p.dx,p.dy));p.x+=p.dx*4.6*dt/n;p.y+=(p.dy*4.6-1.4)*dt/n;const limit=p.level?this.wide:2.4;if(Math.abs(p.x)>limit||Math.abs(p.y)>4){p.outUntil=now+2;continue}}for(const item of this.items){item.y-=2.6*dt;const id=nearest(this.ids,id=>{const p=this.players[id],d=Math.hypot(item.x-p.x,item.y-p.y);if(!p.outUntil&&p.level===item.level&&d<.65)return d},this.random);if(!id)continue;const p=this.players[id];if(item.kind>0){p.score+=item.kind;item.y=-20}else{p.x+=(p.x>=item.x?1:-1)*.55;p.y-=.55;item.y=-20;if(Math.abs(p.x)>(p.level?this.wide:2.4)||Math.abs(p.y)>4)p.outUntil=now+2}}this.items=this.items.filter(o=>o.y>=-4.5)}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].score]))}
}