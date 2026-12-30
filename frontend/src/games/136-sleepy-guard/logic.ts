export const SWITCH=20,HIDE=.42
export type Sneaker={id:string;pos:number;velocity:number;axis:number;hideAt:number;opened:boolean;outAt:number|null;escapedAt:number|null}
export type Phase='sleep'|'warning'|'awake'
export class SneakLogic{
 readonly players:Record<string,Sneaker>
 phase:Phase='sleep';deadline:number
 constructor(readonly ids:string[],readonly random:()=>number,readonly duration=60, readonly hideMs = HIDE){this.deadline=this.nap();this.players=Object.fromEntries(ids.map(id=>[id,{id,pos:0,velocity:0,axis:0,hideAt:-Infinity,opened:false,outAt:null,escapedAt:null}]))}
 /** 預警至少留 .33 秒反應，再加上本局躲藏所需時間。 */
 get warning(){return Math.max(.75,this.hideMs+.33)}
 private nap(){return 1.8+this.random()*2.2}
 set(id:string,y:number,now:number){const p=this.players[id];if(!p||p.outAt!==null||p.escapedAt!==null||!Number.isFinite(y))return;const v=Math.max(-1,Math.min(1,y));if(Math.abs(v)>.12){p.axis=v;p.hideAt=Infinity}else if(p.axis!==0){p.axis=0;p.hideAt=now+this.hideMs}}
 clear(id:string,now:number){this.set(id,0,now)}
 hidden(p:Sneaker,now:number){return p.axis===0&&now>=p.hideAt&&Math.abs(p.velocity)<.2}
 get active(){return this.ids.filter(id=>this.players[id].outAt===null&&this.players[id].escapedAt===null)}
 over(now:number){return now>=this.duration||this.active.length===0}
 step(dt:number,now:number){const caught:string[]=[],opened:string[]=[],escaped:string[]=[];if(this.over(now))return {caught,opened,escaped}
 const h=Math.max(0,Math.min(.08,dt));for(const id of this.active){const p=this.players[id],target=p.axis*6.5;p.velocity+=(target-p.velocity)*Math.min(1,h*(p.axis===0?20:12));if(p.axis===0&&now>=p.hideAt)p.velocity=0;p.pos=Math.max(0,Math.min(SWITCH,p.pos+p.velocity*h));if(p.pos>=SWITCH-.08&&!p.opened){p.opened=true;opened.push(id)}if(p.opened&&p.pos<=.08&&p.axis<0){p.escapedAt=now;escaped.push(id)}}
 if(now>=this.deadline){if(this.phase==='sleep'){this.phase='warning';this.deadline=now+this.warning}else if(this.phase==='warning'){this.phase='awake';this.deadline=now+1.35}else{this.phase='sleep';this.deadline=now+this.nap()}}
 if(this.phase==='awake')for(const id of this.active){const p=this.players[id];if(!this.hidden(p,now)){p.outAt=now;p.axis=0;p.velocity=0;caught.push(id)}}
 return {caught,opened,escaped}}
 scores(){return Object.fromEntries(this.ids.map(id=>{const p=this.players[id];return [id,p.escapedAt!==null?2000-p.escapedAt:p.outAt===null?1000:0]}))}
}
