<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import { serverClock } from '@/sdk/clock'
import { rhythmEventServerTime, rhythmPosition } from '@/sdk/rhythm-clock'
import { ShakeDetector, vibrate, type MotionSample } from '@/controllers/motion'
import RhythmInputFeedback from '@/controllers/RhythmInputFeedback.vue'
import { useMotionGate } from '@/controllers/useMotionGate'
import { LaundryJudge, point, target, slidePoint, stats, type LaundryRound, type Note, type Entry } from './logic'
const props=defineProps<{config:ControllerConfig;state:ControllerState;sender:InputSender|null;disabled?:boolean}>()
const round=computed(()=>props.state.laundry as LaundryRound|undefined)
const svg=ref<SVGSVGElement>()
const song=ref(0),revision=ref(0)
const feedback=ref<InstanceType<typeof RhythmInputFeedback>>()
let judge: LaundryJudge|undefined,raf=0,lastSend=0,lastReplay=0
let pending:Entry[]=[]
const blocked=computed(()=>!!props.disabled||!!props.state.locked||!props.state.rhythmClock||props.state.rhythmClock.paused)
const result=computed(()=>{void revision.value;return stats(round.value?.notes??[],judge?.judged??new Map())})
const visible=computed(()=>{void revision.value;return (round.value?.notes??[]).filter(n=>!judge?.judged.has(n.id)&&song.value>=n.t-1350&&song.value<=n.end+210)})
const detector=new ShakeDetector(7,450,1,120)
function shake(eventTime?: number){
 if(blocked.value||!judge)return
 feedback.value?.input({x:50,y:50},'收到搖晃')
 judge.shake(songNow(eventTime))
}
const activeNotes=computed(()=>{void revision.value;return new Set([...judge?.active.values()??[]].map(a=>a.note.id))})
const motion=useMotionGate((s:MotionSample)=>{if(detector.push(s))shake()})
function songNow(eventTime?: number){return props.state.rhythmClock?rhythmPosition(props.state.rhythmClock,rhythmEventServerTime(serverClock.now(),eventTime)):0}
watch([()=>round.value?.round,()=>props.sender],()=>{
 pending=[];feedback.value?.reset();song.value=0;revision.value++
 judge=round.value?new LaundryJudge(round.value.notes,e=>{
  pending.push(e);revision.value++
  const note=round.value!.notes[e[0]]
  const where=note.kind==='slide'&&e[1]!=='miss'?slidePoint(note,1):target(note)
  feedback.value?.judgment(e[1],where)
  if(e[1]!=='miss')vibrate(e[1]==='perfect'?36:25)
 }):undefined
},{immediate:true})
function send(entries:Entry[]){if(!props.sender||!round.value)return;for(let i=0;i<entries.length;i+=24)props.sender.discrete('laundry-judgments',{round:round.value.round,entries:entries.slice(i,i+24)})}
function frame(){
 song.value=songNow()
 if(!blocked.value){judge?.tick(song.value);const t=performance.now()
  if(t-lastSend>=180&&pending.length&&props.sender){send(pending);pending=[];lastSend=t}
  // Idempotent replay recovers dropped result packets without affecting local judgement.
  if(t-lastReplay>=2200&&judge&&props.sender){send([...judge.judged]);lastReplay=t}
 }
 raf=requestAnimationFrame(frame)
}
onMounted(()=>{raf=requestAnimationFrame(frame)})
onBeforeUnmount(()=>cancelAnimationFrame(raf))
function coords(e:PointerEvent){const matrix=svg.value?.getScreenCTM();if(!matrix)return {x:-100,y:-100};const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());return {x:p.x,y:p.y}}
function down(e:PointerEvent){
 if(blocked.value||!judge)return
 e.preventDefault()
 svg.value?.setPointerCapture(e.pointerId)
 const p=coords(e)
 judge.press(e.pointerId,p.x,p.y,songNow(e.timeStamp))
 const held=judge.active.get(e.pointerId)
 feedback.value?.input(p,held?(held.note.kind==='slide'?'沿亮點滑動':'已按住，保持到尾拍'):'已觸碰')
 if(held){revision.value++;vibrate(25)}
}
function move(e:PointerEvent){if(!svg.value)return;const p=coords(e);judge?.move(e.pointerId,p.x,p.y)}
function up(e:PointerEvent){if(!blocked.value)judge?.release(e.pointerId,songNow(e.timeStamp));else judge?.pointers.delete(e.pointerId)}
function location(n:Note){const p=target(n);if(n.kind==='touch'||n.kind==='touchHold'||n.kind==='shake')return p;const f=Math.max(0,Math.min(1,1-(n.t-song.value)/1350));return {x:50+(p.x-50)*f,y:50+(p.y-50)*f}}
function path(n:Note){return Array.from({length:25},(_,i)=>{const p=slidePoint(n,i/24);return (i?'L':'M')+p.x+' '+p.y}).join(' ')}
function arrowAngle(n:Note,p:number){const a=slidePoint(n,p),b=slidePoint(n,p+.01);return Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI}
function color(n:Note){return ({tap:'#ff75b8',hold:'#fbbf24',slide:'#7deaff',touch:'#67e8f9',touchHold:'#b6a1ff',break:'#ff883c',ex:'#e9fdff',shake:'#98ffb4'})[n.kind]}
function dual(n:Note){return round.value?.notes.some(o=>o.id!==n.id&&o.t===n.t)??false}
function radius(n:Note){return n.kind==='touch'||n.kind==='touchHold'||n.kind==='shake'?5+Math.max(0,Math.min(8,(n.t-song.value)/100)):3.7}
</script>
<template>
 <div class="laundry-phone" data-testid="laundry-phone"><div class="laundry-layout">
  <div class="readouts"><div class="stats"><span>潔淨度 <b>{{result.clean}}%</b></span><span>分數 <b>{{result.score}}</b></span><span>COMBO <b>{{result.combo}}</b></span></div>
  <div class="track">{{round?.title??'準備洗衣'}}・{{round?.bpm??'—'}} BPM</div></div>
  <div class="drum"><div class="drum-playfield">
   <svg ref="svg" viewBox="0 0 100 100" class="drum-svg" data-testid="laundry-ring" :data-song-ms="Math.round(song)" @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up" @lostpointercapture="up" @contextmenu.prevent>
    <defs>
     <radialGradient id="wash-drum"><stop stop-color="#1f5368"/><stop offset=".75" stop-color="#102c45"/><stop offset="1" stop-color="#071321"/></radialGradient>
     <linearGradient id="wash-steel" x1="0" y1="0" x2=".85" y2="1"><stop stop-color="#f3e5d0"/><stop offset=".32" stop-color="#697989"/><stop offset=".55" stop-color="#c3d4df"/><stop offset="1" stop-color="#424b5c"/></linearGradient>
    </defs>
    <circle cx="50" cy="50" r="48" fill="#152a3a" stroke="url(#wash-steel)" stroke-width="3"/>
    <circle cx="50" cy="50" r="45.7" fill="none" stroke="#7de9e2" stroke-opacity=".65" stroke-width=".65"/>
    <image href="/game-assets/rhythm-kenney/bubble.png" x="24" y="24" width="52" height="52" opacity=".11" pointer-events="none"/>
    <circle cx="50" cy="50" r="40" fill="url(#wash-drum)" fill-opacity=".78" stroke="#b7f7ef" stroke-width=".8"/>
    <image href="/game-assets/rhythm-kenney/shirt.png" x="39" y="38" width="22" height="22" opacity=".24" pointer-events="none"/>
    <circle cx="50" cy="50" r="28" fill="none" stroke="#7baec8" stroke-width=".35" stroke-dasharray="2 3"/>
    <g v-for="lane in 8" :key="lane"><circle :cx="point(lane-1).x" :cy="point(lane-1).y" r="6" fill="#163f58" stroke="#b5ecff" stroke-width=".9"/><text :x="point(lane-1).x" :y="point(lane-1).y+.9" fill="#e9f7ff" font-size="2.6" text-anchor="middle">{{lane}}</text></g>
    <g v-for="n in visible" :key="n.id" :opacity="activeNotes.has(n.id)?1:.92">
     <path v-if="n.kind==='slide'" :d="path(n)" fill="none" stroke="#6ee7ff" :stroke-width="activeNotes.has(n.id)?3.2:2.3" stroke-dasharray="2 1.3" :opacity="activeNotes.has(n.id)?1:.68"/>
     <g v-if="n.kind==='slide'" fill="none" stroke="#e7fcff" stroke-width=".65" opacity=".9"><path v-for="step in 5" :key="step" :transform="'translate('+slidePoint(n,step/6).x+' '+slidePoint(n,step/6).y+') rotate('+arrowAngle(n,step/6)+')'" d="M -1.5 -1.4 L 0 0 L -1.5 1.4"/></g>
     <g v-if="n.kind==='slide'&&song>=n.t"><circle :cx="slidePoint(n,Math.min(1,(song-n.t)/(n.end-n.t))).x" :cy="slidePoint(n,Math.min(1,(song-n.t)/(n.end-n.t))).y" r="4.2" fill="#e7fcff" stroke="#32d3ff" stroke-width="1.5"/></g>
     <g v-else>
      <circle :cx="location(n).x" :cy="location(n).y" :r="radius(n)" :fill="color(n)" :fill-opacity="activeNotes.has(n.id)?.95:.54" :stroke="dual(n)?'#ffed7b':color(n)" stroke-width="1.25"/>
      <text :x="location(n).x" :y="location(n).y+1" text-anchor="middle" font-size="3" fill="white" font-weight="bold">{{n.kind==='slide'?'★':n.kind==='hold'||n.kind==='touchHold'?'H':n.kind==='break'?'!':n.kind==='shake'?'搖':n.kind==='ex'?'EX':n.kind==='touch'?'＋':'●'}}</text>
      <circle v-if="n.end>n.t&&song>=n.t" :cx="target(n).x" :cy="target(n).y" r="6" fill="none" stroke="#fff" :stroke-dasharray="(Math.max(0,1-(song-n.t)/(n.end-n.t))*37.7)+' 38'" stroke-width="1"/>
     </g>
    </g>
   </svg>
   <RhythmInputFeedback ref="feedback" />
  </div></div>
  <div class="controls"><div class="legend">● 點擊　H 按住　★ 沿線滑　＋ 觸碰</div>
  <button class="shake" data-testid="laundry-shake" :disabled="blocked" @pointerdown.prevent="shake($event.timeStamp)">脫水節拍・點擊替代搖晃</button>
  <button v-if="motion.canUseMotion.value&&!motion.active.value" class="motion" @click="motion.enable()">啟用手機體感</button>
  <span v-else-if="motion.active.value" class="legend">體感已啟用，輕搖即可</span>
  <div class="legend" v-if="motion.message.value">{{motion.message.value}}</div></div>
 </div></div>
