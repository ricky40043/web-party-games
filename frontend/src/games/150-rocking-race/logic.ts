export const FINISH=120
export const PANELS=[{at:25,boost:true},{at:55,boost:false},{at:86,boost:true},{at:108,boost:false}]
export type Rider={distance:number;speed:number;stamina:number;exhausted:boolean;lastKey:'left'|'right'|null;last:number;finishAt:number|null}
export class RockLogic{
 readonly players:Record<string,Rider>;winnerAt:number|null=null
 constructor(readonly ids:string[],readonly duration=45,readonly topSpeed=11){this.players=Object.fromEntries(ids.map(id=>[id,{distance:0,speed:0,stamina:100,exhausted:false,lastKey:null,last:-Infinity,finishAt:null}]))}
 over(now:number){return now>=this.duration||this.winnerAt!==null}
 press(id:string,key:unknown,now:number){const p=this.players[id];if(!p||this.over(now)||p.exhausted||(key!=='left'&&key!=='right')||key===p.lastKey||now-p.last<.09)return false;p.last=now;p.lastKey=key;p.stamina=Math.max(0,p.stamina-5);p.speed=Math.min(this.topSpeed,p.speed+1.7);if(p.stamina===0){p.exhausted=true;p.speed=Math.min(p.speed,1.2)}return true}
 step(dt:number,now:number){if(this.over(now))return;const h=Math.max(0,Math.min(.1,dt));let won=false;for(const p of Object.values(this.players)){if(now-p.last>.3||p.exhausted)p.stamina=Math.min(100,p.stamina+h*(p.exhausted?30:21));if(p.exhausted&&p.stamina>=60)p.exhausted=false;p.speed=p.exhausted?Math.min(p.speed,1.2):Math.max(0,p.speed-h*.6);const next=p.distance+p.speed*h;for(const panel of PANELS)if(panel.at>p.distance&&panel.at<=next)p.speed=panel.boost?Math.min(14,p.speed+3):p.speed*.55;p.distance=Math.min(FINISH,next);if(p.distance>=FINISH){p.finishAt=now;won=true}}if(won)this.winnerAt=now}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].finishAt!==null?1000:this.winnerAt===null?0:Math.round(this.players[id].distance*100)/100]))}
}
