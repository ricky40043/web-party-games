<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoomStore } from '@/stores/room'
import { entryTiming, joinedNotice } from '@/utils/lateJoin'
import QRCodeDisplay from './QRCodeDisplay.vue'

/** 比賽中與總頒獎時電視上的加入入口：平常只有小小的房號，點開才出現 QR Code。 */
const NOTICE_MS = 5000
const room = useRoomStore()
const open = ref(false)
const large = ref(false)
const closeButton = ref<HTMLButtonElement>()
watch(open, visible => {
  if (visible && large.value) closeButton.value?.focus()
}, { flush: 'post' })
const limit = computed(() => room.snapshot?.maxPlayers ?? 8)
const full = computed(() => room.players.length >= limit.value)
function invite() {
  large.value = true
  open.value = true
}
watch(full, (f) => { if (f) open.value = false })

const notices = ref<{ id: string; text: string }[]>([])
const timers = new Set<ReturnType<typeof setTimeout>>()
// 主畫面重整後掛載時已在房間裡的人不算新加入
const seen = new Set(room.players.map((p) => p.id))
watch(() => room.players.map((p) => p.id).join(), () => {
  for (const p of room.players) {
    if (seen.has(p.id)) continue
    seen.add(p.id)
    notices.value.push({ id: p.id, text: joinedNotice(p.name, entryTiming(room.status, room.round)) })
    const timer = setTimeout(() => {
      timers.delete(timer)
      notices.value = notices.value.filter((n) => n.id !== p.id)
    }, NOTICE_MS)
    timers.add(timer)
  }
})
onBeforeUnmount(() => timers.forEach(clearTimeout))
</script>

<template>
  <slot :code="room.roomId" :count="room.players.length" :limit="limit" :full="full" :invite="invite" />
  <!-- 遊戲的計分牌與主持按鈕離舞台右緣都留約 2%，所以做成貼邊的直式窄標籤：尺寸跟著舞台縮放，不蓋到 HUD -->
  <div class="join-badge pointer-events-none absolute right-0 top-[17%]" data-testid="join-badge" :class="open && large ? 'z-50' : 'z-30'">
    <button
      type="button"
      data-testid="join-badge-toggle"
      class="join-tab pointer-events-auto flex flex-col items-center rounded-l-lg border border-r-0 border-white/25 bg-slate-950/70 font-black leading-[1.15] text-white shadow-lg transition hover:bg-slate-900"
      :disabled="full"
      :aria-expanded="open"
      :aria-label="full ? '房間已滿' : `加入房號 ${room.roomId}，點開顯示 QR Code`"
      @click="large = false; open = !open"
    >
      <span v-if="!full" class="flex flex-col text-[0.75em] text-white/75"><span>加</span><span>入</span></span>
      <span class="flex flex-col tabular-nums" :class="full ? 'text-[0.8em]' : 'text-party-300'" data-testid="join-badge-code">
        <span v-for="(c, i) in full ? '已滿' : room.roomId" :key="i">{{ c }}</span>
      </span>
    </button>

    <div class="absolute right-full top-0 mr-2 flex w-max flex-col items-end gap-1.5">
      <div role="status" aria-live="polite" class="flex flex-col items-end gap-1">
        <p
          v-for="n in notices"
          :key="n.id"
          data-testid="join-notice"
          class="join-notice animate-pop-in rounded-xl border border-emerald-300/50 bg-emerald-950/85 px-3 py-1.5 font-bold text-white shadow-lg"
        >
          👋 {{ n.text }}
        </p>
      </div>
      <div
        v-if="open && !full"
        :class="large ? 'fixed inset-0 grid place-items-center bg-black/60 pointer-events-auto' : ''"
        @click.self="open = false"
        @keydown.esc.stop="open = false"
      >
        <div
          data-testid="join-badge-panel"
          :class="large ? 'join-large' : 'join-panel'"
          class="pointer-events-auto rounded-2xl border border-white/20 bg-slate-950/90 p-3 text-center text-white shadow-2xl"
        >
          <QRCodeDisplay :value="room.snapshot?.joinUrl ?? ''" :size="large ? 768 : 480" class="!block w-full !rounded-xl !p-1.5 !shadow-none" />
          <p class="mt-2 text-sm font-bold">掃碼加入，或輸入房號</p>
          <p class="text-3xl font-black tracking-widest text-party-300">{{ room.roomId }}</p>
          <button type="button" data-testid="join-badge-close" ref="closeButton" class="mt-2 w-full rounded-xl bg-white/15 py-1.5 text-sm font-bold hover:bg-white/25" @click="open = false">收起</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.join-badge {
  --stage: min(100vw, 100dvh * 16 / 9);
}
.join-tab {
  width: calc(var(--stage) * 0.0175);
  padding: 0.3em 0;
  font-size: calc(var(--stage) * 0.0125);
}
.join-large {
  width: min(36rem, 94vw, calc(100dvh - 9rem));
  max-height: 96dvh;
  overflow: auto;
}
.join-panel {
  width: max(12rem, calc(var(--stage) * 0.17));
}
.join-notice {
  font-size: max(14px, calc(var(--stage) * 0.0105));
}
</style>
