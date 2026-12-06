<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, ref } from 'vue'
import { useRoomStore, type Settings } from '@/stores/room'
import { useSocketStore } from '@/stores/socket'
import GamePicker from './GamePicker.vue'
import PlayerChip from './PlayerChip.vue'
import QRCodeDisplay from './QRCodeDisplay.vue'

const LocalPractice=defineAsyncComponent(()=>import('./LocalPractice.vue'))
const CharacterScene=defineAsyncComponent(()=>import('./CharacterScene.vue'))
const practiceOpen=ref(false)
const qrLarge=ref(false)
const menuOpen=ref(true)
const room = useRoomStore()
const socket = useSocketStore()
const connected = computed(() => room.players.filter((p) => p.connected))
const allReady = computed(() => connected.value.length >= 1 && connected.value.every((p) => p.ready))
const settings = computed(() => room.settings!)

const copied = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | null = null

async function copyJoinUrl() {
  const url = room.snapshot?.joinUrl
  if (!url) return
  let ok = false
  try {
    await navigator.clipboard.writeText(url)
    ok = true
  } catch {
    try {
      const ta = document.createElement('textarea')
      ta.value = url
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      ok = document.execCommand('copy')
      document.body.removeChild(ta)
    } catch {
      ok = false
    }
  }
  if (!ok) return
  copied.value = true
  if (copiedTimer) clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => {
    copied.value = false
    copiedTimer = null
  }, 2000)
}

onBeforeUnmount(() => {
  if (copiedTimer) clearTimeout(copiedTimer)
})

const update = (patch: Partial<Settings>) => socket.sendOrWarn('UPDATE_SETTINGS', patch as Record<string, unknown>)
const start = (force = false) => socket.sendOrWarn('START_MATCH', { force, soloMobile: connected.value.length === 1 })
const kick = (id: string, name: string) => confirm(`要把「${name}」請出房間嗎？`) && socket.sendOrWarn('KICK_PLAYER', { playerId: id })
const canStart = computed(
  () => connected.value.length >= 1 && (settings.value.selectionMode === 'random' || (settings.value.playlist?.length ?? 0) > 0),
)
</script>

