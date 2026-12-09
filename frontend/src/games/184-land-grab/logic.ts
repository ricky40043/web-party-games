import { Round, clamp } from '@/sdk/round-176-base'
export class Logic extends Round {
 areas:number[]=[];rects:{x:number;z:number;w:number;h:number}[]=[];claims:(string|null)[]=[];round=0
 constructor(ids:string[],random:()=>number,duration:number,readonly rounds=5){super(ids,random,duration);this.generate()}
 generate(){this.rects=[{x:-6,z:-4,w:12,h:8}];while(this.rects.length<this.ids.length){this.rects.sort((a,b)=>b.w*b.h-a.w*a.h);const q=this.rects.shift();if(!q)break;const along=q.w>=q.h;const size=along?q.w:q.h;const k=size*(.3+this.random()*.4);this.rects.push(along?{...q,w:k}:{...q,h:k},along?{...q,x:q.x+k,w:q.w-k}:{...q,z:q.z+k,h:q.h-k})}this.areas=this.rects.map(q=>q.w*q.h);this.claims=this.areas.map(()=>null)}
 claim(id:string,slot:number){const p=this.players[id];if(!p||this.over()||p.answered===this.round||!Number.isInteger(slot)||slot<0||slot>=this.areas.length||this.claims[slot]!==null)return false;this.claims[slot]=id;p.answered=this.round;const rank=this.areas.filter(a=>a>this.areas[slot]+1e-8).length;p.score+=[5,3,2,1][Math.min(rank,3)];return true}
 press(id:string,_now:number){const p=this.players[id];if(!p)return false;const i=this.rects.findIndex(q=>p.x>=q.x&&p.x<=q.x+q.w&&p.z>=q.z&&p.z<=q.z+q.h);return this.claim(id,i)}
 step(dt:number,now:number){super.step(dt,now);const round=Math.min(this.rounds-1,Math.floor(now/10));if(round!==this.round){this.round=round;this.generate()}for(const p of Object.values(this.players)){this.move(p,dt,7,6);p.z=clamp(p.z,-3.95,3.95)}}
 over(){return super.over()||this.now>=this.rounds*10}
}
