export const COOK=1.65
export type CookState={face:number;power:number;heat:number[];airUntil:number;last:number;spillUntil:number;finish:number|null}
export class GrillLogic{
 readonly cooks:Record<string,CookState>
 winner:string|null=null
 constructor(ids:string[], readonly cookMs = COOK){this.cooks=Object.fromEntries(ids.map(id=>[id,{face:0,power:0,heat:[0,0,0,0,0,0],airUntil:0,last:-Infinity,spillUntil:0,finish:null}]))}
 flip(id:string,p:number,now:number){const s=this.cooks[id];if(!s||this.winner||!Number.isFinite(p)||!Number.isFinite(now)||now<s.airUntil||now<s.spillUntil||now-s.last<.25||p<.15)return false;s.last=now;s.power=Math.min(1,p);if(p>.88){s.heat.fill(0);s.face=0;s.spillUntil=now+1;s.airUntil=now+.55;return true}s.face=(s.face+1)%6;s.airUntil=now+.36;return true}
 pose(id:string,now:number){
  const s=this.cooks[id]
  const spilled=now<s.spillUntil
  if(now>=s.airUntil){
   // A new cube reappears in the pan only after the old one has fallen away.
   const scale=spilled?Math.max(0,1-(s.spillUntil-now)/.18):1
   return {x:0,lift:0,scale,tilt:0}
  }
  const t=Math.max(0,(now-s.last)/(s.airUntil-s.last))
  const arc=4*t*(1-t)
  const lift=arc*(.23+1.38*s.power)-(spilled?1.25*t*t:0)
  return {
   x:spilled?2.05*t:0,
   lift,
   scale:spilled?Math.min(1,(1-t)*7):1,
   tilt:-arc*(.08+.25*s.power),
  }
 }
 step(dt:number,now:number){if(this.winner)return;for(const [id,s] of Object.entries(this.cooks)){if(now<s.airUntil||now<s.spillUntil)continue;s.heat[s.face]=Math.min(this.cookMs,s.heat[s.face]+dt);if(s.heat.every(h=>h>=this.cookMs)){s.finish=now;this.winner=id;break}}}
 scores(){return Object.fromEntries(Object.entries(this.cooks).map(([id,s])=>[id,s.heat.reduce((a,b)=>a+b/this.cookMs,0)]))}
}
