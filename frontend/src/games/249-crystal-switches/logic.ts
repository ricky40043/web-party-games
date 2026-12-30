import {PartyRound,dist} from '@/sdk/round-216-base'
type Crystal={x:number;z:number;gate:number;owner:string|null;gone:boolean}
export class Logic extends PartyRound{
 crystals:Crystal[]=[];pads=[{x:-2,z:3},{x:2,z:3}];open=[false,false];carry:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number, readonly perZone = 3){super(ids,random,duration);for(let i=0;i<this.perZone*3;i++)this.crystals.push({x:i<this.perZone?(i-(this.perZone-1)/2)*1.5:i<2*this.perZone?-4.7:4.7,z:i<this.perZone?-2:-4.5+(i%this.perZone)*2.4,gate:i<this.perZone?-1:i<2*this.perZone?0:1,owner:null,gone:false});
  for (const [i,id] of ids.entries()) {
    const row = Math.floor(i/3)
    const count = Math.min(3,ids.length-row*3)
    this.carry[id]=-1
    this.players[id].x=(i%3-(count-1)/2)*1.05
    this.players[id].z=1.1+row
  }
 }
 step(dt:number,now:number){super.step(dt,now);this.open=this.pads.map(q=>this.ids.some(id=>dist(q,this.players[id])<.7));for(const id of this.ids){const p=this.players[id],old=p.x;this.move(p,dt,this.carry[id]>=0?3.7:4.5,5.6);if(p.x< -3.2&&old>=-3.2&&(!this.open[0]||Math.abs(p.z)>1.45))p.x=-3.19;if(p.x>3.2&&old<=3.2&&(!this.open[1]||Math.abs(p.z)>1.45))p.x=3.19;const k=this.carry[id];if(k>=0){if(Math.hypot(p.x,p.z)<.8){this.crystals[k].gone=true;this.crystals[k].owner=null;this.carry[id]=-1;p.score++}}else{const i=this.crystals.findIndex(q=>!q.gone&&!q.owner&&dist(p,q)<.65);if(i>=0){this.crystals[i].owner=id;this.carry[id]=i}}}}
 over(){return super.over()||this.crystals.every(q=>q.gone)}
}
