<script setup lang="ts">
import { computed,onMounted,onBeforeUnmount,ref,watch } from 'vue'
import { serverClock } from '@/sdk/clock'
import { rhythmPosition } from '@/sdk/rhythm-clock'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig,ControllerState } from '@/sdk/types'
import { requestMotionPermission,motionSupport,vibrate } from '@/controllers/motion'
import { phonePreferences } from '@/controllers/phone-preferences'
import { VoyageJudge,aimAt,wrap,stats,type Voyage,type Entry,type Grade,type Note } from './logic'
import { geometry } from './visual'
import { VoyageHost3D,drawVoyageHostHud } from './host3d'
const props=defineProps<{config:ControllerConfig;state:ControllerState;sender:InputSender|null;disabled?:boolean}>()
const round=computed(()=>props.state.voyage as Voyage|undefined)
const viewport=ref<HTMLElement>()
let flight:VoyageHost3D|undefined,lastDraw=0
const canvas=ref<HTMLCanvasElement>(),roll=ref(0),sensor=ref(false),status=ref(''),manual=ref(true),permission=ref(false),revision=ref(0)
const enabled=computed(()=>!props.disabled&&!props.state.locked&&!!props.state.rhythmClock&&!props.state.rhythmClock.paused)
const canMotion=computed(()=>phonePreferences.value?.motion!==false&&['ok','needs-permission'].includes(motionSupport()))
let judge:VoyageJudge|undefined,raf=0,lastSend=0,lastReplay=0,lastRollSend=0,lastRaw:number|undefined,lastSensorAt=0,alive=true
let pending:Entry[]=[],effect:{grade:Grade;note:Note;at:number}|undefined
const starts=new Map<number,{x:number;y:number;t:number}>()
const song=()=>props.state.rhythmClock?rhythmPosition(props.state.rhythmClock,serverClock.now()):0
function setRoll(value:number){roll.value=wrap(value);if(enabled.value)judge?.sample(roll.value,song())}
function reset(){lastRaw=undefined;lastSensorAt=performance.now();sensor.value=false;roll.value=0;judge?.clear()}
watch([()=>round.value?.round,()=>props.sender],()=>{
 pending=[];effect=undefined;lastSend=lastReplay=lastRollSend=0
 judge=round.value?new VoyageJudge(round.value.notes,e=>{pending.push(e);revision.value++;effect={grade:e[1],note:round.value!.notes[e[0]],at:song()};if(e[1]!=='miss')vibrate(10)}):undefined
 reset();revision.value++
},{immediate:true})
watch(enabled,v=>{if(!v){judge?.clear();starts.clear()}})
watch(()=>phonePreferences.value?.motion,v=>{if(v===false){manual.value=true;sensor.value=false;reset()}})
const result=computed(()=>{void revision.value;return stats(round.value?.notes??[],judge?.judged??new Map())})
function motion(e:DeviceMotionEvent){
 if(manual.value||!permission.value)return
 const g=e.accelerationIncludingGravity,x=g?.x,y=g?.y,now=performance.now()
 if(typeof x==='number'&&typeof y==='number'&&Number.isFinite(x)&&Number.isFinite(y)&&Math.hypot(x,y)>=3){
  const raw=Math.atan2(x,-y)*180/Math.PI
  if(lastRaw===undefined){lastRaw=raw;sensor.value=true;lastSensorAt=now;return}
  setRoll(roll.value+wrap(raw-lastRaw));lastRaw=raw;sensor.value=true;lastSensorAt=now
 }else {
  const rate=e.rotationRate?.alpha
  if(typeof rate==='number'&&Number.isFinite(rate)){if(lastSensorAt)setRoll(roll.value-rate*Math.min(100,now-lastSensorAt)/1000);lastSensorAt=now;sensor.value=true;lastRaw=undefined}
 }
}
async function activate(){
 if(!canMotion.value)return
 status.value='正在啟用體感…'
 const ok=await requestMotionPermission(false,true)
 if(!alive)return
 permission.value=ok;manual.value=!ok;status.value=ok?'轉動手機校正方向':'無體感權限，已使用觸控轉向'
 reset()
}
function useManual(){manual.value=true;sensor.value=false;status.value='觸控轉向模式';reset()}
function shift(d:number){if(enabled.value)setRoll(roll.value+d)}
function send(entries:Entry[]){
 if(!props.sender||!round.value)return
 for(let i=0;i<entries.length;i+=24)props.sender.discrete('voyage-judgments',{round:round.value.round,entries:entries.slice(i,i+24)})
}
function frame(){
 const t=song(),now=performance.now(),c=canvas.value
 if(permission.value&&!manual.value&&now-lastSensorAt>(sensor.value?1800:3500)){useManual();status.value='讀不到感測資料，已切換觸控'}
 if(enabled.value){
  judge?.sample(roll.value,t);judge?.tick(t)
  if(pending.length&&now-lastSend>=180&&props.sender){send(pending);pending=[];lastSend=now}
  if(judge&&props.sender&&now-lastReplay>=2500){send([...judge.judged]);lastReplay=now}
  if(props.sender&&round.value&&now-lastRollSend>=125){props.sender.discrete('voyage-bank',{round:round.value.round,roll:Math.round(roll.value)});lastRollSend=now}
 }
 if(c){
  const w=Math.max(1,c.clientWidth),h=Math.max(1,c.clientHeight),dpr=Math.min(devicePixelRatio||1,2)
  if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){c.width=Math.round(w*dpr);c.height=Math.round(h*dpr)}
  if(now-lastDraw>=30){lastDraw=now;const f={notes:round.value?.notes??[],judged:judge?.judged??new Map(),song:t,roll:roll.value,effect};flight?.begin(w,h);flight?.render(0,0,w,h,w,h,f);flight?.end();const g=c.getContext('2d');if(g){g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);drawVoyageHostHud(g,w,h,f);if(flight?.canvas.dataset.assetStatus==='webgl-unavailable'||flight?.canvas.dataset.assetStatus==='failed'){g.fillStyle='#ffd7a0';g.font='12px sans-serif';g.textAlign='center';g.fillText('3D 無法載入，仍可使用節奏判定',w/2,22)}}}
  c.dataset.songMs=String(Math.round(t));c.dataset.roll=String(Math.round(roll.value))
 }
 raf=requestAnimationFrame(frame)
}
function position(e:PointerEvent){const rect=canvas.value!.getBoundingClientRect(),p=geometry(rect.width,rect.height);return aimAt(e.clientX-rect.left,e.clientY-rect.top,p.cx,p.cy,p.r)}
function down(e:PointerEvent){if(!enabled.value||!judge)return;e.preventDefault();canvas.value?.setPointerCapture(e.pointerId);starts.set(e.pointerId,{x:e.clientX,y:e.clientY,t:performance.now()});judge.press(e.pointerId,position(e),song())}
function move(e:PointerEvent){const p=starts.get(e.pointerId);if(!p||!enabled.value)return;const now=performance.now(),travel=now-p.t<=140?Math.hypot(e.clientX-p.x,e.clientY-p.y):0;judge?.move(e.pointerId,position(e),song(),travel);if(now-p.t>140||travel>=12)starts.set(e.pointerId,{x:e.clientX,y:e.clientY,t:now})}
function up(e:PointerEvent){starts.delete(e.pointerId);judge?.release(e.pointerId)}
onMounted(()=>{if(viewport.value){flight=new VoyageHost3D(viewport.value,true);void flight.load()}window.addEventListener('devicemotion',motion);raf=requestAnimationFrame(frame)})
onBeforeUnmount(()=>{alive=false;cancelAnimationFrame(raf);window.removeEventListener('devicemotion',motion);judge?.clear();flight?.dispose()})
</script>
<template>
 <div class="voyage-phone" data-testid="voyage-phone">
  <div class="hud"><span>{{round?.title??'星際航行'}}・{{round?.bpm??'—'}} BPM</span><span data-testid="voyage-score">{{result.score}} 分</span><span data-testid="voyage-combo">{{result.combo}} COMBO</span></div>
  <div ref="viewport" class="viewport"><canvas ref="canvas" data-testid="voyage-canvas" @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up" @lostpointercapture="up" @contextmenu.prevent/></div>
  <div class="legend"><span class="tap">小隕石：點</span> <span class="slide">橙：保持接觸</span> <span class="catch">綠：轉向接收</span> <span class="avoid">紅大石：閃避</span> 紫：掃擊</div>
  <div class="controls" v-if="manual">
   <button :disabled="!enabled" data-testid="voyage-left" @pointerdown.prevent="shift(-45)">↺ 左轉</button>
   <input aria-label="太空船旋轉角度" type="range" min="-180" max="180" :value="roll" :disabled="!enabled" @input="setRoll(Number(($event.target as HTMLInputElement).value))"/>
   <button :disabled="!enabled" data-testid="voyage-right" @pointerdown.prevent="shift(45)">↻ 右轉</button>
  </div>
  <div class="controls utility"><button v-if="manual&&canMotion" @click="activate">啟用手機旋轉</button><button v-if="!manual" @click="useManual">觸控替代</button><button @click="reset">校正正前方</button><small role="status">{{sensor?'體感已連線':status||'輕轉手機'}}</small></div>
  <a class="photo-credit" href="https://www.eso.org/public/images/eso0932a/" target="_blank" rel="noopener noreferrer">星空：ESO/S. Brunier · CC BY 4.0</a><a class="photo-credit" href="https://polyhaven.com/a/boulder_01" target="_blank" rel="noopener noreferrer">岩石：Poly Haven · CC0</a><a class="photo-credit" href="https://quaternius.com/packs/ultimatespaceships.html" target="_blank" rel="noopener noreferrer">船體：Quaternius · CC0</a>
 </div>
