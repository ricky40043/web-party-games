import {PartyRound,clamp,dist} from '@/sdk/round-216-base'
type Target={x:number;z:number;value:number;gone:boolean}
export class Logic extends PartyRound{
 ball={x:-5.8,z:0,vz:0};targets:Target[]=[];round=0;total=0
 constructor(ids:string[],random:()=>number,duration:number,readonly rounds=3){super(ids,random,duration);for(let i=0;i<32;i++)this.targets.push({x:-4.8+i%8*1.37,z:-2.5+Math.floor(i/8)*1.65+(random()-.5)*.3,value:i%7===0?3:1,gone:false})}
 station(id:string){return -5+10*(this.ids.indexOf(id)+.5)/this.ids.length}
 press(id:string,now:number){if(!this.can(id,now,.22))return false;this.players[id].last=now;if(Math.abs(this.ball.x-this.station(id))<2.1)this.ball.vz-=1.3/Math.sqrt(this.ids.length);return true}
 step(dt:number,now:number){super.step(dt,now);const r=Math.min(this.rounds-1,Math.floor(now/15));if(r!==this.round){this.round=r;this.ball={x:-5.8,z:0,vz:0}}this.ball.x=clamp(this.ball.x+dt*.8,-5.8,5.8);this.ball.vz=clamp((this.ball.vz+dt*.65)*Math.exp(-dt*.55),-3,2);this.ball.z=clamp(this.ball.z+this.ball.vz*dt,-3,3);for(const q of this.targets)if(!q.gone&&dist(q,this.ball)<.62){q.gone=true;this.total+=q.value}for(const id of this.ids)this.players[id].score=this.total/this.ids.length}
 over(){return super.over()||this.now>=this.rounds*15}
}
