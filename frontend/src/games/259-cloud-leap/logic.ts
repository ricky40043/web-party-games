import {PartyRound,clamp} from '@/sdk/round-216-base'
type Platform={x:number;h:number;wing:boolean}
export class Logic extends PartyRound{
 platforms:Platform[]=[{x:0,h:0,wing:false}];height:Record<string,number>={};vertical:Record<string,number>={};grounded:Record<string,boolean>={};groundAt:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly jumpPower=7.8){super(ids,random,duration);for(let i=1;i<=55;i++)this.platforms.push({x:Math.sin(i*1.65)*2.7,h:i*1.5,wing:i%4===0});for(const id of ids){this.players[id].x=0;this.height[id]=0;this.vertical[id]=0;this.grounded[id]=true;this.groundAt[id]=0}}
 press(id:string,now:number){if(!this.can(id,now,.28)||!this.grounded[id])return false;this.vertical[id]=this.jumpPower;this.grounded[id]=false;this.players[id].last=now;return true}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id],old=this.height[id],startX=p.x;p.x=clamp(p.x+p.dx*dt*4.7,-3.9,3.9);if(this.grounded[id]){const q=this.platforms.find(q=>Math.abs(q.h-old)<.01&&Math.abs(q.x-p.x)<.95);if(!q||now-this.groundAt[id]>.45){this.grounded[id]=false;this.vertical[id]=q?5.4:0}else continue}
   const gravity = 11
   const v = this.vertical[id]
   let h = old + v * dt - gravity * dt * dt / 2
   this.vertical[id] = v - gravity * dt
   // 解出下降穿過平台的時刻，即使最高點落在兩幀之間也能接住。
   let q: Platform | undefined
   if (this.vertical[id] <= 0) {
     for (let i = this.platforms.length - 1; i >= 0; i--) {
       const platform = this.platforms[i]
       if (platform.h < h) break
       const discriminant = v * v + 2 * gravity * (old - platform.h)
       if (discriminant < 0) continue
       const t = (v + Math.sqrt(discriminant)) / gravity
       if (t < 0 || t > dt + 1e-9) continue
       const x = clamp(startX + p.dx * t * 4.7, -3.9, 3.9)
       if (Math.abs(x - platform.x) < .95) {
         q = platform
         break
       }
     }
   }
   if(q){h=q.h;this.grounded[id]=true;this.vertical[id]=q.wing?9:0;this.groundAt[id]=now;if(q.wing)this.grounded[id]=false}else if(this.platforms.some(q=>q.wing&&Math.abs(h-q.h)<.4&&Math.abs(p.x-q.x)>.9&&Math.abs(p.x-q.x)<1.35)){this.vertical[id]=-3;p.hit=now}if(h<0){h=0;p.x=0;this.vertical[id]=0;this.grounded[id]=true;this.groundAt[id]=now}this.height[id]=h;p.score=h}}
}