</template>
<style scoped>
.voyage-phone{height:100%;min-height:0;display:flex;flex-direction:column;background:#040c1d;color:#e6f8ff;gap:3px;padding:3px 5px}
.hud{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:2px 6px;font-size:12px;font-weight:800;padding:1px 4px;color:#c7eeff;flex-shrink:0}.viewport{flex:1;min-height:0;position:relative}.viewport canvas{display:block;width:100%;height:100%;touch-action:none;user-select:none;position:relative;z-index:1}.viewport{overflow:hidden;isolation:isolate}
.legend{font-size:10px;text-align:center;line-height:1.35;color:#e4c8ff}.tap{color:#79d9ff}.slide{color:#ffc873}.catch{color:#53f8c1}.avoid{color:#ff9180}
.controls{display:flex;align-items:center;justify-content:center;gap:5px}.controls input{flex:1;min-width:48px;max-width:220px;accent-color:#70e8ff;touch-action:pan-x}.controls button{min-height:38px;padding:3px 10px;border-radius:9px;border:1px solid #477694;background:#152c45;color:#e7f8ff;font-weight:700;font-size:12px;white-space:nowrap}.controls button:disabled{opacity:.5}.controls small{font-size:10px;flex:1;min-width:0;line-height:1.1}.controls{flex-shrink:0}.utility button{min-height:34px;padding:2px 7px;font-size:11px}
.photo-credit{font-size:9px;color:#a8c9e6;text-align:center;flex-shrink:0;text-decoration:underline}
</style>
