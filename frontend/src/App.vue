<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { storeToRefs } from 'pinia'
import { useSocketStore } from '@/stores/socket'
import { useUIStore } from '@/stores/ui'
import { isTouchDevice } from '@/controllers/phone-preferences'
import PhoneControllerSetup from '@/components/PhoneControllerSetup.vue'

const socket = useSocketStore()
const ui = useUIStore()
const { blockingDialog } = storeToRefs(socket)
const { toasts } = storeToRefs(ui)

const route=useRoute()
const touchDevice = isTouchDevice()
const showPhoneSetup = computed(() => touchDevice && !blockingDialog.value &&
  (route.name === 'home' || route.name === 'join' || route.name === 'play'))
/** 單機頁不進房間，不需要伺服器連線；離開單機頁才連 */
const offline=(name:unknown)=>name==='practice'||name==='solo-party'
onMounted(() => { if(!offline(route.name))socket.connect() })
watch(()=>route.name,(name,previous)=>{if(offline(name))socket.disconnect();else if(offline(previous))socket.connect()})

const toastClass = (kind: string) =>
  ({
    success: 'border-emerald-300/50 bg-emerald-500/25',
    error: 'border-rose-300/50 bg-rose-500/30',
    warning: 'border-amber-300/50 bg-amber-500/25',
    info: 'border-sky-300/50 bg-sky-500/25',
  })[kind] ?? 'border-white/20 bg-white/10'
</script>

<template>
  <div class="party-bg h-full">
    <RouterView />
    <PhoneControllerSetup v-if="showPhoneSetup" />
    <div class="pointer-events-none fixed inset-x-0 top-3 z-[70] flex flex-col items-center gap-2 px-4">
      <TransitionGroup name="fade">
        <div
          v-for="t in toasts"
          :key="t.id"
          class="pointer-events-auto max-w-sm rounded-2xl border px-4 py-2.5 text-sm font-bold shadow-lg backdrop-blur"
          :class="toastClass(t.kind)"
          @click="ui.dismiss(t.id)"
        >
          {{ t.message }}
        </div>
      </TransitionGroup>
    </div>
    <div v-if="blockingDialog && !offline(route.name)" class="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-6 backdrop-blur">
      <div class="card w-full max-w-sm bg-[#2a1d5c] text-center">
        <div class="text-4xl">😵</div>
        <h2 class="mt-3 text-xl font-black">{{ blockingDialog.title }}</h2>
        <p class="mt-2 text-sm leading-relaxed text-white/80">{{ blockingDialog.message }}</p>
        <button class="btn-primary mt-5 w-full" @click="socket.acknowledgeDialog()">確認</button>
      </div>
    </div>
  </div>
</template>

<style>
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.25s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
