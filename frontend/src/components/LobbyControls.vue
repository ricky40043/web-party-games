<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoomStore } from '@/stores/room'
import { useSocketStore } from '@/stores/socket'
import { serverClock } from '@/sdk/clock'

const room=useRoomStore(),socket=useSocketStore()
const now=ref(serverClock.now())
const active=ref('')
const pose=computed(()=>room.lobby.poses[room.playerId])
const entering=computed(()=>!!pose.value&&pose.value.entryEnd>now.value)
const enabled=computed(()=>room.status==='lobby'&&socket.isConnected&&!!pose.value&&!entering.value&&pose.value.hitUntil<=now.value)
const directions=[
  { id:'up', label:'向上', arrow:'↑', x:0, z:-1 },
  { id:'left', label:'向左', arrow:'←', x:-1, z:0 },
  { id:'right', label:'向右', arrow:'→', x:1, z:0 },
  { id:'down', label:'向下', arrow:'↓', x:0, z:1 },
] as const
type Direction=(typeof directions)[number]
let timer:ReturnType<typeof setInterval>|undefined
let held:{pointer:number;direction:Direction}|undefined
function send(action:'move'|'skip'|'wave'|'highfive',data:Record<string,number>={}){if(room.status==='lobby'&&socket.isConnected)socket.send('LOBBY_INPUT',{action,...data})}
function step(direction:Direction){if(enabled.value)send('move',{x:direction.x,z:direction.z})}
function down(event:PointerEvent,direction:Direction){
  if(!enabled.value||held||event.button!==0)return
  const target=event.currentTarget as HTMLButtonElement
  target.setPointerCapture(event.pointerId)
  held={pointer:event.pointerId,direction}
  active.value=direction.id
  step(direction)
}
function stop(){
  if(!held)return
  held=undefined;active.value=''
  send('move',{x:0,z:0})
}
function up(event:PointerEvent){if(event.pointerId===held?.pointer)stop()}
function visibility(){if(document.hidden)stop()}
watch(enabled,value=>{if(!value)stop()})
onMounted(()=>{
  timer=setInterval(()=>{now.value=serverClock.now();if(held)step(held.direction)},60)
  window.addEventListener('blur',stop);document.addEventListener('visibilitychange',visibility)
})
onBeforeUnmount(()=>{
  if(timer)clearInterval(timer)
  stop();window.removeEventListener('blur',stop);document.removeEventListener('visibilitychange',visibility)
})
</script>

<template>
  <section class="card flex flex-col gap-3 p-3" data-testid="lobby-controls">
    <div v-if="entering" class="flex items-center justify-between gap-2 rounded-lg bg-black/35 px-3 py-1 text-sm" data-testid="lobby-entering">
      <span role="status">傳送門入場中…</span>
      <button type="button" class="btn-ghost min-h-11 px-3 py-1 text-sm" data-testid="lobby-skip" @click="send('skip')">跳過</button>
    </div>
    <div class="flex items-center justify-evenly gap-3">
      <div class="direction-pad" role="group" aria-label="移動方向" data-testid="lobby-direction-pad">
        <button v-for="direction in directions" :key="direction.id" type="button"
          class="direction-button" :class="{ 'direction-active': active===direction.id }"
          :style="{ gridArea: direction.id }" :aria-label="direction.label"
          :data-testid="'lobby-direction-'+direction.id" :disabled="!enabled"
          @pointerdown="down($event,direction)" @pointerup="up" @pointercancel="up" @lostpointercapture="up"
          @click="($event as MouseEvent).detail===0&&step(direction)">{{direction.arrow}}</button>
        <span class="direction-center" aria-hidden="true"/>
      </div>
      <div class="flex min-w-0 flex-col gap-2">
        <button type="button" class="btn-primary min-h-11 whitespace-nowrap px-4 py-2" data-testid="lobby-highfive" :disabled="!enabled" @click="send('highfive')">🙌 擊掌</button>
        <button type="button" class="btn-ghost min-h-11 whitespace-nowrap px-4 py-2" data-testid="lobby-wave" :disabled="!enabled" @click="send('wave')">👋 揮手</button>
      </div>
    </div>
    <p class="text-center text-xs text-white/75">按住方向移動，靠近朋友就能擊掌。</p>
  </section>
</template>

<style scoped>
.direction-pad {
  --key-size: clamp(44px, 13.5vw, 56px);
  display: grid;
  grid-template-areas: ". up ." "left center right" ". down .";
  grid-template-columns: repeat(3, var(--key-size));
  grid-template-rows: repeat(3, var(--key-size));
  flex: none;
  border-radius: 50%;
  background: rgba(12, 9, 31, .65);
  border: 1px solid rgba(255, 255, 255, .27);
  touch-action: none;
  user-select: none;
}
.direction-button {
  border-radius: 50%;
  color: white;
  font-size: 1.45rem;
  font-weight: 800;
  line-height: 1;
  background: rgba(255, 255, 255, .13);
  touch-action: none;
}
.direction-button:focus-visible { outline: 2px solid #fbd25c; outline-offset: -2px; }
.direction-button:disabled { opacity: .45; }
.direction-active { color: #2a1a00; background: #fbd25c; }
.direction-center {
  grid-area: center;
  place-self: center;
  width: calc(var(--key-size) * .40);
  aspect-ratio: 1;
  border-radius: 50%;
  background: rgba(255, 255, 255, .25);
}
</style>
