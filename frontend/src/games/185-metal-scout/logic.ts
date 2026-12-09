import { Round, clamp } from '@/sdk/round-176-base'
export class Logic extends Round {
 sites:{x:number;z:number;value:number;gone:boolean}[]=[]
 constructor(ids:string[],random:()=>number,duration:number,sitesPerPlayer=5){super(ids,random,duration);for(let i=0;i<ids.length*sitesPerPlayer+8;i++){const a=i*2.399963;const d=5.6*Math.sqrt((i+.5)/(ids.length*sitesPerPlayer+8));this.sites.push({x:Math.cos(a)*d,z:Math.sin(a)*d,value:i%6===5?-3:1+Math.floor(random()*3),gone:false})}}
 nearest(id:string){const p=this.players[id];if(!p)return undefined;return this.sites.filter(s=>!s.gone).sort((a,b)=>Math.hypot(a.x-p.x,a.z-p.z)-Math.hypot(b.x-p.x,b.z-p.z))[0]}
 signal(id:string){const p=this.players[id],s=this.nearest(id);return p&&s?clamp(1-Math.hypot(s.x-p.x,s.z-p.z)/2.7,0,1):0}
 press(id:string,now:number){if(!this.ready(id,now,.45))return false;const p=this.players[id],s=this.nearest(id);p.last=now;if(!s||Math.hypot(s.x-p.x,s.z-p.z)>.48)return false;s.gone=true;p.score=Math.max(0,p.score+s.value);return true}
 step(dt:number,now:number){super.step(dt,now);for(const p of Object.values(this.players))this.move(p,dt,5.2,5.8)}
 over(){return super.over()||this.sites.length>0&&this.sites.every(s=>s.gone)}
}
