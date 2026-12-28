<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch, toRaw } from 'vue'
import { serverClock } from '@/sdk/clock'
import { VoyageTransport } from './transport'
import { VoyageHits } from './hit-sound'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig,ControllerState } from '@/sdk/types'
import { requestMotionPermission,motionSupport } from '@/controllers/motion'
import { phonePreferences } from '@/controllers/phone-preferences'
import RhythmInputFeedback from '@/controllers/RhythmInputFeedback.vue'
import { VoyageSteering } from './steering'
import { VoyageJudge, timing, aimAt, calibrationOffset, stats, type Voyage, type Entry, type Grade, type Note } from './logic'
import { drawVoyageHostHud, geometry, targetPoint } from './visual'
import { VoyageHost3D } from './host3d'
const props=defineProps<{config:ControllerConfig;state:ControllerState;sender:InputSender|null;disabled?:boolean;localSong?:()=>number|undefined}>()
const round=computed(()=>props.state.voyage as Voyage|undefined)
import { CALIBRATION_TAPS as CAL_TAPS, TURN_TARGETS, rehearsalNotes, calibrationPulse, nextTurn, type Metronome } from './calibration'
const gate=computed(()=>props.state.voyageGate===true)
const rotated=ref(typeof window!=='undefined' && window.matchMedia('(orientation: portrait)').matches)
const metro=computed(()=>props.state.voyageMetronome as Metronome|null|undefined)
const taps=ref<number[]>([]),turns=ref(0),beat=ref(-1),pulse=ref(false),left=ref(10)
const rehearsal=computed(()=>metro.value ? rehearsalNotes(metro.value) : [])
const trialHits=new Map<number,Grade>()
const verified=ref(false), hint=ref('隕石碰到外圈時點螢幕')
let trialEffect: {grade:Grade;note:Note;at:number}|undefined
const fmt=(v:number)=>(v>0?'+':'')+v+' ms'
let lastBeat=-1,alignedSince=0
const viewport=ref<HTMLElement>()
let flight:VoyageHost3D|undefined
let waitingLandscape=false
const canvas=ref<HTMLCanvasElement>(),roll=ref(0),revision=ref(0)
const feedback=ref<InstanceType<typeof RhythmInputFeedback>>()
const tilt=new VoyageSteering()
const mode=ref<'unselected'|'motion'|'touch'>('unselected')
const sensor=ref(false),requesting=ref(false),status=ref('')
const enabled=computed(()=>!props.disabled&&!props.state.locked&&!!props.state.rhythmClock&&!props.state.rhythmClock.paused)
const canMotion=['ok','needs-permission'].includes(motionSupport())
const steeringReady=computed(()=>mode.value==='touch'||(mode.value==='motion'&&sensor.value))
let judge:VoyageJudge|undefined,raf=0,lastSend=0,lastReplay=0,lastRollSend=0,lastSensorAt=0,alive=true,request=0
let pending:Entry[]=[],effect:{grade:Grade;note:Note;at:number}|undefined
const starts=new Map<number,{x:number;y:number;t:number}>()
let clock=new VoyageTransport()
const stamp=(eventTime?:number)=>{
 const now=performance.now()
 return eventTime!==undefined && eventTime<=now && eventTime>=now-1000 ? eventTime : now
}
const song=(eventTime?:number)=>clock.event(stamp(eventTime))
const settings=ref(false), delay=ref(0), hits=ref(true)
const sound=new VoyageHits()
try {
 const stored=Number(localStorage.getItem('wpg.voyage.delay'))
 if(Number.isFinite(stored)&&Math.abs(stored)<=250)delay.value=stored
 hits.value=localStorage.getItem('wpg.voyage.hits')!=='off'
} catch { /* Private browsing may block storage. */ }
watch([delay,hits],()=>{
 try {
  localStorage.setItem('wpg.voyage.delay',String(delay.value))
  localStorage.setItem('wpg.voyage.hits',hits.value?'on':'off')
 } catch { /* Keep this round's settings in memory. */ }
})

function reset(){
 tilt.reset()
 sensor.value=false
 roll.value=0
 lastSensorAt=performance.now()
 judge?.clear()
 starts.clear()
}

