export type Runner={floor:number;door:number;last:number;finishAt:number|null;flashUntil:number;wrong:boolean}
export class ManorLogic{
 readonly correct:number[];readonly players:Record<string,Runner>;readonly links:number[][]
 constructor(readonly ids:string[],random:()=>number,readonly duration=45,readonly floors=4){this.correct=Array.from({length:this.floors},()=>Math.min(5,Math.floor(random()*6)));this.links=this.correct.map((c)=>{const wrong=Array.from({length:6},(_,i)=>i).filter(i=>i!==c);const offset=1+Math.min(3,Math.floor(random()*4));return Array.from({length:6},(_,i)=>i===c?c:wrong[(wrong.indexOf(i)+offset)%5])});this.players=Object.fromEntries(ids.map((id,i)=>[id,{floor:0,door:i%6,last:-Infinity,finishAt:null,flashUntil:0,wrong:false}]))}
 over(now:number){return now>=this.duration||this.ids.some(id=>this.players[id].finishAt!==null)}
 move(id:string,dx:number,now:number){const p=this.players[id];if(!p||this.over(now)||now-p.last<.19||!Number.isFinite(dx)||Math.abs(dx)<.45)return false;const d=Math.max(0,Math.min(5,p.door+Math.sign(dx)));if(d===p.door)return false;p.door=d;p.last=now;return true}
 enter(id:string,now:number){const p=this.players[id];if(!p||this.over(now)||now-p.last<.55)return null;p.last=now;p.flashUntil=now+.4;p.wrong=p.door!==this.correct[p.floor];if(p.wrong){p.door=this.links[p.floor][p.door];return 'wrong'}p.floor++;if(p.floor===this.floors)p.finishAt=now;return 'down'}
 scores(){const won=this.ids.some(id=>this.players[id].finishAt!==null);return Object.fromEntries(this.ids.map(id=>[id,won?(this.players[id].finishAt!==null?1000:this.players[id].floor):0]))}
}
