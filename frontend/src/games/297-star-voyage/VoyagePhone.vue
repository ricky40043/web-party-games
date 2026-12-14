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
import { VoyageJudge, aimAt, calibrationOffset, stats, type Voyage, type Entry, type Grade, type Note } from './logic'
import { drawVoyageHostHud, geometry, targetPoint } from './visual'
import { VoyageHost3D } from './host3d'
const props=defineProps<{config:ControllerConfig;state:ControllerState;sender:InputSender|null;disabled?:boolean;localSong?:()=>number|undefined}>()
const round=computed(()=>props.state.voyage as Voyage|undefined)
// Before the music starts the host waits for every phone to be held sideways.
const gate=computed(()=>props.state.voyageGate===true)
const landscape=ref(typeof window==='undefined'||window.innerWidth>window.innerHeight||navigator.maxTouchPoints===0)
const readySent=ref(false),readying=ref(false)
// Tap-along calibration: the TV clicks on known server times; five taps give this phone's offset.
type Metronome={startServerMs:number;intervalMs:number;count:number}
const metro=computed(()=>props.state.voyageMetronome as Metronome|null|undefined)
const CAL_TAPS=5
const calib=ref<'idle'|'tapping'|'done'>('idle'),taps=ref<number[]>([])
const fmt=(v:number)=>(v>0?'+':'')+v+' ms'
const spread=computed(()=>taps.value.length?Math.max(...taps.value)-Math.min(...taps.value):0)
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
 readySent.value=false
 calib.value='idle';taps.value=[]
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
function startCalibration(){
 if(!props.sender||!round.value)return
 taps.value=[]
 calib.value='tapping'
 props.sender.discrete('voyage-calibrating',{round:round.value.round})
}
function calTap(e:PointerEvent){
 const m=metro.value
 if(calib.value!=='tapping'||!m)return
 e.preventDefault()
 // The tap's own time on the shared server clock, not when this handler ran.
 const tap=serverClock.now()-(performance.now()-stamp(e.timeStamp))
 const k=Math.round((tap-m.startServerMs)/m.intervalMs)
 if(k<0||k>=m.count)return
 taps.value=[...taps.value,Math.round(tap-(m.startServerMs+k*m.intervalMs))]
 if(taps.value.length<CAL_TAPS)return
 // Median ignores one stray tap. Positive = you hear the click later than the phone thinks.
 delay.value=calibrationOffset(taps.value)
 calib.value='done'
}
async function readyUp(){
 if(!props.sender||!round.value||readying.value||!landscape.value)return
 readying.value=true
 if(hits.value)sound.unlock()
 // Same tap grants motion permission on iOS; without it the slider stays available.
 if(canMotion&&!(mode.value==='motion'&&sensor.value)&&phonePreferences.value?.motion!==false)await activate()
 if(!alive)return
 if(mode.value==='motion')reset()
 else if(mode.value==='unselected')useTouch()
 // The posture held now is level: the next sensor sample becomes the neutral.
 status.value=''
 props.sender.discrete('voyage-ready',{round:round.value.round})
 readySent.value=true
 readying.value=false
}
function orientation(){
 const wide=window.innerWidth>window.innerHeight||navigator.maxTouchPoints===0
 const changed=wide!==landscape.value
 landscape.value=wide
 // A new screen orientation means a new neutral: re-level instead of turning the ring by 90°.
 if(changed&&mode.value==='motion'){reset();status.value=''}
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
 const now=performance.now(),c=canvas.value
 if(waitingLandscape&&mode.value==='motion'&&window.innerWidth>window.innerHeight){
  waitingLandscape=false
  reset()
 }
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
 const {cx,cy,r}=geometry(rect.width,rect.height,true)
 const x=e.clientX-rect.left,y=e.clientY-rect.top
 return {aim:aimAt(x,y,cx,cy,r),point:{x:x/rect.width*100,y:y/rect.height*100}}
}
function down(e:PointerEvent){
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
 <section class="voyage-phone" :class="{live:enabled&&steeringReady}" data-testid="voyage-phone" :data-steering="steeringReady ? mode : 'waiting'">
  <header class="hud">
   <span class="title">{{ round ? `${round.title} · ${round.bpm} BPM` : '星際節奏航行' }}</span>
   <span class="combo" data-testid="voyage-combo">{{ result.combo }} COMBO</span>
   <span class="score" data-testid="voyage-score">{{ String(result.score).padStart(7,'0') }}</span>
  </header>
  <div v-if="mode==='motion'" class="portrait-hint">雙手橫握，再按「回正」</div>
  <div ref="viewport" class="viewport">
   <canvas ref="canvas" data-testid="voyage-canvas" aria-label="星際節奏航行旋轉判定環"
    @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up" @lostpointercapture="up" @contextmenu.prevent />
   <RhythmInputFeedback ref="feedback" />
  </div>
  <footer class="dock">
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
  <div v-if="gate" class="gate" data-testid="voyage-gate">
   <template v-if="readySent"><b>準備完成</b><span>等其他玩家，全員準備好就開始</span></template>
   <template v-else-if="!landscape"><b>請把手機打橫</b><span>雙手橫握。若畫面沒有轉過來，請關閉手機的「螢幕方向鎖定」。</span></template>
   <template v-else>
    <b>雙手橫握，保持水平</b>
    <div v-if="metro" class="calib" data-testid="voyage-calibration">
     <template v-if="calib==='idle'">
      <span>先校正拍點：電視會發出「嗒、嗒」聲，跟著聲音點 5 下。目前校正 {{ fmt(delay) }}</span>
      <button data-testid="voyage-calibrate" @click="startCalibration">開始校正</button>
     </template>
     <div v-else-if="calib==='tapping'" class="calib-pad" data-testid="voyage-calibrate-pad" @pointerdown="calTap">
      <b>跟著電視的「嗒」聲點這裡</b>
      <span class="dots"><i v-for="i in CAL_TAPS" :key="i" :class="{on:i<=taps.length}" /></span>
      <small>{{ taps.map(fmt).join('　') }}</small>
     </div>
     <template v-else>
      <span data-testid="voyage-calibration-result">每一下差：{{ taps.map(fmt).join('　') }}<br>已套用校正 <b>{{ fmt(delay) }}</b>（＋代表你聽到的聲音比畫面晚）</span>
      <span v-if="spread>150" class="warn">5 下差距 {{ spread }} ms，點得不太穩，建議重測</span>
      <button @click="startCalibration">重測</button>
     </template>
    </div>
    <span>按「準備好了」時的姿勢就是水平，之後轉動手機，圓環固定在房間裡不動。</span>
    <button class="primary" data-testid="voyage-ready" :disabled="readying" @click="readyUp">{{ readying ? '啟用中…' : '準備好了' }}</button>
   </template>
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
.portrait-hint{display:none}
@container (orientation:portrait){.portrait-hint{display:block;position:absolute;bottom:16%;width:100%;text-align:center;color:#acf7ff;font-size:13px;z-index:2;pointer-events:none}}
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
.gate{position:absolute;inset:0;z-index:6;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:16px;text-align:center;background:#060d22f2}
.calib{display:flex;flex-direction:column;align-items:center;gap:6px}.calib span{color:#d7f2ff}.calib .warn{color:#ffcf8a}
.calib-pad{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;width:min(80vw,420px);height:min(34vh,150px);border:2px solid #7fe8ff;border-radius:18px;background:#0b2a4ccc;touch-action:none;user-select:none;cursor:pointer}
.dots{display:flex;gap:10px}.dots i{width:14px;height:14px;border-radius:50%;border:2px solid #7fe8ff}.dots i.on{background:#7fe8ff}
.gate b{font-size:clamp(18px,5cqh,30px);color:#fff}.gate span{max-width:30em;font-size:14px;color:#a8dcff;line-height:1.5}.gate button{min-height:48px;padding:0 28px;font-size:17px}
.tuning{position:absolute;z-index:5;top:50%;left:50%;transform:translate(-50%,-50%);display:grid;gap:12px;padding:16px;width:min(94%,330px);border:1px solid #a8c6ff70;border-radius:16px;background:#08152df5;font-size:14px}
.tuning input{accent-color:#83eaff}.tuning div{display:flex;align-items:center;justify-content:space-between}
@container (max-height:270px){.dock{padding:2px}.setup button{min-height:27px;padding:0 6px;font-size:10px}.legend{display:none}.gate{position:absolute;inset:0;z-index:6;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:16px;text-align:center;background:#060d22f2}
.calib{display:flex;flex-direction:column;align-items:center;gap:6px}.calib span{color:#d7f2ff}.calib .warn{color:#ffcf8a}
.calib-pad{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;width:min(80vw,420px);height:min(34vh,150px);border:2px solid #7fe8ff;border-radius:18px;background:#0b2a4ccc;touch-action:none;user-select:none;cursor:pointer}
.dots{display:flex;gap:10px}.dots i{width:14px;height:14px;border-radius:50%;border:2px solid #7fe8ff}.dots i.on{background:#7fe8ff}
.gate b{font-size:clamp(18px,5cqh,30px);color:#fff}.gate span{max-width:30em;font-size:14px;color:#a8dcff;line-height:1.5}.gate button{min-height:48px;padding:0 28px;font-size:17px}
.tuning{gap:4px;padding:8px}.steering{position:absolute;inset:auto 16% 4px}.setup{justify-content:space-between}.live .steering label,.live .steering output{display:none}}
</style>
