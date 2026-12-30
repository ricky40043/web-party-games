export type Key='a'|'b'
export type Pilot={pairs:number;a:number|null;b:number|null;last:number}
export class MechaLogic{
 readonly players:Record<string,Pilot>
 /** 飛到 70 公尺所需秒數；蓄力較久時縮短，結算前一定落地。 */
 readonly flightSeconds:number
 constructor(readonly ids:string[], readonly windupSeconds = 10, duration = 22){this.flightSeconds=Math.min(12,duration-windupSeconds);this.players=Object.fromEntries(ids.map(id=>[id,{pairs:0,a:null,b:null,last:-Infinity}]))}
 press(id:string,key:unknown,now:number){const p=this.players[id];if(!p||(key!=='a'&&key!=='b')||!Number.isFinite(now)||now<0||now>=this.windupSeconds||now-p.last<.09)return false;p[key]=now;if(p.a!==null&&p.b!==null&&Math.abs(p.a-p.b)<=.18){p.pairs++;p.a=null;p.b=null;p.last=now;return true}return false}
 distance(id:string){return Math.min(70,this.players[id].pairs*.85)}
 travel(id:string,now:number){const d=this.distance(id),t=Math.max(0,Math.min(1,(now-this.windupSeconds)/Math.max(.6,this.flightSeconds*d/70)));return d*(2*t-t*t)}
 height(id:string,now:number){const d=this.distance(id),t=Math.max(0,Math.min(1,(now-this.windupSeconds)/Math.max(.6,this.flightSeconds*d/70)));return Math.sin(Math.PI*t)*Math.min(3,d*.11)}
 clear(id:string){const p=this.players[id];if(p){p.a=null;p.b=null}}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,Math.round(this.distance(id)*100)/100]))}
}
