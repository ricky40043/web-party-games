export const CONTACT_RADIUS = .95
export const FIRE_RANGE = 5.5
export const FIRE_COS = .87
export const CHARGE_SPEED = 8
export const CHARGE_SECONDS = .65
const RUN_SPEED = 5.2
type Runner = { x:number; y:number; dx:number; dy:number; outAt:number|null }
type Boss = { x:number; y:number; angle:number; phase:'roam'|'warning'|'fire'|'charge'; until:number; attack:'fire'|'charge' }

export class Logic {
  players: Record<string,Runner>
  boss: Boss
  radius: number
  private lastTarget?: string
  private chargeLeft = 0

  constructor(readonly ids:string[], readonly random:()=>number, readonly duration:number, readonly warningMs=.7) {
    this.radius = 6.8 + ids.length * .3
    this.players = Object.fromEntries(ids.map((id,i) => {
      const a = i * Math.PI * 2 / ids.length
      return [id,{ x:Math.cos(a)*4, y:Math.sin(a)*4, dx:0, dy:0, outAt:null }]
    }))
    // Open between two randomly chosen spawn points, never directly at P1.
    const angle = (Math.floor(random()*ids.length)+.28+.44*random()) * Math.PI * 2 / ids.length
    this.boss = { x:0, y:0, angle, phase:'roam', until:1.5, attack:'fire' }
  }

  axis(id:string,x:number,y:number) {
    const p = this.players[id]
    if (!p || p.outAt!==null || !Number.isFinite(x) || !Number.isFinite(y)) return
    const l = Math.max(1,Math.hypot(x,y))
    p.dx = x/l
    p.dy = -y/l
  }

  alive() { return this.ids.filter(id=>this.players[id].outAt===null) }
  over(now:number) { return now>=this.duration || this.alive().length<=1 }

  // Intersection of the telegraphed ray with the arena, inset by the contact radius.
  chargeDistance() {
    const {x,y,angle} = this.boss
    const dot = x*Math.cos(angle) + y*Math.sin(angle)
    const limit = this.radius-CONTACT_RADIUS
    const edge = Math.sqrt(Math.max(0,dot*dot+limit*limit-x*x-y*y))-dot
    return Math.max(0,Math.min(CHARGE_SPEED*CHARGE_SECONDS,edge))
  }

  private warn(now:number) {
    const b = this.boss
    const live = this.alive()
    const distance = (id:string) => Math.hypot(this.players[id].x-b.x,this.players[id].y-b.y)
    const reachable = live.filter(id=>distance(id)<FIRE_RANGE)
    const fresh = reachable.filter(id=>id!==this.lastTarget)
    const pool = fresh.length ? fresh : reachable.length ? reachable : live
    const id = pool[Math.min(pool.length-1,Math.floor(this.random()*pool.length))]
    const p = this.players[id]
    const opening = this.lastTarget===undefined
    this.lastTarget = id
    // Commit before displaying the warning. Changing direction can dodge the attack.
    const lead = opening ? 0 : this.random() * RUN_SPEED * (this.warningMs + .35)
    b.angle = Math.atan2(p.y+p.dy*lead-b.y,p.x+p.dx*lead-b.x)
    b.attack = !reachable.length ? 'charge' : this.random()<.55 ? 'fire' : 'charge'
    if (this.chargeDistance()<CONTACT_RADIUS) b.attack = 'fire'
    b.phase = 'warning'
    b.until = now+this.warningMs+(opening ? .35 : 0)
  }

  step(dt:number,now:number) {
    const hits:string[] = []
    if (this.over(now)) return hits
    const h = Math.max(0,Math.min(.08,dt)), b = this.boss
    for (const id of this.alive()) {
      const p = this.players[id]
      p.x += p.dx*h*RUN_SPEED
      p.y += p.dy*h*RUN_SPEED
    }
    if (now>=b.until) {
      if (b.phase==='roam') this.warn(now)
      else if (b.phase==='warning') {
        b.phase = b.attack
        this.chargeLeft = this.chargeDistance()
        b.until = now+(b.attack==='fire' ? .85 : CHARGE_SECONDS)
      } else {
        b.phase = 'roam'
        b.until = now+1.35
        b.angle += 1.1 + this.random()*.65
      }
    }

    if (b.phase==='charge') {
      const move = Math.min(this.chargeLeft, CHARGE_SPEED*h)
      b.x += Math.cos(b.angle)*move
      b.y += Math.sin(b.angle)*move
      this.chargeLeft -= move
    } else if (b.phase==='roam') {
      b.x += Math.cos(b.angle)*h*2
      b.y += Math.sin(b.angle)*h*2
      const r = Math.hypot(b.x,b.y), limit = this.radius-CONTACT_RADIUS
      if (r>limit) {
        b.x *= limit/r
        b.y *= limit/r
        b.angle = Math.atan2(-b.y,-b.x)
      }
    }
    for (const id of this.alive()) {
      const p = this.players[id], dx = p.x-b.x, dy = p.y-b.y
      const d = Math.hypot(dx,dy)
      const inFire = b.phase==='fire' && d<FIRE_RANGE && dx*Math.cos(b.angle)+dy*Math.sin(b.angle)>d*FIRE_COS
      if (Math.hypot(p.x,p.y)>this.radius || d<CONTACT_RADIUS || inFire) {
        p.outAt = now
        p.dx = p.dy = 0
        hits.push(id)
      }
    }
    return hits
  }

  scores() {
    return Object.fromEntries(this.ids.map(id=>{
      const time = this.players[id].outAt
      return [id,time===null ? 1000 : Math.round(time*100)/100]
    }))
  }
}
