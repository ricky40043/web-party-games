import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'

function mesh(g:THREE.BufferGeometry,color:THREE.ColorRepresentation,x=0,y=0,z=0){
  const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color,roughness:0.58,flatShading:true}))
  m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;return m
}
function box(w:number,h:number,d:number,color:THREE.ColorRepresentation,x=0,y=0,z=0){
  return mesh(new THREE.BoxGeometry(w,h,d),color,x,y,z)
}

const px=(x:number)=>(x-960)/100
const py=(y:number)=>(540-y)/100
function camera(){
  const c=new THREE.OrthographicCamera(-9.6,9.6,5.4,-5.4,0.1,100)
  c.position.set(0,0,30);c.lookAt(0,0,0);return c
}
import { TILES,type OnOffLogic,type RoundOutcome } from './logic'
const X=[330,750,1170,1590]
type Phase='wait'|'intro'|'choose'|'reveal'|'done'

/** 不接收 picks，只有揭曉結果才有玩家站位。 */
export class OnOffScene {
  readonly engine:three.PartyThreeEngine
  private cam=camera()
  private tiles:THREE.Group[]=[]
  private chars=new Map<string,three.PartyCharacter>()
  constructor(ctx:GameContext){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0x6650b8,skyBottom:0x25164d})
    this.engine.canvas.dataset.testid='on-off-3d'
    const scene=this.engine.scene
    const wall=box(20,11,0.3,0x4a3796,0,0,-3),pit=box(17.2,5.6,0.35,0x1a1140,0,py(750),-1.4)
    wall.userData.skipDetailedPbr=pit.userData.skipDetailedPbr=true
    scene.add(wall,pit)
    for(let i=0;i<12;i++)scene.add(box(0.065,10,0.08,0x7a64c4,-9.4+i*1.7,0,-2.6))
    // Studio beams behind the contestants, and a glowing lip around the pit.
    const beam=new THREE.MeshBasicMaterial({color:0xc4b5fd,transparent:true,opacity:0.16,depthWrite:false})
    for(const x of [-6.4,-2.1,2.1,6.4]){const m=new THREE.Mesh(new THREE.CylinderGeometry(0.25,1.7,6.2,4,1,true),beam);m.position.set(x,2.9,-2.2);scene.add(m)}
    const glow=new THREE.MeshBasicMaterial({color:0x22d3ee,toneMapped:false})
    for(const [w,h,x,y] of [[17.3,0.07,0,py(750)+2.82],[0.07,5.6,-8.63,py(750)],[0.07,5.6,8.63,py(750)]]){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,0.05),glow);m.position.set(x,y,-1.1);scene.add(m)}
    scene.add(box(17,0.28,1.3,0x6b58a5,0,py(350),0.0))
    TILES.forEach((t,i)=>{
      const root=new THREE.Group();root.position.set(px(X[i]),py(595),0)
      root.add(box(3.8,3.3,0.58,t.color,0,0,-0.15),box(3.52,3.0,0.12,t.color,0,0,0.21))
      for(const dx of [-1.7,1.7])root.add(box(0.09,3.0,0.08,0xffffff,dx,0,0.3))
      root.add(box(3.5,0.08,0.12,0xffffff,0,-1.48,0.3))
      root.add(box(3.3,0.18,0.4,0x242039,0,-1.72,0.0))
      scene.add(root);this.tiles.push(root)
    })
    ctx.players.forEach((p,i)=>{
      const ch=new three.PartyCharacter(p,i);ch.setFacing(0);ch.setLabelVisible(false);ch.root.visible=false
      scene.add(ch.root);this.chars.set(p.id,ch)
    })
  }
  update(dt:number,now:number,phase:Phase,logic:OnOffLogic,last:RoundOutcome|null,revealAt:number){
    const o=phase==='reveal'?last:null
    const fall=o?Math.max(0,Math.min(1,(now-revealAt-0.4)/0.8)):0
    this.tiles.forEach((tile,i)=>{
      const off=o?.off===TILES[i].id
      tile.position.y=py(595)-(off?fall*2.8:0)
      tile.rotation.x=off?fall*0.8:0
      tile.visible=!(off&&fall>=1)
    })
    this.chars.forEach(ch=>{ch.root.visible=false})
    if(o){
      TILES.forEach((tile,i)=>{
        const here=Object.keys(o.choices).filter(id=>o.choices[id]===tile.id),cols=Math.min(3,Math.max(1,here.length)),r=here.length>3?36:46
        here.forEach((id,k)=>{
          const ch=this.chars.get(id);if(!ch)return
          const falling=o.fell.includes(id)&&now-revealAt>=0.4
          ch.root.visible=!falling||fall<1
          ch.root.scale.setScalar(here.length>3?0.38:0.48)
          ch.root.position.set(px(X[i]+(k%cols-(cols-1)/2)*r*2.3),py(520+Math.floor(k/cols)*r*2.1+45+(falling?fall*fall*500:0)),0.7)
          ch.root.rotation.z=falling?fall*2:0
          ch.setAnimation(falling?'fall':now-revealAt>=0.4?'victory':'idle');ch.update(dt)
        })
      })
    }else if(phase!=='done'){
      const alive=[...logic.alive],gap=Math.min(170,1700/Math.max(1,alive.length))
      alive.forEach((id,k)=>{
        const ch=this.chars.get(id);if(!ch)return
        ch.root.visible=true;ch.root.scale.setScalar(0.5);ch.root.rotation.z=0
        ch.root.position.set(px(960+(k-(alive.length-1)/2)*gap),py(345),0.7);ch.setAnimation('idle');ch.update(dt)
      })
    }
    const keeper=this.chars.get(logic.keeper)
    if(keeper&&phase!=='done'){
      keeper.root.visible=true;keeper.root.scale.setScalar(0.46);keeper.root.rotation.z=0
      keeper.root.position.set(px(140),py(1000),0.8);keeper.setAnimation(o?'swing':'idle');keeper.update(dt)
    }
    this.engine.renderer?.render(this.engine.scene,this.cam)
  }
  dispose(){this.engine.dispose()}
}
