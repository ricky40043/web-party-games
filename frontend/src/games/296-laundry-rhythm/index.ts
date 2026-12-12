import * as THREE from 'three'
import { defineGame, draw, three, type Canvas2D, type GameContext, type MiniGame, type PlayerInput } from '@/sdk'
import { acceptEntries, makeChart, stats, type Grade, type LaundryRound } from './logic'
class LaundryRhythm implements MiniGame {
 private engine!:three.PartyThreeEngine
 private hud!:Canvas2D
 private drum=new THREE.Group()
 private bubbles:THREE.Mesh[]=[]
 private chars=new Map<string,three.PartyCharacter>()
 private effects=new Map<string,{until:number;grade:Grade;kind:string}>()
 private scores=new Map<string,Map<number,Grade>>()
 private chart!:LaundryRound
 private particles!:three.ParticleSystem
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
  this.engine=new three.PartyThreeEngine(ctx.stage,{skyTop:0x102b4b,skyBottom:0x154667,fogColor:0x153b54,fogNear:40,fogFar:90,fov:43})
  const scene=this.engine.scene
  const mat=(color:number,metalness=.15)=>new THREE.MeshStandardMaterial({color,metalness,roughness:.38})
  const floor=new THREE.Mesh(new THREE.BoxGeometry(28,.4,13),mat(0x15364c));floor.position.y=-.2;scene.add(floor)
  for(let i=-12;i<=12;i+=2){const strip=new THREE.Mesh(new THREE.BoxGeometry(.055,.02,12),new THREE.MeshBasicMaterial({color:0x3ac5df}));strip.position.set(i,.02,0);scene.add(strip)}
  const washer=new THREE.Group();washer.position.set(0,0,-4);scene.add(washer)
  const shell=new THREE.Mesh(new THREE.BoxGeometry(7,7.5,2.4),mat(0xe3f2fa,.35));shell.position.y=3.75;washer.add(shell)
  const door=new THREE.Mesh(new THREE.TorusGeometry(2.55,.25,18,64),mat(0x5ad9ed,.55));door.position.set(0,3.5,1.3);washer.add(door)
  const glass=new THREE.Mesh(new THREE.CircleGeometry(2.3,64),mat(0x133c5c,.25));glass.position.set(0,3.5,1.34);washer.add(glass)
  this.drum.position.set(0,3.5,1.41);washer.add(this.drum)
  for(let i=0;i<10;i++){const a=i*Math.PI/5;const cloth=new THREE.Mesh(new THREE.BoxGeometry(.85,.55,.18),mat([0xff87aa,0x7ce7fa,0xffe18a,0xbb9bff][i%4]));cloth.position.set(Math.cos(a)*1.55,Math.sin(a)*1.55,0);cloth.rotation.z=a+.4;this.drum.add(cloth)}
  for(let i=0;i<3;i++){const knob=new THREE.Mesh(new THREE.SphereGeometry(.23,12,8),mat(i===0?0x7df4b3:0x52bde0));knob.position.set(-2+i*.7,6.85,1.3);washer.add(knob)}
  for(let i=0;i<24;i++){const bubble=new THREE.Mesh(new THREE.SphereGeometry(.12+(i%3)*.07,12,8),new THREE.MeshBasicMaterial({color:0x9cecff,transparent:true,opacity:.43,wireframe:true}));scene.add(bubble);this.bubbles.push(bubble)}
  ctx.players.forEach((p,i)=>{const c=new three.PartyCharacter(p,i);const count=ctx.players.length;const x=(i-(count-1)/2)*Math.min(3.1,21/Math.max(1,count-1));c.root.position.set(x,0,2.1);c.setFacing(-Math.PI/2);scene.add(c.root);this.chars.set(p.id,c);this.scores.set(p.id,new Map())})
  this.particles=new three.ParticleSystem(ctx.random);scene.add(this.particles.group)
  this.engine.camera.position.set(0,8.6,24);this.engine.camera.lookAt(0,3.1,-1)
  this.hud=ctx.createCanvas();this.hud.canvas.style.pointerEvents='none'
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
  const pulse=this.ctx.music?.pulse(now,.2)??Math.max(0,1-(now%.5)/.2)
  this.drum.rotation.z-=dt*(now>34?5:1.4)
  this.bubbles.forEach((b,i)=>{b.position.set(Math.sin(now*.8+i)* (3+i%4),.6+(now*.9+i*.63)%7,-3+Math.cos(i)*1.6);b.scale.setScalar(.7+pulse*.4)})
  this.chars.forEach((c,id)=>{if(!this.done&&now>(this.effects.get(id)?.until??0))c.setAnimation('dance',1);c.update(dt)})
  this.particles.update(dt);this.engine.render()
  const {g,width:w,height:h}=this.hud;g.clearRect(0,0,w,h)
  draw.timerBar(g,Math.max(0,40-now),40)
  draw.text(g,'泡泡洗衣舞會',w/2,120,48,'#eaffff')
  draw.text(g,this.done?'洗衣完成！':now>=34?'脫水衝刺！':now>=22?'沖水時間': '節拍搓洗',w/2,180,30,'#9ef9de')
  const boxW=(w-64)/Math.max(1,this.ctx.players.length)
  this.ctx.players.forEach((p,i)=>{const x=32+i*boxW;const s=stats(this.chart.notes,this.scores.get(p.id)!);const fx=this.effects.get(p.id)
   draw.roundRect(g,x+4,h-160,boxW-8,140,14,'#071b32e8',p.hex,3)
   draw.text(g,p.name.slice(0,8),x+boxW/2,h-135,22,'#fff')
   draw.text(g,this.done?'潔淨 '+s.clean+'%':s.score.toLocaleString(),x+boxW/2,h-100,30,'#fff3ac')
   draw.text(g,'COMBO '+(this.done?s.maxCombo:s.combo),x+boxW/2,h-66,20,'#a4f4ff')
   draw.text(g,this.done?(s.clean>=95?'閃亮如新':s.clean>=80?'乾淨清香':s.clean>=60?'還有污漬':'重新洗一次'):(fx&&now<fx.until?fx.grade.toUpperCase():'潔淨 '+s.clean+'%'),x+boxW/2,h-36,18,fx?.grade==='miss'?'#ff9292':'#a9ffcc')
  })
  if(now>=40&&!this.done){this.done=true;for(const judged of this.scores.values())for(const n of this.chart.notes)if(!judged.has(n.id))judged.set(n.id,'miss');this.ctx.sendToPlayers({locked:true});this.chars.forEach((c,id)=>c.setAnimation(stats(this.chart.notes,this.scores.get(id)!).clean>=80?'victory':'lose'));this.ctx.audio.finish()}
 }
 pause(){} resume(){} onPlayerDisconnected(){}
 getResult(){if(!this.done||this.now<42)return null;const scores:Record<string,number>={},details:Record<string,string>={};for(const [id,judged] of this.scores){const s=stats(this.chart.notes,judged);scores[id]=s.score;details[id]='潔淨 '+s.clean+'%・最高連擊 '+s.maxCombo}return {scores,details}}
 destroy(){this.ctx.audio.setRhythmTrack?.([]);this.chars.forEach(c=>c.disposeModel());this.particles?.dispose();this.engine?.dispose()}
}
export default defineGame({gameId:'296-laundry-rhythm',thumbnail:'🫧',controller:{type:'rhythm',lanes:8,laundryRing:true},scoring:{unit:'分'},instructions:['音符由中心向八個外圈判定點移動，抵達時點擊；黃色雙押要同時按兩個。','H 按住至完成，★ 先點中再沿箭頭曲線跟隨，內圈＋在縮合時觸碰。','脫水段跟拍輕搖手機，或點擊替代按鈕；準度越高衣服越乾淨。'],create:ctx=>new LaundryRhythm(ctx)})
