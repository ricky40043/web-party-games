import {PartyRound} from '@/sdk/round-216-base'
type Tile={from:number;to:number;length:number}
export class Logic extends PartyRound{
 options:Tile[]=[];edge:Record<string,number>={};progress:Record<string,number>={};choices:Record<string,number>={};moveAt:Record<string,number>={};history:Record<string,Tile[]>={};round=0;lastChoices:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly goal=12){super(ids,random,duration);this.options=this.make();for(const id of ids){this.edge[id]=0;this.progress[id]=0;this.moveAt[id]=0;this.history[id]=[]}}
 make(){return Array.from({length:4},(_,i)=>({from:i%2,to:Math.floor(this.random()*2),length:2+Math.floor(this.random()*2)}))}
 press(id:string,now:number){if(!this.can(id,now,.15)||id in this.choices)return false;this.choices[id]=this.players[id].cursor;this.players[id].last=now;return true}
 settle(){for(const id of this.ids){const k=this.choices[id],q=this.options[k];if(q&&Object.values(this.choices).filter(v=>v===k).length===1&&q.from===this.edge[id]){this.progress[id]+=q.length;this.edge[id]=q.to;this.history[id].push({...q});this.players[id].score=this.progress[id]}}this.lastChoices={...this.choices};this.choices={};this.options=this.make();this.round++}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id];if(!(id in this.choices)&&Math.abs(p.dx)>.3&&now>=this.moveAt[id]){p.cursor=(p.cursor+Math.sign(p.dx)+4)%4;this.moveAt[id]=now+.2}}while(this.round<7&&now>=(this.round+1)*10&&!this.ids.some(id=>this.progress[id]>=this.goal))this.settle()}
 over(){return super.over()||this.ids.some(id=>this.progress[id]>=this.goal)}
}