</template>
<style scoped>
.laundry-phone{height:100%;min-height:0;container-type:size;background:radial-gradient(ellipse at 50% 35%,#244454,#161e30 64%,#101421);color:#e9f8ff;overflow:auto}
.laundry-layout{box-sizing:border-box;min-height:0;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:8px 10px}
.readouts,.controls{display:flex;flex-direction:column;align-items:center;gap:6px;width:100%;max-width:480px;flex-shrink:0}
.stats{display:flex;justify-content:space-between;width:100%;gap:8px;font-size:12px;text-align:center}
.stats span{flex:1;padding:5px 3px;border:1px solid #344c5f;border-radius:10px;background:#101d2c}
.stats b{display:block;color:#b8fae6;font-size:23px;font-variant-numeric:tabular-nums}
.track,.legend{flex-shrink:0;font-size:11px;text-align:center;color:#d1eaff}
.drum{flex:1 1 0;min-height:0;width:100%;display:grid;place-items:center;container-type:size;overflow:hidden}
.drum-playfield{position:relative;width:min(100cqw,100cqh,460px);aspect-ratio:1}
.drum-svg{width:100%;height:100%;display:block;touch-action:none;user-select:none;overflow:hidden}
.shake,.motion{flex-shrink:0;width:100%;max-width:480px;min-height:44px;border-radius:12px;background:#174e61;border:1px solid #a4e6e6;color:white;font-weight:800;font-size:14px}
.shake:active{background:#347f83}.shake:disabled{opacity:.5}.motion{background:#223650;font-size:12px;min-height:35px}
@container (min-width:600px) and (max-height:400px){
 .laundry-layout{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);grid-template-rows:minmax(0,1fr) minmax(0,1fr);gap:8px 18px;padding:8px 20px}
 .drum{grid-column:1;grid-row:1/3;height:100%;align-self:stretch}
 .readouts{grid-column:2;grid-row:1;align-self:end}
 .controls{grid-column:2;grid-row:2;align-self:start}
}
</style>
