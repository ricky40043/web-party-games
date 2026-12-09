type TeamId='red'|'blue'
type Player={team:TeamId;connected:boolean}
type Kitchen={members:string[];turn:number;stage:number;score:number;size:number;last:number;serial:number}
export class Logic{
 ids:string[];players:Record<string,Player>;kitchens:Record<TeamId,Kitchen>;teamOf:Record<string,TeamId>;duration:number;sizes:number[];
 constructor(ids:string[],random:()=>number,duration:number,readonly handoffMs=2.25){this.ids=ids;this.duration=duration;this.sizes=Array.from({length:40},()=>1+Math.min(2,Math.floor(random()*3)));this.players=Object.fromEntries(ids.map((id,i)=>[id,{team:i%2===0?'red':'blue',connected:true}])) as Record<string,Player>;this.teamOf=Object.fromEntries(ids.map(id=>[id,this.players[id].team]));this.kitchens={red:{members:ids.filter((_,i)=>i%2===0),turn:0,stage:0,score:0,size:this.sizes[0],last:-Infinity,serial:0},blue:{members:ids.filter((_,i)=>i%2===1),turn:0,stage:0,score:0,size:this.sizes[0],last:-Infinity,serial:0}}}
 active(team:TeamId){const k=this.kitchens[team],members=k.members.filter(id=>this.players[id].connected);if(!members.length)return null;return members[(k.turn+(k.stage>=2?1:0))%members.length]}
 ready(team:TeamId,now:number){const k=this.kitchens[team],target=.5+(k.size-2)*(k.stage===1?.11:k.stage===2?-.10:0);return Math.abs(now%1-target)<.18&&now-k.last>=.23}
 reset(team:TeamId){const k=this.kitchens[team];k.stage=0;k.serial++;k.size=this.sizes[k.serial%this.sizes.length];k.turn=(k.turn+1)%k.members.length}
 press(id:string,now:number){const p=this.players[id];if(!p||now>=this.duration||!Number.isFinite(now)||!p.connected||this.active(p.team)!==id)return false;const k=this.kitchens[p.team];if(!this.ready(p.team,now)){if(k.stage>0&&now-k.last>=.23){k.last=now;this.reset(p.team)}return false}k.last=now;k.stage++;if(k.stage===4){k.score+=k.size;this.reset(p.team)}return true}
 step(_dt:number,now:number){for(const team of ['red','blue'] as const){const k=this.kitchens[team];if(k.stage>0&&now-k.last>this.handoffMs)this.reset(team)}}
 connect(id:string,connected:boolean){const p=this.players[id];if(p)p.connected=connected}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.kitchens[this.teamOf[id]].score*12/this.kitchens[this.teamOf[id]].members.length]))}
}
