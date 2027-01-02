import {PartyRound,clamp,dist} from '@/sdk/round-216-base'
export class Logic extends PartyRound{
 path:{x:number;z:number}[]=[];progress:Record<string,number>={};accuracy:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly sampleCount=40){super(ids,random,duration);for(let i=0;i<=this.sampleCount;i++){const a=i*2*Math.PI/this.sampleCount,r=2.8+.5*Math.sin(a*3)+.25*Math.cos(a*5);this.path.push({x:r*Math.cos(a),z:r*Math.sin(a)})}for(const id of ids){Object.assign(this.players[id],this.path[0]);this.progress[id]=0;this.accuracy[id]=0}}
 /** 到達第 i+1 點時離輪廓線多遠。量線而不是量點，因為進入提示點範圍的瞬間離點的距離人人都差不多。 */
 private offset(p:{x:number;z:number},i:number){
  let best=Infinity
  for(const k of [i,i+1]){
   const a=this.path[k],b=this.path[k+1]
   if(!b)continue
   const dx=b.x-a.x,dz=b.z-a.z,u=clamp(((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz),0,1)
   best=Math.min(best,dist(p,{x:a.x+dx*u,z:a.z+dz*u}))
  }
  return best
 }
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id];if(p.out||this.progress[id]>=this.sampleCount)continue;this.move(p,dt,3.7,4.5);const i=this.progress[id],target=this.path[i+1],d=dist(p,target);if(d<.39){this.progress[id]++;this.accuracy[id]+=1-this.offset(p,i)/.78;p.score=Math.round(this.accuracy[id]/this.sampleCount*100)}else if(Math.min(...this.path.map(q=>dist(p,q)))>1){p.out=true;p.hit=now}}}
 over(){return super.over()||this.ids.every(id=>this.players[id].out||this.progress[id]>=this.sampleCount)}
}
