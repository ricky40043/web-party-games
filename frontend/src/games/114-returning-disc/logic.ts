export const FLIGHT=1.45
export const DURATION=30
export type Target={x:number;z:number;speed:number;parts:boolean[]}
export type Flight={id:string;start:number;x:number;power:number;side:number;hit:Set<string>}
export function trajectory(f:Flight,now:number){
  const u=Math.max(0,Math.min(1,(now-f.start)/FLIGHT)),s=Math.sin(Math.PI*u)
  return {x:f.x+f.side*3*s,y:.55+f.power*2.4+.18*s,z:5-14*s}
}
export class DiscLogic{
  readonly scores:Record<string,number>
  readonly flights:Flight[]=[]
  readonly targets:Target[]
  constructor(readonly ids:string[],random:()=>number){
    this.scores=Object.fromEntries(ids.map(id=>[id,0]))
    this.targets=Array.from({length:ids.length+5},(_,i)=>({x:-9+random()*18,z:-1-Math.floor(i%3)*2.8,speed:(i%2?1:-1)*(1.2+random()*1.7),parts:Array.from({length:3+i%2},()=>true)}))
  }
  fire(id:string,now:number,p:number){
    const i=this.ids.indexOf(id)
    if(i<0||now>=DURATION||!Number.isFinite(now)||!Number.isFinite(p)||this.flights.some(f=>f.id===id))return false
    this.flights.push({id,start:now,x:(i-(this.ids.length-1)/2)*2.6,power:Math.max(0,Math.min(1,p)),side:i%2?1:-1,hit:new Set()});return true
  }
  step(dt:number,now:number){
    for(const t of this.targets){
      t.x+=t.speed*dt
      if(t.x>10||t.x< -10){t.x=Math.max(-10,Math.min(10,t.x));t.speed*=-1}
      if(!t.parts.some(Boolean)){t.parts.fill(true);t.x=t.speed>0?-10:10}
    }
    for(let j=this.flights.length-1;j>=0;j--){
      const f=this.flights[j],p=trajectory(f,now)
      for(let k=0;k<this.targets.length;k++){
        const t=this.targets[k]
        if(Math.hypot(t.x-p.x,t.z-p.z)>.78)continue
        for(let i=0;i<t.parts.length;i++){
          const key=k+':'+i
          if(t.parts[i]&&!f.hit.has(key)&&Math.abs(p.y-(.55+i*.74))<.43){
            t.parts[i]=false;f.hit.add(key);this.scores[f.id]+=i===t.parts.length-1?3:1
          }
        }
      }
      if(now-f.start>=FLIGHT)this.flights.splice(j,1)
    }
  }
}
