import {PartyRound,clamp,dist} from '@/sdk/round-216-base'
type Chest={x:number;z:number;value:number;owner:string|null;gone:boolean}
export class Logic extends PartyRound{
 chests:Chest[]=[];carry:Record<string,number>={};air:Record<string,number>={};boost:Record<string,number>={};stun:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly airSeconds=12){super(ids,random,duration);for(let i=0;i<25;i++)this.chests.push({x:(i%9-4)*1.18,z:3.3+Math.floor(i/9)*.7,value:[1,3,5][i%3],owner:null,gone:false});for(const [i,id] of ids.entries()){const p=this.players[id];p.x=(i-(ids.length-1)/2)*1.1;p.z=-4.8;this.carry[id]=-1;this.air[id]=this.airSeconds;this.boost[id]=-99;this.stun[id]=0}}
 fish(i:number,now=this.now){return {x:Math.sin(now*(.65+i*.16)+i*2.1)*4.8,z:-2+i*1.8+Math.cos(now*.6+i)*.5}}
 press(id:string,now:number){if(!this.can(id,now,.24))return false;this.boost[id]=now+.3;this.players[id].last=now;return true}
 drop(id:string){const k=this.carry[id];if(k>=0){const q=this.chests[k],p=this.players[id];q.owner=null;q.x=p.x;q.z=clamp(p.z,1,4.8);this.carry[id]=-1}}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id];if(now<this.stun[id])continue;this.move(p,dt,(this.carry[id]>=0?2.8:3.8)+(now<this.boost[id]?1.5:0),5.2);p.z=clamp(p.z,-4.8,4.8);if(p.z<=-4.4){this.air[id]=this.airSeconds;const k=this.carry[id];if(k>=0){const q=this.chests[k];p.score+=q.value;q.gone=true;q.owner=null;this.carry[id]=-1}continue}this.air[id]-=dt;if(this.air[id]<=0){this.drop(id);p.z=-4.8;this.air[id]=this.airSeconds;this.stun[id]=now+.8;continue}if([0,1,2].some(i=>dist(p,this.fish(i,now))<.65)){this.drop(id);this.stun[id]=now+.8;p.hit=now;continue}if(this.carry[id]<0){const k=this.chests.findIndex(q=>!q.gone&&!q.owner&&dist(p,q)<.6);if(k>=0){this.carry[id]=k;this.chests[k].owner=id}}}}
 disconnect(id:string){super.disconnect(id);if(this.players[id])this.drop(id)}
 over(){return super.over()||this.chests.every(q=>q.gone)}
}
