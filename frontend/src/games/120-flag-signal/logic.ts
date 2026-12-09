export type Flag='red'|'white'
export type Phase='wait'|'fake'|'answer'|'reveal'|'over'
export class FlagLogic{
 readonly alive:Set<string>; readonly points:Record<string,number>;readonly answers=new Map<string,Flag>();readonly eliminatedAt=new Map<string,number>()
 phase:Phase='wait';round=0;deadline=1.3;target:Flag='red';fake=false
 constructor(readonly ids:string[],private random:()=>number,readonly duration=45,readonly fakeFromRound=3){this.alive=new Set(ids);this.points=Object.fromEntries(ids.map(id=>[id,0]))}
 private open(now:number){this.phase='answer';this.deadline=now+Math.max(.78,1.85-this.round*.07)}
 private next(now:number){this.round++;this.target=this.random()<.5?'red':'white';this.fake=this.round>=this.fakeFromRound&&this.random()<.48;this.answers.clear();this.phase=this.fake?'fake':'answer';if(this.fake)this.deadline=now+.48;else this.open(now)}
 answer(id:string,flag:Flag,now:number){if(!this.alive.has(id)||this.answers.has(id)||now>=this.deadline||!['red','white'].includes(flag)||!['fake','answer'].includes(this.phase))return false
  this.answers.set(id,flag);if(this.phase==='fake'||flag!==this.target){this.alive.delete(id);this.eliminatedAt.set(id,now)}return true}
 step(now:number){if(this.phase==='over')return false;if(now>=this.duration){this.phase='over';return true}if(now<this.deadline)return false
  if(this.phase==='wait'){this.next(now);return true}
  if(this.phase==='fake'){this.open(now);return true}
  if(this.phase==='answer'){for(const id of [...this.alive]){if(this.answers.get(id)!==this.target){this.alive.delete(id);this.eliminatedAt.set(id,now)}else this.points[id]++}this.phase='reveal';this.deadline=now+.75;return true}
  if(this.phase==='reveal'){if(this.alive.size<=1){this.phase='over'}else{this.phase='wait';this.deadline=now+1+this.random()*.6}return true}return false}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.points[id]+(this.alive.has(id)?1000:0)]))}
}
