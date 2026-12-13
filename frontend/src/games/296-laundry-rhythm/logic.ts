export type Kind = 'tap'|'hold'|'slide'|'touch'|'touchHold'|'break'|'ex'|'shake'
export type Grade = 'perfect'|'great'|'good'|'miss'
export interface Note { id:number; t:number; kind:Kind; lane:number; end:number; turn:number }
export interface LaundryRound { round:string; notes:Note[]; title:string; bpm:number; duration:number }
export type Entry = [number,Grade]
export const weights: Record<Grade,number> = {perfect:100,great:80,good:50,miss:0}
export const windowFor = (n:Note) => n.kind==='ex'||n.kind==='shake'?210:160
export const factor = (n:Note) => n.kind==='break'?2:1
export function point(lane:number, radius=40) { const a=(lane+.5)*Math.PI/4-Math.PI/2;return {x:50+Math.cos(a)*radius,y:50+Math.sin(a)*radius} }
export function target(n:Note) { return n.kind==='touch'||n.kind==='touchHold'?point(n.lane,19):n.kind==='shake'?{x:50,y:50}:point(n.lane) }
export function slidePoint(n:Note,p:number) {
 const a=point(n.lane),b=point((n.lane+n.turn+8)%8)
 // Curves via the drum center, or a circular arc for adjacent targets.
 if(Math.abs(n.turn)===1){const angle=(n.lane+.5+n.turn*p)*Math.PI/4-Math.PI/2;return {x:50+40*Math.cos(angle),y:50+40*Math.sin(angle)}}
 const q=1-p,c=n.turn===4?{x:50,y:50}:point(n.lane+n.turn/2,12)
 return {x:q*q*a.x+2*q*p*c.x+p*p*b.x,y:q*q*a.y+2*q*p*c.y+p*p*b.y}
}
export function gradeAt(n:Note,delta:number):Grade { const d=Math.abs(delta);return d<=(n.kind==='ex'?105:65)?'perfect':d<=110?'great':d<=windowFor(n)?'good':'miss' }
export function makeChart(beats:readonly number[], difficulty=2):Note[] {
 // Start the pattern on a bar downbeat (every 4th beat of the music), so its rests never land on one.
 const all=beats.map(t=>Math.round(t*1000))
 let first=all.findIndex(t=>t>=1800)
 if(first>0)first+= (4-first%4)%4
 const b=first<0?[]:all.slice(first).filter(t=>t<=37500)
 const out:Note[]=[]
 const add=(i:number,kind:Kind,lane:number,span=0,turn=0)=>{if(b[i]===undefined||b[i+span]===undefined)return;out.push({id:out.length,t:b[i],kind,lane:(lane+8)%8,end:b[i+span],turn})}
 for(let i=0;i<b.length;){
  const lane=(i*3+Math.floor(i/8))%8
  if(i>=b.length-6){add(i,'shake',lane);i++;continue}
  const p=i%12
  if(p===2&&i+2<b.length-6){add(i,'slide',lane,2,[1,3,4,-3][Math.floor(i/12)%4]);i+=3;continue}
  if(p===6&&i+1<b.length-6){add(i,'hold',lane,1);i+=2;continue}
  if(p===9&&i+1<b.length-6){add(i,'touchHold',lane,1);i+=2;continue}
  if(p===5){add(i,'touch',lane)}
  else if(p===11){add(i,'break',lane)}
  else if(p===8){add(i,'ex',lane)}
  else {add(i,'tap',lane);if(difficulty>=2&&(p===1||p===0&&difficulty===3))add(i,'tap',(lane+4)%8)}
  if(difficulty===3&&p===1&&b[i+1]!==undefined&&b[i+1]-b[i]>=400){const t=Math.round((b[i]+b[i+1])/2);out.push({id:out.length,t,kind:'tap',lane:(lane+2)%8,end:t,turn:0})}
  i+=difficulty===1&&p===0?2:1
 }
 return out
}
export function stats(notes:readonly Note[],judged:ReadonlyMap<number,Grade>) {
 let points=0,combo=0,maxCombo=0,max=0,done=0
 for(const n of notes){max+=100*factor(n);const g=judged.get(n.id);if(!g)continue;done++;points+=weights[g]*factor(n);combo=g==='miss'?0:combo+1;maxCombo=Math.max(maxCombo,combo)}
 return {score:max?Math.round(points/max*100000):0,clean:max?Math.round(points/max*100):0,combo,maxCombo,done}
}
const near=(a:{x:number;y:number},b:{x:number;y:number},r:number)=>Math.hypot(a.x-b.x,a.y-b.y)<=r
export class LaundryJudge {
 readonly judged=new Map<number,Grade>()
 readonly active=new Map<number,{note:Note;grade:Grade;steps:number}>()
 readonly pointers=new Map<number,{x:number;y:number}>()
 constructor(readonly notes:Note[],private result:(e:Entry)=>void=()=>{}){}
 private finish(n:Note,g:Grade){if(this.judged.has(n.id))return;this.judged.set(n.id,g);this.result([n.id,g])}
 press(id:number,x:number,y:number,t:number){
  this.pointers.set(id,{x,y})
  const n=this.notes.filter(n=>!this.judged.has(n.id)&&![...this.active.values()].some(a=>a.note.id===n.id)&&n.kind!=='shake'&&Math.abs(n.t-t)<=windowFor(n)&&near({x,y},target(n),9)).sort((a,b)=>Math.abs(a.t-t)-Math.abs(b.t-t))[0]
  if(!n)return
  const g=gradeAt(n,t-n.t)
  if(n.end>n.t){this.active.set(id,{note:n,grade:g,steps:0})}else this.finish(n,g)
 }
 move(id:number,x:number,y:number){if(this.pointers.has(id))this.pointers.set(id,{x,y})}
 release(id:number,t:number){this.tick(t);const a=this.active.get(id);if(a){this.finish(a.note,'miss');this.active.delete(id)}this.pointers.delete(id)}
 shake(t:number){const n=this.notes.filter(n=>n.kind==='shake'&&!this.judged.has(n.id)&&Math.abs(n.t-t)<=windowFor(n)).sort((a,b)=>Math.abs(a.t-t)-Math.abs(b.t-t))[0];if(n)this.finish(n,gradeAt(n,t-n.t))}
 tick(t:number){
  for(const [id,a] of this.active){
   const n=a.note,p=this.pointers.get(id);if(!p){this.finish(n,'miss');this.active.delete(id);continue}
   if(n.kind==='slide'){
    // Timed intermediate checkpoints, not merely arrival at the last point.
    while(a.steps<6&&t>=n.t+(n.end-n.t)*(a.steps+1)/6){
     const expected=slidePoint(n,(a.steps+1)/6)
     if(!near(p,expected,13)){this.finish(n,'miss');this.active.delete(id);break}
     a.steps++
    }
    if(a.steps===6){this.finish(n,a.grade);this.active.delete(id)}
   }else if(!near(p,target(n),12)){this.finish(n,'miss');this.active.delete(id)}
   else if(t>=n.end){this.finish(n,a.grade);this.active.delete(id)}
  }
  for(const n of this.notes)if(!this.judged.has(n.id)&&![...this.active.values()].some(a=>a.note.id===n.id)&&t>n.t+windowFor(n))this.finish(n,'miss')
 }
}
export function acceptEntries(notes:readonly Note[],judged:Map<number,Grade>,entries:unknown,now:number):Entry[]{
 if(!Array.isArray(entries)||entries.length>24)return []
 const accepted:Entry[]=[]
 for(const e of entries){if(!Array.isArray(e)||e.length!==2||!Number.isInteger(e[0])||!['perfect','great','good','miss'].includes(e[1]))continue
 const n=notes[e[0]];if(!n||n.id!==e[0]||judged.has(n.id)||now<n.t-250||(e[1]!=='miss'&&now<n.end-250))continue
 judged.set(n.id,e[1]);accepted.push([n.id,e[1]])}
 return accepted
}
