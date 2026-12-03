import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
function mesh(g:THREE.BufferGeometry,c:THREE.ColorRepresentation,x=0,y=0,z=0){
  const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:c,roughness:0.58,flatShading:true}))
  m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;return m
}
function box(w:number,h:number,d:number,c:THREE.ColorRepresentation,x=0,y=0,z=0){return mesh(new THREE.BoxGeometry(w,h,d),c,x,y,z)}
function ball(r:number,c:THREE.ColorRepresentation,x=0,y=0,z=0){return mesh(new THREE.SphereGeometry(r,16,10),c,x,y,z)}

const S=0.02
const wx=(x:number)=>(x-960)*S,wz=(y:number)=>(y-540)*S
function camera(){const c=new THREE.OrthographicCamera(-19.2,19.2,10.8,-10.8,0.1,100);c.position.set(0,45,0.001);c.up.set(0,0,-1);c.lookAt(0,0,0);return c}
function floor(x:number,y:number,w:number,h:number,c:THREE.ColorRepresentation){return box(w*S,0.18,h*S,c,wx(x+w/2),-0.06,wz(y+h/2))}
import { COURSE,PATH_HALF,centerAt,terrainAt,type MountainRelayLogic,type Terrain } from './logic'
const ROAD:Record<Terrain,number>={slope:0xd9b77e,curve:0xe3c48c,gravel:0xb7a58a}
const LAND:Record<Terrain,number>={slope:0x7cc96b,curve:0x9ed36a,gravel:0xc9b48a}
interface Lane{land:THREE.Mesh[];road:THREE.Mesh[];bushes:THREE.Mesh[];rocks:THREE.Mesh[];chars:Map<string,three.PartyCharacter>}
export class MountainScene{
  readonly engine:three.PartyThreeEngine
  private cam=camera()
  private lanes:Lane[]=[]
  constructor(ctx:GameContext,L:MountainRelayLogic){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0x8fd3ff,skyBottom:0xcdeeff})
    this.engine.canvas.dataset.testid='mountain-relay-3d'
    const s=this.engine.scene;s.add(floor(0,0,1920,1080,0xbfe7ff))
    L.runs.forEach((r,i)=>{
      const land:THREE.Mesh[]=[],road:THREE.Mesh[]=[],bushes:THREE.Mesh[]=[],rocks:THREE.Mesh[]=[],chars=new Map<string,three.PartyCharacter>()
      for(let k=0;k<80;k++){
        const a=box(900*S,0.18,15*S,0x7cc96b),b=box(PATH_HALF*600*S,0.12,15*S,0xd9b77e)
        s.add(a,b);land.push(a);road.push(b)
      }
      for(let k=0;k<22;k++){const m=ball(0.26,0x4d914e);s.add(m);bushes.push(m)}
      r.team.members.forEach(id=>{const p=ctx.player(id);if(!p)return;const ch=new three.PartyCharacter(p,ctx.players.indexOf(p));ch.setLabelVisible(false);ch.root.scale.setScalar(0.70);s.add(ch.root);chars.set(id,ch)})
      const cx=450+i*1020;for(const d of [-1,1])s.add(box(0.18,0.28,19.6,0x886e55,wx(cx+d*430),0.14,wz(590)))
      this.lanes.push({land,road,bushes,rocks,chars})
    })
  }
  update(dt:number,now:number,L:MountainRelayLogic){
    L.runs.forEach((r,i)=>{
      const v=this.lanes[i],cx=450+i*1020,yOf=(d:number)=>840-(d-r.d)*9
      const start=Math.floor((r.d-240/9)/1.5)*1.5
      v.land.forEach((m,k)=>{const d=start+k*1.5,y=yOf(d)-6.75,t=terrainAt(d),visible=y>=95&&y<=1087;m.visible=visible;m.position.set(wx(cx),-0.08,wz(y));(m.material as THREE.MeshStandardMaterial).color.set(d>COURSE?0xf4f8ff:LAND[t]);const road=v.road[k];road.visible=visible&&d>=0&&d<COURSE;road.position.set(wx(cx+centerAt(d)*300),0.12,wz(y));(road.material as THREE.MeshStandardMaterial).color.set(ROAD[t])})
      v.bushes.forEach((m,k)=>{const d=Math.ceil(Math.max(0,start)/9)*9+Math.floor(k/2)*9,y=yOf(d),side=k%2?-1:1;m.visible=y>110&&y<1080&&d<COURSE;m.position.set(wx(cx+centerAt(d)*300+side*(PATH_HALF*300+32)),0.23,wz(y));m.scale.setScalar(terrainAt(d)==='gravel'?0.65:1)})
      while(v.rocks.length<r.rocks.length){const m=mesh(new THREE.DodecahedronGeometry(0.52,0),0x89817a);this.engine.scene.add(m);v.rocks.push(m)}
      v.rocks.forEach((m,k)=>{const rock=r.rocks[k];m.visible=!!rock&&yOf(rock.d)>100&&yOf(rock.d)<1080;if(rock){m.position.set(wx(cx+rock.x*300),0.48,wz(yOf(rock.d)));m.rotation.x=rock.traveled*0.6}})
      const id=L.runner(r);v.chars.forEach((ch,pid)=>{ch.root.visible=pid===id;if(pid!==id)return;ch.root.position.set(wx(cx+r.x*300),0.16,wz(840));ch.setFacing(Math.PI);ch.setAnimation(r.finishedAt!==null?'victory':now<r.stunUntil?'hit':L.stick(id).y>0?'run':'idle');ch.update(dt)})
    })
    this.engine.renderer?.render(this.engine.scene,this.cam)
  }
  dispose(){this.engine.dispose()}
}
