export type Shelf={board:(number|null)[];loose:(number|null)[];cursor:number;held:number|null;curtained:boolean}
export class MemoryLogic{
 readonly target:number[];readonly players:Record<string,Shelf>
 constructor(readonly ids:string[],random:()=>number, readonly memorySeconds = 6){const a=Array.from({length:10},(_,i)=>i);for(let i=9;i>0;i--){const j=Math.min(i,Math.floor(random()*(i+1)));[a[i],a[j]]=[a[j],a[i]]}this.target=a;const b:(number|null)[]=[...a],loose:number[]=[];for(let i=0;i<5;i++){const j=i*2;loose.push(a[j]);b[j]=null}loose.reverse();this.players=Object.fromEntries(ids.map(id=>[id,{board:[...b],loose:[...loose],cursor:10,held:null,curtained:false}]))}
 active(now:number){return now>=this.memorySeconds&&now<36}
 move(id:string,dx:number,dy:number,now:number){const p=this.players[id];if(!p||p.curtained||!this.active(now))return;const x=Math.max(0,Math.min(4,p.cursor%5+dx)),y=Math.max(0,Math.min(2,Math.floor(p.cursor/5)+dy));p.cursor=y*5+x}
 pick(id:string,now:number){const p=this.players[id];if(!p||p.curtained||!this.active(now))return false;const a=p.cursor<10?p.board:p.loose,i=p.cursor% (p.cursor<10?10:5),v=a[i];if(v===null&&p.held===null)return false;a[i]=p.held;p.held=v;return true}
 curtain(id:string,now:number){const p=this.players[id];if(p&&this.active(now)){p.curtained=!p.curtained;return true}return false}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].board.filter((v,i)=>v===this.target[i]).length]))}
}
