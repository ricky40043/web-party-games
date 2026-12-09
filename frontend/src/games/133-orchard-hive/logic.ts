export const TURN=2.8
export const REVEAL=.72
export const FLIP=.55
export type Fruit=0|1|2|3|4 // 4 is the hive
export type Pick={id:string;count:number;items:Fruit[];out:boolean;at:number}
export class OrchardLogic{
 readonly alive:string[]
 readonly eliminated:Record<string,number>={}
 queue:Fruit[]=[]
 turn=0
 current:string
 deadline:number
 turnAt=0
 phase:'choose'|'reveal'|'over'='choose'
 pick:Pick|null=null
 stage=0
 constructor(readonly ids:string[],readonly random:()=>number,readonly duration=100,readonly turnSeconds=TURN){this.deadline=this.turnSeconds;
  this.alive=[...ids];this.current=ids[0];this.newQueue()
 }
 private newQueue(){
  const fruits=Math.min(13,Math.max(3,this.alive.length+Math.floor(this.random()*this.alive.length)))
  this.queue=Array.from({length:fruits},()=>Math.min(3,Math.floor(this.random()*4)) as Fruit)
  this.queue.push(4);this.stage++
 }
 die(now:number):1|2{return Math.floor(Math.max(0,now-this.turnAt)/FLIP)%2===0?1:2}
 choose(id:string,now:number){
  if(this.phase!=='choose'||id!==this.current||!Number.isFinite(now)||now>this.deadline||now>=this.duration)return false
  return this.take(this.die(now),now)
 }
 private take(count:1|2,now:number){
  if(this.phase!=='choose'||this.alive.length<=1)return false
  const id=this.current,items=this.queue.splice(0,count),out=items.includes(4)
  this.pick={id,count,items,out,at:now};this.phase='reveal';this.deadline=now+REVEAL
  if(out){this.eliminated[id]=now;const index=this.alive.indexOf(id);this.alive.splice(index,1);this.turn=index}
  else this.turn=this.alive.indexOf(id)+1
  return true
 }
 step(now:number){
  if(this.phase==='over')return false
  if(now>=this.duration){this.phase='over';return true}
  if(this.phase==='choose'&&now>=this.deadline)return this.take(this.die(this.deadline),now)
  if(this.phase==='reveal'&&now>=this.deadline){
   if(this.alive.length<=1){this.phase='over';return true}
   if(this.pick?.out)this.newQueue()
   this.turn%=this.alive.length;this.current=this.alive[this.turn]
   this.phase='choose';this.turnAt=now;this.deadline=now+this.turnSeconds;this.pick=null;return true
  }
  return false
 }
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.alive.includes(id)?1000:Math.round(this.eliminated[id]*10)/10]))}
}
