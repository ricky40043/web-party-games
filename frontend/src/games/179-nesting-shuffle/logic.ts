import { Round, clamp } from '@/sdk/round-176-base'
export class Logic extends Round {
 target:number; order=[0,1,2,3,4]; swaps:{at:number;a:number;b:number}[]=[]; applied=0; sizes:number[];
 constructor(ids:string[],random:()=>number,duration:number, readonly swapCount = 12){super(ids,random,duration);this.target=Math.floor(random()*5);this.sizes=[1,2,3,4,4];this.sizes[this.target]=5;let at=3;for(let i=0;i<this.swapCount;i++){const a=Math.floor(random()*5),b=(a+1+Math.floor(random()*4))%5;this.swaps.push({at,a,b});at+=1.2-i*.065}for(const p of Object.values(this.players)){p.x=0;p.z=0;p.cursor=2}}
 choose(id:string,slot:number,now:number){const p=this.players[id];if(!p||now<15||this.over()||p.answered>=0||!Number.isInteger(slot)||slot<0||slot>=5)return false;p.answered=slot;p.score=this.order[slot]===this.target?100+Math.max(0,this.duration-now):0;return true}
 press(id:string,now:number){const p=this.players[id];return !!p&&this.choose(id,p.cursor,now)}
 step(dt:number,now:number){super.step(dt,now);while(this.applied<this.swaps.length&&this.swaps[this.applied].at<=now){const {a,b}=this.swaps[this.applied++];[this.order[a],this.order[b]]=[this.order[b],this.order[a]]}if(now>=15)for(const p of Object.values(this.players))if(p.answered<0){p.x=clamp(p.x+p.dx*dt*4,-2,2);p.cursor=Math.round(p.x+2)}}
 over(){return super.over()||Object.values(this.players).every(p=>p.answered>=0)}
}
