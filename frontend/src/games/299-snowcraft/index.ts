import * as THREE from 'three'
import {defineGame,draw,three,type GameContext,type MiniGame,type Canvas2D,type PlayerInput,type GameResult,type RosterPlayer} from '@/sdk'
import {SnowLogic} from './logic'
const COLORS={red:'#f43f5e',blue:'#0284c7'} as const
const LABELS={red:'紅隊',blue:'藍隊'} as const
class SnowGame implements MiniGame{
 private logic!:SnowLogic
 private engine!:three.PartyThreeEngine
 private hud!:Canvas2D
 private assets?:three.AssetManager
 private particles?:three.ParticleSystem
 private chars=new Map<string,three.PartyCharacter>()
 private rings=new Map<string,THREE.Mesh>()
 private balls=new Map<number,THREE.Mesh>()
 private ballGeo=new THREE.SphereGeometry(.24,12,8)
 private ballMat=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.85})
 private started=false
 private destroyed=false
 private lastSync=-1
 private finishAt:number|null=null
 private result:GameResult|null=null
 constructor(private ctx:GameContext){}
 initialize(){
  this.logic=new SnowLogic(this.ctx.players.map(p=>p.id),this.ctx.duration,this.ctx.random,this.ctx.options?.teamSize===5?5:10)
  this.engine=new three.PartyThreeEngine(this.ctx.stage,{skyTop:0x759cc5,skyBottom:0xe9f5ff,fogColor:0xc9deef,fogNear:45,fogFar:100,fov:42})
  this.engine.camera.position.set(0,28,24);this.engine.camera.lookAt(0,0,0)
  const floor=new THREE.Mesh(new THREE.BoxGeometry(32,.45,20),new THREE.MeshStandardMaterial({color:0xe8f5ff,roughness:1}));floor.position.y=-.25;floor.receiveShadow=true;this.engine.scene.add(floor)
  // This beta is not marked Detailed-ready yet. Load existing licensed snow assets.
  const compact=three.hostArtStyle.resolvePreference(this.ctx.gameId)==='classic'
  this.assets=new three.AssetManager('detailed');this.engine.scene.add(this.assets.root)
  if(this.engine.renderer){
   void Promise.allSettled([
    this.assets.loadPbrMaterial('material.snow.01',{repeat:[7,4],roughness:.92,metalness:0}).then(m=>{if(!this.destroyed){floor.material.dispose();floor.material=m as THREE.MeshStandardMaterial}}),
    this.assets.placeModel('nature.rock.boulder.01',Array.from({length:compact?8:14},(_,i)=>({x:-22+i*(compact?6:3.4),y:-.4,z:-12-(i%2)*2,height:2+i%3,tint:0xc8dbe8}))),
    this.assets.placeModel('nature.tree.oak.01',Array.from({length:compact?5:10},(_,i)=>({x:-21+i*(compact?10:4.6),y:-.4,z:-17-(i%2)*2,height:6+i%3,tint:0xc9dbe9}))),
    this.assets.applyHdri(this.engine.scene,'hdri.snow.01',{asBackground:true,backgroundBlurriness:.12}),
   ]).then(results=>{if(!this.destroyed)this.engine.canvas.dataset.snowAssets=results.every(r=>r.status==='fulfilled'&&r.value!==null)?'loaded':'partial'})
  }
  this.particles=new three.ParticleSystem();this.engine.scene.add(this.particles.group)
  // 場內掩體障礙物（雪堡、冰岩、雪松樹），與 logic.obstacles 100% 同步碰撞尺寸
  const snowMat=new THREE.MeshStandardMaterial({color:0xf1f8ff,roughness:.9})
  const iceWallMat=new THREE.MeshStandardMaterial({color:0xbae6fd,roughness:.55,metalness:.05})
  const rockMat=new THREE.MeshStandardMaterial({color:0x64748b,roughness:.88})
  const trunkMat=new THREE.MeshStandardMaterial({color:0x7c4a2d,roughness:.95})
  const pineMat=new THREE.MeshStandardMaterial({color:0x1e6049,roughness:.85})
  for(const ob of this.logic.obstacles){
   const g=new THREE.Group();g.position.set(ob.x,0,ob.y)
   if(ob.kind==='fort'){
    const wall=new THREE.Mesh(new THREE.CylinderGeometry(ob.r*.92,ob.r,ob.h*.85,12),iceWallMat)
    wall.position.y=ob.h*.425;wall.castShadow=wall.receiveShadow=true;g.add(wall)
    const cap=new THREE.Mesh(new THREE.CylinderGeometry(ob.r*.88,ob.r*.98,ob.h*.24,12),snowMat)
    cap.position.y=ob.h*.92;cap.castShadow=cap.receiveShadow=true;g.add(cap)
   }else if(ob.kind==='rock'){
    const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(ob.r,0),rockMat)
    rock.scale.set(1,ob.h/(ob.r*1.5),1);rock.position.y=ob.h*.42;rock.castShadow=rock.receiveShadow=true;g.add(rock)
    const cap=new THREE.Mesh(new THREE.SphereGeometry(ob.r*.76,10,8,0,Math.PI*2,0,Math.PI*.48),snowMat)
    cap.position.y=ob.h*.62;cap.castShadow=true;g.add(cap)
   }else{
    const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.24,.34,1.1,8),trunkMat)
    trunk.position.y=.55;trunk.castShadow=true;g.add(trunk)
    const low=new THREE.Mesh(new THREE.ConeGeometry(ob.r*1.12,1.6,10),pineMat)
    low.position.y=1.65;low.castShadow=low.receiveShadow=true;g.add(low)
    const top=new THREE.Mesh(new THREE.ConeGeometry(ob.r*.82,1.4,10),snowMat)
    top.position.y=2.55;top.castShadow=true;g.add(top)
   }
   this.engine.scene.add(g)
  }
  for(const [i,f] of this.logic.fighters.entries()){
   const p=this.ctx.player(f.id)
   const bot:RosterPlayer={id:f.id,name:'CPU '+(i%this.logic.size+1),avatar:'🐧',emoji:'🐧',color:f.team,hex:COLORS[f.team],character:'penguin'}
   const c=new three.PartyCharacter(p?{...p,hex:COLORS[f.team]}:bot,i);c.root.scale.setScalar(.75);this.engine.scene.add(c.root);this.chars.set(f.id,c)
   const ring=new THREE.Mesh(new THREE.RingGeometry(.52,.7,32),new THREE.MeshBasicMaterial({color:COLORS[f.team],side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;this.engine.scene.add(ring);this.rings.set(f.id,ring)
  }
  this.hud=this.ctx.createCanvas();this.hud.canvas.style.pointerEvents='none';this.paint(0)
  const preview=()=>{if(this.started||this.destroyed)return;this.paint(0);this.ctx.requestFrame(preview)}
  this.ctx.requestFrame(preview)
 }
 start(){this.started=true;this.sync();this.ctx.audio.go()}
 private sync(){
  for(const p of this.ctx.players){const f=this.logic.fighter(p.id)!;const stunned=this.logic.now<f.stunUntil,cool=Math.max(0,f.readyAt-this.logic.now),c=this.logic.counts()
   this.ctx.sendToPlayers({snowTeam:f.team,snowCooldown:Math.ceil(cool*10)/10,locked:!f.hp||stunned||this.logic.finished,prompt:LABELS[f.team]+'｜'+(!f.hp?'已淘汰':stunned?'暈眩・無敵':this.logic.finished?'比賽結束':'移動／拉雪球'),score:'生命 '+f.hp+'/3　紅 '+c.red+' : '+c.blue+' 藍'},[p.id])
  }
 }
 onPlayerInput(i:PlayerInput){
  if(!this.started||this.logic.finished)return
  const d=i.inputData??{}
  if(i.inputType==='axis')this.logic.axis(i.playerId,Number(d.x),-Number(d.y))
  if(i.inputType==='swipe'&&this.logic.throw(i.playerId,Number(d.x),Number(d.y),Number(d.power)))this.ctx.audio.whoosh()
 }
 update(dt:number,now:number){
  if(this.started&&!this.logic.finished){
   const hits=this.logic.advance(now)
   for(const hit of hits){
    if(hit.obstacle){this.particles?.spawnSparks(hit.x,1,hit.y,0xffffff,8);continue}
    this.particles?.spawnSparks(hit.x,1,hit.y,0xe0f2fe,12);this.ctx.audio.hit();if(hit.out)this.ctx.audio.fail()
   }
   if(hits.length||now-this.lastSync>=.12||this.logic.finished){this.lastSync=now;this.sync()}
  }
  if(this.logic.finished&&this.finishAt===null){
   this.finishAt=now;this.ctx.audio.finish()
   const c=this.logic.counts(),winner=this.logic.winner()
   this.result={scores:this.logic.scores(),teams:this.logic.teams(),details:Object.fromEntries(this.ctx.players.map(p=>{const f=this.logic.fighter(p.id)!;return [p.id,(winner===null?'平手':winner===f.team?'勝利':'落敗')+'｜'+LABELS[f.team]+' '+c[f.team]+' 人存活｜命中 '+f.hits]}))}
  }
  this.paint(dt)
  if(this.finishAt!==null&&now-this.finishAt>=1.5)this.ctx.end()
 }
 private paint(dt:number){
  const {g,width,height}=this.hud
  const webgl=!!this.engine.renderer
  if(webgl)g.clearRect(0,0,width,height);else draw.clear(g,'#a9d9f2','#e7f7ff')
  const position=(x:number,y:number,h=0)=>{
   if(!webgl)return {x:960+x*54,y:570+y*43-h*25}
   const p=new THREE.Vector3(x,h,y).project(this.engine.camera);return {x:(p.x+1)*width/2,y:(1-p.y)*height/2}
  }
  if(!webgl){
   for(const ob of this.logic.obstacles){
    const p=position(ob.x,ob.y)
    draw.roundRect(g,p.x-ob.r*45,p.y-ob.r*35,ob.r*90,ob.r*70,18,ob.kind==='tree'?'#1e6049':ob.kind==='rock'?'#64748b':'#bae6fd','#fff',3)
   }
  }
  for(const f of this.logic.fighters){
   const c=this.chars.get(f.id)!,ring=this.rings.get(f.id)!,stun=f.stunUntil>this.logic.now
   c.root.position.set(f.x,0,f.y);c.root.visible=f.hp>0;c.setFacing(f.face);c.setAnimation(stun?'hit':this.logic.now-f.thrownAt<.3?'attack':Math.hypot(f.vx,f.vy)>.1?'run':'idle');c.update(dt)
   ring.position.set(f.x,.02,f.y);ring.visible=f.hp>0
   if(!f.hp)continue
   const point=position(f.x,f.y,2.15)
   if(!webgl){const foot=position(f.x,f.y);draw.roundRect(g,foot.x-24,foot.y-30,48,60,22,COLORS[f.team]);draw.text(g,f.bot?'🐧':this.ctx.player(f.id)?.emoji??'❄️',foot.x,foot.y,37)}
   draw.roundRect(g,point.x-27,point.y-8,54,10,5,'#172a3e')
   for(let n=0;n<f.hp;n++)draw.roundRect(g,point.x-25+n*17,point.y-6,15,6,3,COLORS[f.team])
   if(stun)draw.text(g,'✦ 暈眩',point.x,point.y-23,19,'#eab308')
   else if(!f.bot)draw.text(g,this.ctx.player(f.id)?.name.slice(0,9)??'',point.x,point.y-22,20,'#172a3e')
  }
  const active=new Set(this.logic.shots.map(s=>s.id))
  for(const [id,m] of this.balls)if(!active.has(id)){m.removeFromParent();this.balls.delete(id)}
  for(const s of this.logic.shots){
   let m=this.balls.get(s.id);if(!m){m=new THREE.Mesh(this.ballGeo,this.ballMat);this.engine.scene.add(m);this.balls.set(s.id,m)}m.position.set(s.x,s.height,s.y)
   if(!webgl){const p=position(s.x,s.y,s.height);draw.roundRect(g,p.x-8,p.y-8,16,16,8,'#fff','#7da4c5',2)}
  }
  this.particles?.update(dt);this.engine.render()
  const c=this.logic.counts()
  draw.roundRect(g,40,25,450,84,20,'#9f1239');draw.text(g,'紅隊　'+c.red+' / '+this.logic.size,265,66,38)
  draw.roundRect(g,1430,25,450,84,20,'#075985');draw.text(g,'藍隊　'+c.blue+' / '+this.logic.size,1655,66,38)
  draw.timerBar(g,this.ctx.duration-this.logic.now,this.ctx.duration)
  if(this.logic.finished){draw.roundRect(g,560,450,800,150,25,'#14253e');draw.text(g,this.logic.winner()===null?'平手！':LABELS[this.logic.winner()!]+'獲勝！',960,525,64)}
  this.engine.canvas.dataset.snowCounts=JSON.stringify(c)
 }
 pause(){for(const p of this.ctx.players)this.logic.clear(p.id)}
 resume(){}
 onPlayerDisconnected(id:string){this.logic.clear(id)}
 onPlayerReconnected(){this.sync()}
 getResult(){return this.finishAt!==null&&this.ctx.gameTime()-this.finishAt>=1.5?this.result:null}
 destroy(){this.destroyed=true;this.assets?.dispose();this.particles?.dispose();this.ballGeo.dispose();this.ballMat.dispose();this.engine?.dispose()}
}
export default defineGame({gameId:'299-snowcraft',thumbnail:'❄️',instructions:['真人隨機均衡分成紅藍隊，電腦補到每隊5或10人。','場內有雪堡、冰岩與雪松掩體可躲避；左手搖桿移動，右手反方向拉雪球放開即可無冷卻連發！','命中暈眩1.2秒且期間免傷，累計3次淘汰。時間到以存活總數（含電腦）決勝，全滅提前結束，同數平手。'],controller:{type:'joystick',snowSling:true},scoring:{unit:'隊伍生存分'},create:ctx=>new SnowGame(ctx)})
