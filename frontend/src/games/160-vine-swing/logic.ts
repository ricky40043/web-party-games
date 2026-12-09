type Swinger={index:number;stunUntil:number;last:number;finishAt:number|null;jumpAt:number;from:number}
export class Logic{
 ids:string[];players:Record<string,Swinger>;duration:number;
 constructor(ids:string[],_random:()=>number,duration:number,readonly recoveryMs=0.8){this.ids=ids;this.duration=duration;this.players=Object.fromEntries(ids.map(id=>[id,{index:0,stunUntil:0,last:-Infinity,finishAt:null,jumpAt:-Infinity,from:0}]))}
 phase(index:number,now:number){return Math.sin(Math.PI*now+(index%3)*.07)}
 over(now:number){return now>=this.duration||Object.values(this.players).some(p=>p.finishAt!==null)}
 press(id:string,now:number){const p=this.players[id];if(!p||this.over(now)||now<p.stunUntil||now-p.last<.3)return false;p.last=now;const v=this.phase(p.index,now);if(v<.62){p.stunUntil=now+this.recoveryMs;return false}p.from=p.index;p.jumpAt=now;p.index=Math.min(10,p.index+(v>.96?2:1));if(p.index===10)p.finishAt=now;return true}
 scores(){const won=Object.values(this.players).some(p=>p.finishAt!==null);return Object.fromEntries(this.ids.map(id=>[id,this.players[id].finishAt!==null?1000:won?this.players[id].index:0]))}
}
