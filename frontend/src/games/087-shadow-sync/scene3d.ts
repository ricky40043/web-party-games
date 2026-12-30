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
import { revealSpot, type ShadowSyncLogic } from './logic'

const COLORS=[0xff4d6d,0x3a86ff,0x2ec27e,0xf4a100]
const optionX=(i:number)=>px((1920-(430*4+26*3))/2+i*(430+26)+215)
interface Contestant {ch:three.PartyCharacter; homeX:number; homeY:number; team:number; member:number}

/** 舞台、答題台與動物是真正立體模型；公布前絕不依選項移動角色。 */
export class ShadowScene {
  readonly engine:three.PartyThreeEngine
  private camera=frontCamera()
  private contestants=new Map<string,Contestant>()
  private options:THREE.Group[]=[]
  constructor(ctx:GameContext,logic:ShadowSyncLogic){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0x322163,skyBottom:0x171033})
    this.engine.canvas.dataset.testid='shadow-sync-3d'
    const scene=this.engine.scene
    scene.add(box(20,11,0.45,0x30205b,0,0,-3))
    for(let i=0;i<12;i++){
      const post=box(0.11,9,0.12,i%2?0x7556d8:0x4b93ec,-9+i*1.65,0,-2.65)
      scene.add(post)
    }
    scene.add(box(19,0.35,6,0x4d397c,0,-4.2,0))
    for(let i=0;i<4;i++){
      const root=new THREE.Group();root.position.set(optionX(i),py(405),0)
      root.add(box(4.3,2.12,0.54,COLORS[i],0,0,-0.25),box(4.02,1.9,0.14,0x20263e,0,0,0.08))
      root.add(box(4.15,0.12,0.36,COLORS[i],0,-1.03,0.16))
      scene.add(root);this.options.push(root)
    }
    logic.teams.forEach((team,ti)=>{
      const w=logic.teams.length===1?1200:900,x=logic.teams.length===1?360:40+ti*940
      const cols=Math.min(4,team.members.length),cw=(w-40)/cols
      team.members.forEach((id,k)=>{
        const p=ctx.player(id);if(!p)return
        const ch=new three.PartyCharacter(p,ctx.players.indexOf(p));ch.setFacing(0)
        ch.root.scale.setScalar(0.75);ch.setLabelVisible(false)
        const homeX=px(x+20+cw*(k%cols)+cw/2),homeY=py(835+Math.floor(k/cols)*120)
        ch.root.position.set(homeX,homeY,1);scene.add(ch.root)
        this.contestants.set(id,{ch,homeX,homeY,team:ti,member:k})
      })
    })
  }
  update(dt:number,now:number,logic:ShadowSyncLogic){
    const reveal=logic.phase==='reveal'
    const groups=new Map<string,number>()
    this.options.forEach((o,i)=>{
      o.visible=!!logic.current&&logic.phase!=='done'
      o.position.y=py(reveal?365:405)
      o.rotation.y=Math.sin(now*1.2+i)*0.035
    })
    this.contestants.forEach(({ch,homeX,homeY,team,member},id)=>{
      let x=homeX,y=homeY,scale=0.75
      const picked=reveal?logic.picks.get(id):undefined
      if(picked!==undefined){
        const key=team+':'+picked,k=groups.get(key)??0;groups.set(key,k+1)
        x=optionX(picked)+revealSpot(k)/100;y=py(575+team*105);scale=0.45
      }
      // 下一題立即回原位，避免由移動方向洩漏新一題選項。
      if(!reveal){ch.root.position.set(x,y,1);ch.root.scale.setScalar(scale)}
      else{ch.root.position.lerp(new THREE.Vector3(x,y,1),Math.min(1,dt*12));ch.root.scale.setScalar(scale)}
      const major=reveal&&logic.lastReveal.get(logic.teams[team].id)?.majority.includes(id)
      ch.setAnimation(reveal?(major?'victory':'idle'):logic.phase==='question'&&logic.picks.has(id)?'idle':'idle')
      ch.update(dt)
      // member is stable for the home position, not the secret selection.
      void member
    })
    this.engine.renderer?.render(this.engine.scene,this.camera)
  }
  dispose(){this.engine.dispose()}
}
