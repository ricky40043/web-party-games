export const FINISH=100,DIVE=.85,COOL=1.5
export const OBSTACLES=[16,29,43,59,73,88]
export type Swimmer={id:string;pos:number;speed:number;lastStroke:number;diveUntil:number;lastDive:number;stunUntil:number;obstacle:number;outAt:number|null;finishAt:number|null}
export class FishLogic{
 readonly players:Record<string,Swimmer>;fish=-12
 constructor(readonly ids:string[],readonly duration=45,readonly finish=FINISH){this.players=Object.fromEntries(ids.map(id=>[id,{id,pos:0,speed:0,lastStroke:-Infinity,diveUntil:0,lastDive:-Infinity,stunUntil:0,obstacle:0,outAt:null,finishAt:null}]))}
 get active(){return this.ids.filter(id=>this.players[id].outAt===null&&this.players[id].finishAt===null)}
 over(now:number){return now>=this.duration||!this.active.length||this.ids.some(id=>this.players[id].finishAt!==null)}
 stroke(id:string,now:number){const p=this.players[id];if(!p||this.over(now)||p.outAt!==null||p.finishAt!==null||now<p.stunUntil||now<p.diveUntil||now-p.lastStroke<.085)return false;p.lastStroke=now;p.speed=Math.min(6.5,p.speed+.92);return true}
 dive(id:string,now:number){const p=this.players[id];if(!p||this.over(now)||p.outAt!==null||p.finishAt!==null||now<p.stunUntil||now-p.lastDive<COOL)return false;p.lastDive=now;p.diveUntil=now+DIVE;p.speed=Math.min(p.speed,3.6);return true}
 step(dt:number,now:number){const hits:string[]=[],caught:string[]=[],finished:string[]=[];if(this.over(now))return {hits,caught,finished};const h=Math.max(0,Math.min(.08,dt));this.fish+=h*(2.35+Math.min(1.6,now*.045))
 for(const id of this.active){const p=this.players[id];if(now<p.stunUntil)p.speed=0;else p.speed=Math.max(0,p.speed-h*(now<p.diveUntil?.55:1.75));p.pos=Math.min(this.finish,p.pos+p.speed*h)
 while(p.obstacle<OBSTACLES.length&&p.pos>=OBSTACLES[p.obstacle]){p.obstacle++;if(now>=p.diveUntil){p.stunUntil=now+1.05;p.speed=0;hits.push(id)}}
 if(p.pos>=this.finish){p.finishAt=now;finished.push(id)}else if(p.pos<=this.fish){p.outAt=now;caught.push(id)}}
 return {hits,caught,finished}}
 scores(){const won=this.ids.some(id=>this.players[id].finishAt!==null);return Object.fromEntries(this.ids.map(id=>{const p=this.players[id];return [id,!won?0:p.finishAt!==null?1000:p.outAt!==null?0:Math.round(p.pos*100)/100]}))}
}
