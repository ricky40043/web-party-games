export const FLIGHT=1.12
export const DURATION=30
export const SEGMENT_SPACING=.76
export const LAUNCH_Z=5.8
export const playerX=(i:number,n:number)=>(i-(n-1)/2)*2.35
export type Target={x:number;z:number;speed:number;parts:boolean[];respawnAt:number}
export type Flight={id:string;start:number;x:number;power:number;side:number;hit:Set<string>;sampledAt:number}
export type Impact={id:string;target:number;part:number;head:boolean;x:number;y:number;z:number;points:number;vx:number;vz:number;at:number}
export function segmentY(t:Target,i:number){return .46+t.parts.slice(0,i).filter(Boolean).length*SEGMENT_SPACING}
export function trajectory(f:Flight,now:number){
  const u=Math.max(0,Math.min(1,(now-f.start)/FLIGHT))
  // A straight outbound pass, a rounded turnaround and a shallow return arc.
  const reach=13.8
  const y=.48+f.power*2.45
  if(u<=.47)return {x:f.x,y,z:LAUNCH_Z-reach*u/.47}
  if(u<.65){
    const a=(u-.47)/.18*Math.PI
    return {x:f.x+f.side*.65*(1-Math.cos(a)),y:y+.1*Math.sin(a),z:LAUNCH_Z-reach-1.1*Math.sin(a)}
  }
  const v=(u-.65)/.35
  return {x:f.x+f.side*1.3*(1-v),y:y*(1-v)+.85*v,z:LAUNCH_Z-reach*(1-v)}
}
export class DiscLogic{
  readonly scores:Record<string,number>
  readonly flights:Flight[]=[]
  readonly targets:Target[]
  readonly impacts:Impact[]=[]
  constructor(readonly ids:string[],random:()=>number,readonly headPoints=3){
    this.scores=Object.fromEntries(ids.map(id=>[id,0]))
    this.targets=Array.from({length:ids.length+5},(_,i)=>({
      x:Math.max(-9.5,Math.min(9.5,(i%4-1.5)*5+(random()-.5)*1.5)),
      z:-1-Math.floor(i%3)*3.05,
      speed:(i%2?1:-1)*(1.15+random()*1.45),
      parts:Array.from({length:3+i%2},()=>true),respawnAt:0
    }))
  }
  fire(id:string,now:number,p:number){
    const i=this.ids.indexOf(id)
    if(i<0||now>=DURATION||!Number.isFinite(now)||!Number.isFinite(p)||this.flights.some(f=>f.id===id))return false
    this.flights.push({id,start:now,x:playerX(i,this.ids.length),power:Math.max(0,Math.min(1,p)),side:i%2?1:-1,hit:new Set(),sampledAt:now})
    return true
  }
  step(dt:number,now:number){
    this.impacts.length=0
    for(const t of this.targets){
      if(!t.parts.some(Boolean)){
        if(now<t.respawnAt)continue
        t.parts.fill(true);t.x=t.speed>0?-10.5:10.5
      }
      t.x+=t.speed*Math.max(0,dt)
      if(t.x>10.5||t.x< -10.5){t.x=Math.max(-10.5,Math.min(10.5,t.x));t.speed*=-1}
    }
    for(let j=this.flights.length-1;j>=0;j--){
      const f=this.flights[j],end=Math.min(now,f.start+FLIGHT)
      // Sweep at <= 10 ms: quick boomerangs cannot tunnel through targets at low FPS.
      const n=Math.max(1,Math.ceil((end-f.sampledAt)/.01))
      for(let q=0;q<=n;q++){
        const at=f.sampledAt+(end-f.sampledAt)*q/n,p=trajectory(f,at)
        for(let k=0;k<this.targets.length;k++){
          const t=this.targets[k]
          if(Math.hypot(t.x-p.x,t.z-p.z)>.84)continue
          // Choose the nearest intact segment; a removed lower segment makes the rest settle.
          let best=-1,dist=.48
          for(let i=0;i<t.parts.length;i++){
            if(!t.parts[i]||f.hit.has(k+':'+i))continue
            const d=Math.abs(p.y-segmentY(t,i))
            if(d<dist){best=i;dist=d}
          }
          if(best<0)continue
          const key=k+':'+best,head=best===t.parts.length-1,y=segmentY(t,best),points=head?this.headPoints:1
          const next=trajectory(f,at+.01)
          t.parts[best]=false;f.hit.add(key);this.scores[f.id]+=points
          this.impacts.push({id:f.id,target:k,part:best,head,x:t.x,y,z:t.z,points,vx:(next.x-p.x)*100,vz:(next.z-p.z)*100,at})
          if(!t.parts.some(Boolean))t.respawnAt=now+.85
        }
      }
      f.sampledAt=end
      if(now-f.start>=FLIGHT)this.flights.splice(j,1)
    }
  }
}
