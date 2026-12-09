const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:0))
type Team='red'|'blue'
type Coin={x:number;y:number;gone:boolean}
type Flight={members:string[];x:number;y:number;vy:number;dx:number;launches:number;score:number;coins:Coin[]}
export class Logic{
 ids:string[];teamOf:Record<string,Team>;teams:Record<Team,Flight>;duration:number;now=0
 constructor(ids:string[],random:()=>number,duration:number,readonly launches=4){this.ids=ids;this.duration=duration;this.teamOf=Object.fromEntries(ids.map((id,i)=>[id,i%2?'blue':'red']))as Record<string,Team>;const coins=Array.from({length:20},(_,i)=>({x:(i%5-2)*1.28+(random()-.5)*.28,y:1.6+Math.floor(i/5)*1.35+(random()-.5)*.24,gone:false}));const make=(team:Team)=>({members:ids.filter(id=>this.teamOf[id]===team),x:0,y:.1,vy:8.4,dx:0,launches:0,score:0,coins:coins.map(c=>({...c}))});this.teams={red:make('red'),blue:make('blue')}}
 active(team:Team){const p=this.teams[team];return p.launches>=this.launches||!p.members.length?null:p.members[p.launches%p.members.length]}
 axis(id:string,x:number,_y:number){const t=this.teamOf[id];if(t&&this.active(t)===id)this.teams[t].dx=clamp(x,-1,1)}
 press(_id:string,_now:number){return false}
 step(dt:number,now:number){this.now=now;if(this.over())return;for(const team of ['red','blue']as const){const p=this.teams[team];if(!this.active(team))continue;p.x=clamp(p.x+p.dx*4.4*dt,-3.25,3.25);p.y+=p.vy*dt;p.vy-=6.8*dt;for(const c of p.coins){if(!c.gone&&Math.hypot(p.x-c.x,p.y-c.y)<.45){c.gone=true;p.score++}}if(p.y<=0&&p.vy<0){p.launches++;p.x=0;p.y=p.launches<this.launches?.1:0;p.vy=p.launches<this.launches?8.4:0;p.dx=0}}}
 over(){return this.now>=this.duration||this.teams.red.launches>=this.launches&&this.teams.blue.launches>=this.launches}
 scores(){return Object.fromEntries(this.ids.map(id=>{const p=this.teams[this.teamOf[id]];return[id,p.score*12/p.members.length]}))}
}