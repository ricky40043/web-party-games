import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'

function mesh(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, x=0,y=0,z=0) {
  const m=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,roughness:0.55,flatShading:true}))
  m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true
  return m
}
function box(w:number,h:number,d:number,color:THREE.ColorRepresentation,x=0,y=0,z=0){
  return mesh(new THREE.BoxGeometry(w,h,d),color,x,y,z)
}
import type { Team } from '@/sdk/teams'
import { FINISH,type PressKind,type RoundOutcome } from './logic'
type Phase='intro'|'ready'|'fake'|'green'|'result'|'over'
interface Runner {ch:three.PartyCharacter;team:string;dx:number;z:number}
const START=-15,END=16
/** 起跑燈只取既有 phase，避免渲染動畫提早顯示綠燈。 */
export class RaceScene {
  readonly engine:three.PartyThreeEngine
  private runners:Runner[]=[]
  private bulbs:THREE.Mesh[]=[]
  private lastX=new Map<string,number>()
  private raceCamera=new three.SideRaceCamera({finishX:END,safe:{bottom:-.55,top:.5}})
  private raceCameraReady=false
  constructor(ctx:GameContext,teams:Team[]){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0x78c8ff,skyBottom:0xffe4bd,fov:43})
    this.engine.canvas.dataset.testid='jump-gun-3d'
    const scene=this.engine.scene
    scene.add(box(52,0.5,27,0x78be63,0,-0.3))
    teams.forEach((t,i)=>{
      const z=i===0?-4.5:4.5
      scene.add(box(42,0.15,8, i===0?0xbc6149:0xd0784f,0,0.01,z))
      for(const side of [-1,1])scene.add(box(42,0.035,0.11,0xf8fafc,0,0.11,z+side*3.8))
      for(let k=0;k<=FINISH;k++)scene.add(box(k===FINISH?0.32:0.10,0.04,7.5,0xffffff,START+(END-START)*k/FINISH,0.12,z))
      for(let k=0;k<10;k++)scene.add(box(0.3,0.045,0.75,k%2?0x111827:0xffffff,END,0.15,z-3.4+k*0.75))
      t.members.forEach((id,k)=>{
        const p=ctx.player(id);if(!p)return
        const ch=new three.PartyCharacter(p,ctx.players.indexOf(p))
        ch.root.scale.setScalar(0.9)
        const dx=-(k%2)*1.55,rz=z+(Math.floor(k/2)-(Math.ceil(t.members.length/2)-1)/2)*2.05
        ch.root.position.set(START+dx,0.13,rz);ch.setFacing(Math.PI/2)
        scene.add(ch.root);this.runners.push({ch,team:t.id,dx,z:rz})
      })
    })
    for(let x=-23;x<=23;x+=5)scene.add(three.createTree(x,-11,0.65))
    const lampX=-9
    scene.add(box(0.25,3,0.25,0xe2e8f0,lampX,1.5,-9.7))
    scene.add(box(5.3,1.9,0.65,0x172033,lampX,3.4,-9.7))
    for(let i=0;i<3;i++){
      const bulb=mesh(new THREE.SphereGeometry(0.55,16,10),0x3b4654,lampX+(i-1)*1.65,3.4,-9.22)
      scene.add(bulb);this.bulbs.push(bulb)
    }
    for(const z of [-9,9]){
      scene.add(box(0.25,4,0.25,0xffffff,END,2,z))
      scene.add(box(0.2,0.75,1.5,0xffd166,END,3.6,z))
    }
  }
  update(dt:number,phase:Phase,shown:Map<string,number>,marks:Map<string,{kind:PressKind;at:number}>,outcomes:RoundOutcome[],winner:string|null){
    const lit=phase==='green'?2:phase==='fake'?1:phase==='ready'?0:-1
    const colors=[0xff3030,0xffd52d,0x33f578]
    this.bulbs.forEach((b,i)=>{
      const mat=b.material as THREE.MeshStandardMaterial
      mat.color.set(lit===i?colors[i]:0x364050);mat.emissive.set(lit===i?colors[i]:0x000000);mat.emissiveIntensity=lit===i?1.5:0
    })
    this.runners.forEach(({ch,team,dx,z})=>{
      const x=START+(END-START)*(shown.get(team)??0)/FINISH+dx
      const prev=this.lastX.get(ch.player.id)??x
      const mark=marks.get(ch.player.id)
      const outcome=outcomes.find(o=>o.teamId===team)
      ch.root.position.set(x,0.13,z)
      ch.setFacing(x<prev-0.01?-Math.PI/2:Math.PI/2)
      ch.setAnimation(phase==='over'?(winner===null?'idle':team===winner?'victory':'lose'):phase==='result'&&Math.abs(x-prev)>0.006?'run':mark?.kind==='false-start'?'lose':phase==='result'&&outcome?.result==='dash'?'victory':'idle')
      ch.update(dt);this.lastX.set(ch.player.id,x)
    })
    this.raceCamera.update(this.engine.camera,this.runners.map(r=>({id:r.ch.player.id,x:r.ch.root.position.x,y:0,z:r.z,height:2.7,radius:.9})),dt,{snap:!this.raceCameraReady})
    this.raceCameraReady=true
    this.engine.render()
  }
  dispose(){this.engine.dispose()}
}
