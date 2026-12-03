import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
function mesh(g:THREE.BufferGeometry,c:THREE.ColorRepresentation,x=0,y=0,z=0){
  const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:c,roughness:0.58,flatShading:true}))
  m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;return m
}
function box(w:number,h:number,d:number,c:THREE.ColorRepresentation,x=0,y=0,z=0){return mesh(new THREE.BoxGeometry(w,h,d),c,x,y,z)}
function batch(g:THREE.BufferGeometry,capacity:number){
  const m=new THREE.InstancedMesh(g,new THREE.MeshStandardMaterial({color:0xffffff,roughness:0.82,flatShading:true}),capacity)
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);m.count=0;m.frustumCulled=false;m.receiveShadow=true;return m
}

const S=0.02
const wx=(x:number)=>(x-960)*S,wz=(y:number)=>(y-540)*S
function camera(){const c=new THREE.OrthographicCamera(-19.2,19.2,10.8,-10.8,0.1,100);c.position.set(0,45,0.001);c.up.set(0,0,-1);c.lookAt(0,0,0);return c}
function floor(x:number,y:number,w:number,h:number,c:THREE.ColorRepresentation){return box(w*S,0.18,h*S,c,wx(x+w/2),-0.06,wz(y+h/2))}
import { COURSE,PATH_HALF,centerAt,terrainAt,type MountainRelayLogic,type Terrain } from './logic'
const ROAD:Record<Terrain,number>={slope:0xd9b77e,curve:0xe3c48c,gravel:0xb7a58a}
const LAND:Record<Terrain,number>={slope:0x7cc96b,curve:0x9ed36a,gravel:0xc9b48a}
const STRIPS=84,BUSHES=28
interface Lane{land:THREE.InstancedMesh;road:THREE.InstancedMesh;bushes:THREE.InstancedMesh;rocks:THREE.Mesh[];chars:Map<string,three.PartyCharacter>}
export class MountainScene{
  readonly engine:three.PartyThreeEngine
  private cam=camera()
  private lanes:Lane[]=[]
  private tmp=new THREE.Object3D()
  private color=new THREE.Color()
  private rockGeo?:THREE.BufferGeometry
  private rockMat?:THREE.MeshStandardMaterial
  constructor(ctx:GameContext,L:MountainRelayLogic){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0x8fd3ff,skyBottom:0xcdeeff})
    this.engine.canvas.dataset.testid='mountain-relay-3d'
    const s=this.engine.scene,background=floor(0,0,1920,1080,0xbfe7ff)
    background.position.y=-0.32;background.castShadow=false;s.add(background)
    L.runs.forEach((r,i)=>{
      // 每隊地面、道路、灌木各只需一次 instanced draw call。
      const land=batch(new THREE.BoxGeometry(900*S,0.18,1),STRIPS)
      const road=batch(new THREE.BoxGeometry(PATH_HALF*600*S,0.12,1),STRIPS)
      const bushes=batch(new THREE.SphereGeometry(0.26,12,8),BUSHES)
      const rocks:THREE.Mesh[]=[],chars=new Map<string,three.PartyCharacter>()
      s.add(land,road,bushes)
      r.team.members.forEach(id=>{const p=ctx.player(id);if(!p)return;const ch=new three.PartyCharacter(p,ctx.players.indexOf(p));ch.setLabelVisible(false);ch.root.scale.setScalar(0.70);s.add(ch.root);chars.set(id,ch)})
      const cx=450+i*1020;for(const d of [-1,1]){const rail=box(0.18,0.28,19.6,0x886e55,wx(cx+d*430),0.14,wz(590));rail.castShadow=false;s.add(rail)}
      this.lanes.push({land,road,bushes,rocks,chars})
    })
  }
  private instance(m:THREE.InstancedMesh,i:number,x:number,y:number,z:number,sx:number,sy:number,sz:number,color:number){
    this.tmp.position.set(x,y,z);this.tmp.scale.set(sx,sy,sz);this.tmp.updateMatrix()
    m.setMatrixAt(i,this.tmp.matrix);m.setColorAt(i,this.color.setHex(color))
  }
  private finishBatch(m:THREE.InstancedMesh,n:number){
    m.count=n
    if(n){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true}
  }
  update(dt:number,now:number,L:MountainRelayLogic){
    L.runs.forEach((r,i)=>{
      const v=this.lanes[i],cx=450+i*1020,yOf=(d:number)=>840-(d-r.d)*9
      const step=1.5,dBottom=r.d-240/9,dTop=r.d+(840-100)/9
      const start=Math.floor(dBottom/step)*step
      let nl=0,nr=0,nb=0
      for(let k=0;k<STRIPS;k++){
        const d=start+k*step
        const from=Math.max(d,dBottom),to=Math.min(d+step,dTop)
        if(to<=from)continue
        const t=terrainAt(Math.max(0,d)),len=(to-from)*9*S
        this.instance(v.land,nl++,wx(cx),-0.08,wz(yOf((from+to)/2)),1,1,len,d>=COURSE?0xf4f8ff:LAND[t])
        const roadFrom=Math.max(0,from),roadTo=Math.min(COURSE,to)
        if(roadTo>roadFrom){
          this.instance(v.road,nr++,wx(cx+centerAt(Math.max(0,d))*300),0.12,wz(yOf((roadFrom+roadTo)/2)),1,1,(roadTo-roadFrom)*9*S+0.02,ROAD[t])
        }
      }
      for(let d=Math.ceil(Math.max(0,dBottom)/9)*9;d<Math.min(COURSE,dTop)&&nb<BUSHES-1;d+=9){
        const t=terrainAt(d),s=t==='gravel'?0.65:1
        for(const side of [-1,1])this.instance(v.bushes,nb++,wx(cx+centerAt(d)*300+side*(PATH_HALF*300+32)),0.23,wz(yOf(d)),s,s,s,0x4d914e)
      }
      this.finishBatch(v.land,nl);this.finishBatch(v.road,nr);this.finishBatch(v.bushes,nb)
      while(v.rocks.length<r.rocks.length){
        this.rockGeo??=new THREE.DodecahedronGeometry(0.52,0)
        this.rockMat??=new THREE.MeshStandardMaterial({color:0x89817a,roughness:0.7,flatShading:true})
        const m=new THREE.Mesh(this.rockGeo,this.rockMat);m.castShadow=true
        this.engine.scene.add(m);v.rocks.push(m)
      }
      v.rocks.forEach((m,k)=>{const rock=r.rocks[k];m.visible=!!rock&&yOf(rock.d)>100&&yOf(rock.d)<1080;if(rock){m.position.set(wx(cx+rock.x*300),0.48,wz(yOf(rock.d)));m.rotation.x=rock.traveled*0.6}})
      const id=L.runner(r);v.chars.forEach((ch,pid)=>{ch.root.visible=pid===id;if(pid!==id)return;ch.root.position.set(wx(cx+r.x*300),0.16,wz(840));ch.setFacing(Math.PI);ch.setAnimation(r.finishedAt!==null?'victory':now<r.stunUntil?'hit':L.stick(id).y>0?'run':'idle');ch.update(dt)})
    })
    this.engine.renderer?.render(this.engine.scene,this.cam)
  }
  dispose(){this.engine.dispose()}
}
