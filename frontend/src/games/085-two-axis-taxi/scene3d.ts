import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'

function mesh(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.58 }))
  m.position.set(x, y, z)
  m.castShadow = true
  m.receiveShadow = true
  return m
}
function box(w: number, h: number, d: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0) {
  return mesh(new THREE.BoxGeometry(w, h, d), color, x, y, z)
}
import { BLOCKS, MAP_H, MAP_W, ROAD_XS, ROAD_YS, type Cab, type TaxiLogic } from './logic'

type Viewport = { x: number; y: number; w: number; h: number }
interface CityView {
  root: THREE.Group
  cab: THREE.Group
  passenger: THREE.Group
  destination: THREE.Group
  marker: THREE.Mesh
  boost: THREE.Group
  arrow: THREE.Group
  cooldown: THREE.Mesh
  heading: number
  crew: three.PartyCharacter[]
}

const S = 0.02
const wx = (x: number) => (x - MAP_W / 2) * S
const wz = (y: number) => (y - MAP_H / 2) * S
const colors = [0xffc49b, 0xc4e9a1, 0x9ee7f1, 0xbeb4ff, 0xffb8dc, 0xf7e39a]

/** 每隊一座獨立城市；一個 WebGL renderer 分 viewport，不增加每隊 WebGL context。 */
export class TaxiScene {
  readonly engine: three.PartyThreeEngine
  private views: CityView[] = []
  private lastNow = 0
  private camera = new THREE.OrthographicCamera(-10, 10, 6, -6, 0.1, 100)
  constructor(ctx: GameContext, cabs: Cab[]) {
    this.engine = new three.PartyThreeEngine(ctx.stage, { skyTop: 0x8fd3ff, skyBottom: 0x5bb8f0 })
    this.engine.canvas.dataset.testid = 'taxi-3d'
    this.camera.position.set(0, 38, 8)
    this.camera.up.set(0, 1, 0)
    this.camera.lookAt(0, 0, 0)
    cabs.forEach(cab => {
      const root = new THREE.Group()
      root.add(box(MAP_W * S, 0.18, MAP_H * S, 0x555e71, 0, -0.1))
      for (const y of ROAD_YS) for (let x = 16; x < MAP_W; x += 40) {
        root.add(box(0.34, 0.015, 0.055, 0xf8fafc, wx(x), 0.012, wz(y)))
      }
      for (const x of ROAD_XS) for (let y = 16; y < MAP_H; y += 40) {
        root.add(box(0.055, 0.015, 0.34, 0xf8fafc, wx(x), 0.013, wz(y)))
      }
      BLOCKS.forEach((r, k) => {
        root.add(box(r.w*S, 0.15, r.h*S, 0xc9c9b9, wx(r.x+r.w/2), 0.07, wz(r.y+r.h/2)))
        for (let i=0;i<2;i++) {
          const w = r.w*S/2 - 0.25, d = r.h*S-0.35
          const x = wx(r.x + r.w*(i+0.5)/2), z = wz(r.y+r.h/2)
          const h = 0.4 + ((k+i)%3)*0.22
          root.add(box(w,h,d,colors[(k*2+i)%colors.length],x,0.15+h/2,z))
          root.add(box(w*0.82,0.09,d*0.82,0x596879,x,h+0.2,z))
          for (let j=0;j<3;j++) root.add(box(w*0.17,0.15,0.025,0x5b7798,x+(j-1)*w*0.27,h*0.66+0.15,z+d/2+0.02))
        }
      })
      const car = new THREE.Group()
      car.add(box(0.86,0.29,0.62,cab.team.color,0,0.25))
      car.add(box(0.49,0.27,0.51,0x263c53,-0.04,0.52))
      car.add(box(0.3,0.1,0.2,0xffdc62,-0.04,0.72))
      for(const x of [-0.29,0.29]) for(const z of [-0.31,0.31]) {
        const wheel=mesh(new THREE.CylinderGeometry(0.13,0.13,0.1,10),0x212633,x,0.14,z)
        wheel.rotation.x=Math.PI/2;car.add(wheel)
      }
      for(const z of [-0.2,0.2]) car.add(box(0.06,0.1,0.13,0xfff1af,0.45,0.27,z))
      const boost=new THREE.Group()
      for(const z of [-0.2,0.2]) {
        const flame=mesh(new THREE.ConeGeometry(0.16,0.63,8),0xff8b25,-0.71,0.2,z)
        flame.rotation.z=Math.PI/2;boost.add(flame)
      }
      car.add(boost)
      const cooldown=mesh(new THREE.TorusGeometry(0.6,0.035,6,24),0xffe066,0,0.04,0)
      cooldown.rotation.x=Math.PI/2;car.add(cooldown)
      root.add(car)
      // Selected player models are visual crew markers on the cab, never collision bodies.
      const crew = cab.team.members.flatMap((id, i) => {
        const player = ctx.player(id)
        if (!player) return []
        const ch = new three.PartyCharacter(player, ctx.players.indexOf(player))
        ch.setLabelVisible(false)
        ch.root.scale.setScalar(0.25)
        ch.root.position.set((i - (cab.team.members.length - 1) / 2) * 0.31, 0.78, 0)
        ch.setFacing(Math.PI / 2)
        car.add(ch.root)
        return [ch]
      })
      const passenger = new THREE.Group()
      passenger.add(mesh(new THREE.CapsuleGeometry(0.19,0.27,4,8),0x39d6a4,0,0.35),mesh(new THREE.SphereGeometry(0.21,10,8),0xffd1a1,0,0.73))
      const destination = new THREE.Group()
      destination.add(box(0.055,0.9,0.055,0xf8fafc,0,0.45))
      for(let y=0;y<2;y++) for(let x=0;x<3;x++) destination.add(box(0.16,0.16,0.04,(x+y)%2?0x111827:0xffffff,0.1+x*0.16,0.58+y*0.16))
      const marker=mesh(new THREE.TorusGeometry(0.63,0.06,8,32),0xffdd55,0,0.08)
      marker.rotation.x=Math.PI/2
      const arrow=new THREE.Group()
      const tip=mesh(new THREE.ConeGeometry(0.17,0.38,8),0xffe066,0.19,0.09)
      tip.rotation.z=-Math.PI/2;arrow.add(tip,box(0.29,0.06,0.12,0xffe066,-0.08,0.09))
      root.add(passenger,destination,marker,arrow)
      this.engine.scene.add(root)
      this.views.push({root,cab:car,passenger,destination,marker,boost,arrow,cooldown,heading:0,crew})
    })
  }
  update(logic: TaxiLogic, now: number, rects: Viewport[]) {
    const r=this.engine.renderer
    if(!r) return
    const dt = Math.max(0, Math.min(0.1, now - this.lastNow))
    this.lastNow = now
    const size=r.getSize(new THREE.Vector2())
    const sx=size.x/1920, sy=size.y/1080
    r.setScissorTest(false);r.setViewport(0,0,size.x,size.y);r.clear()
    r.setScissorTest(true)
    try {
      this.views.forEach((v,i)=>{
        const c=logic.cabs[i], p=rects[i], f=logic.currentFare(c)
        if(!c||!p||!f)return
        this.views.forEach((other,j)=>{other.root.visible=j===i})
        v.cab.position.set(wx(c.body.x),0,wz(c.body.y))
        if(Math.hypot(c.body.vx,c.body.vy)>5) v.heading=-Math.atan2(c.body.vy,c.body.vx)
        v.cab.rotation.y=v.heading
        v.crew.forEach(ch => {
          ch.setAnimation(now - c.lastDeliverAt < 0.6 ? 'victory' : now - c.lastPickAt < 0.4 ? 'wave' : 'idle')
          ch.update(dt)
        })
        v.boost.visible=logic.isBoosting(c,now)
        v.boost.scale.setScalar(0.9+0.12*Math.sin(now*25))
        v.cooldown.visible=c.boostReadyAt>now
        v.passenger.visible=!c.carrying
        v.passenger.position.set(wx(f.from.x),0,wz(f.from.y))
        v.destination.position.set(wx(f.to.x),0,wz(f.to.y))
        const target=c.carrying?f.to:f.from
        v.marker.position.set(wx(target.x),0.06,wz(target.y))
        v.marker.scale.setScalar(1+0.12*Math.sin(now*6))
        const dx=wx(target.x)-v.cab.position.x, dz=wz(target.y)-v.cab.position.z, d=Math.hypot(dx,dz)
        v.arrow.visible=d>1.6
        v.arrow.position.set(v.cab.position.x+(d?dx/d:0)*0.85,0.14,v.cab.position.z+(d?dz/d:0)*0.85)
        v.arrow.rotation.y=-Math.atan2(dz,dx)
        const x=Math.round(p.x*sx), y=Math.round((1080-p.y-p.h)*sy), w=Math.max(1,Math.round(p.w*sx)), h=Math.max(1,Math.round(p.h*sy))
        const aspect=w/h, halfW=Math.max(10.2,6.25*aspect), halfH=halfW/aspect
        this.camera.left=-halfW;this.camera.right=halfW;this.camera.top=halfH;this.camera.bottom=-halfH;this.camera.updateProjectionMatrix()
        r.setViewport(x,y,w,h);r.setScissor(x,y,w,h);r.render(this.engine.scene,this.camera)
      })
    } finally {
      r.setScissorTest(false);r.setViewport(0,0,size.x,size.y)
      this.views.forEach(v=>v.root.visible=true)
      this.engine.captureCharacterAudit()
    }
  }
  dispose(){this.views.forEach(v=>v.crew.forEach(ch=>ch.disposeModel()));this.engine.dispose()}
}
