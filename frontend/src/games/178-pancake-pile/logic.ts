import { Round } from '@/sdk/round-176-base'
export class Logic extends Round {
 pancakes:{id:number;x:number;z:number;level:number;value:number;gone:boolean}[]=[]
 constructor(ids:string[],random:()=>number,duration:number,readonly plateExtra=3){super(ids,random,duration);const n=ids.length+this.plateExtra;for(let i=0;i<n;i++){const a=i*2*Math.PI/n;const x=Math.cos(a)*3.8,z=Math.sin(a)*3.8;for(let j=0;j<3;j++)this.pancakes.push({id:i*3+j,x,z,level:j,value:j===0&&i%2===0||random()<.12?3:1,gone:false})}}
 exposed(id:number){const b=this.pancakes[id];return !!b&&!b.gone&&!this.pancakes.some(q=>!q.gone&&q.x===b.x&&q.z===b.z&&q.level>b.level)}
 take(id:string,which:number,now:number){if(!this.ready(id,now,.16)||!this.exposed(which))return false;const p=this.players[id],b=this.pancakes[which];if(Math.hypot(p.x-b.x,p.z-b.z)>1.15)return false;b.gone=true;p.last=now;p.score+=b.value;return true}
 press(id:string,now:number){const p=this.players[id];if(!p)return false;const b=this.pancakes.filter(q=>this.exposed(q.id)).sort((a,b)=>Math.hypot(a.x-p.x,a.z-p.z)-Math.hypot(b.x-p.x,b.z-p.z))[0];return !!b&&this.take(id,b.id,now)}
 step(dt:number,now:number){super.step(dt,now);for(const p of Object.values(this.players))this.move(p,dt,7)}
 over(){return super.over()||this.pancakes.length>0&&this.pancakes.every(b=>b.gone)}
}
