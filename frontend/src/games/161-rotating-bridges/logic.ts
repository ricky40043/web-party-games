type Walker={row:number;lane:number;last:number;finishAt:number|null}
export class Logic{
 ids:string[];players:Record<string,Walker>;duration:number;
 constructor(ids:string[],_random:()=>number,duration:number, readonly speedPercent = 100){this.ids=ids;this.duration=duration;this.players=Object.fromEntries(ids.map(id=>[id,{row:0,lane:0,last:-Infinity,finishAt:null}]))}
 angle(row:number,lane:number,now:number){const t=now*Math.PI/2*this.speedPercent/100+lane*.65+(row%2)*.08;return (row+lane)%2===0?t:Math.sin(t)*Math.PI/2}
 over(now:number){return now>=this.duration||Object.values(this.players).some(p=>p.finishAt!==null)}
 move(id:string,x:number,y:number,now:number){const p=this.players[id];if(!p||this.over(now)||now-p.last<.15||!Number.isFinite(x)||!Number.isFinite(y))return false;const a=this.angle(p.row,p.lane,now);if(Math.abs(y)>=Math.abs(x)&&y>.5&&Math.abs(Math.sin(a))>.91){p.row++;p.last=now;if(p.row===8)p.finishAt=now;return true}if(Math.abs(x)>Math.abs(y)&&Math.abs(x)>.5&&Math.abs(Math.cos(a))>.91){const lane=Math.max(0,Math.min(1,p.lane+Math.sign(x)));if(lane!==p.lane){p.lane=lane;p.last=now;return true}}return false}
 scores(){const won=Object.values(this.players).some(p=>p.finishAt!==null);return Object.fromEntries(this.ids.map(id=>[id,this.players[id].finishAt!==null?1000:won?this.players[id].row:0]))}
}
