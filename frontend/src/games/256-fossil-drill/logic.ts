import {PartyRound,dist} from '@/sdk/round-216-base'
export class Logic extends PartyRound{
 path:{x:number;z:number}[]=[];progress:Record<string,number>={};accuracy:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number){super(ids,random,duration);for(let i=0;i<=40;i++){const a=i*Math.PI/20,r=2.8+.5*Math.sin(a*3)+.25*Math.cos(a*5);this.path.push({x:r*Math.cos(a),z:r*Math.sin(a)})}for(const id of ids){Object.assign(this.players[id],this.path[0]);this.progress[id]=0;this.accuracy[id]=0}}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id];if(p.out||this.progress[id]>=40)continue;this.move(p,dt,3.7,4.5);const i=this.progress[id],target=this.path[i+1],d=dist(p,target);if(d<.39){this.progress[id]++;this.accuracy[id]+=1-d/.78;p.score=Math.round(this.accuracy[id]/40*100)}else if(Math.min(...this.path.map(q=>dist(p,q)))>1){p.out=true;p.hit=now}}}
 over(){return super.over()||this.ids.every(id=>this.players[id].out||this.progress[id]>=40)}
}
