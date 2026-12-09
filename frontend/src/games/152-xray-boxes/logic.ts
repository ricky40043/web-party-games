export type BoxKind='coin'|'bag'|'glove'|'bomb'|'empty'
export const PERIOD=1.5
export type Worker={opened:number;blockedThrough:number;score:number;last:BoxKind|null}
export class XrayLogic{
 readonly boxes:BoxKind[];readonly players:Record<string,Worker>
 constructor(readonly ids:string[],random:()=>number, readonly boxIntervalMs = PERIOD){const a:BoxKind[]=[...Array<BoxKind>(10).fill('coin'),'bag','bag','glove','glove','glove','bomb','bomb','empty','empty','empty'];for(let i=a.length-1;i>0;i--){const j=Math.min(i,Math.floor(random()*(i+1)));[a[i],a[j]]=[a[j],a[i]]}this.boxes=a;this.players=Object.fromEntries(ids.map(id=>[id,{opened:-1,blockedThrough:-1,score:0,last:null}]))}
 current(now:number){return Math.floor(now/this.boxIntervalMs)}
 peek(now:number){return this.boxes[this.current(now)+3]??null}
 open(id:string,now:number){const p=this.players[id],i=this.current(now);if(!p||!Number.isFinite(now)||now<0||i>=this.boxes.length||i<=p.opened||i<=p.blockedThrough)return null;const b=this.boxes[i];p.opened=i;p.last=b;if(b==='coin')p.score++;else if(b==='bag')p.score+=5;else if(b==='glove')p.blockedThrough=i+1;else if(b==='bomb')p.blockedThrough=i+2;return b}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].score]))}
}
