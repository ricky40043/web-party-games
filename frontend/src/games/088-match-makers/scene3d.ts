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
const px=(x:number)=>(x-960)/100
const py=(y:number)=>(540-y)/100
import { CELLS,COLS,ROWS,TILE_COLORS,type MatchMakersLogic } from './logic'

const GAP=12,BOARD_W=880,CELL=(BOARD_W-GAP*(COLS-1))/COLS,BOARD_Y=210
interface TileView {body:THREE.Mesh;rim:THREE.Mesh;dots:THREE.Mesh[]}
interface MemberView {ch:three.PartyCharacter;id:string}
interface BoardView {tiles:TileView[];members:MemberView[]}

/** 立體牌面使用與手機格號相同的正投影；符號與格號仍由 HUD 清楚繪製。 */
export class MatchScene {
  readonly engine:three.PartyThreeEngine
  private camera=new THREE.OrthographicCamera(-9.6,9.6,5.4,-5.4,0.1,80)
  private boards=new Map<string,BoardView>()
  constructor(ctx:GameContext,logic:MatchMakersLogic){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0x5148a0,skyBottom:0x272449})
    this.engine.canvas.dataset.testid='match-makers-3d'
    this.camera.position.set(0,0,28);this.camera.lookAt(0,0,0)
    const scene=this.engine.scene
    scene.add(box(20,11,0.5,0x302b59,0,0,-2))
    for(let i=0;i<12;i++)scene.add(box(0.07,11,0.08,0x6159a0,-9.5+i*1.7,0,-1.6))
    logic.teams.forEach((t,ti)=>{
      const bx=ti===0?60:1920-60-BOARD_W
      const bh=ROWS*(CELL+GAP)-GAP+28
      scene.add(box((BOARD_W+40)/100,bh/100,0.42,t.color,px(bx+BOARD_W/2),py(BOARD_Y-14+bh/2),-0.55))
      const tiles:TileView[]=[]
      for(let i=0;i<CELLS;i++){
        const x=px(bx+(i%COLS)*(CELL+GAP)+CELL/2),y=py(BOARD_Y+Math.floor(i/COLS)*(CELL+GAP)+CELL/2)
        const rim=box(CELL/100,CELL/100,0.28,0xf8fafc,x,y,-0.12)
        const body=box((CELL-8)/100,(CELL-8)/100,0.30,0xffffff,x,y,0.08)
        const dots:THREE.Mesh[]=[]
        for(let j=0;j<3;j++){
          const dot=mesh(new THREE.SphereGeometry(0.08,10,8),0x2a1d5c,x+(j-1)*0.24,y-CELL/200+0.20,0.27)
          scene.add(dot);dots.push(dot)
        }
        scene.add(rim,body);tiles.push({body,rim,dots})
      }
      const members:MemberView[]=[]
      const rowW=(BOARD_W+40)/Math.max(1,t.members.length)
      t.members.forEach((id,i)=>{
        const p=ctx.player(id);if(!p)return
        const x=px(bx-20+(i+0.5)*rowW)
        scene.add(box((rowW-8)/100,2,0.35,0x494369,x,py(930),-0.42))
        const ch=new three.PartyCharacter(p,ctx.players.indexOf(p));ch.setFacing(0)
        ch.root.scale.setScalar(0.39);ch.root.position.set(x,py(925),0.4)
        ch.setLabelVisible(false);scene.add(ch.root);members.push({ch,id})
      })
      this.boards.set(t.id,{tiles,members})
    })
  }
  update(dt:number,now:number,logic:MatchMakersLogic){
    logic.teams.forEach(t=>{
      const b=logic.boards.get(t.id)!,v=this.boards.get(t.id)!
      v.tiles.forEach((m,i)=>{
        const tile=b.tiles[i]
        const selected=t.members.some(id=>logic.pending.get(id)===i)
        const mat=m.body.material as THREE.MeshStandardMaterial
        mat.color.set(tile.gone?0x353052:TILE_COLORS[tile.color])
        mat.emissive.set(selected?0x574216:0x000000)
        mat.emissiveIntensity=selected?0.6+0.2*Math.sin(now*10):0
        m.body.position.z=tile.gone?-0.27:selected?0.18:0.08
        m.body.scale.setScalar(tile.gone?0.94:1)
        m.dots.forEach((d,k)=>{
          d.visible=!tile.gone&&k<tile.dots
          d.position.x=m.body.position.x+(k-(tile.dots-1)/2)*0.24
          d.position.z=m.body.position.z+0.19
        })
      })
      v.members.forEach(({ch,id})=>{
        ch.setAnimation(logic.isLocked(id,now)?'lose':logic.pending.has(id)?'swing':'idle')
        ch.update(dt)
      })
    })
    this.engine.renderer?.render(this.engine.scene,this.camera)
  }
  dispose(){this.engine.dispose()}
}
