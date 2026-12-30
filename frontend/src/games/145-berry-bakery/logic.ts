import type {Team} from '../../sdk/teams'
export type Ingredient='base'|'berry'
export type Worker={id:string;held:Ingredient|null;stunUntil:number;last:number;connected:boolean}
export type Kitchen={id:string;members:string[];base:boolean;score:number;waste:number;cursor:Record<Ingredient,number>;last:Record<Ingredient,number>;nextAt:number}
const roles:Ingredient[]=['base','berry']
export function beltPhase(now:number){const t=Math.max(0,now);return (t*.7+t*t*.012)%1}
export function ingredientReady(now:number){const f=beltPhase(now);return f>=.31&&f<=.73}
export class BakeryLogic{
 readonly workers:Record<string,Worker>;readonly kitchens:Record<string,Kitchen>;readonly teamOf:Record<string,string>
 constructor(readonly teams:Team[],readonly duration=30,readonly mistakeMs=0.55){this.teamOf=Object.fromEntries(teams.flatMap(t=>t.members.map(id=>[id,t.id])));this.workers=Object.fromEntries(teams.flatMap(t=>t.members.map(id=>[id,{id,held:null,stunUntil:0,last:-Infinity,connected:true}])));this.kitchens=Object.fromEntries(teams.map(t=>[t.id,{id:t.id,members:[...t.members],base:false,score:0,waste:0,cursor:{base:0,berry:0},last:{base:-Infinity,berry:-Infinity},nextAt:0}]))}
 private pool(k:Kitchen,role:Ingredient){const members=k.members.filter(id=>this.workers[id].connected);if(members.length<=1)return members;const group=members.filter((_,i)=>i%2===(role==='base'?0:1));return group.length?group:members}
 active(k:Kitchen,role:Ingredient){const p=this.pool(k,role);return p[k.cursor[role]%p.length]}
 role(id:string):Ingredient|null{const w=this.workers[id],k=this.kitchens[this.teamOf[id]];if(!w||!k||!w.connected)return null;if(w.held)return w.held;if(k.members.some(v=>this.workers[v].held!==null))return null;const available=k.members.filter(v=>this.workers[v].connected);if(available.length===1)return k.base?'berry':'base';return roles.find(r=>this.active(k,r)===id)??null}
 private advance(k:Kitchen,role:Ingredient){k.cursor[role]++}
 press(id:string,now:number){const w=this.workers[id],k=this.kitchens[this.teamOf[id]],role=this.role(id);if(!w||!k||!role||now>=this.duration||!Number.isFinite(now)||now<w.stunUntil||now-w.last<.24||now-k.last[role]<.24||now<k.nextAt)return null;w.last=now;k.last[role]=now;k.nextAt=now+.24
 if(w.held){w.held=null;this.advance(k,role);if(role==='base'){if(k.base){k.base=false;k.waste++;return 'waste'}k.base=true;return 'base'}if(!k.base){k.waste++;return 'waste'}k.base=false;k.score++;return 'cake'}
 if(this.active(k,role)!==id&&k.members.filter(v=>this.workers[v].connected).length>1)return null
 if(!ingredientReady(now)){w.stunUntil=now+this.mistakeMs;k.nextAt=now+Math.min(.55,this.mistakeMs);this.advance(k,role);return 'miss'}
 w.held=role;return 'grab'}
 disconnect(id:string){const w=this.workers[id];if(!w)return;const role=w.held;w.held=null;w.connected=false;if(role)this.advance(this.kitchens[this.teamOf[id]],role)}
 reconnect(id:string){if(this.workers[id])this.workers[id].connected=true}
 scores(){const out:Record<string,number>={};for(const k of Object.values(this.kitchens))for(const id of k.members)out[id]=12*k.score/k.members.length;return out}
}
