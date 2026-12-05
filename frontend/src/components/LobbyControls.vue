<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoomStore } from '@/stores/room'
import { useSocketStore } from '@/stores/socket'
import { serverClock } from '@/sdk/clock'
const CharacterScene=defineAsyncComponent(()=>import('./CharacterScene.vue'))
const room=useRoomStore(),socket=useSocketStore()
const now=ref(serverClock.now()),knob=ref({x:0,z:0})
const pose=computed(()=>room.lobby.poses[room.playerId])
const entering=computed(()=>!!pose.value&&pose.value.entryEnd>now.value)
const enabled=computed(()=>room.status==='lobby'&&socket.isConnected&&!!pose.value&&!entering.value&&pose.value.hitUntil<=now.value)
let timer:ReturnType<typeof setInterval>|undefined,pointer=-1
function send(action:string,data:Record<string,unknown>={}){if(room.status==='lobby'&&socket.isConnected)socket.send('LOBBY_INPUT',{action,...data})}
function move(e:PointerEvent){
  const r=(e.currentTarget as HTMLElement).getBoundingClientRect()
  let x=(e.clientX-r.left-r.width/2)/(r.width/2),z=(e.clientY-r.top-r.height/2)/(r.height/2)
  const n=Math.max(1,Math.hypot(x,z));x/=n;z/=n;knob.value={x,z}
}
function down(e:PointerEvent){if(!enabled.value||pointer!==-1)return;e.preventDefault();pointer=e.pointerId;(e.currentTarget as HTMLElement).setPointerCapture(pointer);move(e);send('move',knob.value)}
function drag(e:PointerEvent){if(e.pointerId===pointer)move(e)}
function stop(){pointer=-1;knob.value={x:0,z:0};send('move',knob.value)}
function up(e:PointerEvent){if(e.pointerId===pointer)stop()}
function visibility(){if(document.hidden)stop()}
function skip(){send('skip')}
function step(x:number,z:number){if(enabled.value)send('move',{x,z})}
watch(enabled,v=>{if(!v)stop()})
onMounted(()=>{
  timer=setInterval(()=>{now.value=serverClock.now();if(enabled.value&&pointer!==-1)send('move',knob.value)},60)
  window.addEventListener('blur',stop);document.addEventListener('visibilitychange',visibility)
})
onBeforeUnmount(()=>{if(timer)clearInterval(timer);stop();window.removeEventListener('blur',stop);document.removeEventListener('visibilitychange',visibility)})
</script>
<template>
  <section class="card flex flex-col gap-2 p-3" data-testid="lobby-controls">
    <div class="relative">
      <CharacterScene class="h-44 w-full rounded-xl" />
      <div v-if="entering" class="absolute inset-x-2 bottom-2 flex items-center justify-between rounded-lg bg-black/75 p-2 text-sm" data-testid="lobby-entering">
        <span>傳送門入場中…</span><button type="button" class="btn-ghost px-2 py-1 text-xs" data-testid="lobby-skip" @click="skip">跳過</button>
      </div>
    </div>
    <div class="flex items-center justify-around gap-3">
      <div class="relative h-28 w-28 touch-none rounded-full border-4 border-white/40 bg-white/10" role="group" aria-label="大廳方向搖桿"
        data-testid="lobby-joystick" :aria-disabled="!enabled" @pointerdown="down" @pointermove="drag" @pointerup="up" @pointercancel="up" @lostpointercapture="up">
        <div class="pointer-events-none absolute left-1/2 top-1/2 h-10 w-10 rounded-full bg-party-400" :style="{transform:'translate(calc(-50% + '+knob.x*36+'px),calc(-50% + '+knob.z*36+'px))'}"/>
      </div>
      <div class="flex flex-col gap-2">
        <button type="button" class="btn-primary px-4 py-3" data-testid="lobby-slap" :disabled="!enabled" @click="send('slap')">👊 拍擊</button>
        <button type="button" class="btn-ghost px-4 py-2" data-testid="lobby-wave" :disabled="!enabled" @click="send('wave')">👋 揮手</button>
      </div>
    </div>
    <div class="flex justify-center gap-1" aria-label="方向鍵備援">
      <button type="button" class="btn-ghost px-3 py-1" :disabled="!enabled" aria-label="向左" @click="step(-1,0)">←</button>
      <button type="button" class="btn-ghost px-3 py-1" :disabled="!enabled" aria-label="向上" @click="step(0,-1)">↑</button>
      <button type="button" class="btn-ghost px-3 py-1" :disabled="!enabled" aria-label="向下" @click="step(0,1)">↓</button>
      <button type="button" class="btn-ghost px-3 py-1" :disabled="!enabled" aria-label="向右" @click="step(1,0)">→</button>
    </div>
    <p class="text-center text-xs text-white/65">走近朋友打招呼，拍擊只會輕推，不扣血、不計分。</p>
  </section>
</template>