watch([()=>round.value?.round,()=>props.sender],()=>{
 pending=[];effect=undefined;lastSend=lastReplay=lastRollSend=0
 trialHits.clear();trialEffect=undefined;verified.value=false;hint.value='隕石碰到外圈時點螢幕'
 taps.value=[];turns.value=0;lastBeat=-1;alignedSince=0
 feedback.value?.reset()
 clock=new VoyageTransport()
 const notes=toRaw(round.value?.notes)
 judge=notes?new VoyageJudge(notes,([id,grade])=>{
  pending.push([id,grade])
  revision.value++
  const note=notes[id]
  effect={grade,note,at:song()}
  const point=note.kind==='rotate'?undefined:notePoint(note)
  feedback.value?.judgment(grade,point)
  if(grade!=='miss'&&hits.value)sound.play(note)
 }):undefined
 // Keep the calibrated neutral and active mode when a new round begins.
 revision.value++
},{immediate:true})
watch(enabled,v=>{if(!v){judge?.clear();starts.clear();feedback.value?.reset()}})
watch(()=>phonePreferences.value?.motion,v=>{
 if(v===false&&mode.value==='motion'){mode.value='unselected';reset();status.value='體感已關閉'}
})
const result=computed(()=>{void revision.value;return stats(round.value?.notes??[],judge?.judged??new Map())})

