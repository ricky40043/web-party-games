import {defineGame,draw,type Canvas2D,type GameContext,type MiniGame,type PlayerInput} from '@/sdk'
import {acceptEntries,makeChart,stats,wrap,type Grade,type Note,type Voyage} from './logic'
import {VoyageHost3D} from './host3d'
import {drawVoyageHostHud} from './visual'
import {calibrationSchedule, VOYAGE_CALIBRATION_MS} from './calibration'
import {serverClock} from '@/sdk/clock'
class StarVoyage implements MiniGame {
 private canvas!:Canvas2D
 private flight!:VoyageHost3D
 private chart!:Voyage
 private judged=new Map<string,Map<number,Grade>>()
 private banks=new Map<string,number>()
 private effects=new Map<string,{grade:Grade;note:Note;at:number}>()
 private now=0
 private done=false
 private started=false
 private ready=new Set<string>()
 private gateOpen=false
 private gateEnds=0
 private calibrating=new Set<string>()
 constructor(private ctx:GameContext){}
 initialize(){
  const {ctx}=this
  const difficulty=ctx.options?.difficulty??2
  const beats=ctx.music?.beats??Array.from({length:80},(_,i)=>i*.5)
  this.chart={round:ctx.roundId,title:ctx.music?.track.id??'備援節拍',bpm:Math.round(ctx.music?.bpm??120),notes:makeChart(beats,difficulty),duration:40}
  this.flight=new VoyageHost3D(ctx.stage)
  this.canvas=ctx.createCanvas();this.canvas.canvas.style.pointerEvents='none';this.canvas.canvas.dataset.testid='voyage-host-hud'
  for(const p of ctx.players){this.judged.set(p.id,new Map());this.banks.set(p.id,0)}
 }
 private guide(){
  return this.chart.notes.flatMap(note=>{
   const lane=note.kind==='rotate'?2:note.kind==='catch'?1:0
   return note.end===undefined?[{t:note.t,lane}]:[{t:note.t,lane},{t:note.end,lane}]
  })
 }
 async loadAssets(){await this.flight.load()}
 /** One bounded pre-roll. All players can practice turns until the song starts. */
 beforeStart(){
  if (typeof document !== 'undefined' && document.documentElement.dataset.mediaCapture !== undefined) {
   return Promise.resolve()
  }
  const {ctx}=this
  // Practice stand-ins (P2…) have no phone of their own.
  for(const p of ctx.players)if(/^local-(?!1$)/.test(p.id))this.ready.add(p.id)
  if(!ctx.practice){
   for(const p of ctx.players)if(ctx.practiceCalibrated?.has(p.id))this.ready.add(p.id)
   if(ctx.players.every(p=>this.ready.has(p.id)))return Promise.resolve()
  }else ctx.practiceCalibrated?.clear()
  this.gateOpen=true
  const now=performance.now()
  const serverNow=serverClock.now()
  this.gateEnds=now+VOYAGE_CALIBRATION_MS
  const m=calibrationSchedule(serverNow,this.chart.bpm)
  const audible=ctx.music?.metronome(Array.from({length:m.count},(_,i)=>m.startServerMs+i*m.intervalMs+now-serverNow))??false
  ctx.sendToPlayers({voyage:this.chart,voyageGate:true,locked:true,prompt:'',
   voyageMetronome:{...m,audible}},ctx.players.filter(p=>!this.ready.has(p.id)).map(p=>p.id))
  if(this.ready.size)ctx.sendToPlayers({voyage:this.chart,voyageGate:false,locked:true,prompt:'已完成校正，等待其他玩家'},[...this.ready])
  return new Promise<void>(resolve=>{
   const tick=()=>{
    if(performance.now()>=this.gateEnds){this.gateOpen=false;ctx.music?.stopMetronome();resolve();return}
    this.drawGate()
    ctx.requestFrame(tick)
   }
   tick()
  })
 }
 private drawGate(){
  const {g,width:w,height:h}=this.canvas
  g.clearRect(0,0,w,h)
  g.fillStyle='#060d22f0';g.fillRect(0,0,w,h)
  draw.text(g,'星際節奏航行',w/2,h*.2,48,'#c9f4ff')
  draw.text(g,'雙手橫握，跟拍點 5 下、再打中一顆，向左、向右轉入綠色航道並回正',w/2,h*.32,30,'#ffffff')
  const left=Math.max(0,Math.ceil((this.gateEnds-performance.now())/1000))
  draw.text(g,`${left} 秒後自動開始`,w/2,h*.4,26,'#9fdcff')
  this.ctx.players.forEach((p,i)=>{
   const ok=this.ready.has(p.id)
   const busy=!ok&&this.calibrating.has(p.id)
   draw.text(g,(ok?'✓ ':busy?'♪ ':'… ')+p.name+(busy?'（校正中）':''),w/2,h*.5+i*44,30,ok?'#8dffb8':'#ffcf8a','center',800,w*0.85)
  })
 }
 start(){
  this.started=true
  if(!this.ctx.music)this.ctx.audio.setRhythmTrack?.(this.guide().map(cue=>({t:cue.t,freq:[440,523,659,220][cue.lane],dur:.08,type:'triangle',vol:.1})))
  this.ctx.sendToPlayers({voyage:this.chart,voyageGate:false,locked:false,prompt:''})
 }
 onPlayerInput(input:PlayerInput){
  if(input.inputType==='voyage-calibrating'){
   if(this.gateOpen&&!this.calibrating.has(input.playerId)&&this.ctx.players.some(p=>p.id===input.playerId)){
    this.calibrating.add(input.playerId)
   }
   return
  }
  if(input.inputType==='voyage-ready'){
   if(this.gateOpen&&input.inputData?.round===this.chart.round&&this.calibrating.has(input.playerId)){
    this.ready.add(input.playerId)
    if(this.ctx.practice)this.ctx.practiceCalibrated?.add(input.playerId)
   }
   return
  }
  if(!this.started||this.done||input.inputData?.round!==this.chart.round)return
  const map=this.judged.get(input.playerId);if(!map)return
  if(input.inputType==='voyage-bank'){const bank=input.inputData.roll;if(typeof bank==='number'&&Number.isFinite(bank))this.banks.set(input.playerId,wrap(bank));return}
  if(input.inputType!=='voyage-judgments')return
  const received=acceptEntries(this.chart.notes,map,input.inputData.entries,this.ctx.gameTime()*1000)
  if(received.length){const [id,grade]=received[received.length-1];this.effects.set(input.playerId,{grade,note:this.chart.notes[id],at:this.now*1000})}
 }
 update(_dt:number,now:number){
  this.now=now
  if(now>=41.5&&!this.done){this.done=true;for(const map of this.judged.values())for(const n of this.chart.notes)if(!map.has(n.id))map.set(n.id,'miss');this.ctx.sendToPlayers({locked:true});this.ctx.audio.finish()}
  const {g,width:w,height:h}=this.canvas
  g.clearRect(0,0,w,h)
  this.flight.begin(w,h)
  draw.text(g,'星際節奏航行',w/2,91,42,'#c9f4ff')
  draw.timerBar(g,Math.max(0,40-now),40)
  const tiles=draw.grid(this.ctx.players.length,127,h-28,18,draw.safeRight(127,h-28))
  this.ctx.players.forEach((p,i)=>{
   const tile=tiles[i],s=this.judged.get(p.id)!
   const inset=6,x=tile.x+inset,y=tile.y+inset,ww=tile.w-2*inset,hh=tile.h-2*inset
   g.save();g.translate(x,y);g.beginPath();g.rect(0,0,ww,hh);g.clip()
   const frame={notes:this.chart.notes,judged:s,song:Math.min(41500,now*1000),roll:this.banks.get(p.id)??0,name:p.name,duration:this.chart.duration*1000,background:this.flight.canvas.dataset.assetStatus==='loaded',effect:this.effects.get(p.id)}
   this.flight.render(x,y,ww,hh,w,h,frame)
   drawVoyageHostHud(g,ww,hh,frame)
   if(this.done){const a=stats(this.chart.notes,s);draw.roundRect(g,ww*.13,hh*.29,ww*.74,hh*.37,12,'#071a31eb',p.hex,3);draw.text(g,'航行完成',ww*.5,hh*.37,Math.min(40,ww*.08),'#d5f7ff');draw.text(g,a.score.toLocaleString(),ww*.5,hh*.48,Math.min(46,ww*.085),'#fff0a7');draw.text(g,'命中 '+a.shots+'・接住 '+a.caught+'・失誤 '+a.misses,ww*.5,hh*.59,Math.min(24,ww*.039),'#a7f4df')}
   g.restore();g.strokeStyle=p.hex;g.lineWidth=3;g.strokeRect(x,y,ww,hh)
  })
  this.flight.end()
  if(this.flight.canvas.dataset.assetStatus==='failed')draw.text(g,'部分美術載入失敗',w-24,91,22,'#f5ce91','right')
 }
 pause(){} resume(){} onPlayerDisconnected(){}
 getResult(){if(!this.done||this.now<43)return null;const scores:Record<string,number>={},details:Record<string,string>={};for(const [id,map] of this.judged){const s=stats(this.chart.notes,map);scores[id]=s.score;details[id]='準度 '+s.accuracy+'%・接住 '+s.caught+'・最高連擊 '+s.maxCombo+'・'+s.score+' 分'}return {scores,details}}
 destroy(){this.ctx.music?.stopMetronome();this.ctx.audio.setRhythmTrack?.([]);this.flight?.dispose()}
}
export default defineGame({
 gameId:'297-star-voyage',thumbnail:'🚀',controller:{type:'rhythm',lanes:2,voyageRoll:true},scoring:{unit:'分'},
 instructions:[
  '雙手橫握手機，開局 10 秒跟拍點 5 下，再打中一顆驗收，左右轉動對準航道並回正。',
  '打隕石：隕石飛到圓環時，點螢幕任意處開砲擊落。',
  '長隕石：拖著長尾巴的隕石，按住不放，雷射一路打到尾巴通過。',
  '逃生航道：出現綠色直線航道時，轉動手機讓飛船開進航道，拍點時保持住。',
 ],create:ctx=>new StarVoyage(ctx),
})
