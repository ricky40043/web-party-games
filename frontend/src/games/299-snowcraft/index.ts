import * as THREE from 'three'
import {defineGame,draw,three,type GameContext,type MiniGame,type Canvas2D,type PlayerInput,type GameResult,type RosterPlayer} from '@/sdk'
import {SnowLogic,range,RED_HP,GREEN_HP,type SnowEvent} from './logic'
const COLORS={red:'#f43f5e',green:'#16a34a'} as const
export const OUTER_SNOW_TOP_Y = -0.42

export function snowSceneryPlacements(compact: boolean) {
  const rocks = Array.from({ length: compact ? 8 : 14 }, (_, i) => {
    const height = 2 + (i % 3)
    return {
      x: -22 + i * (compact ? 6 : 3.4),
      y: OUTER_SNOW_TOP_Y - height * 0.22,
      z: -12 - (i % 2) * 2,
      height,
      tint: 0xc8dbe8,
    }
  })
  const trees = Array.from({ length: compact ? 5 : 10 }, (_, i) => ({
    x: -21 + i * (compact ? 10 : 4.6),
    y: OUTER_SNOW_TOP_Y - 0.16,
    z: -17 - (i % 2) * 2,
    height: 6 + (i % 3),
    tint: 0xc9dbe9,
  }))
  return { rocks, trees }
}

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
  this.logic=new SnowLogic(this.ctx.players.map(p=>p.id),this.ctx.duration,this.ctx.random,this.ctx.options?.startLevel??1)
  this.engine=new three.PartyThreeEngine(this.ctx.stage,{skyTop:0x759cc5,skyBottom:0xe9f5ff,fogColor:0xc9deef,fogNear:45,fogFar:100,fov:42})
  this.engine.camera.position.set(0,22,19);this.engine.camera.lookAt(0,0,.5)
  const floor=new THREE.Mesh(new THREE.BoxGeometry(32,.45,20),new THREE.MeshStandardMaterial({color:0xe8f5ff,roughness:1}));floor.position.y=-.25;floor.receiveShadow=true;this.engine.scene.add(floor)
  // Snow field around the arena, so the boulders and trees stand on something; packed walls mark the edge.
  const outer=new THREE.Mesh(new THREE.BoxGeometry(150,.4,110),new THREE.MeshStandardMaterial({color:0xb9d0e6,roughness:1}));outer.position.set(0,-.62,-18);outer.receiveShadow=true;this.engine.scene.add(outer)
  const wall=new THREE.MeshStandardMaterial({color:0xd3e4f4,roughness:.95})
  for(const s of [-1,1]){for(const [w,d,x,z] of [[32.8,.8,0,s*10.2],[.8,20.4,s*16.2,0]]){const m=new THREE.Mesh(new THREE.BoxGeometry(w,s>0&&d===.8?.35:.8,d),wall);m.position.set(x,.1,z);m.castShadow=m.receiveShadow=true;this.engine.scene.add(m)}
   const half=new THREE.Mesh(new THREE.PlaneGeometry(15.6,19.4),new THREE.MeshBasicMaterial({color:s<0?0xf87171:0x4ade80,transparent:true,opacity:.1,depthWrite:false}));half.rotation.x=-Math.PI/2;half.position.set(s*8,.005,0);this.engine.scene.add(half)}
  // This beta is not marked Detailed-ready yet. Load existing licensed snow assets.
  const compact=three.hostArtStyle.resolvePreference(this.ctx.gameId)==='classic'
  this.assets=new three.AssetManager('detailed');this.engine.scene.add(this.assets.root)
  if(this.engine.renderer){
   const scenery=snowSceneryPlacements(compact)
   void Promise.allSettled([
    this.assets.loadPbrMaterial('material.snow.01',{repeat:[3,2],roughness:.92,metalness:0,color:0xd5e6f7}).then(m=>{if(!this.destroyed){floor.material.dispose();floor.material=m as THREE.MeshStandardMaterial}}),
    this.assets.placeModel('nature.rock.boulder.01',scenery.rocks),
    this.assets.placeModel('nature.tree.oak.01',scenery.trees),
    this.assets.applyHdri(this.engine.scene,'hdri.snow.01',{asBackground:true,backgroundBlurriness:.12}),
   ]).then(results=>{if(!this.destroyed)this.engine.canvas.dataset.snowAssets=results.every(r=>r.status==='fulfilled'&&r.value!==null)?'loaded':'partial'})
  }
  this.particles=new three.ParticleSystem();this.engine.scene.add(this.particles.group)
  // 中線：兩隊各守半場
  const mid=new THREE.Mesh(new THREE.PlaneGeometry(.12,18),new THREE.MeshBasicMaterial({color:0x93c5fd,transparent:true,opacity:.7}));mid.rotation.x=-Math.PI/2;mid.position.y=.01;this.engine.scene.add(mid)
  this.syncFighters()
  this.hud=this.ctx.createCanvas();this.hud.canvas.style.pointerEvents='none';this.paint(0)
  const preview=()=>{if(this.started||this.destroyed)return;this.paint(0);this.ctx.requestFrame(preview)}
  this.ctx.requestFrame(preview)
 }
 /** 角色依 logic.fighters 建立／移除（每關綠衣會換一批） */
 private syncFighters(){
  const alive=new Set(this.logic.fighters.map(f=>f.id))
  for(const [id,c] of this.chars)if(!alive.has(id)){c.root.removeFromParent();this.chars.delete(id);this.rings.get(id)?.removeFromParent();this.rings.delete(id)}
  this.logic.fighters.forEach((f,i)=>{
   if(this.chars.has(f.id))return
   const p=this.ctx.player(f.id)
   const bot:RosterPlayer={id:f.id,name:f.team==='red'?'電腦隊友':'綠衣',avatar:'🐧',emoji:'🐧',color:f.team,hex:COLORS[f.team],character:f.team==='red'?'penguin':'frog'}
   const c=new three.PartyCharacter(p?{...p,hex:COLORS[f.team]}:bot,i);c.root.scale.setScalar(1.1);this.engine.scene.add(c.root);this.chars.set(f.id,c)
   const ring=new THREE.Mesh(new THREE.RingGeometry(.52,.7,32),new THREE.MeshBasicMaterial({color:COLORS[f.team],side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;this.engine.scene.add(ring);this.rings.set(f.id,ring)
  })
 }
 private banner='';private bannerSub='';private bannerUntil=-1
 start(){this.started=true;this.sync();this.ctx.audio.go();this.ctx.audio.startBgm(128);this.showBanner('第 1 關','綠衣 '+this.logic.greens().length+' 人，全部打倒就過關',2.2)}
 private showBanner(t:string,sub:string,sec:number){this.banner=t;this.bannerSub=sub;this.bannerUntil=this.logic.now+sec}
 private sync(){
  const L=this.logic,c=L.counts()
  for(const p of this.ctx.players){const f=L.fighter(p.id)!;const stunned=L.now<f.stunUntil
   const prompt='第 '+L.level+' 關｜'+(!f.hp?'倒下了，下一關復活':stunned?'被打中，暈眩中':L.finished?'遊戲結束':L.phase==='clear'?'過關！準備下一關':'左手移動，右手按住蓄力、往後拉瞄準')
   this.ctx.sendToPlayers({snowTeam:'red',locked:!f.hp||stunned||L.finished||L.phase!=='play',prompt,score:'生命 '+f.hp+'/'+RED_HP+'　綠衣剩 '+c.green+' 人'},[p.id])
  }
 }
 onPlayerInput(i:PlayerInput){
  if(!this.started||this.logic.finished)return
  const d=i.inputData??{}
  if(i.inputType==='axis')this.logic.axis(i.playerId,Number(d.x),-Number(d.y))
  else if(i.inputType==='aim')this.logic.aim(i.playerId,Number(d.x),Number(d.y))
  else if(i.inputType==='aim-cancel')this.logic.cancelAim(i.playerId)
  else if(i.inputType==='swipe'&&this.logic.throw(i.playerId,Number(d.x),Number(d.y),Number(d.power)))this.ctx.audio.whoosh()
 }
 update(dt:number,now:number){
  if(this.started&&!this.logic.finished){
   const events=this.logic.advance(now)
   for(const e of events)this.handle(e)
   if(events.length||now-this.lastSync>=.12||this.logic.finished){this.lastSync=now;this.sync()}
  }
  if(this.logic.finished&&this.finishAt===null){
   this.finishAt=now;this.ctx.audio.finish()
   const L=this.logic
   this.result={scores:L.scores(),details:Object.fromEntries(this.ctx.players.map(p=>{const f=L.fighter(p.id)!;return [p.id,'過 '+L.cleared+' 關｜命中 '+f.hits]}))}
  }
  this.paint(dt)
  if(this.finishAt!==null&&now-this.finishAt>=2.5)this.ctx.end()
 }
 private paint(dt:number){
  const {g,width,height}=this.hud
  const webgl=!!this.engine.renderer
  if(webgl)g.clearRect(0,0,width,height);else draw.clear(g,'#a9d9f2','#e7f7ff')
  const position=(x:number,y:number,h=0)=>{
   if(!webgl)return {x:960+x*54,y:570+y*43-h*25}
   const p=new THREE.Vector3(x,h,y).project(this.engine.camera);return {x:(p.x+1)*width/2,y:(1-p.y)*height/2}
  }
  this.syncFighters()
  // 蓄力中的人：沿瞄準方向畫出拋物線與落點，蓄越久線越長
  for(const f of this.logic.fighters){
   if(f.chargeAt===null||!f.hp)continue
   const dist=range(this.logic.charge(f)),col=f.team==='red'?'#fde047':'rgba(22,163,74,.75)'
   const peak=Math.min(2.6,dist*.14)
   g.save();g.fillStyle=col
   for(let k=1;k<=14;k++){const t=k/14,h=1.1*(1-t)+Math.sin(Math.PI*t)*peak,pt=position(f.x+f.aimX*(.6+dist*t),f.y+f.aimY*(.6+dist*t),h);g.beginPath();g.arc(pt.x,pt.y,f.bot?4:6,0,Math.PI*2);g.fill()}
   const land=position(f.x+f.aimX*(.6+dist),f.y+f.aimY*(.6+dist));g.strokeStyle=col;g.lineWidth=f.bot?3:5;g.beginPath();g.ellipse(land.x,land.y,26,13,0,0,Math.PI*2);g.stroke();g.restore()
  }
  for(const f of this.logic.fighters){
   const c=this.chars.get(f.id)!,ring=this.rings.get(f.id)!,stun=f.stunUntil>this.logic.now
   c.root.position.set(f.x,0,f.y);c.root.visible=f.hp>0;c.setFacing(f.face);c.setAnimation(stun?'hit':this.logic.now-f.thrownAt<.45?'attack':Math.hypot(f.vx,f.vy)>.1?'run':'idle');c.update(dt)
   ring.position.set(f.x,.02,f.y);ring.visible=f.hp>0
   if(!f.hp)continue
   const point=position(f.x,f.y,2.15)
   if(!webgl){const foot=position(f.x,f.y);draw.roundRect(g,foot.x-24,foot.y-30,48,60,22,COLORS[f.team]);draw.text(g,f.bot?'🐧':this.ctx.player(f.id)?.emoji??'❄️',foot.x,foot.y,37)}
   const maxHp=f.team==='red'?RED_HP:GREEN_HP
   draw.roundRect(g,point.x-27,point.y-8,54,10,5,'#172a3e')
   for(let n=0;n<f.hp;n++)draw.roundRect(g,point.x-25+n*(52/maxHp),point.y-6,52/maxHp-2,6,3,COLORS[f.team])
   if(stun)draw.text(g,'✦ 暈眩',point.x,point.y-23,19,'#eab308')
   else if(!webgl&&!f.bot)draw.text(g,this.ctx.player(f.id)?.name.slice(0,9)??'',point.x,point.y-22,20,'#172a3e')
  }
  const active=new Set(this.logic.shots.map(s=>s.id))
  for(const [id,m] of this.balls)if(!active.has(id)){m.removeFromParent();this.balls.delete(id)}
  for(const s of this.logic.shots){
   let m=this.balls.get(s.id);if(!m){m=new THREE.Mesh(this.ballGeo,this.ballMat);this.engine.scene.add(m);this.balls.set(s.id,m)}m.position.set(s.x,s.height,s.y)
   if(!webgl){const p=position(s.x,s.y,s.height);draw.roundRect(g,p.x-8,p.y-8,16,16,8,'#fff','#7da4c5',2)}
  }
  this.particles?.update(dt);this.engine.render()
  const L=this.logic,c=L.counts()
  draw.roundRect(g,40,25,450,84,20,'#9f1239');draw.text(g,'紅隊　'+c.red+' / '+L.reds().length,265,66,38)
  draw.roundRect(g,800,78,320,54,18,'#1e3a5f');draw.text(g,'第 '+L.level+' 關',960,106,34)
  draw.roundRect(g,1370,25,450,84,20,'#166534');draw.text(g,'綠衣剩　'+c.green,1595,66,38)
  draw.timerBar(g,this.ctx.duration-L.now,this.ctx.duration)
  if(this.banner&&L.now<this.bannerUntil){draw.roundRect(g,560,420,800,170,28,'rgba(20,37,62,.92)','#fde047',4);draw.text(g,this.banner,960,490,64,'#fde047');draw.text(g,this.bannerSub,960,555,30)}
  if(L.finished){draw.roundRect(g,560,420,800,170,28,'#14253e','#fff',4);draw.text(g,c.red?'時間到！':'紅隊全倒！',960,490,60);draw.text(g,'過了 '+L.cleared+' 關',960,555,34)}
  this.engine.canvas.dataset.snowCounts=JSON.stringify(c)
  this.engine.canvas.dataset.snowState=JSON.stringify({level:L.level,cleared:L.cleared,phase:L.phase,fighters:L.fighters.map(f=>({id:f.id,t:f.team[0],x:+f.x.toFixed(2),y:+f.y.toFixed(2),hp:f.hp,c:f.chargeAt!==null?1:0}))})
 }
 private handle(e:SnowEvent){
  const a=this.ctx.audio
  if(e.type==='hit'){this.particles?.spawnSparks(e.x,1,e.y,0xe0f2fe,12);a.hit();if(e.out)a.fail()}
  else if(e.type==='land')this.particles?.spawnSparks(e.x,.2,e.y,0xffffff,5)
  else if(e.type==='clear'){a.success();this.showBanner('第 '+e.level+' 關過關！','倒下的隊友下一關復活',2.2)}
  else if(e.type==='level'){a.go();this.showBanner('第 '+e.level+' 關','綠衣 '+this.logic.greens().length+' 人',2)}
  else if(e.type==='over'){a.stopBgm()}
 }
 pause(){for(const p of this.ctx.players)this.logic.clear(p.id);this.ctx.audio.pauseBgm()}
 resume(){this.ctx.audio.resumeBgm()}
 onPlayerDisconnected(id:string){this.logic.clear(id)}
 onPlayerReconnected(){this.sync()}
 getResult(){return this.finishAt!==null&&this.ctx.gameTime()-this.finishAt>=2.5?this.result:null}
 destroy(){this.destroyed=true;this.ctx.audio.stopBgm();this.assets?.dispose();this.particles?.dispose();this.ballGeo.dispose();this.ballMat.dispose();this.engine?.dispose()}
}
export default defineGame({gameId:'299-snowcraft',thumbnail:'❄️',instructions:['所有人都是紅隊，一起對抗一波波綠衣小孩；綠衣全部打倒就過關，下一關多一個。','左手搖桿移動；右手按住蓄力（按越久丟越遠）、往後拉決定方向，放開丟出。蓄力時站著不能走。','紅衣被打中 2 次倒下（下一關復活），綠衣要中 3 次；紅隊全倒或時間到就結束，比誰過的關多。'],controller:{type:'joystick',snowSling:true},scoring:{unit:'分'},create:ctx=>new SnowGame(ctx)})
