import {defineGame,draw,type Canvas2D,type GameContext,type MiniGame,type PlayerInput} from '@/sdk'
import {acceptEntries,makeChart,stats,wrap,type Grade,type Note,type Voyage} from './logic'
import {VoyageHost3D} from './host3d'
import {drawVoyageHostHud} from './visual'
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
 constructor(private ctx:GameContext){}
 initialize(){
  const {ctx}=this
  const difficulty=ctx.options?.difficulty??2
  const beats=ctx.music?.beats??Array.from({length:80},(_,i)=>i*.5)
  this.chart={round:ctx.roundId,title:ctx.music?.track.id??'備援節拍',bpm:Math.round(ctx.music?.bpm??120),notes:makeChart(beats,difficulty),duration:40}
  ctx.music?.addGuide(this.guide())
  this.flight=new VoyageHost3D(ctx.stage)
  this.canvas=ctx.createCanvas();this.canvas.canvas.style.pointerEvents='none';this.canvas.canvas.dataset.testid='voyage-host-hud'
  for(const p of ctx.players){this.judged.set(p.id,new Map());this.banks.set(p.id,0)}
 }
 private guide(){
  return this.chart.notes.flatMap(note=>{
   const lane=note.kind==='avoid'?3:note.kind==='rotate'?2:note.kind==='catch'?1:0
   return note.end===undefined?[{t:note.t,lane}]:[{t:note.t,lane},{t:note.end,lane}]
  })
 }
 async loadAssets(){await this.flight.load()}
 start(){
  this.started=true
  if(!this.ctx.music)this.ctx.audio.setRhythmTrack?.(this.guide().map(cue=>({t:cue.t,freq:[440,523,659,220][cue.lane],dur:.08,type:'triangle',vol:.1})))
  this.ctx.sendToPlayers({voyage:this.chart,locked:false,prompt:''})
 }
 onPlayerInput(input:PlayerInput){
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
  const tiles=draw.grid(this.ctx.players.length,127,h-28,18,w-18)
  this.ctx.players.forEach((p,i)=>{
   const tile=tiles[i],s=this.judged.get(p.id)!
   const inset=6,x=tile.x+inset,y=tile.y+inset,ww=tile.w-2*inset,hh=tile.h-2*inset
   g.save();g.translate(x,y);g.beginPath();g.rect(0,0,ww,hh);g.clip()
   const frame={notes:this.chart.notes,judged:s,song:Math.min(41500,now*1000),roll:this.banks.get(p.id)??0,name:p.name,duration:this.chart.duration*1000,background:this.flight.canvas.dataset.assetStatus==='loaded',effect:this.effects.get(p.id)}
   this.flight.render(x,y,ww,hh,w,h,frame)
   drawVoyageHostHud(g,ww,hh,frame)
   if(this.done){const a=stats(this.chart.notes,s);draw.roundRect(g,ww*.13,hh*.29,ww*.74,hh*.37,12,'#071a31eb',p.hex,3);draw.text(g,'航行完成',ww*.5,hh*.37,Math.min(40,ww*.08),'#d5f7ff');draw.text(g,a.score.toLocaleString(),ww*.5,hh*.48,Math.min(46,ww*.085),'#fff0a7');draw.text(g,'命中 '+a.shots+'・閃避 '+a.evaded+'・護盾 '+a.shield+'%',ww*.5,hh*.59,Math.min(24,ww*.039),'#a7f4df')}
   g.restore();g.strokeStyle=p.hex;g.lineWidth=3;g.strokeRect(x,y,ww,hh)
  })
  this.flight.end()
  if(this.flight.canvas.dataset.assetStatus==='failed')draw.text(g,'部分美術載入失敗',w-24,91,22,'#f5ce91','right')
 }
 pause(){} resume(){} onPlayerDisconnected(){}
 getResult(){if(!this.done||this.now<43)return null;const scores:Record<string,number>={},details:Record<string,string>={};for(const [id,map] of this.judged){const s=stats(this.chart.notes,map);scores[id]=s.score;details[id]='準度 '+s.accuracy+'%・閃避 '+s.evaded+'・最高連擊 '+s.maxCombo}return {scores,details}}
 destroy(){this.ctx.audio.setRhythmTrack?.([]);this.flight?.dispose()}
}
export default defineGame({
 gameId:'297-star-voyage',thumbnail:'🚀',controller:{type:'rhythm',lanes:2,voyageRoll:true},scoring:{unit:'分'},
 instructions:[
  '先雙手橫握手機、保持水平，再啟用體感。音符從中心飛向外圈，碰到外圈時就是拍點。',
  '藍色點擊、琥珀色按住到尾端，彎軌要跟著滑。紫色在外圈快速劃一下。',
  '綠色菱形用手機旋轉送進左、右接收區。金色弧箭抵達外圈時，像方向盤一樣快速往箭頭轉。',
  '遇到隕石群，轉動手機讓飛船對準青色逃生線，保持到隕石通過。',
 ],create:ctx=>new StarVoyage(ctx),
})
