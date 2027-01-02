import {RivalRound,clamp} from '@/sdk/round-206-base'
type Item={x:number;z:number;value:number;gone:boolean}
export class Logic extends RivalRound{
 items:Item[]=[];next=.6;stun:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly spawnMs=0.43){super(ids,random,duration);for(const id of ids){
  // 保留每艘船的接物順序，讓相鄰三排的船身錯開。
  this.players[id].x=id===this.solo?0:[-1.25,1.25,0][this.crew.indexOf(id)%3]
  this.players[id].z=this.lane(id);this.stun[id]=0}}
 lane(id:string){return id===this.solo?0:1.05+this.crew.indexOf(id)*.68}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id];if(now>=this.stun[id])p.x=clamp(p.x+p.dx*dt*4.5,-4.6,4.6)}if(now>=this.next){this.items.push({x:(this.random()-.5)*8.6,z:-6,value:this.random()<.2?0:this.random()<.17?3:1,gone:false});this.next=now+this.spawnMs}for(const q of this.items){const old=q.z;q.z+=dt*3.4;for(const id of [this.solo,...this.crew]){const p=this.players[id],z=this.lane(id);if(q.gone||z<old||z>q.z||Math.abs(p.x-q.x)>.65||now<this.stun[id])continue;if(q.value){p.score+=q.value;q.gone=true}else{this.stun[id]=now+.9;p.hit=now}}}this.items=this.items.filter(q=>!q.gone&&q.z<6)}
 private contribution(id:string){return this.players[id].score/(id===this.solo?1:Math.sqrt(this.crew.length))}
 crewScore(){return this.crew.reduce((sum,id)=>sum+this.contribution(id),0)}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.contribution(id)]))}
}
