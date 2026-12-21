import {PartyRound} from '@/sdk/round-216-base'
type Ball={kind:number;station:number;id:number}
export class Logic extends PartyRound{
 balls:Ball[]=[];total=0;nextId=1;spawnAt=.5
 constructor(ids:string[],random:()=>number,duration:number,readonly spawnMs=0.72){super(ids,random,duration);for(const [i,id] of ids.entries()){this.players[id].cursor=i%4}}
 stations(id:string){const i=this.ids.indexOf(id);return this.ids.length<=4?[0,1,2,3].filter(s=>s%this.ids.length===i):[i%4]}
 private selected=[0,0,0,0]
 private pending=new Map<string,number>()
 private turn=[0,1,2,3]
 private changed=[0,0,0,0]
 private offline=new Set<string>()
 available(id:string,now=this.now){
  const s=this.players[id].cursor
  const owner=this.ids[this.turn[s]]
  return !this.offline.has(id)&&(this.ids.length<=4||owner===id||this.offline.has(owner)||now-this.changed[s]>=2)
 }
 front(station:number){return this.balls.filter(b=>b.station===station)[this.selected[station]]}
 axis(id:string,x:number,z:number){
  if(!this.players[id]||this.over())return
  this.offline.delete(id)
  const previous=this.players[id]
  const heldUp=previous.dz<-.5&&Math.abs(previous.dz)>Math.abs(previous.dx)
  super.axis(id,x,z)
  const {dx,dz,cursor:s}=this.players[id]
  if(!heldUp&&dz<-.5&&Math.abs(dz)>Math.abs(dx)){
   const choices=this.stations(id)
   this.players[id].cursor=choices[(choices.indexOf(s)+1)%choices.length]
   this.pending.delete(id)
   return
  }
  if(!this.available(id)){this.pending.delete(id);return}
  if(Math.abs(dx)>.5&&Math.abs(dx)>Math.abs(dz))this.pending.set(id,Math.sign(dx))
  else if(Math.hypot(dx,dz)<.2){
   const n=this.balls.filter(b=>b.station===s).length
   if(n)this.selected[s]=(this.selected[s]+(this.pending.get(id)??0)+n)%n
   this.pending.delete(id)
  }else if(Math.abs(dz)>.5)this.pending.delete(id)
 }
 disconnect(id:string){
  super.disconnect(id)
  this.pending.delete(id)
  this.offline.add(id)
 }
 press(id:string,now:number){this.pending.delete(id);if(!this.can(id,now,.28)||!this.available(id,now))return false;const p=this.players[id],s=p.cursor;if(!this.stations(id).includes(s))return false;const b=this.front(s);if(!b)return false;if(p.dz>.3&&Math.abs(p.dz)>=Math.abs(p.dx)){const good=b.kind===s;this.total+=good?1:-1;p.score+=good?1:-1;this.balls=this.balls.filter(q=>q!==b)}else if(Math.abs(p.dx)>.3){const next=s+Math.sign(p.dx);if(next<0||next>3||this.balls.filter(q=>q.station===next).length>=4)return false;b.station=next;this.balls=this.balls.filter(q=>q!==b);this.balls.push(b)}else return false;p.last=now
  this.selected[s]=0
  const partner=this.ids.indexOf(id)===s?s+4:s
  this.turn[s]=partner<this.ids.length?partner:s
  this.changed[s]=now
  return true}
 step(dt:number,now:number){super.step(dt,now);if(now>=this.spawnAt){const s=Math.floor(this.random()*4);if(this.balls.filter(q=>q.station===s).length<4)this.balls.push({kind:Math.floor(this.random()*4),station:s,id:this.nextId++});this.spawnAt=now+this.spawnMs }
 }
}
