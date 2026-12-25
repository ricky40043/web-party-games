import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
function mesh(g:THREE.BufferGeometry,c:THREE.ColorRepresentation,x=0,y=0,z=0){
  const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:c,roughness:0.58,flatShading:true}))
  m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;return m
}
function box(w:number,h:number,d:number,c:THREE.ColorRepresentation,x=0,y=0,z=0){return mesh(new THREE.BoxGeometry(w,h,d),c,x,y,z)}
function ball(r:number,c:THREE.ColorRepresentation,x=0,y=0,z=0){return mesh(new THREE.SphereGeometry(r,16,10),c,x,y,z)}

const px=(x:number)=>(x-960)/100,py=(y:number)=>(540-y)/100
function camera(){const c=new THREE.OrthographicCamera(-9.6,9.6,5.4,-5.4,0.1,100);c.position.set(0,0,30);c.lookAt(0,0,0);return c}
import { CELLS,SIZE,type BingoCannonLogic } from './logic'
const CELL=132,GAP=10,BOARD=SIZE*CELL+(SIZE-1)*GAP,BX=960-BOARD/2,BY=250
const center=(i:number)=>({x:BX+(i%SIZE)*(CELL+GAP)+CELL/2,y:BY+Math.floor(i/SIZE)*(CELL+GAP)+CELL/2})
interface Shot{team:number;cell:number;at:number;color:string;playerId:string}
export class BingoScene{
  readonly engine:three.PartyThreeEngine
  private cam=camera()
  private tiles:THREE.Mesh[]=[]
  private rims:THREE.Mesh[]=[]
  private cannons:THREE.Group[]=[]
  private shots:THREE.Mesh[]=[]
  private operators=new Map<string,three.PartyCharacter>()
  private lastNow=0
  constructor(ctx:GameContext){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0xffcf6b,skyBottom:0xff8a5c})
    this.engine.useFlatBackdrop({theme:'meadow',radius:24})
    this.engine.canvas.dataset.testid='bingo-cannon-3d'
    const s=this.engine.scene
    ctx.players.forEach((p,i)=>{
      const ch=new three.PartyCharacter(p,i);ch.setLabelVisible(false);ch.setFacing(0)
      ch.root.scale.setScalar(0.36);s.add(ch.root);this.operators.set(p.id,ch)
    })
    s.add(box(20,2.2,1.5,0xca7955,0,-4.8,-1))
    s.add(box((BOARD+48)/100,(BOARD+48)/100,0.65,0x805c9e,0,py(BY+BOARD/2),-0.45))
    for(let i=0;i<CELLS;i++){const p=center(i),r=box(CELL/100,CELL/100,0.25,0xffffff,px(p.x),py(p.y),0),m=box((CELL-8)/100,(CELL-8)/100,0.25,0xfffaf0,px(p.x),py(p.y),0.16);s.add(r,m);this.rims.push(r);this.tiles.push(m)}
    for(const x of [300,1620]){const g=new THREE.Group(),base=mesh(new THREE.CylinderGeometry(0.52,0.52,0.3,24),0x55566f);base.rotation.x=Math.PI/2;g.add(base)
      const barrel=mesh(new THREE.CylinderGeometry(0.22,0.27,1.2,16),0x36394e,0.55,0,0.25);barrel.rotation.z=-Math.PI/2;g.add(barrel);g.position.set(px(x),py(930),0.4);s.add(g);this.cannons.push(g)}
  }
  update(now:number,L:BingoCannonLogic,shots:Shot[]){
    const dt=Math.max(0,Math.min(0.1,now-this.lastNow));this.lastNow=now
    L.teams.forEach((team,i)=>team.members.forEach((id,k)=>{
      const ch=this.operators.get(id);if(!ch)return
      const x=(i===0?40:1360)+260+(k-(team.members.length-1)/2)*Math.min(95,410/Math.max(1,team.members.length))
      // Below the translucent scoreboard; above the cannon. Board cells remain untouched.
      ch.root.position.set(px(x),py(910),1.5)
      ch.setAnimation(shots.some(s=>s.playerId===id&&now-s.at<0.25)?'attack':'idle');ch.update(dt)
    }))
    L.board.forEach((c,i)=>{const team=L.teams.find(t=>t.id===c.owner);(this.tiles[i].material as THREE.MeshStandardMaterial).color.set(team?.color??'#fffaf0');(this.rims[i].material as THREE.MeshStandardMaterial).color.set(c.locked?'#ffd23f':'#ffffff');this.tiles[i].position.z=c.locked?0.23:0.16})
    this.cannons.forEach((g,i)=>{const shot=shots.filter(s=>s.team===i).at(-1),p=shot?center(shot.cell):{x:960,y:BY+BOARD/2};g.rotation.z=Math.atan2(py(p.y)-g.position.y,px(p.x)-g.position.x);(g.children[0] as THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>).material.color.set(L.teams[i].color)})
    while(this.shots.length<shots.length){const m=ball(0.18,0x252535);this.engine.scene.add(m);this.shots.push(m)}
    this.shots.forEach((m,i)=>{const s=shots[i];m.visible=!!s;if(!s)return;const k=Math.max(0,Math.min(1,(now-s.at)/0.25)),p=center(s.cell),x=s.team===0?300:1620;m.position.set(px(x+(p.x-x)*k),py(930+(p.y-930)*k-Math.sin(k*Math.PI)*160),0.9+Math.sin(k*Math.PI))})
    this.engine.captureCharacterAudit()
    this.engine.renderFlat(this.cam)
  }
  dispose(){this.operators.forEach(ch=>ch.disposeModel());this.engine.dispose()}
}
