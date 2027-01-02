import {PartyRound} from '@/sdk/round-216-base'
/** 橋塊數：4 人以下 4 塊，5～6 人 6 塊，7～8 人 8 塊；左右入口各半 */
export const tileCount=(players:number)=>players<=4?4:players<=6?6:8
/** 橋塊擺成斜的最大角度 */
export const TILE_TURN=.35
/** 展示用橋塊的位置與大小；兩排玩家時墊高，不被後排平台擋住 */
export function optionLayout(players:number){
 const n=tileCount(players),raised=players>4,gap=raised?2.4:2.1,scale=raised?1.18:1
 return Array.from({length:n},(_,i)=>({x:(i-(n-1)/2)*gap,y:raised?1.68:.08,z:raised?-8.2:-8.4,width:1.55*scale,depth:1.4*scale,scale}))
}
type Tile={from:number;to:number;length:number}
export class Logic extends PartyRound{
 options:Tile[]=[];edge:Record<string,number>={};progress:Record<string,number>={};choices:Record<string,number>={};moveAt:Record<string,number>={};history:Record<string,Tile[]>={};round=0;lastChoices:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly goal=12,readonly tiles=tileCount(ids.length)){super(ids,random,duration);this.options=this.make();for(const id of ids){this.edge[id]=0;this.progress[id]=0;this.moveAt[id]=0;this.history[id]=[]}}
 make(){return Array.from({length:this.tiles},(_,i)=>({from:i%2,to:Math.floor(this.random()*2),length:2+Math.floor(this.random()*2)}))}
 press(id:string,now:number){if(!this.can(id,now,.15)||id in this.choices)return false;this.choices[id]=this.players[id].cursor;this.players[id].last=now;return true}
 settle(){for(const id of this.ids){const k=this.choices[id],q=this.options[k];if(q&&Object.values(this.choices).filter(v=>v===k).length===1&&q.from===this.edge[id]){this.progress[id]+=q.length;this.edge[id]=q.to;this.history[id].push({...q});this.players[id].score=this.progress[id]}}this.lastChoices={...this.choices};this.choices={};this.options=this.make();this.round++}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id];const n=this.tiles,side=Math.abs(p.dx)>=Math.abs(p.dz)
  // 左右換一塊；手機分兩排顯示時，上下換排
  const move=side?Math.abs(p.dx)>.3?Math.sign(p.dx):0:n>4&&Math.abs(p.dz)>.3?n/2:0
  if(!(id in this.choices)&&move&&now>=this.moveAt[id]){p.cursor=(p.cursor+move+n)%n;this.moveAt[id]=now+.2}}while(this.round<7&&now>=(this.round+1)*10&&!this.ids.some(id=>this.progress[id]>=this.goal))this.settle()}
 over(){return super.over()||this.ids.some(id=>this.progress[id]>=this.goal)}
}
