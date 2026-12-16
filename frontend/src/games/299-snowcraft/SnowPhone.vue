<script setup lang="ts">
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import type { InputSender } from '@/sdk/input'
import Joystick from '@/controllers/Joystick.vue'
import { range, reload } from './logic'
const props=defineProps<{config:ControllerConfig;state:ControllerState;sender:InputSender|null;disabled?:boolean}>()
const pad=ref<HTMLElement|null>(null), delta=ref({x:0,y:0}), active=ref(false)
let pointer=-1, origin={x:0,y:0}
const locked=computed(()=>!!props.disabled||!!props.state.locked)
const ready=computed(()=>!locked.value&&Number(props.state.snowCooldown??0)<=0)
const power=computed(()=>Math.min(1,Math.hypot(delta.value.x,delta.value.y)/80))
const team=computed(()=>props.state.snowTeam==='blue'?'#38bdf8':'#fb7185')
function update(e:PointerEvent){const x=e.clientX-origin.x,y=e.clientY-origin.y,n=Math.max(1,Math.hypot(x,y)/80);delta.value={x:x/n,y:y/n}}
function down(e:PointerEvent){
 if(!ready.value||pointer!==-1)return
 e.preventDefault();pointer=e.pointerId;origin={x:e.clientX,y:e.clientY};active.value=true
 pad.value?.setPointerCapture(e.pointerId);update(e)
}
function move(e:PointerEvent){if(e.pointerId===pointer)update(e)}
function cancel(){pointer=-1;active.value=false;delta.value={x:0,y:0}}
function up(e:PointerEvent){
 if(e.pointerId!==pointer)return
 update(e)
 if(ready.value&&power.value>=.08){props.sender?.flush(true);props.sender?.discrete('swipe',{x:-delta.value.x/80,y:-delta.value.y/80,power:power.value},e.timeStamp)}
 cancel()
}
watch(ready,v=>{if(!v)cancel()})
onBeforeUnmount(cancel)
</script>
<template>
 <div class="snow-phone">
  <header :style="{borderColor:team}"><b :style="{color:team}">{{ state.prompt || '雪球大亂鬥' }}</b><span>{{ state.score }}</span></header>
  <div class="snow-controls">
   <div class="move"><Joystick :config="{type:'joystick'}" :state="state" :sender="sender" :disabled="locked"/><small>移動</small></div>
   <div class="throw">
    <div ref="pad" data-testid="snow-sling" class="sling" :class="{unready:!ready}" @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="cancel" @lostpointercapture="cancel">
     <svg viewBox="0 0 200 200" class="aim" aria-hidden="true">
      <circle cx="100" cy="100" r="76" fill="none" stroke="#94a3b8" stroke-dasharray="5 8"/>
      <line v-if="active" x1="100" y1="100" :x2="100-delta.x" :y2="100-delta.y" stroke="#67e8f9" stroke-width="5" stroke-dasharray="8 5"/>
      <circle :cx="100+delta.x*.65" :cy="100+delta.y*.65" r="25" fill="#fff" stroke="#bae6fd" stroke-width="5"/>
     </svg>
    </div>
    <div class="meter"><i :style="{width:power*100+'%'}"/></div>
    <small>{{ !ready ? (locked?'暈眩／出局':'冷卻 '+Number(state.snowCooldown??0).toFixed(1)+' 秒') : active ? '距離 '+range(power).toFixed(1)+'・冷卻 '+reload(power).toFixed(1)+' 秒' : '反向拉雪球，放開發射' }}</small>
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