function motion(e:DeviceMotionEvent){
 if(mode.value!=='motion')return
 // Under portrait lock the OS sends no resize when the phone is turned.
 const gravity=e.accelerationIncludingGravity
 if(waitingLandscape && gravity && Math.abs(gravity.x??0)>3 && Math.abs(gravity.x??0)>2*Math.abs(gravity.y??0)){
  waitingLandscape=false
  reset()
 }
 const now=stamp(e.timeStamp),angle=tilt.sample(e,now)
 if(angle===null)return
 roll.value=angle
 sensor.value=true
 status.value=''
 lastSensorAt=now
 if(enabled.value)judge?.sample(angle,song(now),tilt.recovering)
}
function startMotion(){
 waitingLandscape=window.innerHeight>window.innerWidth
 mode.value='motion'
 status.value='請雙手橫握，先保持水平'
 reset()
}
async function activate(){
 if(!canMotion||requesting.value)return
 if(hits.value)sound.unlock()
 const ID=++request
 requesting.value=true
 status.value='正在啟用體感…'
 const ok=await requestMotionPermission(false,true)
 if(!alive||ID!==request)return
 requesting.value=false
 if(ok)startMotion()
 else {mode.value='unselected';status.value='體感權限未開啟，可重試或使用滑桿'}
}
function calTap(e:PointerEvent){
 const m=metro.value
 if(!gate.value||!m||verified.value)return
 e.preventDefault()
 if(hits.value)sound.unlock()
 const tap=serverClock.now()-(performance.now()-stamp(e.timeStamp))
 const checking=taps.value.length===CAL_TAPS
 const hit=calibrationPulse(m,tap-(checking?delay.value:0),lastBeat)
 feedback.value?.input(position(e).point)
 if(!hit){hint.value='等下一顆隕石到外圈';return}
 const grade=timing(hit.delta)
 const note=rehearsal.value[hit.index]
 trialEffect={note,grade,at:tap-m.startServerMs}
 feedback.value?.judgment(grade,notePoint(note))
 hint.value=Math.abs(hit.delta)<35?'正中拍點':(hit.delta>0?'慢了 ':'快了 ')+Math.abs(hit.delta)+' ms'
 trialHits.set(note.id,grade)
 if(grade!=='miss'&&hits.value)sound.play(note)
 if(checking){
  lastBeat=hit.index
  verified.value=Math.abs(hit.delta)<=125
  if(!verified.value)hint.value+='，再試一次'
  return
 }
 if(!taps.value.length)props.sender?.discrete('voyage-calibrating',{round:round.value?.round})
 lastBeat=hit.index
 taps.value.push(hit.delta)
 if(taps.value.length===CAL_TAPS)delay.value=calibrationOffset(taps.value)
}
function updateCalibration(){
 const m=metro.value
 if(!gate.value||!m)return
 const now=serverClock.now(),elapsed=now-m.startServerMs
 const checking=taps.value.length===CAL_TAPS
 const visualElapsed=elapsed-(checking?delay.value:0)
 left.value=Math.max(0,Math.ceil((m.endsServerMs-now)/1000))
 beat.value=Math.floor(visualElapsed/m.intervalMs)
 pulse.value=visualElapsed>=0&&beat.value<m.count&&visualElapsed%m.intervalMs<120
 if(!verified.value||turns.value>=TURN_TARGETS.length)return
 const next=nextTurn(turns.value,roll.value)
 if(!steeringReady.value||next===turns.value){alignedSince=0;return}
 if(!alignedSince)alignedSince=now
 if(now-alignedSince<100)return
 turns.value=next
 alignedSince=0
 if(next===TURN_TARGETS.length)props.sender?.discrete('voyage-ready',{round:round.value?.round})
}
function orientation(){
 const portrait=window.matchMedia('(orientation: portrait)').matches
 const changed=portrait!==rotated.value
 rotated.value=portrait
 // A new screen orientation means a new neutral: re-level instead of turning the ring by 90°.
 if(changed&&mode.value==='motion'){waitingLandscape=portrait;reset();status.value=''}
}
function useTouch(){
 request++
 requesting.value=false
 mode.value='touch'
 status.value='拖曳滑桿模擬旋轉手機'
 reset()
}
function steerTouch(e: Event) {
 if(mode.value!=='touch')return
 roll.value=Number((e.target as HTMLInputElement).value)
 if(canvas.value)canvas.value.dataset.roll=String(Math.round(roll.value))
 if(enabled.value)judge?.sample(roll.value,song(e.timeStamp))
}
function notePoint(note: Note) {
 const c=canvas.value
 if(!c?.clientWidth||!c.clientHeight)return undefined
 const {cx,cy,r}=geometry(c.clientWidth,c.clientHeight,true)
 const point=targetPoint(note,roll.value,cx,cy,r,song())
 return {x:point.x/c.clientWidth*100,y:point.y/c.clientHeight*100}
}
function send(entries:Entry[]){
 if(!props.sender||!round.value)return
 for(let i=0;i<entries.length;i+=24)props.sender.discrete('voyage-judgments',{round:round.value.round,entries:entries.slice(i,i+24)})
}
function frame(){
 updateCalibration()
 const now=performance.now(),c=canvas.value
 const sample=props.state.rhythmClock
 const t=sample?clock.frame(sample,serverClock.now(),now,delay.value,props.localSong?.()):0
 if(mode.value==='motion'&&now-lastSensorAt>(sensor.value?1500:3500)&&status.value!=='讀不到體感資料，請橫握後重新校正'){
  sensor.value=false
  judge?.clear()
  status.value='讀不到體感資料，請橫握後重新校正'
 }
 if(enabled.value){
  if(mode.value==='touch')judge?.sample(roll.value,t)
  judge?.tick(t,steeringReady.value)
  if(pending.length&&now-lastSend>=35&&props.sender){send(pending);pending=[];lastSend=now}
  if(judge&&props.sender&&now-lastReplay>=2500){send([...judge.judged]);lastReplay=now}
  if(props.sender&&round.value&&now-lastRollSend>=60){props.sender.discrete('voyage-bank',{round:round.value.round,roll:Math.round(roll.value)});lastRollSend=now}
 }
 if(c){
  const w=Math.max(1,c.clientWidth),h=Math.max(1,c.clientHeight),dpr=Math.min(devicePixelRatio||1,2)
  if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){c.width=Math.round(w*dpr);c.height=Math.round(h*dpr)}
  const f={notes:judge?.notes??[],judged:judge?.judged??new Map(),song:t,roll:sensor.value?tilt.display(now):roll.value,effect,holding:judge?.holds,
    background:flight?.canvas.dataset.assetStatus==='loaded',duration:(round.value?.duration??40)*1000}
  if(gate.value && metro.value){
   const checking=taps.value.length===CAL_TAPS
   f.song=serverClock.now()-metro.value.startServerMs-(checking?delay.value:0)
   f.judged=trialHits
   f.effect=trialEffect
   f.notes=verified.value ? (turns.value<TURN_TARGETS.length
    ? [{id:0,kind:'catch',angle:TURN_TARGETS[turns.value],t:f.song+120}] : []) : rehearsal.value
   if(verified.value){f.judged=new Map();f.effect=undefined}
  }
  flight?.begin(w,h)
  flight?.render(0,0,w,h,w,h,f)
  flight?.end()
  const g=c.getContext('2d')
  if(g){g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);drawVoyageHostHud(g,w,h,f,true)}
  c.dataset.songMs=String(Math.round(t))
  c.dataset.roll=String(Math.round(roll.value))
  c.dataset.holding=String(judge?.holds.size??0)
  c.dataset.caught=String(result.value.caught)
 }
 raf=requestAnimationFrame(frame)
}
function position(e:PointerEvent){
 const rect=canvas.value!.getBoundingClientRect()
 const dx=e.clientX-rect.left,dy=e.clientY-rect.top
 const w=rotated.value?rect.height:rect.width,h=rotated.value?rect.width:rect.height
 const x=rotated.value?dy:dx,y=rotated.value?rect.width-dx:dy
 const {cx,cy,r}=geometry(w,h,true)
 return {aim:aimAt(x,y,cx,cy,r),point:{x:x/w*100,y:y/h*100}}
}
function down(e:PointerEvent){
 if(gate.value){calTap(e);return}
 if(!enabled.value||!judge)return
 e.preventDefault()
 if(hits.value)sound.unlock()
 if(e.isTrusted)canvas.value?.setPointerCapture(e.pointerId)
 starts.set(e.pointerId,{x:e.clientX,y:e.clientY,t:stamp(e.timeStamp)})
 const {aim,point}=position(e)
 feedback.value?.input(point)
 judge.press(e.pointerId,aim,song(e.timeStamp))
}
function move(e:PointerEvent){
 const p=starts.get(e.pointerId)
 if(!p||!enabled.value)return
 const now=stamp(e.timeStamp),travel=now-p.t<=140?Math.hypot(e.clientX-p.x,e.clientY-p.y):0
 judge?.move(e.pointerId,position(e).aim,song(e.timeStamp),travel)
 if(now-p.t>140||travel>=12)starts.set(e.pointerId,{x:e.clientX,y:e.clientY,t:now})
}
function up(e:PointerEvent){starts.delete(e.pointerId);judge?.release(e.pointerId,song(e.timeStamp))}
onMounted(()=>{
 if(viewport.value){flight=new VoyageHost3D(viewport.value,true);void flight.load()}
 window.addEventListener('devicemotion',motion)
 window.addEventListener('resize',orientation)
 window.addEventListener('orientationchange',orientation)
 if(navigator.maxTouchPoints>0&&phonePreferences.value?.motion!==false&&motionSupport()==='ok')startMotion()
 if(!canMotion)status.value=motionSupport()==='insecure'?'體感需要 HTTPS，可使用滑桿測試':'裝置不支援體感，可使用滑桿測試'
 raf=requestAnimationFrame(frame)
})
onBeforeUnmount(()=>{
 alive=false
 cancelAnimationFrame(raf)
 window.removeEventListener('devicemotion',motion)
 window.removeEventListener('resize',orientation)
 window.removeEventListener('orientationchange',orientation)
 judge?.clear()
 sound.dispose()
 flight?.dispose()
})
</script>
<template>
 <section class="voyage-phone" :class="{live:enabled&&steeringReady,training:gate}" data-testid="voyage-phone" :data-steering="steeringReady ? mode : 'waiting'">
  <header class="hud">
   <span class="title">{{ round ? `${round.title} · ${round.bpm} BPM` : '星際節奏航行' }}</span>
   <span class="combo" data-testid="voyage-combo">{{ result.combo }} COMBO</span>
   <span class="score" data-testid="voyage-score">{{ String(result.score).padStart(7,'0') }}</span>
  </header>
  <div ref="viewport" class="viewport">
   <canvas ref="canvas" data-testid="voyage-canvas" aria-label="星際節奏航行旋轉判定環"
    @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up" @lostpointercapture="up" @contextmenu.prevent />
   <RhythmInputFeedback ref="feedback" />
  </div>
  <footer v-if="!gate" class="dock">
   <div v-if="mode==='touch'" class="steering">
    <label for="voyage-roll">模擬轉動</label>
    <input id="voyage-roll" data-testid="voyage-steering-slider" aria-label="觸控替代轉向" type="range" min="-120" max="120" :value="roll" @input="steerTouch" />
    <output>{{ Math.round(roll) }}°</output>
   </div>
   <div v-if="!steeringReady" class="setup">
    <span>{{ status || '雙手橫握，先保持水平' }}</span>
    <button v-if="canMotion" class="primary" data-testid="voyage-motion" :disabled="requesting" @click="activate">{{ requesting ? '啟用中…' : '啟用體感' }}</button>
    <button v-if="mode!=='touch'" data-testid="voyage-touch-fallback" @click="useTouch">觸控滑桿</button>
   </div>
   <div v-else class="setup">
    <p class="legend"><span>隕石：點擊擊落</span><span>長隕石：按住雷射</span><span>綠色航道：轉手機讓飛船開進去</span></p>
    <button v-if="sensor" class="calibrate" @click="reset">回正</button>
    <button data-testid="voyage-settings" :aria-expanded="settings" @click="settings=!settings">音畫校正</button>
    <button v-if="!sensor&&canMotion" class="calibrate" data-testid="voyage-motion" :disabled="requesting" @click="activate">改用體感</button>
   </div>
  </footer>
  <div v-if="!gate&&state.prompt&&state.locked" class="waiting">{{state.prompt}}</div>
  <div v-if="gate" class="gate"  data-testid="voyage-gate" :data-turns="turns" :data-taps="taps.length" :data-verified="verified ? '1' : '0'">
   <div class="readout">
    <small>橫握校正　{{ left }} 秒後開始</small>
    <template v-if="metro">
     <div v-if="!verified" class="calib-pad" :class="{pulse}" data-testid="voyage-calibrate-pad" :data-beat="beat" @pointerdown="calTap">
      <b>{{ taps.length<CAL_TAPS ? '隕石到外圈時點擊　'+taps.length+' / 5' : '再擊中一顆驗收' }}</b>
      <small v-if="taps.length">{{ hint }}</small>
     </div>
     <span v-if="taps.length===CAL_TAPS" data-testid="voyage-calibration-result">已套用校正 {{ fmt(delay) }}</span>
     <b v-if="verified">{{ turns<TURN_TARGETS.length ? ['向左轉','向右轉','回正'][turns]+'，讓飛船進入綠色航道' : '準備完成' }}</b>
    </template>
   </div>
   <div v-if="metro" class="bottom">
    <div class="methods">
     <button v-if="canMotion&&!sensor" data-testid="voyage-calibrate-motion" :disabled="requesting" @click="activate">啟用體感</button>
     <button v-if="sensor" @click="reset">回正</button>
     <button v-if="mode!=='touch'" @click="useTouch">改用滑桿</button>
     <input v-else aria-label="滑桿轉向校正" type="range" min="-120" max="120" :value="roll" @input="steerTouch">
    </div>
    <small v-if="status&&!steeringReady">{{ status }}</small>
   </div>
  </div>
  <div v-if="settings" class="tuning">
   <label for="voyage-delay">音畫校正　{{ delay>0?'+':'' }}{{ delay }} ms</label>
   <input type="range" id="voyage-delay" data-testid="voyage-offset" min="-250" max="250" step="5" v-model.number="delay">
   <small>先聽到鼓聲就往左調，先看到過線就往右調。</small>
   <div>
    <label><input type="checkbox" v-model="hits" @change="sound.unlock()"> 命中音</label>
    <button @click="delay=0">歸零</button>
    <button class="primary" @click="settings=false">完成</button>
   </div>
  </div>
 </section>
