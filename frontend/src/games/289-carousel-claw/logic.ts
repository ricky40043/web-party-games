import {SoloRound,clamp,dist} from '@/sdk/round-216-base'
export class Logic extends SoloRound{
 angle=0;radius=3;slots:Record<string,number>={};jump:Record<string,number>={};dropAt=-99;grabRadius=3;done=true;decoys:{a:number;r:number;gone:boolean}[]=[]
 constructor(ids:string[],random:()=>number,duration:number,readonly dropMs=0.45){super(ids,random,duration);this.crew.forEach((id,i)=>{this.slots[id]=i*2*Math.PI/this.crew.length;this.jump[id]=-99});for(let i=0;i<6;i++)this.decoys.push({a:(i+.5)*Math.PI/3,r:i%2?1.8:4.2,gone:false})}
 pos(id:string){const a=this.slots[id]+this.angle;return {x:Math.sin(a)*3,z:Math.cos(a)*3}}
 height(id:string,now=this.now){const t=(now-this.jump[id])/.65;return t>=0&&t<1?Math.sin(t*Math.PI)*1.2:0}
 press(id:string,now:number){if(!this.can(id,now,id===this.solo?1.1:.9))return false;const p=this.players[id];if(id===this.solo){this.dropAt=now+this.dropMs;this.grabRadius=this.radius;this.done=false}else this.jump[id]=now;p.last=now;return true}
 step(dt:number,now:number){super.step(dt,now);this.angle-=dt*(.85+now*.015);this.radius=clamp(this.radius+this.players[this.solo].dz*dt*3,1.5,4.5);for(const id of this.crew)Object.assign(this.players[id],this.pos(id));if(!this.done&&now>=this.dropAt){this.done=true;const q={x:0,z:this.grabRadius};const options=[...this.crew.filter(id=>!this.players[id].out&&this.height(id,now)<.45).map(id=>({id,d:dist(this.players[id],q),i:-1})),...this.decoys.map((v,i)=>({id:'',d:v.gone?99:dist({x:Math.sin(v.a+this.angle)*v.r,z:Math.cos(v.a+this.angle)*v.r},q),i}))].sort((a,b)=>a.d-b.d);const hit=options[0];if(hit&&hit.d<.8){if(hit.i>=0)this.decoys[hit.i].gone=true;else{this.players[hit.id].out=true;this.players[hit.id].hit=now}}}if(this.crew.every(id=>this.players[id].out))this.win(0);else if(now>=this.duration)this.win(1)}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.winner===this.side(id)?1/(id===this.solo?1:this.crew.length):0]))}
}
