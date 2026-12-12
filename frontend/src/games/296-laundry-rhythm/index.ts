import * as THREE from 'three'
import { LaundryStageArt } from './stage-art'
import { StaticPropLibrary } from '@/sdk/three/static-props'
import { defineGame, draw, three, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { acceptEntries, makeChart, stats, type Grade, type LaundryRound } from './logic'
class LaundryRhythm implements MiniGame {
 private engine!:three.PartyThreeEngine
 private hud!:Canvas2D
 private assets=new three.AssetManager('detailed')
 private surfaces=new THREE.Group()
 private stageArt=new LaundryStageArt()
 private props=new StaticPropLibrary()
 private sprites:THREE.Sprite[]=[]
 private spriteMaterials:THREE.SpriteMaterial[]=[]
 private spriteTextures:THREE.Texture[]=[]
 private closed=false
 private chars=new Map<string,three.PartyCharacter>()
 private effects=new Map<string,{until:number;grade:Grade;kind:string}>()
 private scores=new Map<string,Map<number,Grade>>()
 private chart!:LaundryRound
 private particles!:three.ParticleSystem
 private drumLight?:THREE.PointLight
 private now=0
 private done=false
 constructor(private ctx:GameContext){}
 initialize(){
  const {ctx}=this
  const difficulty=ctx.options?.difficulty??2
  const trackIndex=ctx.options?.musicTrack
  void trackIndex
  const beats=ctx.music?.beats??Array.from({length:80},(_,i)=>i*.5)
  this.chart={round:ctx.roundId,notes:makeChart(beats,difficulty),title:ctx.music?.track.id??'原創備援節拍',bpm:Math.round(ctx.music?.bpm??120),duration:40}
  this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0x201714,skyBottom:0x201714,fov:42})
  const scene=this.engine.scene
  this.engine.canvas.dataset.detailedScene='asset-only'
  this.engine.canvas.dataset.testid='laundry-host-3d'
  this.engine.canvas.dataset.assetStatus='loading'
  this.engine.hideSkyDome()
  scene.add(this.assets.root,this.surfaces,this.stageArt.root,this.props.root)
  scene.background=new THREE.Color(0x201714)
  this.engine.canvas.dataset.stageArt='laundry-photo-glb-v4'
  // Indoor lighting instead of the outdoor engine defaults. All props remain imported GLBs.
  scene.traverse(o=>{
   if(o instanceof THREE.HemisphereLight){o.color.set(0xffefde);o.groundColor.set(0x51434e);o.intensity=.45}
   else if(o instanceof THREE.DirectionalLight&&o!==this.engine.sun)o.intensity=.15
  })
  const sun=this.engine.sun;sun.color.set(0xffe0b7);sun.intensity=1.55;sun.position.set(-7,10,6)
  sun.shadow.camera.left=-11;sun.shadow.camera.right=11;sun.shadow.camera.top=8;sun.shadow.camera.bottom=-8
  sun.shadow.camera.near=.5;sun.shadow.camera.far=32;sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=.025
  const fill=new THREE.DirectionalLight(0xb6d8ff,.72);fill.position.set(6,5,8);scene.add(fill)
  const rim=new THREE.DirectionalLight(0xffbc80,1.15);rim.position.set(0,5,-5);scene.add(rim)
  const practical=new THREE.PointLight(0xffc27a,13,12,2);practical.position.set(-4.8,4.3,-2.1);scene.add(practical)
  const practical2=new THREE.PointLight(0xffc27a,13,12,2);practical2.position.set(4.8,4.3,-2.1);scene.add(practical2)
  const drumLight=new THREE.PointLight(0x72e3ff,8,6,2);drumLight.position.set(0,2.1,2.4);scene.add(drumLight)
  this.drumLight=drumLight
  ctx.players.forEach((p,i)=>{const c=new three.PartyCharacter(p,i);const count=ctx.players.length;const slot=i-(count-1)/2;const x=count===1?-2.4:slot*Math.min(1.88,13.16/Math.max(1,count-1))+Math.sign(slot)*.3;c.root.position.set(x,.02,3.15+Math.abs(slot)*.08);c.setFacing(-Math.sign(x)*.12);scene.add(c.root);this.chars.set(p.id,c);this.scores.set(p.id,new Map())})
  this.particles=new three.ParticleSystem(ctx.random);scene.add(this.particles.group)
  this.engine.camera.position.set(0,3.6,15.6);this.engine.camera.lookAt(0,2.05,-.55)
  this.hud=ctx.createCanvas();this.hud.canvas.style.pointerEvents='none'
 }
 async loadAssets(){
  const jobs=await Promise.allSettled([
   this.stageArt.load().then(()=>this.assets.applyHdri(this.engine.scene,'hdri.studio.01')).then(tex=>{if(!tex&&!this.closed)throw Error('laundry HDRI unavailable');if(tex&&!this.closed)this.stageArt.setReflection(tex)}),
   this.props.place('rhythm.plant',[{x:-9.1,z:1.6,height:1.7},{x:9.1,z:1.6,height:1.7}]),
   this.props.place('rhythm.lamp',[{x:-8.8,z:-3.2,height:3.5},{x:8.8,z:-3.2,height:3.5}]),
   // The imported room retains its real floor. This foreground extension is below it, never coplanar.
   this.assets.loadPbrMaterial('material.marble.01',{repeat:[5,4],color:0xb8a9a0,metalness:.08,roughness:.44}).then(material=>{
    if(this.closed)return
    const floor=new THREE.Mesh(new THREE.PlaneGeometry(30,24),material);floor.rotation.x=-Math.PI/2;floor.position.set(0,0,2);floor.receiveShadow=true;this.surfaces.add(floor)
   }),
   this.assets.loadPbrMaterial('material.wood.01',{repeat:[5,1],color:0x9a715b,roughness:.58}).then(material=>{
    if(this.closed)return
    const upper=new THREE.Mesh(new THREE.PlaneGeometry(21.9,2.32),material);upper.position.set(0,4.87,-7.55);upper.receiveShadow=true;this.surfaces.add(upper)
    const ceiling=new THREE.Mesh(new THREE.PlaneGeometry(23,13.4),material);ceiling.rotation.x=Math.PI/2;ceiling.position.set(0,6.13,-1.4);this.surfaces.add(ceiling)
   }),
   this.assets.loadPbrMaterial('material.wood.01',{repeat:[5,2],color:0x9c6860,roughness:.62}).then(material=>{
    if(this.closed)return
    const stage=new THREE.Mesh(new THREE.PlaneGeometry(16.0,4.6),material);stage.rotation.x=-Math.PI/2;stage.position.set(0,.009,3.1);stage.receiveShadow=true;this.surfaces.add(stage)
   }),
   ...['bubble','shirt','shirt2'].map(async(id,i)=>{
    const tex=await new THREE.TextureLoader().loadAsync('/game-assets/rhythm-kenney/'+id+'.png')
    if(this.closed){tex.dispose();return}
    tex.colorSpace=THREE.SRGBColorSpace;this.spriteTextures.push(tex)
    const mat=new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false,opacity:i===0?.75:1});this.spriteMaterials.push(mat)
    for(let j=0;j<(i===0?18:3);j++){
     const sprite=new THREE.Sprite(mat);sprite.userData.kind=i;sprite.userData.index=j
     this.sprites.push(sprite);this.engine.scene.add(sprite)
    }
   })
  ])
  if(this.closed)return
  this.engine.canvas.dataset.assetIds=[...this.stageArt.loadedIds,'material.marble.01','material.wood.01','hdri.studio.01','rhythm.plant','rhythm.lamp','rhythm.bubble','rhythm.shirt','rhythm.shirt2'].join(',')
  this.engine.canvas.dataset.artMeshes=String(this.stageArt.meshCount)
  this.engine.canvas.dataset.assetStatus=jobs.every(x=>x.status==='fulfilled')?'loaded':'failed'
 }
 start(){
  if(!this.ctx.music)this.ctx.audio.setRhythmTrack?.(this.chart.notes.filter(n=>n.kind!=='shake').map(n=>({t:n.t,freq:440+n.lane*55,dur:.08,type:'triangle',vol:.12})))
  this.ctx.sendToPlayers({laundry:this.chart,locked:false,prompt:''})
  this.chars.forEach(c=>c.setAnimation('dance',1))
 }
 onPlayerInput(input:PlayerInput){
  if(this.done||input.inputType!=='laundry-judgments'||input.inputData?.round!==this.chart.round)return
  const judged=this.scores.get(input.playerId);if(!judged)return
  const accepted=acceptEntries(this.chart.notes,judged,input.inputData?.entries,this.ctx.gameTime()*1000)
  if(!accepted.length)return
  const [id,grade]=accepted[accepted.length-1];const kind=this.chart.notes[id].kind
  this.effects.set(input.playerId,{until:this.now+.48,grade,kind})
  const ch=this.chars.get(input.playerId)
  if(ch){ch.setAnimation(grade==='miss'?'dance':kind==='slide'?'conduct':kind==='shake'?'dance':kind==='hold'?'clap':'wave',1.4)
   if(grade!=='miss')this.particles.spawnSparks(ch.root.position.x,2,ch.root.position.z,grade==='perfect'?0xffdf81:0x8ef6ff,grade==='perfect'?10:4)}
 }
 update(dt:number,now:number){
  this.now=now
  const pulse=this.ctx.music?.pulse(now,.2)??0
  if(this.drumLight)this.drumLight.intensity=8+4*pulse
  for(const s of this.sprites){const i=Number(s.userData.index),kind=Number(s.userData.kind);if(kind===0){s.position.set(Math.sin(now*.9+i*2.3)*(2+i%5),.6+(now*(now>34?2:1)+i*.67)%4.9,-1.1+Math.cos(i)*1.5);s.scale.setScalar((.22+(i%4)*.09)*(1+pulse*.22))}else{s.position.set((kind===1?-1:1)*(2.6+i*.44),.85+Math.sin(now*2+i)*.12,-.6);s.scale.setScalar(.48)}}

  this.chars.forEach((c,id)=>{if(!this.done&&now>(this.effects.get(id)?.until??0))c.setAnimation('dance',1);c.update(dt);c.root.visible=c.modelQuality==='glb'})
  this.particles.update(dt);this.engine.render()
  const {g,width:w,height:h}=this.hud;g.clearRect(0,0,w,h)
  draw.timerBar(g,Math.max(0,40-now),40)
  draw.text(g,'泡泡洗衣舞會',w/2,102,43,'#fff1d7')
  if(this.engine.canvas.dataset.assetStatus==='failed')draw.text(g,'部分美術載入失敗',w/2,235,24,'#f5ce91')
  draw.text(g,this.done?'洗衣完成！':now>=34?'脫水衝刺！':now>=22?'沖水時間': '節拍搓洗',w/2,157,30,'#99f5ee')
  const boxW=(w-64)/Math.max(1,this.ctx.players.length)
  this.ctx.players.forEach((p,i)=>{const x=32+i*boxW;const s=stats(this.chart.notes,this.scores.get(p.id)!);const fx=this.effects.get(p.id)
   draw.roundRect(g,x+4,h-160,boxW-8,140,16,'#12151fed',p.hex,2)
   draw.text(g,p.name.slice(0,8),x+boxW/2,h-135,22,'#fff')
   draw.text(g,this.done?'潔淨 '+s.clean+'%':s.score.toLocaleString(),x+boxW/2,h-100,30,'#fff3ac')
   draw.text(g,'COMBO '+(this.done?s.maxCombo:s.combo),x+boxW/2,h-66,20,'#a4f4ff')
   draw.text(g,this.done?(s.clean>=95?'閃亮如新':s.clean>=80?'乾淨清香':s.clean>=60?'還有污漬':'重新洗一次'):(fx&&now<fx.until?fx.grade.toUpperCase():'潔淨 '+s.clean+'%'),x+boxW/2,h-36,18,fx?.grade==='miss'?'#ff9292':'#a9ffcc')
  })
  if(now>=40&&!this.done){this.done=true;for(const judged of this.scores.values())for(const n of this.chart.notes)if(!judged.has(n.id))judged.set(n.id,'miss');this.ctx.sendToPlayers({locked:true});this.chars.forEach((c,id)=>c.setAnimation(stats(this.chart.notes,this.scores.get(id)!).clean>=80?'victory':'lose'));this.ctx.audio.finish()}
 }
 pause(){} resume(){} onPlayerDisconnected(){}
 getResult(){if(!this.done||this.now<42)return null;const scores:Record<string,number>={},details:Record<string,string>={};for(const [id,judged] of this.scores){const s=stats(this.chart.notes,judged);scores[id]=s.score;details[id]='潔淨 '+s.clean+'%・最高連擊 '+s.maxCombo}return {scores,details}}
 destroy(){this.closed=true;for(const s of this.sprites)s.removeFromParent();this.spriteMaterials.forEach(m=>m.dispose());this.spriteTextures.forEach(t=>t.dispose());this.stageArt.dispose();this.props.dispose();this.ctx.audio.setRhythmTrack?.([]);this.chars.forEach(c=>c.disposeModel());this.particles?.dispose();this.surfaces.traverse(o=>{if(o instanceof THREE.Mesh)o.geometry.dispose()});this.surfaces.removeFromParent();this.assets.dispose();this.engine?.dispose()}
}
export default defineGame({gameId:'296-laundry-rhythm',thumbnail:'🫧',controller:{type:'rhythm',lanes:8,laundryRing:true},scoring:{unit:'分'},instructions:['音符由中心向八個外圈判定點移動，抵達時點擊；黃色雙押要同時按兩個。','H 按住至完成，★ 先點中再沿箭頭曲線跟隨，內圈＋在縮合時觸碰。','脫水段跟拍輕搖手機，或點擊替代按鈕；準度越高衣服越乾淨。'],create:ctx=>new LaundryRhythm(ctx)})
