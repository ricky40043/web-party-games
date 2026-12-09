import {TeamsRound,dist} from '@/sdk/round-216-base'
type Crate={x:number;z:number;value:number;owner:string|null;gone:boolean}
export class Logic extends TeamsRound{
 crates:Crate[]=[];count=[0,0]
 constructor(ids:string[],random:()=>number,duration:number,readonly crateLimit=5){super(ids,random,duration);for(let i=0;i<32;i++){const a=i*2.399963,r=4.1*Math.sqrt((i+.5)/32);this.crates.push({x:Math.cos(a)*r,z:Math.sin(a)*r,value:1+Math.floor(random()*9),owner:null,gone:false})}for(const id of ids){const p=this.players[id];p.x=this.teamOf[id]===0?-5:5;p.z=(this.members[this.teamOf[id]].indexOf(id)-(this.members[this.teamOf[id]].length-1)/2)*1.4}}
 held(id:string){return this.crates.find(q=>q.owner===id&&!q.gone)}
 press(id:string,now:number){if(!this.can(id,now,.25))return false;const p=this.players[id],side=this.teamOf[id],q=this.held(id);if(q){q.owner=null;q.x=p.x;q.z=p.z;if(this.count[side]<this.crateLimit&&(side===0?p.x<=-4.6:p.x>=4.6)){q.gone=true;this.count[side]++;p.score+=q.value}p.last=now;return true}if(this.count[side]>=this.crateLimit)return false;const c=this.crates.filter(q=>!q.gone&&!q.owner&&dist(p,q)<=.9).sort((a,b)=>dist(a,p)-dist(b,p))[0];if(!c)return false;c.owner=id;p.last=now;return true}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids)this.move(this.players[id],dt,this.held(id)?3.7:4.9,5.8)}
 over(){return super.over()||this.count.every(n=>n>=this.crateLimit)}
}
