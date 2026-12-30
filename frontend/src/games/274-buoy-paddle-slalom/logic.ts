import {TeamsRound,clamp,dist} from '@/sdk/round-216-base'
export const FISH_DISTANCE = 88
type Boat={x:number;z:number;angle:number;speed:number;hit:number}
export class Logic extends TeamsRound{
 constructor(ids:string[],random:()=>number,duration:number,readonly finishDistance=101){super(ids,random,duration)}
 boats:Boat[]=[{x:0,z:0,angle:0,speed:0,hit:-99},{x:0,z:0,angle:0,speed:0,hit:-99}];buoys=Array.from({length:12},(_,i)=>({x:Math.sin(i*1.7)*2.4,z:8+i*7}))
 side(id:string){const m=this.members[this.teamOf[id]];return m.length===1?(this.players[id].dx<0?-1:1):m.indexOf(id)%2===0?-1:1}
 press(id:string,now:number){if(!this.can(id,now,.25))return false;const s=this.teamOf[id],q=this.boats[s],p=this.players[id];p.last=now;const side=this.side(id),n=Math.max(1,this.members[s].filter(j=>this.side(j)===side).length);q.speed=Math.min(8,q.speed+.75/n);q.angle=clamp(q.angle+side*.14/n,-1.15,1.15);return true}
 fish(now=this.now){return {x:Math.sin(now*1.6)*2.3,z:FISH_DISTANCE}}
 step(dt:number,now:number){super.step(dt,now);for(let s=0;s<2;s++){const q=this.boats[s];q.speed=Math.max(0,q.speed-dt*.9);q.angle*=Math.exp(-dt*.45);q.x=clamp(q.x+Math.sin(q.angle)*q.speed*dt,-3.5,3.5);q.z+=Math.cos(q.angle)*q.speed*dt;if(now-q.hit>.9&&[...this.buoys,this.fish(now)].some(v=>dist(q,v)<1.1)){q.speed*=.3;q.hit=now}for(const id of this.members[s])this.players[id].score=Math.min(this.finishDistance,q.z)}}
 over(){return super.over()||this.boats.some(q=>q.z>=this.finishDistance)}
 /** 結算說明顯示全隊的實際距離；分數為了讓人數不同的隊公平，會除以人數，直接顯示會像是輸的隊比較高 */
 details(){return Object.fromEntries(this.ids.map(id=>{const s=this.teamOf[id],z=this.boats[s].z,team=s===0?'紅隊':'藍隊';return [id,z>=this.finishDistance?`${team} ${this.finishDistance} 米・${this.now.toFixed(1)} 秒抵達`:`${team} ${(Math.floor(z*10)/10).toFixed(1)} 米`]}))}
 scores(){return this.teamScores(this.boats.map(q=>Math.min(this.finishDistance,q.z)))}
}
