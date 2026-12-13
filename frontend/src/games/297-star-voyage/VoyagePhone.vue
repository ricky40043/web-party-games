<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { serverClock } from '@/sdk/clock'
import { rhythmEventServerTime, rhythmPosition } from '@/sdk/rhythm-clock'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig,ControllerState } from '@/sdk/types'
import { requestMotionPermission,motionSupport,vibrate } from '@/controllers/motion'
import { phonePreferences } from '@/controllers/phone-preferences'
import RhythmInputFeedback from '@/controllers/RhythmInputFeedback.vue'
import { VoyageSteering } from './steering'
import { VoyageJudge, aimAt, stats, type Voyage, type Entry, type Grade, type Note } from './logic'
import { drawVoyageHostHud, geometry, targetPoint } from './visual'
import { VoyageHost3D } from './host3d'
const props=defineProps<{config:ControllerConfig;state:ControllerState;sender:InputSender|null;disabled?:boolean}>()
const round=computed(()=>props.state.voyage as Voyage|undefined)
const viewport=ref<HTMLElement>()
let flight:VoyageHost3D|undefined,lastDraw=0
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
const song=(eventTime?:number)=>props.state.rhythmClock
 ?rhythmPosition(props.state.rhythmClock,rhythmEventServerTime(serverClock.now(),eventTime)):0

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
 feedback.value?.reset()
 const notes=round.value?.notes
 judge=notes?new VoyageJudge(notes,([id,grade])=>{
  pending.push([id,grade])
  revision.value++
  const note=notes[id]
  effect={grade,note,at:song()}
  const point=note.kind==='rotate'?undefined:notePoint(note)
  const label=note.kind==='avoid'?(grade==='miss'?'撞到隕石':'成功閃避'):undefined
  feedback.value?.judgment(grade,point,label)
  if(grade!=='miss')vibrate(grade==='perfect+'?38:25)
  else if(note.kind==='avoid')vibrate([35,35,35])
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
 const now=performance.now(),angle=tilt.sample(e,now)
 if(angle===null)return
 roll.value=angle
 sensor.value=true
 lastSensorAt=now
 if(enabled.value)judge?.sample(angle,song(e.timeStamp))
}
function startMotion(){
 mode.value='motion'
 status.value='請雙手橫握，先保持水平'
 reset()
}
async function activate(){
 if(!canMotion||requesting.value)return
 const ID=++request
 requesting.value=true
 status.value='正在啟用體感…'
 const ok=await requestMotionPermission(false,true)
 if(!alive||ID!==request)return
 requesting.value=false
 if(ok)startMotion()
 else {mode.value='unselected';status.value='體感權限未開啟，可重試或使用滑桿'}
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
 const {cx,cy,r,rx}=geometry(c.clientWidth,c.clientHeight,true)
 const point=targetPoint(note,roll.value,cx,cy,r,song(),rx)
 return {x:point.x/c.clientWidth*100,y:point.y/c.clientHeight*100}
}
function send(entries:Entry[]){
 if(!props.sender||!round.value)return
 for(let i=0;i<entries.length;i+=24)props.sender.discrete('voyage-judgments',{round:round.value.round,entries:entries.slice(i,i+24)})
}
function frame(){
 const t=song(),now=performance.now(),c=canvas.value
 if(mode.value==='motion'&&now-lastSensorAt>(sensor.value?1500:3500)&&status.value!=='讀不到體感資料，請橫握後重新校正'){
  reset()
  status.value='讀不到體感資料，請橫握後重新校正'
 }
 if(enabled.value){
  if(mode.value==='touch')judge?.sample(roll.value,t)
  judge?.tick(t,steeringReady.value)
  if(pending.length&&now-lastSend>=180&&props.sender){send(pending);pending=[];lastSend=now}
  if(judge&&props.sender&&now-lastReplay>=2500){send([...judge.judged]);lastReplay=now}
  if(props.sender&&round.value&&now-lastRollSend>=125){props.sender.discrete('voyage-bank',{round:round.value.round,roll:Math.round(roll.value)});lastRollSend=now}
 }
 if(c){
  const w=Math.max(1,c.clientWidth),h=Math.max(1,c.clientHeight),dpr=Math.min(devicePixelRatio||1,2)
  if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){c.width=Math.round(w*dpr);c.height=Math.round(h*dpr)}
  if(now-lastDraw>=15) {
   lastDraw=now
   const f={notes:round.value?.notes??[],judged:judge?.judged??new Map(),song:t,roll:roll.value,effect,holding:judge?.holds,
    background:flight?.canvas.dataset.assetStatus==='loaded',duration:(round.value?.duration??40)*1000}
   flight?.begin(w,h)
   flight?.render(0,0,w,h,w,h,f)
   flight?.end()
   const g=c.getContext('2d')
   if(g){g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);drawVoyageHostHud(g,w,h,f,true)}
  }
  c.dataset.songMs=String(Math.round(t))
  c.dataset.roll=String(Math.round(roll.value))
  c.dataset.holding=String(judge?.holds.size??0)
 }
 raf=requestAnimationFrame(frame)
}
function position(e:PointerEvent){
 const rect=canvas.value!.getBoundingClientRect()
 const {cx,cy,r,rx}=geometry(rect.width,rect.height,true)
 const x=e.clientX-rect.left,y=e.clientY-rect.top
 return {aim:aimAt(x,y,cx,cy,r,rx),point:{x:x/rect.width*100,y:y/rect.height*100}}
}
function down(e:PointerEvent){
 if(!enabled.value||!judge)return
 e.preventDefault()
 canvas.value?.setPointerCapture(e.pointerId)
 starts.set(e.pointerId,{x:e.clientX,y:e.clientY,t:performance.now()})
 const {aim,point}=position(e)
 feedback.value?.input(point)
 judge.press(e.pointerId,aim,song(e.timeStamp))
}
function move(e:PointerEvent){
 const p=starts.get(e.pointerId)
 if(!p||!enabled.value)return
 const now=performance.now(),travel=now-p.t<=140?Math.hypot(e.clientX-p.x,e.clientY-p.y):0
 judge?.move(e.pointerId,position(e).aim,song(e.timeStamp),travel)
 if(now-p.t>140||travel>=12)starts.set(e.pointerId,{x:e.clientX,y:e.clientY,t:now})
}
function up(e:PointerEvent){starts.delete(e.pointerId);judge?.release(e.pointerId)}
onMounted(()=>{
 if(viewport.value){flight=new VoyageHost3D(viewport.value,true);void flight.load()}
 window.addEventListener('devicemotion',motion)
 if(navigator.maxTouchPoints>0&&phonePreferences.value?.motion!==false&&motionSupport()==='ok')startMotion()
 if(!canMotion)status.value=motionSupport()==='insecure'?'體感需要 HTTPS，可使用滑桿測試':'裝置不支援體感，可使用滑桿測試'
 raf=requestAnimationFrame(frame)
})
onBeforeUnmount(()=>{
 alive=false
 cancelAnimationFrame(raf)
 window.removeEventListener('devicemotion',motion)
 judge?.clear()
 flight?.dispose()
})
</script>
<template>
 <section class="voyage-phone" data-testid="voyage-phone" :data-steering="steeringReady ? mode : 'waiting'">
  <header class="hud">
   <span>{{ round ? `${round.title} · ${round.bpm} BPM` : '星際節奏航行' }}</span>
   <span data-testid="voyage-combo">{{ result.combo }} COMBO</span>
   <span class="score" data-testid="voyage-score">{{ result.score }} 分</span>
  </header>
  <div ref="viewport" class="viewport">
   <canvas ref="canvas" data-testid="voyage-canvas" aria-label="星際節奏航行圓形譜面"
    @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up" @lostpointercapture="up" @contextmenu.prevent />
   <RhythmInputFeedback ref="feedback" />
  </div>
  <footer class="dock">
   <div v-if="mode==='touch'" class="steering">
    <label for="voyage-roll">模擬轉動</label>
    <input id="voyage-roll" data-testid="voyage-steering-slider" aria-label="觸控替代轉向" type="range" min="-90" max="90" :value="roll" @input="steerTouch" />
    <output>{{ Math.round(roll) }}°</output>
   </div>
   <div v-if="!steeringReady" class="setup">
    <span>{{ status || '雙手橫握，先保持水平' }}</span>
    <button v-if="canMotion" class="primary" data-testid="voyage-motion" :disabled="requesting" @click="activate">{{ requesting ? '啟用中…' : '啟用體感' }}</button>
    <button v-if="mode!=='touch'" data-testid="voyage-touch-fallback" @click="useTouch">觸控滑桿</button>
   </div>
   <div v-else class="setup">
    <p class="legend"><span>點擊</span><span>按住／滑動</span><span>傾斜接收</span><span>快轉</span><span>掃擊</span></p>
    <button v-if="sensor" class="calibrate" @click="reset">校正</button>
    <button v-else-if="canMotion" class="calibrate" data-testid="voyage-motion" :disabled="requesting" @click="activate">改用體感</button>
   </div>
  </footer>
 </section>
