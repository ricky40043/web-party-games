type Point={x:number;y:number}
type Face={parts:Point[];selected:number;dx:number;dy:number;last:number}
export class Logic{
 ids:string[];target:Point[];players:Record<string,Face>;duration:number;
 constructor(ids:string[],random:()=>number,duration:number,readonly featureSpeedPercent=100){this.ids=ids;this.duration=duration;this.target=Array.from({length:5},()=>({x:(random()*2-1)*.55,y:(random()*2-1)*.55}));this.players=Object.fromEntries(ids.map(id=>[id,{parts:Array.from({length:5},()=>({x:0,y:0})),selected:0,dx:0,dy:0,last:-Infinity}]))}
 axis(id:string,x:number,y:number){const p=this.players[id];if(p&&Number.isFinite(x)&&Number.isFinite(y)){p.dx=Math.max(-1,Math.min(1,x));p.dy=Math.max(-1,Math.min(1,y))}}
 press(id:string,now:number){const p=this.players[id];if(!p||now>=this.duration||now-p.last<.15)return false;p.selected=(p.selected+1)%5;p.last=now;return true}
 step(dt:number,now:number){if(now>=this.duration)return;const h=Math.min(.1,Math.max(0,dt));for(const p of Object.values(this.players)){const v=p.parts[p.selected];v.x=Math.max(-.65,Math.min(.65,v.x+p.dx*h*this.featureSpeedPercent/100));v.y=Math.max(-.65,Math.min(.65,v.y+p.dy*h*this.featureSpeedPercent/100))}}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,Math.max(0,Math.round(100-100*this.players[id].parts.reduce((s,v,i)=>s+Math.hypot(v.x-this.target[i].x,v.y-this.target[i].y),0)/7))]))}
}