</template>
<style scoped>
.voyage-phone{height:100%;min-height:0;min-width:0;position:relative;display:flex;flex-direction:column;background:#060d22;color:#e4f5ff;overflow:hidden;isolation:isolate;container-type:size}
.hud{position:absolute;z-index:2;left:max(3%,env(safe-area-inset-left));right:max(3%,env(safe-area-inset-right));top:max(4%,env(safe-area-inset-top));display:flex;align-items:center;justify-content:space-between;pointer-events:none;font:700 clamp(10px,1.6cqw,14px)/1.1 ui-monospace,monospace;letter-spacing:.09em;text-shadow:0 1px 4px #000}
.hud .title{color:#94ebff}.score{font-size:1.42em;font-variant-numeric:tabular-nums}.combo{position:absolute;opacity:0}
.viewport{flex:1;min-height:0;position:relative;overflow:hidden;isolation:isolate;background:#060d22}
.viewport canvas{display:block;width:100%;height:100%;touch-action:none;user-select:none;position:relative;z-index:1}
.viewport :deep(.badge){top:27%;font:italic 900 clamp(14px,4.8cqh,28px)/1 system-ui;letter-spacing:.055em;background:none;border:0;box-shadow:none;text-shadow:0 1px 4px #070b1c,0 0 14px var(--flash)}
.viewport :deep(.badge:not([data-grade])){display:none}
.dock{padding:5px max(8px,env(safe-area-inset-right)) max(5px,env(safe-area-inset-bottom)) max(8px,env(safe-area-inset-left));background:#081229}
.live .dock{position:absolute;z-index:2;inset:auto 0 0;background:none;pointer-events:none}
.live .dock :is(button,input){pointer-events:auto}
.setup,.steering{display:flex;align-items:center;justify-content:center;gap:6px;font-size:11px;line-height:1.3}
.live .setup{justify-content:space-between;padding:0 1%}
.steering input{max-width:340px;width:60%;accent-color:#83eaff;touch-action:pan-x}
.steering{font-variant-numeric:tabular-nums}.steering output{width:4em}
button{min-height:34px;flex:none;border:1px solid #97caff66;border-radius:18px;background:#091737c9;color:#e7f8ff;padding:0 12px;font-size:12px;font-weight:650;white-space:nowrap}
.primary{background:#97edff;color:#061127}
button:disabled{opacity:.55}
.legend{display:flex;flex-wrap:wrap;gap:2px 8px;justify-content:center;margin:0;font-weight:750}
.live .legend{display:none}
.legend span:nth-child(1){color:#8ce4ff}.legend span:nth-child(2){color:#ffca77}.legend span:nth-child(3){color:#a4f9ba}.legend span:nth-child(4){color:#ffe399}.legend span:nth-child(5){color:#e6afff}
.training .hud{display:none}
.gate,.waiting{position:absolute;inset:0;z-index:6;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:4cqh 2cqw;text-align:center;pointer-events:none}
.waiting{justify-content:center;background:#060d22dc}
.readout,.bottom{display:grid;justify-items:center;text-shadow:0 2px 5px #02081c}
.readout{padding:1cqh 3cqw;border-radius:12px;background:#051431ce;border:1px solid #8adfff4a}
.gate b,.gate small{display:block}.gate b{font-size:clamp(13px,4.6cqh,23px);color:white}.gate span,.gate small{color:#b5e6ff;font-size:clamp(11px,3.5cqh,16px)}
.calib-pad.pulse b{color:#74fff2}
.methods{pointer-events:auto}
.methods{display:flex;gap:12px}.methods button{min-height:clamp(30px,13cqh,48px);padding:0 14px;font-size:clamp(12px,4cqh,17px)}.methods input{width:min(60vw,340px);accent-color:#83eaff}
.tuning{position:absolute;z-index:5;top:50%;left:50%;transform:translate(-50%,-50%);display:grid;gap:12px;padding:16px;width:min(94%,330px);border:1px solid #a8c6ff70;border-radius:16px;background:#08152df5;font-size:14px}
.tuning input{accent-color:#83eaff}.tuning div{display:flex;align-items:center;justify-content:space-between}
@container (max-height:270px){.dock{padding:2px}.setup button{min-height:27px;padding:0 6px;font-size:10px}.legend{display:none}.tuning{gap:4px;padding:8px}.steering{position:absolute;inset:auto 16% 4px}.setup{justify-content:space-between}.live .steering label,.live .steering output{display:none}}
</style>