</template>
<style scoped>
.voyage-phone{--trim:#34564a;height:100%;min-height:0;min-width:0;display:flex;flex-direction:column;background:#101b17;color:#d5e8dd;overflow:hidden}
.hud{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 10px;padding:7px 11px;border-bottom:1px solid var(--trim);background:#121f19;font:700 clamp(10px,2.4vw,13px)/1.3 ui-monospace,monospace}
.hud .score{color:#ffe4a2;font-size:1.12em}
.viewport{flex:1;min-height:0;position:relative;overflow:hidden;isolation:isolate;background:#071713}
.viewport canvas{display:block;width:100%;height:100%;touch-action:none;user-select:none;position:relative;z-index:1}
.dock{padding:3px 6px;border-top:1px solid var(--trim);box-shadow:0 -2px 10px #080e0b88;background:#111f19}
.setup,.steering{display:flex;align-items:center;justify-content:space-between;gap:5px;font-size:11px;line-height:1.3}
.steering{justify-content:center}.steering input{max-width:360px;width:65%;accent-color:#9bf3b8;touch-action:pan-x}
.setup button{min-height:34px;flex:none;border:1px solid #557767;border-radius:5px;background:#23382e;color:#e7f8ed;padding:0 8px;font-size:11px;font-weight:750;white-space:nowrap}
.setup .primary{border-color:#a1e3ae;background:#c1f2c3;color:#132f21}
.setup button:disabled{opacity:.55}
.setup .calibrate{min-height:28px}
.legend{display:flex;flex-wrap:wrap;gap:2px 8px;justify-content:center;margin:0;font-weight:750}
.legend span:nth-child(1){color:#8ce4ff}.legend span:nth-child(2){color:#ffca77}.legend span:nth-child(3){color:#a4f9ba}.legend span:nth-child(4){color:#ffe399}.legend span:nth-child(5){color:#e6afff}
</style>
