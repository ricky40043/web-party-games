/** Arena coordinates in metres; shared by rules and rendering. Original encounter design. */
export type Part = 'head' | 'wing' | 'tail'
export const PARTS: Part[] = ['head','wing','tail']
export const PART_NAME: Record<Part,string> = {head:'頭',wing:'翅膀',tail:'尾巴'}
export const FIRE_DIRS = ['左側','正面','右側'] as const
export const ARENA = 10
export const SPEED = 5.5
export const RANGE = 2.7
export const RANGED_THRESHOLD = 1.25
export const BASE_DMG = 18
export const GLOW_MULT = 3
export const DARK_MULT = 0.75
export const GLOW_PERIOD = 8
export const FIRE_WARN = 2.5
export const STUN = 1.5
export const FIRE_GRACE = 0
export const MIN_GAP = 0.85
export const DEFEAT_BONUS = 500
export const FIRST_FIRE = 9
export const WEAK_POINTS = [
  {part:'head' as Part,x:0,z:3.6},
  {part:'wing' as Part,x:-4.8,z:0},
  {part:'wing' as Part,x:4.8,z:0},
  {part:'tail' as Part,x:0,z:-5.3},
]
export const FIRE_ZONES = [
  {x:-5.8,z:1.4,w:7,d:16},
  {x:0,z:4.8,w:7,d:10},
  {x:5.8,z:1.4,w:7,d:16},
]
export function bossHp(n:number,duration=90){return Math.max(1,Math.round(Math.max(1,n)*(duration/90)*1250))}
export interface Fire {warnAt:number;dir:0|1|2;resolved:boolean}
export interface Hero {x:number;z:number;dx:number;dz:number;fx:number;fz:number;damage:number;hits:number;glowHits:number;lastAt:number;stunnedUntil:number;shieldAt:number;burned:number}
export type AttackResult =
  | {kind:'ignored'|'stunned'|'miss'}
  | {kind:'hit';dmg:number;glow:boolean;killed:boolean;part:Part;ranged:boolean;targetX:number;targetZ:number}
