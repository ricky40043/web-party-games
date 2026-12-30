export const HOLE=12,ISLAND=3.6
/** 發球島半徑與球半徑（公尺）；最小力量也要讓整顆球飛離發球島，不會在原地「落水」 */
export const TEE=3.2,BALL=.33,MIN_POWER=.18
export type Golfer={angle:number;power:number;axisX:number;axisY:number;shotAt:number|null;landingX:number;landingY:number;distance:number;miss:boolean}
export class ChipLogic{
 readonly players:Record<string,Golfer>
 constructor(readonly ids:string[], readonly aimSeconds = 12){this.players=Object.fromEntries(ids.map(id=>[id,{angle:.2,power:.45,axisX:0,axisY:0,shotAt:null,landingX:0,landingY:0,distance:Infinity,miss:false}]))}
 set(id:string,x:number,y:number){const p=this.players[id];if(p&&p.shotAt===null&&Number.isFinite(x)&&Number.isFinite(y)){p.axisX=Math.max(-1,Math.min(1,x));p.axisY=Math.max(-1,Math.min(1,y))}}
 clear(id:string){const p=this.players[id];if(p){p.axisX=0;p.axisY=0}}
 shoot(id:string,now:number){const p=this.players[id];if(!p||p.shotAt!==null||!Number.isFinite(now)||now<0||now>this.aimSeconds)return false;p.shotAt=now;const d=20*p.power;p.landingX=Math.sin(p.angle)*d;p.landingY=Math.cos(p.angle)*d;p.distance=Math.hypot(p.landingX,p.landingY-HOLE);if(p.distance<=.12){p.landingX=0;p.landingY=HOLE;p.distance=0}p.miss=p.distance>ISLAND;this.clear(id);return true}
 step(dt:number,now:number){const h=Math.max(0,Math.min(.1,dt));for(const id of this.ids){const p=this.players[id];if(p.shotAt!==null)continue;if(now>=this.aimSeconds)this.shoot(id,this.aimSeconds);else{p.angle=Math.max(-.9,Math.min(.9,p.angle+p.axisX*h*.75));p.power=Math.max(MIN_POWER,Math.min(1,p.power+p.axisY*h*.48))}}}
 scores(){return Object.fromEntries(this.ids.map(id=>{const p=this.players[id];return [id,p.shotAt===null||p.miss?0:Math.max(0,Math.round((1000-p.distance*100)*100)/100)]}))}
}
