import {BIKE_IMPULSE,BIKE_MAX_V,BIKE_DRAG,CADENCE_DECAY,MIN_GAP_MS} from '../069-mini-triathlon/logic'
export const DISTANCE=260
export type Rider={x:number;v:number;cadence:number;last:number;finish:number|null}
export class TrikeLogic{
 readonly riders:Record<string,Rider>
 constructor(ids:string[],readonly duration:number,readonly finish=DISTANCE){this.riders=Object.fromEntries(ids.map(id=>[id,{x:0,v:0,cadence:0,last:-Infinity,finish:null}]))}
 pedal(id:string,p:number,at:number){const r=this.riders[id];if(!r||r.finish!==null||!Number.isFinite(at)||!Number.isFinite(p)||at-r.last<MIN_GAP_MS/1000)return false;const rapid=at-r.last<=.42?.1:0;r.last=at;r.cadence=Math.min(1,r.cadence+.22+rapid);r.v=Math.min(BIKE_MAX_V,r.v+BIKE_IMPULSE*(.55+.85*r.cadence)*(.7+.3*Math.max(0,Math.min(1,p))));return true}
 step(dt:number,now:number){for(const r of Object.values(this.riders)){if(r.finish!==null)continue;r.cadence=Math.max(0,r.cadence-CADENCE_DECAY*dt);r.v*=Math.exp(-BIKE_DRAG*dt);const prev=r.x;r.x=Math.min(this.finish,r.x+r.v*dt);if(r.x>=this.finish){r.finish=now-dt+dt*(this.finish-prev)/Math.max(1e-6,r.v*dt);r.v=0}}}
 get over(){return Object.values(this.riders).every(r=>r.finish!==null)}
 scores(){return Object.fromEntries(Object.entries(this.riders).map(([id,r])=>[id,r.finish===null?r.x:this.finish+Math.max(0,this.duration-r.finish)*10]))}
}
