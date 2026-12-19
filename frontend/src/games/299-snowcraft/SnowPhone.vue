<script setup lang="ts">
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import type { InputSender } from '@/sdk/input'
import Joystick from '@/controllers/Joystick.vue'
import { CHARGE_SEC, MIN_CHARGE_SEC, powerOf, range } from './logic'
const props=defineProps<{config:ControllerConfig;state:ControllerState;sender:InputSender|null;disabled?:boolean}>()
const pad=ref<HTMLElement|null>(null), delta=ref({x:0,y:0}), active=ref(false), held=ref(0)
let pointer=-1, origin={x:0,y:0}, downAt=0, lastAim=0, raf=0
/** 手指拉超過這麼多像素才算有指定方向；沒拉就直直往前（敵人那邊）丟 */
const AIM_PX=18
const locked=computed(()=>!!props.disabled||!!props.state.locked)
const ready=computed(()=>!locked.value)
const power=computed(()=>powerOf(held.value))
const aiming=computed(()=>Math.hypot(delta.value.x,delta.value.y)>=AIM_PX)
/** 雪球飛的方向＝手指拉的反方向（像彈弓）；沒拉就往右（綠衣那邊） */
const dir=()=>aiming.value?{x:-delta.value.x,y:-delta.value.y}:{x:1,y:0}
function update(e:PointerEvent){const x=e.clientX-origin.x,y=e.clientY-origin.y,n=Math.max(1,Math.hypot(x,y)/80);delta.value={x:x/n,y:y/n}}
function sendAim(force=false){
 const now=performance.now()
 if(!force&&now-lastAim<80)return
 lastAim=now
 const d=dir();props.sender?.discrete('aim',{x:d.x,y:d.y})
}
function tick(){if(!active.value)return;held.value=(performance.now()-downAt)/1000;raf=requestAnimationFrame(tick)}
function down(e:PointerEvent){
 if(!ready.value||pointer!==-1)return
 e.preventDefault();pointer=e.pointerId;origin={x:e.clientX,y:e.clientY};active.value=true;downAt=performance.now();held.value=0
 pad.value?.setPointerCapture(e.pointerId);update(e);sendAim(true);raf=requestAnimationFrame(tick)
}
function move(e:PointerEvent){if(e.pointerId!==pointer)return;update(e);sendAim()}
function cancel(send=true){
 if(active.value&&send)props.sender?.discrete('aim-cancel',{})
 pointer=-1;active.value=false;delta.value={x:0,y:0};held.value=0;cancelAnimationFrame(raf)
}
function up(e:PointerEvent){
 if(e.pointerId!==pointer)return
 update(e)
 const sec=(performance.now()-downAt)/1000
 if(ready.value&&sec>=MIN_CHARGE_SEC){const d=dir();props.sender?.discrete('swipe',{x:d.x,y:d.y,power:powerOf(sec)},e.timeStamp);cancel(false)}
 else cancel()
}
watch(ready,v=>{if(!v)cancel(false)})
onBeforeUnmount(()=>cancel(false))
void CHARGE_SEC
</script>
<template>
 <div class="snow-phone">
  <header style="border-color:#fb7185"><b style="color:#fb7185">{{ state.prompt || '雪球大亂鬥' }}</b><span>{{ state.score }}</span></header>
  <div class="snow-controls">
   <div class="move"><Joystick :config="{type:'joystick'}" :state="state" :sender="sender" :disabled="locked"/><small>移動</small></div>
   <div class="throw">
    <div ref="pad" data-testid="snow-sling" class="sling" :class="{unready:!ready}" @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="cancel()" @lostpointercapture="cancel()">
     <svg viewBox="0 0 200 200" class="aim" aria-hidden="true">
      <circle cx="100" cy="100" r="76" fill="none" stroke="#94a3b8" stroke-dasharray="5 8"/>
      <line v-if="active&&aiming" x1="100" y1="100" :x2="100-delta.x*(0.6+power)" :y2="100-delta.y*(0.6+power)" stroke="#fde047" stroke-width="6" stroke-dasharray="8 5"/>
      <circle :cx="100+delta.x*.65" :cy="100+delta.y*.65" r="25" fill="#fff" stroke="#bae6fd" stroke-width="5"/>
     </svg>
    </div>
    <div class="meter"><i :style="{width:power*100+'%'}"/></div>
    <small>{{ !ready ? (state.prompt || '暫停中') : active ? (power>=1?'蓄滿了！':'蓄力中…')+'距離 '+range(power).toFixed(0)+' 公尺・放開丟出' : '按住蓄力（越久越遠），往後拉瞄準' }}</small>
   </div>
  </div>
 </div>
</template>
<style scoped>
.snow-phone{height:100%;display:flex;flex-direction:column;min-height:0;padding:8px;gap:8px;background:linear-gradient(160deg,#14273e,#092038);color:white}
header{border:2px solid;border-radius:14px;padding:8px;text-align:center;display:flex;flex-direction:column;gap:3px;font-size:15px}
header span{font-size:13px}.snow-controls{display:flex;flex:1;min-height:0;align-items:center;justify-content:space-around;gap:8px}
.move,.throw{min-width:0;width:50%;height:100%;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:5px}.move :deep(.pad-surface){padding:0;max-width:100%}.move :deep([data-testid="joystick"]){width:min(40vw,33dvh);max-width:100%}
.sling{touch-action:none;width:min(42vw,36dvh);aspect-ratio:1;max-width:100%;border-radius:50%;background:radial-gradient(circle,#244965,#102c47);border:2px solid #6c9cb9;overflow:hidden}.aim{width:100%;height:100%;pointer-events:none}.unready{opacity:.45}.meter{height:7px;background:#243c53;width:85%;border-radius:10px;overflow:hidden}.meter i{display:block;height:100%;background:#67e8f9}small{text-align:center;font-size:12px;color:#dbeafe}
</style>
