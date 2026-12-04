import { Round, clamp } from '@/sdk/round-176-base'
export { clamp }
export class PartyRound extends Round {
 can(id:string,now:number,cooldown=.25){return Object.prototype.hasOwnProperty.call(this.players,id)&&now>=0&&now<this.duration&&this.ready(id,now,cooldown)}
}
export class RivalRound extends PartyRound {
 solo:string;crew:string[];teamOf:Record<string,string>={}
 constructor(ids:string[],random:()=>number,duration:number){super(ids,random,duration);this.solo=ids[Math.min(ids.length-1,Math.floor(random()*ids.length))];this.crew=ids.filter(id=>id!==this.solo);for(const id of ids)this.teamOf[id]=id===this.solo?'solo':'crew'}
 side(id:string){return id===this.solo?0:1}
 total(side:number){return this.ids.filter(id=>this.side(id)===side).reduce((s,id)=>s+this.players[id].score,0)}
}
export const dist=(a:{x:number;z:number},b:{x:number;z:number})=>Math.hypot(a.x-b.x,a.z-b.z)
