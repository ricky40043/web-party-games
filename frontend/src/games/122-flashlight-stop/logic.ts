export const START=30,SAFE=.7,ROUNDS=3,ROUND_SEC=9
export type StopState={speed:number;offset:number;stop:number|null;hit:boolean;at:number|null;points:number}
export class LightLogic{
 round=0;start=0;states:Record<string,StopState>;done=false
 constructor(readonly ids:string[],private random:()=>number,readonly rounds=ROUNDS){this.states=Object.fromEntries(ids.map(id=>[id,this.make(0)]))}
 private make(points:number):StopState{return {speed:5.2+this.random()*2.5,offset:.3+this.random()*.8,stop:null,hit:false,at:null,points}}
 distance(id:string,now:number){const s=this.states[id];return s.stop??Math.max(0,START-s.speed*Math.max(0,now-this.start-s.offset))}
 press(id:string,now:number){const s=this.states[id];if(!s||this.done||s.stop!==null||s.hit||!Number.isFinite(now)||now<this.start+s.offset)return false;const d=this.distance(id,now);s.at=now;if(d<SAFE){s.hit=true;return false}s.stop=d;s.points+=Math.round((START-d)*100);return true}
 step(now:number){if(this.done)return false;for(const id of this.ids){const s=this.states[id];if(s.stop===null&&!s.hit&&this.distance(id,now)<SAFE){s.hit=true;s.at=now}}if(now-this.start>=ROUND_SEC){this.round++;if(this.round>=this.rounds){this.done=true;return true}this.start=now;for(const id of this.ids)this.states[id]=this.make(this.states[id].points);return true}return false}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.states[id].points]))}
}
