export const COOK=1.65
export type CookState={face:number;heat:number[];airUntil:number;last:number;spillUntil:number;finish:number|null}
export class GrillLogic{
 readonly cooks:Record<string,CookState>
 winner:string|null=null
 constructor(ids:string[], readonly cookMs = COOK){this.cooks=Object.fromEntries(ids.map(id=>[id,{face:0,heat:[0,0,0,0,0,0],airUntil:0,last:-Infinity,spillUntil:0,finish:null}]))}
 flip(id:string,p:number,now:number){const s=this.cooks[id];if(!s||this.winner||!Number.isFinite(p)||now<s.airUntil||now<s.spillUntil||now-s.last<.25||p<.15)return false;s.last=now;if(p>.88){s.heat.fill(0);s.face=0;s.spillUntil=now+1;s.airUntil=now+.55;return true}s.face=(s.face+1)%6;s.airUntil=now+.36;return true}
 step(dt:number,now:number){if(this.winner)return;for(const [id,s] of Object.entries(this.cooks)){if(now<s.airUntil||now<s.spillUntil)continue;s.heat[s.face]=Math.min(this.cookMs,s.heat[s.face]+dt);if(s.heat.every(h=>h>=this.cookMs)){s.finish=now;this.winner=id;break}}}
 scores(){return Object.fromEntries(Object.entries(this.cooks).map(([id,s])=>[id,s.heat.reduce((a,b)=>a+b/this.cookMs,0)]))}
}
