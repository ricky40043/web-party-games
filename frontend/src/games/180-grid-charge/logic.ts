import { Round, clamp } from '@/sdk/round-176-base'
export class Logic extends Round {
 waves:{axis:number;lane:number;start:number}[]=[]
 constructor(ids:string[],random:()=>number,duration:number,readonly waveMs=2.4){super(ids,random,duration);for(let t=0;t<duration-1;t+=this.waveMs){for(let i=0;i<(t>12?2:1);i++)this.waves.push({axis:Math.floor(random()*2),lane:(Math.floor(random()*5)-2)*2.5,start:t+i*.16})}}
 step(dt:number,now:number){super.step(dt,now);const ps=Object.values(this.players);for(const p of ps){if(p.out)continue;this.move(p,dt,6,5.8);for(const q of ps){if(q===p||q.out)continue;const x=p.x-q.x,z=p.z-q.z,d=Math.hypot(x,z);if(d>0&&d<.65){p.x=clamp(p.x+x/d*.7*dt,-5.8,5.8);p.z=clamp(p.z+z/d*.7*dt,-5.8,5.8)}}for(const w of this.waves){const age=now-w.start;if(age>=1&&age<1.6&&Math.abs((w.axis===0?p.x:p.z)-w.lane)<.74&&now-p.hit>1){p.hp--;p.hit=now;if(p.hp<=0){p.out=true;p.score=now;break}}}if(!p.out)p.score=this.duration}}
 over(){return super.over()||Object.values(this.players).filter(p=>!p.out).length<=1}
}
