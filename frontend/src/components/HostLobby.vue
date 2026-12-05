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
  <main class="grid h-[100dvh] grid-cols-[minmax(0,22rem)_minmax(0,1fr)_minmax(0,26rem)] gap-5 overflow-hidden p-5">
    <section class="card flex flex-col items-center gap-4 text-center">
      <h1 class="text-2xl font-black">🎉 掃碼加入</h1>
      <QRCodeDisplay :value="room.snapshot?.joinUrl ?? ''" :size="300" class="w-full max-w-[16rem]" />
      <div>
        <div class="text-sm text-white/60">房號</div>
        <div data-testid="room-id" class="text-5xl font-black tracking-[0.25em] text-party-300">{{ room.roomId }}</div>
      </div>
      <p class="break-all text-xs text-white/50">{{ room.snapshot?.joinUrl }}</p>
      <button
        data-testid="copy-join-url"
        class="btn-ghost w-full py-2 text-sm transition"
        :class="copied ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200' : ''"
        @click="copyJoinUrl"
      >
        {{ copied ? '✅ 已複製加入連結' : '📋 複製加入連結' }}
      </button>
      <button class="btn-ghost mt-auto w-full text-sm" @click="socket.leaveRoom()">關閉房間</button>
    </section>

    <section class="card flex min-h-0 flex-col">
      <div class="flex items-baseline justify-between">
        <h2 class="text-2xl font-black">玩家 {{ room.players.length }} / 8</h2>
        <span class="text-sm text-white/60">{{ connected.length === 0 ? '無玩家時可由主持人試玩' : connected.length === 1 ? '手機操作，另一位對手不操作' : '主持人不算玩家，請用手機操作' }}</span>
      </div>
      <CharacterScene v-if="!practiceOpen" class="mt-3 min-h-[180px] flex-1 rounded-2xl" />
      <div class="mt-3 grid max-h-40 shrink-0 auto-rows-min grid-cols-2 gap-2 overflow-y-auto" data-testid="lobby-players" aria-label="玩家資訊">
        <div v-for="p in room.players" :key="p.id" class="flex items-center justify-between gap-2 rounded-2xl bg-black/20 p-3">
          <PlayerChip :player="p" show-ready />
          <button class="shrink-0 rounded-full bg-white/10 px-2 py-1 text-xs text-rose-200" @click="kick(p.id, p.name)">踢除</button>
        </div>
        <div v-if="!room.players.length" class="col-span-2 py-2 text-center text-white/50">等玩家掃碼加入…</div>
      </div>
      <div class="mt-4 flex flex-col gap-2">
        <button v-if="connected.length === 0" data-testid="host-open-practice" class="btn-blue py-3" @click="practiceOpen=true">單人試玩（主持人操作）</button>
        <button data-testid="start-match" class="btn-primary py-4 text-2xl" :disabled="!canStart || !allReady" @click="start(false)">
          {{ connected.length === 0 ? '等待玩家加入' : !allReady ? '等大家按「準備」…' : connected.length === 1 ? '單人遊玩（手機操作）' : '開始派對！' }}
        </button>
        <button v-if="canStart && !allReady" data-testid="force-start" class="btn-ghost py-2 text-sm" @click="start(true)">不等了，直接開始</button>
      </div>
    </section>

    <section class="card flex min-h-0 flex-col gap-3">
      <h2 class="text-2xl font-black">🎮 遊戲選單</h2>
      <div class="flex flex-wrap gap-3 text-sm">
        <label class="flex items-center gap-2"><input type="checkbox" :checked="settings.practice" @change="update({ practice: !settings.practice })" />預設先試玩</label>
        <label class="flex items-center gap-2"><input type="checkbox" :checked="settings.intro" @change="update({ intro: !settings.intro })" />玩法說明動畫</label>
        <label class="flex items-center gap-2"><input type="checkbox" :checked="settings.requireNickname" @change="update({ requireNickname: !settings.requireNickname })" />要求取名</label>
      </div>
      <GamePicker class="min-h-0 flex-1" :settings="settings" :player-count="connected.length" @update="update" />
    </section>
    <Teleport to="body"><div v-if="practiceOpen" class="fixed inset-0 z-[65] bg-[#17102f]"><LocalPractice embedded :initial-game="settings.playlist?.[0]" :host-name="room.snapshot?.hostName || '你'" @close="practiceOpen=false" /></div></Teleport>
  </main>
</template>
