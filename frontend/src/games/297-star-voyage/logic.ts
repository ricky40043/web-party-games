/** Original space-flight chart; based on rotation-control mechanics, not source-game charts. */
export type Kind='tap'|'slide'|'miniSlide'|'catch'|'flick'|'rotate'|'avoid'
export type Grade='perfect+'|'perfect'|'good'|'miss'
export interface Note {id:number;t:number;kind:Kind;angle:number;dir?:-1|1;combined?:boolean}
export interface Voyage {round:string;title:string;bpm:number;notes:Note[];duration:number}
export type Entry=[number,Grade]
export interface Aim {angle:number;radius:number}
export const wrap=(a:number)=>((a+180)%360+360)%360-180
export const distance=(a:number,b:number)=>Math.abs(wrap(a-b))
export const catchDistance=(angle:number,roll:number)=>Math.min(distance(angle,roll),distance(angle,roll+180))
const grades:Grade[]=['perfect+','perfect','good','miss']
const points:Record<Grade,number>={'perfect+':100,perfect:99,good:25,miss:0}
const weaker=(a:Grade,b:Grade)=>grades[Math.max(grades.indexOf(a),grades.indexOf(b))]
export const timing=(d:number):Grade=>Math.abs(d)<=55?'perfect+':Math.abs(d)<=95?'perfect':Math.abs(d)<=155?'good':'miss'
export const alignment=(d:number):Grade=>d<=11?'perfect+':d<=20?'perfect':d<=32?'good':'miss'
export const avoidance=(d:number):Grade=>d>=48?'perfect+':d>=40?'perfect':d>=28?'good':'miss'
export const weight=(n:Note)=>n.kind==='slide'||n.kind==='miniSlide' ? .25 : 1
export function makeChart(beats:readonly number[],difficulty=2):Note[]{
 const b=beats.map(t=>Math.round(t*1000)).filter(t=>t>=1600&&t<=37500)
 const out:Note[]=[]
 const banks=[-30,15,55,5,-45,-10,40,-5]
 const add=(t:number,kind:Kind,angle:number,extra:Partial<Note>={})=>out.push({id:out.length,t,kind,angle:wrap(angle),...extra})
 for(let i=0;i<b.length;i++){
  const phase=i%8,phrase=Math.floor(i/8),bank=banks[phrase%banks.length],side=phrase%2?180:0,turn=phrase%2?-1:1
  const t=b[i],a=bank+side
  if(phase===0)add(t,'catch',a)
  if(phase===1){add(t,'tap',difficulty===4?a:a+25,{combined:difficulty===4});if(difficulty>=3)add(t,'tap',difficulty===4?a+180:a+180-25,{combined:difficulty===4})}
  if(phase===2)add(t,'slide',difficulty===4?a:a-15,{combined:difficulty===4})
  if(phase===3&&difficulty>=2)add(t,difficulty>=3?'miniSlide':'tap',a,{combined:difficulty===4})
  if(phase===4)add(t,'avoid',a)
  if(phase===5)add(t,'rotate',a,{dir:turn})
  if(phase===6)add(t,difficulty>=3?'flick':'tap',a+turn*55,{combined:difficulty>=4})
  if(phase===7){
   const next=bank+turn*50+side
   add(t,'catch',next)
   if(difficulty===4&&b[i+1]&&b[i+1]-t>380)add(Math.round((t+b[i+1])/2),'tap',next+180)
  }
 }
 return out
}
export function stats(notes:readonly Note[],judged:ReadonlyMap<number,Grade>){
 let score=0,max=0,combo=0,maxCombo=0,shots=0,evaded=0,damage=0,done=0
 for(const n of notes){const w=weight(n);max+=100*w;const g=judged.get(n.id);if(!g)continue;done++;score+=points[g]*w
  combo=g==='miss'?0:combo+1;maxCombo=Math.max(maxCombo,combo)
  if(n.kind==='avoid'){if(g==='miss')damage++;else evaded++}
  else if(g!=='miss')shots++
 }
 return {score:max?Math.round(score/max*1_000_000):0,accuracy:max?Math.round(score/max*1000)/10:0,combo,maxCombo,shots,evaded,damage,shield:Math.max(0,100-20*damage),done}
}
const within=(n:Note,p:Aim,roll:number)=>p.radius>=.22&&p.radius<=1.3&&distance(n.angle,p.angle+roll)<=(n.kind==='miniSlide'?13:n.kind==='slide'?25:23)
const needsTouch=(n:Note)=>n.kind==='tap'||n.kind==='flick'||n.kind==='slide'||n.kind==='miniSlide'
export class VoyageJudge {
 readonly judged=new Map<number,Grade>()
 readonly pointers=new Map<number,Aim>()
 private flicked=new Set<number>()
 private history:{t:number;roll:number}[]=[]
 private lastRotate=-Infinity
 roll=0
 constructor(readonly notes:Note[],private result:(e:Entry)=>void=()=>{}){}
 private finish(n:Note,g:Grade){if(this.judged.has(n.id))return;this.judged.set(n.id,g);this.result([n.id,g])}
 private combined(n:Note,g:Grade){return n.combined?weaker(g,alignment(catchDistance(n.angle,this.roll))):g}
 private nearest(t:number,p:Aim,kind:Kind){
  return this.notes.filter(n=>n.kind===kind&&!this.judged.has(n.id)&&Math.abs(t-n.t)<=155&&within(n,p,this.roll)).sort((a,b)=>Math.abs(a.t-t)-Math.abs(b.t-t)||distance(a.angle,p.angle+this.roll)-distance(b.angle,p.angle+this.roll))[0]
 }
 press(id:number,p:Aim,t:number){
  this.pointers.set(id,p);this.flicked.delete(id)
  const n=this.nearest(t,p,'tap');if(n){const g=this.combined(n,timing(t-n.t));if(g!=='miss')this.finish(n,g)}
 }
 move(id:number,p:Aim,t:number,travel:number){
  if(!this.pointers.has(id))return
  const old=this.pointers.get(id)!;this.pointers.set(id,p)
  if(travel<12||this.flicked.has(id))return
  const n=this.nearest(t,p,'flick')??this.nearest(t,old,'flick')
  if(n){const g=this.combined(n,timing(t-n.t));if(g!=='miss'){this.finish(n,g);this.flicked.add(id)}}
 }
 release(id:number){this.pointers.delete(id);this.flicked.delete(id)}
 clear(){this.pointers.clear();this.flicked.clear();this.history=[]}
 sample(roll:number,t:number){
  this.roll=wrap(roll)
  if(!Number.isFinite(t))return
  if(this.history.length&&t<this.history[this.history.length-1].t)this.history=[]
  this.history=this.history.filter(h=>t-h.t<=230)
  const prior=this.history.find(h=>t-h.t>=35)
  if(prior&&t-this.lastRotate>=180){
   const delta=wrap(this.roll-prior.roll),speed=Math.abs(delta)*1000/Math.max(1,t-prior.t)
   if(Math.abs(delta)>=28&&speed>=150){
    const n=this.notes.filter(n=>n.kind==='rotate'&&!this.judged.has(n.id)&&n.dir===Math.sign(delta)&&Math.abs(t-n.t)<=155).sort((a,b)=>Math.abs(a.t-t)-Math.abs(b.t-t))[0]
    if(n){this.finish(n,timing(t-n.t));this.lastRotate=t;this.history=[]}
   }
  }
  this.history.push({t,roll:this.roll})
 }
 tick(t:number){
  for(const n of this.notes){
   if(this.judged.has(n.id)||t<n.t)continue
   if(t>n.t+155){this.finish(n,'miss');continue}
   if(n.kind==='catch'){const g=weaker(alignment(catchDistance(n.angle,this.roll)),timing(t-n.t));if(g!=='miss')this.finish(n,g)}
   else if(n.kind==='avoid')this.finish(n,avoidance(catchDistance(n.angle,this.roll)))
   else if(n.kind==='slide'||n.kind==='miniSlide'){
    if([...this.pointers.values()].some(p=>within(n,p,this.roll))){
     const g=this.combined(n,timing(t-n.t));if(g!=='miss')this.finish(n,g)
    }
   }
  }
 }
}
export function acceptEntries(notes:readonly Note[],judged:Map<number,Grade>,entries:unknown,now:number):Entry[]{
 if(!Array.isArray(entries)||entries.length>24||!Number.isFinite(now))return []
 const out:Entry[]=[]
 for(const e of entries){
  if(!Array.isArray(e)||e.length!==2||!Number.isInteger(e[0])||!grades.includes(e[1]))continue
  const n=notes[e[0]]
  if(!n||n.id!==e[0]||judged.has(n.id)||now<n.t-250)continue
  judged.set(n.id,e[1]);out.push([n.id,e[1]])
 }
 return out
}
export function aimAt(x:number,y:number,cx:number,cy:number,r:number):Aim{return {angle:Math.atan2(y-cy,x-cx)*180/Math.PI,radius:Math.hypot(x-cx,y-cy)/r}}
export function isTouchNote(n:Note){return needsTouch(n)}
