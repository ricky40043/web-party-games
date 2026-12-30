type Item={x:number;value:number}
type Fisher={x:number;row:number;phase:'idle'|'cast'|'reel';at:number;held:number;reel:number;score:number;last:number}
export class Logic{
 ids:string[];players:Record<string,Fisher>;items:Item[];duration:number;random:()=>number;width:number;
 constructor(ids:string[],random:()=>number,duration:number,readonly reelPresses=5){this.ids=ids;this.random=random;this.duration=duration;this.width=ids.length*2+4;this.players=Object.fromEntries(ids.map((id,i)=>[id,{x:i*2,row:1,phase:'idle',at:0,held:0,reel:0,score:0,last:-Infinity}])) as Record<string,Fisher>;this.items=[1,5,10].map(value=>({x:this.surface(),value}))}
 /** 寶物從各座位上游平均浮出，首位沒有前人漏接的寶物所以多 1 公尺；固定從最左邊重來會讓後面座位整局撈不到。 */
 private surface(){return -3+this.random()*(this.ids.length*2+1)}
 axis(id:string, _x:number,y:number){const p=this.players[id];if(p&&p.phase==='idle'&&Number.isFinite(y)&&Math.abs(y)>.2)p.row=y>.55?2:y<-.55?0:1}
 press(id:string,now:number){const p=this.players[id];if(!p||now>=this.duration||now-p.last<.08)return false;if(p.phase==='idle'){p.phase='cast';p.at=now+.65;p.last=now;return true}if(p.phase==='reel'){p.last=now;if(++p.reel>=this.reelPresses){p.score+=p.held;p.held=0;p.reel=0;p.phase='idle'}return true}return false}
 step(dt:number,now:number){if(now>=this.duration)return;for(const p of Object.values(this.players)){if(p.phase==='cast'&&now>=p.at){const item=this.items[p.row];if(Math.abs(item.x-p.x)<.8){p.held=item.value;item.x=this.surface();item.value=[1,5,10][Math.floor(this.random()*3)%3]}p.phase='reel';p.reel=0}}for(const item of this.items){item.x+=Math.min(.1,Math.max(0,dt))*1.8;if(item.x>this.width)item.x=this.surface()}}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].score]))}
}
