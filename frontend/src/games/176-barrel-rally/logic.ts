import { Round, clamp } from '@/sdk/round-176-base'
export class Logic extends Round {
 constructor(ids:string[],random:()=>number,duration:number,readonly finishDistance=60){super(ids,random,duration);ids.forEach((id,i)=>{const p=this.players[id];p.x=(i-(ids.length-1)/2)*1.15;p.z=0})}
 surface(x:number,z:number){const band=Math.floor(z/10);if(band%3===1&&Math.abs(x+3)<1.65||band%3===2&&Math.abs(x-3)<1.65)return .38;if(band%3===0&&band>0&&Math.abs(x)<1.2)return 1.65;return 1}
 step(dt:number,now:number){super.step(dt,now);for(const p of Object.values(this.players)){if(p.finish)continue;p.x=clamp(p.x+p.dx*dt*5,-5.4,5.4);p.z=clamp(p.z+Math.max(0,-p.dz)*8*this.surface(p.x,p.z)*dt,0,this.finishDistance);p.score=p.z;if(p.z>=this.finishDistance){p.finish=Math.max(.001,this.now);p.score=this.finishDistance+this.duration-p.finish}}}
 over(){return super.over()||Object.values(this.players).every(p=>p.finish>0)}
}
