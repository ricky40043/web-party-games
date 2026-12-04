import {PartyRound,RivalRound,dist,clamp} from '@/sdk/round-186-base'
export {PartyRound,RivalRound,dist,clamp}
export class SoloRound extends RivalRound {
 winner:number|null=null
 win(side:number){if(this.winner!==null)return;this.winner=side;for(const id of this.ids)this.players[id].score=this.side(id)===side?1:0}
 over(){return this.winner!==null||super.over()}
}
export class TeamsRound extends PartyRound {
 teamOf:Record<string,number>={};members:string[][]=[[],[]]
 constructor(ids:string[],random:()=>number,duration:number){super(ids,random,duration);for(const [i,id] of ids.entries()){this.teamOf[id]=i%2;this.members[i%2].push(id)}}
 teamMap(){return Object.fromEntries(this.ids.map(id=>[id,String(this.teamOf[id])]))}
 teamScores(values:number[]){return Object.fromEntries(this.ids.map(id=>[id,values[this.teamOf[id]]/this.members[this.teamOf[id]].length]))}
}
export const direction=(x:number,z:number)=>Math.hypot(x,z)<.25?4:Math.abs(x)>Math.abs(z)?x>0?1:3:z>0?2:0
