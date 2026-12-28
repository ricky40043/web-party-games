import * as THREE from 'three'
import { three, type GameContext } from '@/sdk'
function mesh(g:THREE.BufferGeometry,c:THREE.ColorRepresentation,x=0,y=0,z=0){
  const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:c,roughness:0.58,flatShading:true}))
  m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;return m
}
function box(w:number,h:number,d:number,c:THREE.ColorRepresentation,x=0,y=0,z=0){return mesh(new THREE.BoxGeometry(w,h,d),c,x,y,z)}
function ball(r:number,c:THREE.ColorRepresentation,x=0,y=0,z=0){return mesh(new THREE.SphereGeometry(r,16,10),c,x,y,z)}

const px=(x:number)=>(x-960)/100,py=(y:number)=>(540-y)/100
/** 角色大小跟著守備區寬度走，但不高過球網。 */
export function volleyScale(width:number){return Math.min(1.25,width/170)}
function camera(){const c=new THREE.OrthographicCamera(-9.6,9.6,5.4,-5.4,0.1,100);c.position.set(0,0,30);c.lookAt(0,0,0);return c}
import { GROUND,NET,NET_TOP,LEFT,RIGHT,type BallVolleyLogic } from './logic'
export class VolleyScene{
  readonly engine:three.PartyThreeEngine
  private cam=camera()
  private chars=new Map<string,three.PartyCharacter>()
  private zones:THREE.Mesh[]=[]
  private volleyball=new THREE.Group()
  constructor(ctx:GameContext){
    this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0x6fd3ff,skyBottom:0xfff1c1})
    this.engine.useFlatBackdrop({theme:'beach',radius:24,ground:0xd9b678})
    this.engine.canvas.dataset.testid='ball-volley-3d'
    const s=this.engine.scene
    const sunny=ball(0.7,0xffdf72,px(1700),py(230),-3);sunny.userData.classicOnly=true;s.add(sunny)
    const court=box(20,1.5,5,0xe9c46a,0,py(GROUND+75),-1);court.userData.skipDetailedPbr=true;s.add(court)
    for(const x of [LEFT,RIGHT])s.add(box(0.08,0.20,1.0,0xffffff,px(x),py(GROUND),0.25))
    for(const z of [-0.65,0.65])s.add(box(0.13,(GROUND-NET_TOP+20)/100,0.13,0x7b5b40,px(NET),py((GROUND+NET_TOP-20)/2),z))
    for(let y=NET_TOP;y<GROUND-60;y+=24)s.add(box(0.08,0.025,1.3,0xffffff,px(NET),py(y)))
    for(let z=-0.65;z<=0.65;z+=0.13)s.add(box(0.04,(GROUND-NET_TOP-60)/100,0.022,0xffffff,px(NET),py((GROUND+NET_TOP-60)/2),z))
    s.add(box(0.88,0.12,1.35,0xffffff,px(NET),py(NET_TOP)))
    ctx.players.forEach((p,i)=>{const ch=new three.PartyCharacter(p,i);ch.setLabelVisible(false);s.add(ch.root);this.chars.set(p.id,ch)
      const m=box(1,1.5,0.08,p.hex,0,py(GROUND+75),1.6);m.userData.skipDetailedPbr=true;s.add(m);this.zones.push(m)})
    this.volleyball.add(ball(0.30,0xffffff))
    for(let i=0;i<3;i++){const m=mesh(new THREE.TorusGeometry(0.298,0.035,8,32),i%2?0xffd23f:0x2a6fdb);m.rotation.set(i*Math.PI/3,i*0.7,0);this.volleyball.add(m)}
    s.add(this.volleyball)
  }
  update(dt:number,now:number,L:BallVolleyLogic,swings:Map<string,number>){
    this.chars.forEach(c=>{c.root.visible=false});this.zones.forEach(z=>{z.visible=false})
    let k=0
    L.teams.forEach((team,side)=>L.zones(side).forEach(z=>{
      const ch=this.chars.get(z.id);if(!ch)return
      const since=now-(swings.get(z.id)??-9),hop=since>=0&&since<0.3?Math.sin(since/0.3*Math.PI)*0.5:0
      ch.root.visible=true;ch.root.scale.setScalar(volleyScale(z.x1-z.x0));ch.root.position.set(px(z.cx),py(GROUND)+hop,0.8);ch.setFacing(side===0?Math.PI/2:-Math.PI/2);ch.setAnimation(hop>0?'swing':'idle');ch.update(dt)
      const m=this.zones[k++];m.visible=true;m.position.x=px(z.cx);m.scale.x=(z.x1-z.x0)/100;const mat=m.material as THREE.MeshStandardMaterial;mat.color.set(team.color);mat.transparent=true;mat.opacity=L.ball?.receiver===z.id?0.58:0.25
    }))
    const p=L.ballPos(now);this.volleyball.visible=!!p;if(p){this.volleyball.position.set(px(p.x),py(p.y),1.1);this.volleyball.rotation.set(now*3,now*5,now*4)}
    this.engine.renderFlat(this.cam)
  }
  dispose(){this.engine.dispose()}
}
