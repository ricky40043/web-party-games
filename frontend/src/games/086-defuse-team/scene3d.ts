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

/** HUD 的 1920×1080 座標映射至正面 3D 場景，保持文字與模型對齊。 */
const px=(x:number)=>(x-960)/100
const py=(y:number)=>(540-y)/100
function frontCamera(){
  const camera=new THREE.OrthographicCamera(-9.6,9.6,5.4,-5.4,0.1,80)
  camera.position.set(0,0,28);camera.lookAt(0,0,0)
  return camera
}
import { WIRES, type DefuseLogic } from './logic'

interface BombView {
  root: THREE.Group
  wires: { a: THREE.Mesh; b: THREE.Mesh; middle: THREE.Mesh; mats: THREE.MeshStandardMaterial[] }[]
  shell: THREE.Mesh
  lamp: THREE.Mesh
  chars: Map<string, three.PartyCharacter>
}

/** 彩色線為獨立 3D tube meshes，剪錯時中間一段消失；不把解答傳給畫面。 */
export class DefuseScene {
  readonly engine: three.PartyThreeEngine
  private camera=frontCamera()
  private views=new Map<string,BombView>()
  constructor(ctx:GameContext,logic:DefuseLogic){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0x253650,skyBottom:0x101a2d})
    this.engine.canvas.dataset.testid='defuse-3d'
    const n=logic.teams.length
    const wall=box(20,11,0.4,0x202c40,0,0,-2)
    wall.userData.skipDetailedPbr=true
    this.engine.scene.add(wall)
    for(let i=0;i<14;i++)this.engine.scene.add(box(0.07,11,0.06,0x3d4e63,-9.5+i*1.5,0,-1.7))
    logic.teams.forEach((t,i)=>{
      const w=n===1?1200:900, x=n===1?360:40+i*940
      const cx=x+w/2
      const root=new THREE.Group()
      root.position.set(px(cx),py(445),0)
      const shell=box((w-100)/100,4.7,0.65,0x3d4657,0,0,-0.35)
      const face=box((w-140)/100,4.3,0.22,0x242e3c,0,0,0.06)
      shell.userData.skipDetailedPbr=face.userData.skipDetailedPbr=true // 上面有白字，面板要保持深色
      root.add(shell,face)
      root.add(box(3.8,0.9,0.17,0x0b1614,0,1.64,0.28))
      for(const x of [-(w-160)/200,(w-160)/200]) for(const y of [-2.05,2.05]){
        root.add(mesh(new THREE.CylinderGeometry(0.08,0.08,0.08,6),0xa8b1bc,x,y,0.32))
      }
      root.add(box((w-180)/100,0.26,0.4,0x6c7687,0,0.75,0.28),box((w-180)/100,0.26,0.4,0x6c7687,0,-1.75,0.28))
      const wires:BombView['wires']=[]
      for(let pos=0;pos<4;pos++){
        const x=-(w-260)/200+pos*(w-260)/300
        const segment=(from:number,to:number)=>{
          const pts:THREE.Vector3[]=[]
          for(let k=0;k<=12;k++){const t=from+(to-from)*k/12;pts.push(new THREE.Vector3(x+Math.sin(t*Math.PI*2+pos)*0.14,0.75-2.5*t,0.59+Math.sin(t*Math.PI)*0.19))}
          const curve=new THREE.CatmullRomCurve3(pts)
          return mesh(new THREE.TubeGeometry(curve,18,0.095,8,false),0xffffff)
        }
        const a=segment(0,0.43),b=segment(0.57,1),middle=segment(0.43,0.57)
        root.add(a,b,middle)
        wires.push({a,b,middle,mats:[a,b,middle].map(m=>m.material as THREE.MeshStandardMaterial)})
      }
      const lamp=mesh(new THREE.SphereGeometry(0.13,10,8),0x58e09c,(w-170)/200,1.7,0.52)
      root.add(lamp);this.engine.scene.add(root)
      const chars=new Map<string,three.PartyCharacter>()
      const cols=Math.min(4,t.team.members.length),cw=(w-60)/cols
      t.team.members.forEach((id,k)=>{
        const p=ctx.player(id);if(!p)return
        const ch=new three.PartyCharacter(p,ctx.players.indexOf(p));ch.setFacing(0)
        ch.root.scale.setScalar(0.72)
        ch.root.position.set(px(x+30+cw*(k%cols)+cw/2),py(925+Math.floor(k/cols)*110),0.7)
        ch.setLabelVisible(false);this.engine.scene.add(ch.root);chars.set(id,ch)
      })
      this.views.set(t.team.id,{root,wires,shell,lamp,chars})
    })
  }
  update(dt:number,now:number,logic:DefuseLogic,flash:Map<string,{at:number;good:boolean;who:string}>){
    logic.teams.forEach(t=>{
      const v=this.views.get(t.team.id)!;const p=logic.puzzleOf(t)
      v.root.visible=!!p
      if(p)p.bomb.order.forEach((wire,pos)=>{
        const w=v.wires[pos]
        w.mats.forEach(m=>m.color.set(WIRES[wire].color))
        w.middle.visible=!t.wrongCuts.includes(wire)
      })
      const locked=now<t.lockedUntil
      const lm=v.lamp.material as THREE.MeshStandardMaterial
      lm.color.set(locked?0xff4545:0x5ce8a2);lm.emissive.copy(lm.color);lm.emissiveIntensity=0.4+0.35*Math.sin(now*9)
      v.root.rotation.z=locked?0.012*Math.sin(now*18):0
      const f=flash.get(t.team.id)
      v.chars.forEach((ch,id)=>{
        ch.setAnimation(f&&now-f.at<0.7?(f.good?'victory':id===f.who?'hit':'idle'):'idle')
        ch.update(dt)
      })
    })
    this.engine.renderer?.render(this.engine.scene,this.camera)
  }
  dispose(){this.engine.dispose()}
}
