import * as THREE from 'three'
import {defineGame,draw,three,type GameContext,type MiniGame,type Canvas2D,type PlayerInput,type GameResult,type RosterPlayer} from '@/sdk'
import {SnowLogic,COVERS} from './logic'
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
 private humanThrows=0
 private started=false
 private destroyed=false
 private lastSync=-1
 private finishAt:number|null=null
 private result:GameResult|null=null
 constructor(private ctx:GameContext){}
 initialize(){
  this.logic=new SnowLogic(this.ctx.players.map(p=>p.id),this.ctx.duration,this.ctx.random,this.ctx.options?.teamSize===5?5:10)
  this.engine=new three.PartyThreeEngine(this.ctx.stage,{skyTop:0x88afcf,skyBottom:0xeaf6ff,fogColor:0xd9e9f5,fogNear:35,fogFar:95,fov:43})
  this.engine.camera.position.set(0,25,22);this.engine.camera.lookAt(0,0,0)
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(130,110),new THREE.MeshStandardMaterial({color:0xe8f5ff,roughness:1}));floor.rotation.x=-Math.PI/2;floor.position.y=-.045;floor.receiveShadow=true;this.engine.scene.add(floor)
  // Playable rectangle is a ground marking, not a floating platform.
  const boundary=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([
   new THREE.Vector3(-15,.025,-9),new THREE.Vector3(15,.025,-9),new THREE.Vector3(15,.025,9),new THREE.Vector3(-15,.025,9)
  ]),new THREE.LineBasicMaterial({color:0x7394ac,transparent:true,opacity:.75}));this.engine.scene.add(boundary)
  // This beta is not marked Detailed-ready yet. Load existing licensed snow assets.
  const compact=three.hostArtStyle.resolvePreference(this.ctx.gameId)==='classic'
  this.assets=new three.AssetManager('detailed');this.engine.scene.add(this.assets.root)
  if(this.engine.renderer){
   // Visible collision proxies remain until the existing licensed rock models load.
   const proxies=COVERS.map(o=>{
    const m=new THREE.Mesh(new THREE.SphereGeometry(1,16,12),new THREE.MeshStandardMaterial({color:0xc9dce8,roughness:1}))
    m.scale.set(o.r,o.h/2,o.r);m.position.set(o.x,o.h/2,o.y);m.castShadow=true;m.receiveShadow=true;this.engine.scene.add(m);return m
   })
   void Promise.allSettled([
    this.assets.placeModel('nature.rock.boulder.01',COVERS.map((o,i)=>({x:o.x,y:0,z:o.y,height:o.h,rotationY:i*1.1,tint:0xd7e6ef}))).then(batch=>{
     if(this.destroyed)return
     batch.children.forEach((obj,i)=>{
      const o=COVERS[i];const size=new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3())
      const radius=Math.max(size.x,size.z)/2
      if(radius>1e-6){obj.scale.x*=o.r/radius;obj.scale.z*=o.r/radius}
     })
     for(const m of proxies){m.removeFromParent();m.geometry.dispose();m.material.dispose()}
     this.engine.canvas.dataset.snowCoverModels=String(batch.children.length)
    }),
    this.assets.loadPbrMaterial('material.snow.01',{repeat:[28,24],roughness:.92,metalness:0}).then(m=>{if(!this.destroyed){floor.material.dispose();floor.material=m as THREE.MeshStandardMaterial}}),
    this.assets.placeModel('nature.rock.boulder.01',Array.from({length:compact?8:14},(_,i)=>({x:(i%2===0?-1:1)*(18+(i%5)*3.1),y:-.035,z:-17+((i*13)%29),height:1.3+(i%4)*.65,rotationY:i*1.73,tint:0xe0edf5}))),
    this.assets.placeModel('nature.tree.oak.01',Array.from({length:compact?8:14},(_,i)=>({x:-37+((i*17)%74),y:-.035,z:-16-((i*11)%29),height:5+(i%5)*1.2,rotationY:i*2.13,tint:0xd5e5ed}))),
    this.assets.applyHdri(this.engine.scene,'hdri.snow.01',{asBackground:true,backgroundBlurriness:.12}),
   ]).then(results=>{if(!this.destroyed)this.engine.canvas.dataset.snowAssets=results.every(r=>r.status==='fulfilled'&&r.value!==null)?'loaded':'partial'})
  }
  this.particles=new three.ParticleSystem();this.engine.scene.add(this.particles.group)
  for(const [i,f] of this.logic.fighters.entries()){
   const p=this.ctx.player(f.id)
   const bot:RosterPlayer={id:f.id,name:'CPU '+(i%this.logic.size+1),avatar:'🐧',emoji:'🐧',color:f.team,hex:COLORS[f.team],character:'penguin'}
   const c=new three.PartyCharacter(p?{...p,hex:COLORS[f.team]}:bot,i);c.root.scale.setScalar(1);this.engine.scene.add(c.root);this.chars.set(f.id,c)
   const ring=new THREE.Mesh(new THREE.RingGeometry(.52,.7,32),new THREE.MeshBasicMaterial({color:COLORS[f.team],side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;this.engine.scene.add(ring);this.rings.set(f.id,ring)
  }
  this.hud=this.ctx.createCanvas();this.hud.canvas.style.pointerEvents='none';this.paint(0)
  const preview=()=>{if(this.started||this.destroyed)return;this.paint(0);this.ctx.requestFrame(preview)}
  this.ctx.requestFrame(preview)
 }
 start(){this.started=true;this.sync();this.ctx.audio.go()}
 private sync(){
  for(const p of this.ctx.players){const f=this.logic.fighter(p.id)!;const stunned=this.logic.now<f.stunUntil,cool=Math.max(0,f.readyAt-this.logic.now),c=this.logic.counts()
   this.ctx.sendToPlayers({snowTeam:f.team,snowCooldown:Math.ceil(cool*10)/10,locked:!f.hp||stunned||this.logic.finished,prompt:LABELS[f.team]+'｜'+(!f.hp?'已淘汰':stunned?'暈眩・無敵':this.logic.finished?'比賽結束':this.logic.spawnGuardLeft>1e-7?'開局無敵 '+Math.ceil(this.logic.spawnGuardLeft)+' 秒｜可移動':'移動／拉雪球'),score:'生命 '+f.hp+'/3　紅 '+c.red+' : '+c.blue+' 藍'},[p.id])
  }
 }
 onPlayerInput(i:PlayerInput){
  if(!this.started||this.logic.finished)return
  const d=i.inputData??{}
  if(i.inputType==='axis')this.logic.axis(i.playerId,Number(d.x),-Number(d.y))
  if(i.inputType==='swipe'&&this.logic.throw(i.playerId,Number(d.x),Number(d.y),Number(d.power))){this.humanThrows++;this.ctx.audio.whoosh()}
 }
 update(dt:number,now:number){
  if(this.started&&!this.logic.finished){
   const hits=this.logic.advance(now)
   for(const hit of this.logic.coverHits)this.particles?.spawnSparks(hit.x,hit.height,hit.y,0xf5fbff,10)
   for(const hit of hits){this.particles?.spawnSparks(hit.x,1,hit.y,0xe0f2fe,12);this.ctx.audio.hit();if(hit.out)this.ctx.audio.fail()}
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
  if(!webgl)for(const o of COVERS){
   const q=position(o.x,o.y);draw.roundRect(g,q.x-o.r*54,q.y-o.r*43,o.r*108,o.r*86,20,'#a4bdcf','#dcebf4',3)
  }
  for(const f of this.logic.fighters){
   const c=this.chars.get(f.id)!,ring=this.rings.get(f.id)!,stun=f.stunUntil>this.logic.now
   const guarded=this.started&&this.logic.spawnGuardLeft>1e-7
   const flash=!guarded||Math.floor(this.logic.now*8)%2===0
   c.root.position.set(f.x,0,f.y);c.root.visible=f.hp>0&&flash;c.setFacing(f.face);c.setAnimation(stun?'hit':this.logic.now-f.thrownAt<.3?'attack':Math.hypot(f.vx,f.vy)>.1?'run':'idle');c.update(dt)
   ring.position.set(f.x,.02,f.y);ring.visible=f.hp>0
   if(!f.hp)continue
   const point=position(f.x,f.y,2.65)
   if(!webgl&&flash){const foot=position(f.x,f.y);draw.roundRect(g,foot.x-24,foot.y-30,48,60,22,COLORS[f.team]);draw.text(g,f.bot?'🐧':this.ctx.player(f.id)?.emoji??'❄️',foot.x,foot.y,37)}
   draw.roundRect(g,point.x-27,point.y-8,54,10,5,'#172a3e')
   for(let n=0;n<f.hp;n++)draw.roundRect(g,point.x-25+n*17,point.y-6,15,6,3,COLORS[f.team])
   if(guarded)draw.text(g,'無敵',point.x,point.y-23,19,'#fde047')
   else if(stun)draw.text(g,'✦ 暈眩',point.x,point.y-23,19,'#eab308')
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
  if(this.started&&this.logic.spawnGuardLeft>1e-7){draw.roundRect(g,710,114,500,58,18,'#164e63');draw.text(g,'開局無敵 '+Math.ceil(this.logic.spawnGuardLeft)+' 秒',960,143,32,'#fef08a')}
  if(this.logic.finished){draw.roundRect(g,560,450,800,150,25,'#14253e');draw.text(g,this.logic.winner()===null?'平手！':LABELS[this.logic.winner()!]+'獲勝！',960,525,64)}
  this.engine.canvas.dataset.snowCounts=JSON.stringify(c)
  this.engine.canvas.dataset.snowHumanThrows=String(this.humanThrows)
  this.engine.canvas.dataset.snowCoverCount=String(COVERS.length)
  this.engine.canvas.dataset.snowSpawnGuard=String(this.started?Math.ceil(this.logic.spawnGuardLeft*10)/10:0)
  this.engine.canvas.dataset.snowBlockedShots=String(this.logic.blockedShots)
 }
 pause(){for(const p of this.ctx.players)this.logic.clear(p.id)}
 resume(){}
 onPlayerDisconnected(id:string){this.logic.clear(id)}
 onPlayerReconnected(){this.sync()}
 getResult(){return this.finishAt!==null&&this.ctx.gameTime()-this.finishAt>=1.5?this.result:null}
 destroy(){this.destroyed=true;this.assets?.dispose();this.particles?.dispose();this.ballGeo.dispose();this.ballMat.dispose();this.engine?.dispose()}
}
export default defineGame({gameId:'299-snowcraft',thumbnail:'❄️',instructions:['真人隨機均衡分成紅藍隊，電腦補到每隊5或10人。','正式開局後前2秒全員閃爍無敵，可移動及操作雪球，不會受傷或暈眩。','左手搖桿移動；右手反方向拉雪球再放開，拉越遠射越遠、冷卻越長。','利用場上六塊岩石躲避雪球，岩石會阻擋移動與投擲，請繞行。','命中暈眩1.2秒且期間免傷，累計3次淘汰。時間到以存活總數（含電腦）決勝，全滅提前結束，同數平手。'],controller:{type:'joystick',snowSling:true},scoring:{unit:'隊伍生存分'},create:ctx=>new SnowGame(ctx)})