export function inFire(h:{x:number;z:number},f:Fire){
  const q=FIRE_ZONES[f.dir]
  return Math.abs(h.x-q.x)<=q.w/2 && Math.abs(h.z-q.z)<=q.d/2
}
export class DragonLogic {
  heroes=new Map<string,Hero>()
  maxHp:number
  hp:number
  defeatedAt:number|null=null
  glows:{start:number;part:Part}[]=[]
  fires:Fire[]=[]
  constructor(ids:string[],readonly duration:number,random:()=>number, readonly weakPointSeconds = GLOW_PERIOD){
    ids.forEach((id,i)=>{
      const x=(i-(ids.length-1)/2)*1.65
      this.heroes.set(id,{x,z:8,dx:0,dz:0,fx:0,fz:-1,damage:0,hits:0,glowHits:0,lastAt:-Infinity,stunnedUntil:-Infinity,shieldAt:-Infinity,burned:0})
    })
    this.hp=this.maxHp=bossHp(ids.length,duration)
    let prev:Part|null=null
    for(let t=0;t<=duration;t+=this.weakPointSeconds){
      const choices:Part[]=PARTS.filter(p=>p!==prev)
      const part:Part=choices[Math.floor(random()*choices.length)%choices.length]
      this.glows.push({start:t,part});prev=part
    }
    for(let t=FIRST_FIRE;t+FIRE_WARN<duration-1;t+=10+random()*4)this.fires.push({warnAt:t,dir:Math.floor(random()*3) as 0|1|2,resolved:false})
  }
  glowAt(t:number){return this.glows[Math.max(0,Math.min(this.glows.length-1,Math.floor(t/this.weakPointSeconds)))].part}
  warningAt(t:number){return this.fires.find(f=>t>=f.warnAt&&t<f.warnAt+FIRE_WARN)??null}
  breathingAt(t:number){return this.fires.find(f=>t>=f.warnAt+FIRE_WARN&&t<f.warnAt+FIRE_WARN+0.8)??null}
  isStunned(id:string,t:number){const h=this.heroes.get(id);return !!h&&t<h.stunnedUntil}
  setStick(id:string,x:number,y:number){
    const h=this.heroes.get(id);if(!h)return
    x=Number.isFinite(x)?x:0;y=Number.isFinite(y)?y:0
    const len=Math.hypot(x,y)
    if(len<0.12){h.dx=h.dz=0;return}
    h.dx=x/Math.max(1,len);h.dz=-y/Math.max(1,len)
    h.fx=x/len;h.fz=-y/len
  }
  move(dt:number,t:number){
    if(this.isOver(t))return
    for(const h of this.heroes.values()){
      if(t<h.stunnedUntil)continue
      const step=SPEED*Math.min(0.1,Math.max(0,dt))
      let x=Math.max(-ARENA,Math.min(ARENA,h.x+h.dx*step)),z=Math.max(-ARENA,Math.min(ARENA,h.z+h.dz*step))
      const len=Math.hypot(x,z)
      if(len<2.15){if(len>0.001){x*=2.15/len;z*=2.15/len}else{x=h.x;z=h.z}}
      h.x=x;h.z=z
    }
  }
  nearest(h:Hero,lit?:Part){
    return WEAK_POINTS.filter(q=>!lit||q.part===lit).reduce((a,b)=>Math.hypot(a.x-h.x,a.z-h.z)<=Math.hypot(b.x-h.x,b.z-h.z)?a:b)
  }
  target(h:Hero){
    return WEAK_POINTS.filter(q=>{
      const x=q.x-h.x,z=q.z-h.z,d=Math.hypot(x,z)
      if(d>RANGE)return false
      if(d<0.55)return true
      const dotPoint=(x*h.fx+z*h.fz)/d
      const bd=Math.hypot(-h.x,-h.z)
      const dotBoss=bd>0.1?(-h.x*h.fx+-h.z*h.fz)/bd:1
      // 在弱點圈內只要面向弱點圓心或面向巨龍本體皆可命中（避免站在翅膀圈內朝龍攻擊被誤判 MISS）
      return dotPoint>=0.4||dotBoss>=0.35
    }).sort((a,b)=>Math.hypot(a.x-h.x,a.z-h.z)-Math.hypot(b.x-h.x,b.z-h.z))[0]
  }
  attack(id:string,t:number):AttackResult{
    const h=this.heroes.get(id)
    if(!h||this.isOver(t)||t-h.lastAt<MIN_GAP-1e-9)return {kind:'ignored'}
    if(t<h.stunnedUntil)return {kind:'stunned'}
    h.lastAt=t
    const q=this.target(h)
    if(!q)return {kind:'miss'}
    const d=Math.hypot(q.x-h.x,q.z-h.z)
    const ranged=q.part==='wing'||d>=RANGED_THRESHOLD
    const glow=this.glowAt(t)===q.part,dmg=Math.min(this.hp,BASE_DMG*(glow?GLOW_MULT:DARK_MULT))
    this.hp-=dmg;h.damage+=dmg;h.hits++;if(glow)h.glowHits++
    if(this.hp<=0){this.hp=0;this.defeatedAt=t}
    return {kind:'hit',dmg,glow,killed:this.hp===0,part:q.part,ranged,targetX:q.x,targetZ:q.z}
  }
  shield(id:string,t:number){
    const h=this.heroes.get(id),f=this.warningAt(t)
    if(!h||!f||this.isOver(t)||this.isStunned(id,t)||!inFire(h,f))return false
    h.shieldAt=t;return true
  }
  hasShield(id:string,f:Fire){const h=this.heroes.get(id);return !!h&&h.shieldAt>=f.warnAt&&h.shieldAt<f.warnAt+FIRE_WARN}
  tick(now:number){
    const burned:string[]=[]
    for(const f of this.fires){
      if(f.resolved||now<f.warnAt+FIRE_WARN)continue
      f.resolved=true;if(this.defeatedAt!==null)continue
      this.heroes.forEach((h,id)=>{
        if(!inFire(h,f)||this.hasShield(id,f))return
        h.stunnedUntil=f.warnAt+FIRE_WARN+STUN;h.burned++;burned.push(id)
      })
    }
    return burned
  }
  isOver(t:number){return this.defeatedAt!==null||t>=this.duration}
  scores(){return Object.fromEntries([...this.heroes].map(([id,h])=>[id,Math.round(h.damage*10)/10+(this.defeatedAt!==null?DEFEAT_BONUS:0)]))}
  details(){return Object.fromEntries([...this.heroes].map(([id,h])=>[id,'傷害 '+(Math.round(h.damage*10)/10).toFixed(1)+(this.defeatedAt!==null?'＋討伐獎勵':'')]))}
}