<template>
  <!-- The portal plaza fills the screen so players greeting each other read clearly from the sofa;
       joining info, game menu and start sit in a compact panel at the top right. -->
  <main class="relative h-[100dvh] overflow-hidden bg-[#201b3c]" data-testid="host-lobby">
    <div v-if="!practiceOpen" class="absolute inset-0"><CharacterScene class="h-full w-full" /></div>

    <aside class="lobby-panel absolute right-3 top-3 z-10 flex max-h-[calc(100dvh-1.5rem)] w-[min(21rem,30vw)] flex-col gap-2.5 overflow-y-auto rounded-2xl border border-white/15 bg-[#1b1440]/85 p-3 shadow-2xl backdrop-blur-md" aria-label="房間與遊戲控制">
      <button type="button" class="mx-auto block w-full max-w-[15rem]" data-testid="qr-toggle" aria-label="放大 QR 碼" title="點一下放大" @click="qrLarge=true">
        <QRCodeDisplay :value="room.snapshot?.joinUrl ?? ''" :size="360" class="!block w-full !rounded-2xl !p-2 !shadow-none" />
      </button>
      <div class="flex items-center gap-2">
        <div class="min-w-0 flex-1">
          <div class="text-[11px] font-bold text-white/60">🎉 掃碼加入・房號</div>
          <div data-testid="room-id" class="text-4xl font-black leading-none tracking-[0.18em] text-party-300">{{ room.roomId }}</div>
        </div>
        <button
          data-testid="copy-join-url"
          class="shrink-0 rounded-lg border border-white/20 px-2 py-1.5 text-xs font-bold transition"
          :class="copied ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200' : 'bg-white/5 hover:bg-white/15'"
          @click="copyJoinUrl"
        >{{ copied ? '✅ 已複製' : '📋 複製連結' }}</button>
      </div>

      <div class="flex items-baseline justify-between gap-2 text-sm">
        <h2 class="font-black">玩家 {{ room.players.length }} / 8</h2>
        <span class="truncate text-[11px] text-white/55">{{ connected.length === 0 ? '無玩家時可由主持人試玩' : connected.length === 1 ? '手機操作，另一位對手不操作' : '主持人不算玩家，請用手機操作' }}</span>
      </div>
      <button data-testid="start-match" class="btn-primary py-2.5 text-lg" :disabled="!canStart || !allReady" @click="start(false)">
        {{ connected.length === 0 ? '等待玩家加入' : !allReady ? '等大家按「準備」…' : connected.length === 1 ? '單人遊玩（手機操作）' : '開始派對！' }}
      </button>
      <button v-if="canStart && !allReady" data-testid="force-start" class="btn-ghost py-1.5 text-xs" @click="start(true)">不等了，直接開始</button>
      <button v-if="connected.length === 0" data-testid="host-open-practice" class="btn-blue py-2 text-sm" @click="practiceOpen=true">單人試玩（主持人操作）</button>

      <div class="rounded-xl bg-black/20 p-2">
        <button type="button" class="flex w-full items-center justify-between text-sm font-black" data-testid="lobby-menu-toggle" :aria-expanded="menuOpen" @click="menuOpen=!menuOpen">
          <span>🎮 遊戲選單</span><span class="text-white/50">{{ menuOpen ? '收起 ▲' : '展開 ▼' }}</span>
        </button>
        <div v-show="menuOpen" class="mt-2 flex flex-col gap-2">
          <div class="flex flex-wrap gap-x-3 gap-y-1 text-xs">
            <label class="flex items-center gap-1.5"><input type="checkbox" :checked="settings.practice" @change="update({ practice: !settings.practice })" />預設先試玩</label>
            <label class="flex items-center gap-1.5"><input type="checkbox" :checked="settings.intro" @change="update({ intro: !settings.intro })" />玩法說明動畫</label>
            <label class="flex items-center gap-1.5"><input type="checkbox" :checked="settings.requireNickname" @change="update({ requireNickname: !settings.requireNickname })" />要求取名</label>
          </div>
          <GamePicker class="compact-picker" :settings="settings" :player-count="connected.length" @update="update" />
        </div>
      </div>
      <button class="btn-ghost py-1.5 text-xs" @click="socket.leaveRoom()">關閉房間</button>
    </aside>

    <div class="absolute bottom-3 left-3 z-10 flex max-w-[calc(100%-min(21rem,30vw)-2.25rem)] gap-2 overflow-x-auto pb-1" data-testid="lobby-players" aria-label="玩家資訊">
      <div v-for="p in room.players" :key="p.id" class="flex shrink-0 items-center gap-2 rounded-2xl border border-white/10 bg-[#1b1440]/80 py-1.5 pl-1.5 pr-2 backdrop-blur">
        <PlayerChip :player="p" show-ready />
        <button class="shrink-0 rounded-full bg-white/10 px-2 py-1 text-xs text-rose-200" @click="kick(p.id, p.name)">踢除</button>
      </div>
      <div v-if="!room.players.length" class="rounded-2xl bg-[#1b1440]/80 px-4 py-2 text-sm text-white/70 backdrop-blur">等玩家掃碼加入…</div>
    </div>

    <Teleport to="body">
      <div v-if="qrLarge" class="fixed inset-0 z-[70] grid place-items-center bg-black/80 p-6" data-testid="qr-large" @click="qrLarge=false">
        <div class="flex flex-col items-center gap-3 rounded-3xl bg-[#1b1440] p-6 text-center">
          <QRCodeDisplay :value="room.snapshot?.joinUrl ?? ''" :size="480" class="!block w-[min(60vh,26rem)]" />
          <div class="text-5xl font-black tracking-[0.25em] text-party-300">{{ room.roomId }}</div>
          <p class="break-all text-sm text-white/60">{{ room.snapshot?.joinUrl }}</p>
          <p class="text-xs text-white/50">點任意處關閉</p>
        </div>
      </div>
      <div v-if="practiceOpen" class="fixed inset-0 z-[65] bg-[#17102f]"><LocalPractice embedded :initial-game="settings.playlist?.[0]" :host-name="room.snapshot?.hostName || '你'" @close="practiceOpen=false" /></div>
    </Teleport>
  </main>
</template>

<style scoped>
.lobby-panel { scrollbar-width: thin; }
.compact-picker :deep(button) { min-height: 0; }
</style>
