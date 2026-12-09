import {PartyRound,dist} from '@/sdk/round-186-base'
export class Logic extends PartyRound {
 fish:{x:number;z:number;length:number;caught:boolean;owner:string|null}[]=[]
 constructor(ids:string[],random:()=>number,duration:number,readonly fishPerPlayer=3){super(ids,random,duration);const n=ids.length*this.fishPerPlayer+6;for(let i=0;i<n;i++){const a=i*2.399963,r=5.45*Math.sqrt((i+.5)/n);this.fish.push({x:Math.cos(a)*r,z:Math.sin(a)*r,length:20+Math.floor(random()*181),caught:false,owner:null})}}
 nearest(id:string){const p=this.players[id];return p?this.fish.filter(f=>!f.caught).sort((a,b)=>dist(a,p)-dist(b,p))[0]:undefined}
 signal(id:string){const p=this.players[id],q=this.nearest(id);return p&&q&&dist(p,q)<1.15?Math.round(q.length/2):0}
 press(id:string,now:number){if(!this.can(id,now))return false;const p=this.players[id],q=this.nearest(id);if(p.finish||!q||dist(p,q)>1.15)return false;q.caught=true;q.owner=id;p.finish=1;p.score=q.length;p.last=now;p.dx=p.dz=0;return true}
 step(dt:number,now:number){super.step(dt,now);if(this.over())return;for(const p of Object.values(this.players))if(!p.finish)this.move(p,dt,4.6,6)}
 over(){return super.over()||this.ids.every(id=>!!this.players[id].finish)}
}
