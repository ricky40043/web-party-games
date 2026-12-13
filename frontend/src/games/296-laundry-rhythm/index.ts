import * as THREE from 'three'
import { LaundryStageArt } from './stage-art'
import { HERO_Z,laundrySlot,laundryCamera } from './stage-layout'
import { defineGame, draw, three, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { acceptEntries, makeChart, stats, type Grade, type LaundryRound } from './logic'
class LaundryRhythm implements MiniGame {
 private engine!:three.PartyThreeEngine
 private hud!:Canvas2D
 private assets=new three.AssetManager('detailed')
 private surfaces=new THREE.Group()
 private stageArt=new LaundryStageArt()
 private rhythmRings:THREE.Mesh<THREE.RingGeometry,THREE.MeshBasicMaterial>[]=[]
 private playerRings=new Map<string,THREE.Mesh<THREE.RingGeometry,THREE.MeshBasicMaterial>>()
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
 private floorEnvironment?:THREE.Texture
 private contactTexture?:THREE.CanvasTexture
 private contactShadows=new Map<string,THREE.Mesh<THREE.PlaneGeometry,THREE.MeshBasicMaterial>>()
 private now=0
 private done=false
 constructor(private ctx:GameContext){}
 initialize(){
  const {ctx}=this
  const difficulty=ctx.options?.difficulty??2
  const beats=ctx.music?.beats??Array.from({length:80},(_,i)=>i*.5)
  this.chart={round:ctx.roundId,notes:makeChart(beats,difficulty),title:ctx.music?.track.id??'原創備援節拍',bpm:Math.round(ctx.music?.bpm??120),duration:40}
  ctx.music?.addGuide(this.chart.notes.flatMap(n=>n.end>n.t?[n,{t:n.end,lane:n.lane}]:[n]))
  this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0x10202a,skyBottom:0x10202a,fov:laundryCamera(ctx.players.length).fov})
  const scene=this.engine.scene
  this.engine.canvas.dataset.detailedScene='asset-only'
  this.engine.canvas.dataset.testid='laundry-host-3d'
  this.engine.canvas.dataset.assetStatus='loading'
  this.engine.hideSkyDome()
  scene.add(this.assets.root,this.surfaces,this.stageArt.root)
  scene.background=new THREE.Color(0x10202a)
  this.engine.canvas.dataset.stageArt='laundry-photo-glb-v6'
  // Indoor lighting instead of the outdoor engine defaults. All props remain imported GLBs.
  scene.traverse(o=>{
   if(o instanceof THREE.HemisphereLight){o.color.set(0xffefde);o.groundColor.set(0x20353d);o.intensity=.42}
   else if(o instanceof THREE.DirectionalLight&&o!==this.engine.sun)o.intensity=.15
  })
  const sun=this.engine.sun;sun.color.set(0xffe0b7);sun.intensity=1.95;sun.position.set(-6,8,5)
  sun.shadow.camera.left=-11;sun.shadow.camera.right=11;sun.shadow.camera.top=8;sun.shadow.camera.bottom=-8
  sun.shadow.camera.near=.5;sun.shadow.camera.far=32;sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=.025
  const fill=new THREE.DirectionalLight(0x9ccfff,.82);fill.position.set(6,5,8);scene.add(fill)
  const rim=new THREE.DirectionalLight(0x74c9ff,1.25);rim.position.set(0,5,-5);scene.add(rim)
  const practical=new THREE.PointLight(0xffc27a,29,10,2);practical.position.set(-5.8,4.6,-4.6);scene.add(practical)
  const practical2=new THREE.PointLight(0xffc27a,29,10,2);practical2.position.set(5.8,4.6,-4.6);scene.add(practical2)
  const drumLight=new THREE.PointLight(0x72e3ff,8,6,2);drumLight.position.set(0,2.75,3.15);scene.add(drumLight)
  this.drumLight=drumLight
  // Low-cost soft contact shadows survive the automatic no-shadow GPU tier.
  const shadowCanvas=document.createElement('canvas');shadowCanvas.width=shadowCanvas.height=64
  const sg=shadowCanvas.getContext('2d')
  if(sg){const fade=sg.createRadialGradient(32,32,2,32,32,32);fade.addColorStop(0,'rgba(0,0,0,.65)');fade.addColorStop(.48,'rgba(0,0,0,.32)');fade.addColorStop(1,'rgba(0,0,0,0)');sg.fillStyle=fade;sg.fillRect(0,0,64,64);this.contactTexture=new THREE.CanvasTexture(shadowCanvas)}
  ctx.players.forEach((p,i)=>{const c=new three.PartyCharacter(p,i);const pos=laundrySlot(i,ctx.players.length);const x=pos.x;c.root.position.set(x,.02,pos.z);c.setFacing(pos.yaw);c.setLabelVisible(false);scene.add(c.root);this.chars.set(p.id,c);this.scores.set(p.id,new Map());if(this.contactTexture){const shadow=new THREE.Mesh(new THREE.PlaneGeometry(1.9,1.45),new THREE.MeshBasicMaterial({map:this.contactTexture,transparent:true,depthWrite:false,opacity:.85,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-1}));shadow.rotation.x=-Math.PI/2;shadow.position.set(x,.012,c.root.position.z);scene.add(shadow);this.contactShadows.set(p.id,shadow)}
   const ring=new THREE.Mesh(new THREE.RingGeometry(.8,.845,48),new THREE.MeshBasicMaterial({color:p.hex,transparent:true,opacity:.44,depthWrite:false,toneMapped:false}));ring.rotation.x=-Math.PI/2;ring.position.set(x,.023,pos.z);scene.add(ring);this.playerRings.set(p.id,ring)
  })
  this.particles=new three.ParticleSystem(ctx.random);scene.add(this.particles.group)
  // These are animated rhythm VFX, not substitute geometry for any scenery prop.
  for(const [i,radius] of [2.05,2.45,2.85].entries()){
   const ring=new THREE.Mesh(new THREE.RingGeometry(radius,radius+.045,80),new THREE.MeshBasicMaterial({color:i===1?0xffc77c:0x53dfff,transparent:true,opacity:.65,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false}));ring.rotation.x=-Math.PI/2;ring.position.set(0,.023+i*.001,HERO_Z);scene.add(ring);this.rhythmRings.push(ring)
  }
  const camera=laundryCamera(ctx.players.length);this.engine.camera.position.set(0,camera.y,camera.z);this.engine.camera.lookAt(0,camera.targetY,-.2)
  this.hud=ctx.createCanvas();this.hud.canvas.style.pointerEvents='none'
 }
 async loadAssets(){
  const jobs=await Promise.allSettled([
   this.stageArt.load().then(()=>this.assets.applyHdri(this.engine.scene,'hdri.studio.01')).then(tex=>{if(!tex&&!this.closed)throw Error('laundry HDRI unavailable');if(tex&&!this.closed){this.stageArt.setReflection(tex);this.floorEnvironment=tex;for(const o of this.surfaces.children){if(o instanceof THREE.Mesh&&o.material instanceof THREE.MeshStandardMaterial&&o.name==='laundry-floor'){o.material.envMap=tex;o.material.envMapIntensity=.65;o.material.needsUpdate=true}}this.engine.canvas.dataset.reflection='imported-hdri'}}),
   // Use the licensed textured floor over the imported slab; stage-art hides only its old floor surface.
   this.assets.loadPbrMaterial('material.marble.01',{repeat:[6,4],color:0xb4bbb9,metalness:.24,roughness:.4}).then(material=>{
    if(this.closed)return
    const floor=new THREE.Mesh(new THREE.PlaneGeometry(30,24),material);floor.name='laundry-floor';floor.rotation.x=-Math.PI/2;floor.position.set(0,-.008,2);material.roughnessMap=null;material.roughness=.4;if(this.floorEnvironment){material.envMap=this.floorEnvironment;material.envMapIntensity=.65;material.needsUpdate=true}floor.receiveShadow=true;this.surfaces.add(floor)
   }),
   this.assets.loadPbrMaterial('material.planks.01',{repeat:[8,2],color:0xb59a7f,roughness:.68}).then(material=>{
    if(this.closed)return
    const upper=new THREE.Mesh(new THREE.PlaneGeometry(21.9,2.4),material);upper.position.set(0,4.85,-7.86);upper.receiveShadow=true;this.surfaces.add(upper)
    const ceiling=new THREE.Mesh(new THREE.PlaneGeometry(23,13.4),material);ceiling.rotation.x=Math.PI/2;ceiling.position.set(0,6.13,-1.4);this.surfaces.add(ceiling)
   }),
   this.assets.loadPbrMaterial('material.tiles.01',{repeat:[5,3],color:0x567d81,roughness:.74}).then(material=>{
    if(this.closed)return
    for(const side of [-1,1]){
     const panel=new THREE.Mesh(new THREE.PlaneGeometry(12.9,5.95),material);panel.rotation.y=-side*Math.PI/2;panel.position.set(side*11.36,2.98,-1.1);panel.receiveShadow=true;this.surfaces.add(panel)
    }
   }),
   ...['bubble'].map(async(id,i)=>{
    const tex=await new THREE.TextureLoader().loadAsync('/game-assets/rhythm-kenney/'+id+'.png')
    if(this.closed){tex.dispose();return}
    tex.colorSpace=THREE.SRGBColorSpace;this.spriteTextures.push(tex)
    const mat=new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false,opacity:i===0?.75:1});this.spriteMaterials.push(mat)
    for(let j=0;j<(i===0?30:3);j++){
     const sprite=new THREE.Sprite(mat);sprite.userData.kind=i;sprite.userData.index=j
     this.sprites.push(sprite);this.engine.scene.add(sprite)
    }
   })
  ])
  if(this.closed)return
  this.engine.canvas.dataset.assetIds=[...this.stageArt.loadedIds,'material.marble.01','material.planks.01','material.tiles.01','hdri.studio.01','rhythm.bubble'].join(',')
  this.engine.canvas.dataset.artMeshes=String(this.stageArt.meshCount)
  this.engine.canvas.dataset.heroHeight=this.stageArt.heroHeight.toFixed(2)
  this.engine.canvas.dataset.sideMachines=String(this.stageArt.sideMachines)
  this.engine.canvas.dataset.rhythmRings=String(this.rhythmRings.length)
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
  const phase=now>=34?2:now>=22?1:0
  if(this.drumLight){this.drumLight.color.setHex(phase===2?0xffb673:0x72e3ff);this.drumLight.intensity=10+7*pulse+phase*2}
  this.rhythmRings.forEach((ring,i)=>{ring.material.color.setHex(phase===2?0xffc16e:i===1?0x85e8d9:0x53dfff);ring.material.opacity=.3+.36*pulse;ring.scale.setScalar(1+.035*pulse*(i+1))})
  this.playerRings.forEach((ring,id)=>{const effect=this.effects.get(id);const hit=effect&&now<effect.until&&effect.grade!=='miss';ring.material.opacity=hit ? .95 : .3+.25*pulse;ring.scale.setScalar(hit?1.12:1)})
  for(const s of this.sprites){const i=Number(s.userData.index),kind=Number(s.userData.kind);if(kind===0){s.position.set(Math.sin(now*.65+i*2.3)*(2+i%7),.6+(now*(.6+phase*.45)+i*.67)%5.3,-2.2+Math.cos(i)*3.8);s.scale.setScalar((.19+(i%4)*.10)*(1+pulse*.25))}else{s.position.set((kind===1?-1:1)*(2.6+i*.44),.85+Math.sin(now*2+i)*.12,-.6);s.scale.setScalar(.48)}}

  this.chars.forEach((c,id)=>{if(!this.done&&now>(this.effects.get(id)?.until??0))c.setAnimation('dance',1);c.update(dt);c.root.visible=c.modelQuality==='glb';const shadow=this.contactShadows.get(id);if(shadow){shadow.visible=c.root.visible;shadow.position.x=c.root.position.x;shadow.position.z=c.root.position.z}})
  this.particles.update(dt);this.engine.render()
  this.engine.canvas.dataset.visibleActors=String([...this.chars.values()].filter(c=>c.root.visible).length)
  this.playerRings.forEach((ring,id)=>{ring.visible=this.chars.get(id)?.root.visible??false})
  const {g,width:w,height:h}=this.hud;g.clearRect(0,0,w,h)
  draw.timerBar(g,Math.max(0,40-now),40)
  draw.roundRect(g,w/2-270,58,540,116,23,'#081e2be8','#6ecad8',2)
  draw.text(g,'泡泡洗衣舞會',w/2,98,43,'#f5fcff')
  if(this.engine.canvas.dataset.assetStatus==='failed')draw.text(g,'部分美術載入失敗',w/2,235,24,'#f5ce91')
  draw.text(g,this.done?'洗衣完成！':now>=34?'脫水衝刺！':now>=22?'沖水時間': '節拍搓洗',w/2,146,27,'#99f5ee')
  const boxW=(w-64)/Math.max(1,this.ctx.players.length)
  this.ctx.players.forEach((p,i)=>{const x=32+i*boxW;const s=stats(this.chart.notes,this.scores.get(p.id)!);const fx=this.effects.get(p.id)
   draw.roundRect(g,x+4,h-158,boxW-8,142,16,'#0b1928ee',p.hex,2)
   const barX=x+15,barW=Math.max(1,boxW-30);draw.roundRect(g,barX,h-27,barW,7,3,'#263845')
   if(s.clean>0)draw.roundRect(g,barX,h-27,barW*Math.min(1,s.clean/100),7,3,p.hex)
   draw.text(g,p.name.slice(0,8),x+boxW/2,h-135,22,'#fff')
   draw.text(g,this.done?'潔淨 '+s.clean+'%':s.score.toLocaleString(),x+boxW/2,h-100,30,'#fff3ac')
   draw.text(g,'COMBO '+(this.done?s.maxCombo:s.combo),x+boxW/2,h-66,20,'#a4f4ff')
   draw.text(g,this.done?(s.clean>=95?'閃亮如新':s.clean>=80?'乾淨清香':s.clean>=60?'還有污漬':'重新洗一次'):(fx&&now<fx.until?fx.grade.toUpperCase():'潔淨 '+s.clean+'%'),x+boxW/2,h-45,18,fx?.grade==='miss'?'#ff9292':'#a9ffcc')
  })
  if(now>=40&&!this.done){this.done=true;for(const judged of this.scores.values())for(const n of this.chart.notes)if(!judged.has(n.id))judged.set(n.id,'miss');this.ctx.sendToPlayers({locked:true});this.chars.forEach((c,id)=>c.setAnimation(stats(this.chart.notes,this.scores.get(id)!).clean>=80?'victory':'lose'));this.ctx.audio.finish()}
 }
 pause(){} resume(){} onPlayerDisconnected(){}
 getResult(){if(!this.done||this.now<42)return null;const scores:Record<string,number>={},details:Record<string,string>={};for(const [id,judged] of this.scores){const s=stats(this.chart.notes,judged);scores[id]=s.score;details[id]='潔淨 '+s.clean+'%・最高連擊 '+s.maxCombo}return {scores,details}}
 destroy(){this.closed=true;for(const s of this.sprites)s.removeFromParent();this.spriteMaterials.forEach(m=>m.dispose());this.spriteTextures.forEach(t=>t.dispose());for(const shadow of this.contactShadows.values()){shadow.removeFromParent();shadow.geometry.dispose();shadow.material.dispose()}this.contactShadows.clear();this.contactTexture?.dispose();for(const ring of [...this.rhythmRings,...this.playerRings.values()]){ring.removeFromParent();ring.geometry.dispose();ring.material.dispose()}this.rhythmRings=[];this.playerRings.clear();this.stageArt.dispose();this.ctx.audio.setRhythmTrack?.([]);this.chars.forEach(c=>c.disposeModel());this.particles?.dispose();this.surfaces.traverse(o=>{if(o instanceof THREE.Mesh)o.geometry.dispose()});this.surfaces.removeFromParent();this.assets.dispose();this.engine?.dispose()}
}
export default defineGame({gameId:'296-laundry-rhythm',thumbnail:'🫧',controller:{type:'rhythm',lanes:8,laundryRing:true},scoring:{unit:'分'},instructions:['音符由中心向八個外圈判定點移動，抵達時點擊；黃色雙押要同時按兩個。','H 按住至完成，★ 先點中再沿箭頭曲線跟隨，內圈＋在縮合時觸碰。','脫水段跟拍輕搖手機，或點擊替代按鈕；準度越高衣服越乾淨。'],create:ctx=>new LaundryRhythm(ctx)})
