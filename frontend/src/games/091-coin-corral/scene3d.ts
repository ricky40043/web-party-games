import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'

function mesh(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, x=0,y=0,z=0) {
  const m=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,roughness:0.58,flatShading:true}))
  m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true
  return m
}
function box(w:number,h:number,d:number,color:THREE.ColorRepresentation,x=0,y=0,z=0){
  return mesh(new THREE.BoxGeometry(w,h,d),color,x,y,z)
}
import { FIELD,PENS,BIG_VALUE,COIN_R,BIG_COIN_R,type CoinCorralLogic } from './logic'
const S=0.02
const wx=(x:number)=>(x-960)*S
const wz=(y:number)=>(y-540)*S
interface CoinView {root:THREE.Group;face:THREE.Mesh;rim:THREE.Mesh;tag:THREE.Mesh}
interface PusherView {root:THREE.Group;ch:three.PartyCharacter}
function coinView():CoinView {
  const root=new THREE.Group()
  const face=mesh(new THREE.CylinderGeometry(1,1,0.20,24),0xffcf3d)
  const rim=mesh(new THREE.TorusGeometry(0.82,0.045,6,24),0xb98619,0,0.12)
  rim.rotation.x=Math.PI/2
  const tag=mesh(new THREE.SphereGeometry(0.19,8,6),0xffffff,0.68,0.13,-0.68)
  root.add(face,rim,tag)
  return {root,face,rim,tag}
}
/** 保持碰撞座標與大螢幕正投影一致；金幣、推板及木欄均為實體模型。 */
export class CoinScene {
  readonly engine:three.PartyThreeEngine
  private camera=new THREE.OrthographicCamera(-19.2,19.2,10.8,-10.8,0.1,100)
  private coins:CoinView[]=[]
  private collected:CoinView[]=[]
  private pushers=new Map<string,PusherView>()
  private droplets:THREE.Mesh[]=[]
  constructor(private ctx:GameContext,logic:CoinCorralLogic){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0xbde8a4,skyBottom:0x86c96b})
    this.engine.canvas.dataset.testid='coin-corral-3d'
    this.camera.position.set(0,45,0.001);this.camera.up.set(0,0,-1);this.camera.lookAt(0,0,0)
    const scene=this.engine.scene
    scene.add(box(44,0.5,25,0x73a955,0,-0.55))
    const w=FIELD.right-FIELD.left,h=FIELD.bottom-FIELD.top
    for(let i=0;i<12;i++)scene.add(box(w*S/12,0.18,h*S,i%2?0x79bc58:0x94d16d,wx(FIELD.left+(i+0.5)*w/12),-0.12,wz(FIELD.top+h/2)))
    PENS.forEach(p=>{
      const t=logic.teams[p.team];if(!t)return
      const r=p.inner
      scene.add(box(r.w*S,0.08,r.h*S,t.color,wx(r.x+r.w/2),0.03,wz(r.y+r.h/2)))
      for(const f of p.fences){
        scene.add(box(f.w*S,0.48,f.h*S,0x995b32,wx(f.x+f.w/2),0.24,wz(f.y+f.h/2)))
        for(let x=f.x+10;x<=f.x+f.w;x+=40)scene.add(box(0.20,0.75,0.26,0xd49758,wx(x),0.38,wz(f.y+f.h/2)))
      }
      for(let y=r.y+12;y<r.y+r.h;y+=28)scene.add(box(0.12,0.035,0.30,0xffffff,wx(p.mouthX),0.10,wz(y)))
    })
    // 中央噴泉是視覺標記，原本邏輯沒有實體碰撞障礙。
    const basin=mesh(new THREE.TorusGeometry(1.1,0.10,8,32),0xe9d8a6,0,0.04,wz((FIELD.top+FIELD.bottom)/2))
    basin.rotation.x=Math.PI/2;scene.add(basin)
    scene.add(mesh(new THREE.CylinderGeometry(1.0,1.0,0.04,32),0x81d1e0,0,0.01,wz((FIELD.top+FIELD.bottom)/2)))
    for(let i=0;i<10;i++){
      const d=mesh(new THREE.SphereGeometry(0.075,8,6),0xb9efff)
      scene.add(d);this.droplets.push(d)
    }
    ctx.players.forEach((p,i)=>{
      const pu=logic.pushers.get(p.id);if(!pu)return
      const root=new THREE.Group(),r=pu.body.r*S
      root.add(mesh(new THREE.CylinderGeometry(r,r,0.24,32),logic.teams[pu.team].color,0,0.12))
      root.add(mesh(new THREE.CylinderGeometry(r-0.14,r-0.14,0.10,32),0xf5f5ef,0,0.28))
      const ch=new three.PartyCharacter(p,i);ch.root.scale.setScalar(1.28);ch.root.position.y=0.33;ch.setLabelVisible(false)
      root.add(ch.root);scene.add(root);this.pushers.set(p.id,{root,ch})
    })
  }
  update(dt:number,now:number,logic:CoinCorralLogic){
    while(this.coins.length<logic.coins.length){const c=coinView();this.engine.scene.add(c.root);this.coins.push(c)}
    this.coins.forEach((v,i)=>{
      const c=logic.coins[i];v.root.visible=!!c;if(!c)return
      v.root.position.set(wx(c.body.x),0.19,wz(c.body.y))
      v.root.scale.setScalar(c.body.r*S*Math.max(0.4,Math.min(1,(now-c.spawnedAt)*2.4+0.4)))
      v.root.rotation.y=now*3+c.id
      ;(v.face.material as THREE.MeshStandardMaterial).color.set(c.value>=BIG_VALUE?0xffa916:0xffd23f)
      const p=c.lastToucher?this.ctx.player(c.lastToucher):undefined
      v.tag.visible=!!p;if(p)(v.tag.material as THREE.MeshStandardMaterial).color.set(p.hex)
    })
    // 每隊最多呈現 54 枚入欄金幣；總分仍顯示完整邏輯值。
    const visible=logic.teams.flatMap((_,ti)=>logic.locked.filter(c=>c.team===ti).slice(-54))
    while(this.collected.length<visible.length){const c=coinView();this.engine.scene.add(c.root);this.collected.push(c)}
    const counts=new Map<number,number>()
    this.collected.forEach((v,i)=>{
      const c=visible[i];v.root.visible=!!c;if(!c)return
      const k=counts.get(c.team)??0;counts.set(c.team,k+1)
      const p=PENS[c.team].inner,col=k%6,row=Math.floor(k/6)
      const x=c.team===0?p.x+30+col*38:p.x+p.w-30-col*38
      v.root.position.set(wx(x),0.17,wz(p.y+30+row*42))
      v.root.scale.setScalar((c.value>=BIG_VALUE?BIG_COIN_R:COIN_R)*S*0.65)
      ;(v.face.material as THREE.MeshStandardMaterial).color.set(c.value>=BIG_VALUE?0xffa916:0xffd23f)
      v.tag.visible=false
    })
    this.pushers.forEach((v,id)=>{
      const p=logic.pushers.get(id);if(!p)return
      v.root.position.set(wx(p.body.x),0,wz(p.body.y))
      const speed=Math.hypot(p.body.vx,p.body.vy)
      if(speed>5)v.ch.setFacing(Math.atan2(p.body.vx,p.body.vy))
      v.ch.setAnimation(speed>30?'run':'idle',Math.max(0.8,speed/220));v.ch.update(dt)
    })
    this.droplets.forEach((d,i)=>{const f=(now*1.1+i/10)%1,a=i*2.4;d.position.set(Math.cos(a)*f*0.72,Math.sin(f*Math.PI)*0.6,wz((FIELD.top+FIELD.bottom)/2)+Math.sin(a)*f*0.72)})
    this.engine.renderer?.render(this.engine.scene,this.camera)
  }
  dispose(){this.engine.dispose()}
}
