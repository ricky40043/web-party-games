<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, ref } from 'vue'
import { useRoomStore } from '@/stores/room'
import { useSettingsDraft } from '@/stores/settings-draft'
import { useSocketStore } from '@/stores/socket'
import { LOBBY_VENUES, normalizeLobbyVenue, type LobbyVenueId } from '@/sdk/three/lobby-venues'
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
// Host practice is only for an empty room: once anyone has joined (even if their phone dropped), that player plays.
const roomEmpty = computed(() => room.players.length === 0)
const allReady = computed(() => connected.value.length >= 1 && connected.value.every((p) => p.ready))
const { settings, update } = useSettingsDraft(() => room.settings!, patch => socket.sendOrWarn('UPDATE_SETTINGS', patch))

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

const localVenue = ref<LobbyVenueId | null>(null)
const currentVenue = computed<LobbyVenueId>(() => localVenue.value ?? normalizeLobbyVenue(settings.value?.lobbyVenue))
function selectVenue(id: LobbyVenueId) {
  localVenue.value = id
  update({ lobbyVenue: id })
}
const start = (force = false) => socket.sendOrWarn('START_MATCH', { force, soloMobile: connected.value.length === 1 })
const closeRoom = () => confirm('要關閉房間嗎？所有玩家都會離開。') && socket.leaveRoom()
const kick = (id: string, name: string) => confirm(`要把「${name}」請出房間嗎？`) && socket.sendOrWarn('KICK_PLAYER', { playerId: id })
const canStart = computed(
  () => connected.value.length >= 1 && (settings.value.selectionMode === 'random' || (settings.value.playlist?.length ?? 0) > 0),
)
</script>

<template>
  <!-- The portal plaza fills the screen so players greeting each other read clearly from the sofa;
       joining info, game menu and start sit in a compact panel at the top right. -->
  <main class="relative h-[100dvh] overflow-hidden bg-[#201b3c]" data-testid="host-lobby">
    <div v-if="!practiceOpen" class="absolute inset-0"><CharacterScene class="h-full w-full" :venue="currentVenue" /></div>

    <div v-if="!practiceOpen" class="absolute left-3 top-3 z-10 flex flex-wrap items-center gap-1.5 rounded-2xl border border-white/15 bg-[#1b1440]/80 px-2.5 py-2 shadow-xl backdrop-blur-md" role="group" aria-label="大廳場地切換" data-testid="lobby-venue-switcher">
      <span class="px-1 text-xs font-black text-white/70">場地</span>
      <button
        v-for="v in LOBBY_VENUES"
        :key="v.id"
        type="button"
        :data-testid="'lobby-venue-' + v.id"
        :aria-pressed="currentVenue === v.id"
        class="rounded-xl px-2.5 py-1.5 text-xs font-bold transition"
        :class="currentVenue === v.id ? 'bg-party-400 text-[#2a1a00] shadow' : 'bg-white/10 text-white/85 hover:bg-white/20'"
        @click="selectVenue(v.id)"
      >{{ v.emoji }} {{ v.name }}</button>
    </div>

    <aside class="lobby-panel absolute right-3 top-3 z-10 flex max-h-[calc(100dvh-1.5rem)] w-[min(21rem,30vw)] flex-col gap-2.5 overflow-y-auto rounded-2xl border-2 border-white/15 bg-[#1b1440]/88 p-3 shadow-2xl backdrop-blur-md" aria-label="房間與遊戲控制">
      <!-- Join: QR spans the full panel width so it scans from across the room -->
      <button type="button" class="block w-full" data-testid="qr-toggle" aria-label="放大 QR 碼" title="點一下放大" @click="qrLarge=true">
        <QRCodeDisplay :value="room.snapshot?.joinUrl ?? ''" :size="480" class="!block w-full !rounded-xl !p-1.5 !shadow-none" />
      </button>
      <div class="flex items-center gap-2">
        <span class="shrink-0 text-lg font-black text-white/70">房號</span>
        <span data-testid="room-id" class="text-[3.25rem] font-black leading-none tracking-[0.12em] text-party-300">{{ room.roomId }}</span>
        <button
          data-testid="copy-join-url"
          class="ml-auto grid h-10 w-10 shrink-0 place-items-center rounded-lg text-white/85 transition"
          :class="copied ? 'bg-emerald-500/25' : 'bg-white/10 hover:bg-white/20'"
          :title="copied ? '已複製加入連結' : '複製加入連結'"
          :aria-label="copied ? '已複製加入連結' : '複製加入連結'"
          @click="copyJoinUrl"
        >
          <svg v-if="copied" viewBox="0 0 24 24" class="h-6 w-6 text-emerald-300" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
          <svg v-else viewBox="0 0 24 24" class="h-6 w-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="8.5" y="3" width="12" height="15" rx="3" />
            <path d="M5.5 7.5A2.5 2.5 0 0 0 3.5 10v8.5A3 3 0 0 0 6.5 21.5h8a2.5 2.5 0 0 0 2-1" />
          </svg>
        </button>
      </div>

      <div class="flex items-baseline justify-between gap-2 text-sm">
        <h2 class="font-black">玩家 {{ room.players.length }} / 8</h2>
        <span class="truncate text-[11px] text-white/55">{{ roomEmpty ? '無玩家時可由主持人試玩' : connected.length === 0 ? '玩家手機離線中，請重新開啟' : connected.length === 1 ? '手機操作，另一位對手不操作' : '主持人不算玩家，請用手機操作' }}</span>
      </div>

      <!-- Start row: secondary action left, start right -->
      <div class="grid grid-cols-2 gap-2">
        <button v-if="roomEmpty" data-testid="host-open-practice" class="btn-blue px-2 py-2.5 text-sm" @click="practiceOpen=true">🧪 單人試玩</button>
        <button v-else-if="canStart && !allReady" data-testid="force-start" class="btn-ghost px-2 py-2.5 text-sm" @click="start(true)">不等了，開始</button>
        <button data-testid="start-match" class="btn-primary px-2 py-2.5 text-base" :class="roomEmpty || (canStart && !allReady) ? '' : 'col-span-2'" :disabled="!canStart || !allReady" @click="start(false)">
          {{ roomEmpty ? '等待玩家…' : connected.length === 0 ? '等玩家連線…' : !allReady ? '等大家準備…' : connected.length === 1 ? '▶ 單人遊玩' : '▶ 開始派對！' }}
        </button>
      </div>

      <div class="rounded-xl bg-black/25 p-2.5">
        <button type="button" class="flex w-full items-center justify-between text-sm font-black" data-testid="lobby-menu-toggle" :aria-expanded="menuOpen" @click="menuOpen=!menuOpen">
          <span>🎮 遊戲選單</span><span class="text-xs text-white/50">{{ menuOpen ? '收起 ▲' : '展開 ▼' }}</span>
        </button>
        <div v-show="menuOpen" class="mt-2 flex flex-col gap-2">
          <div class="grid grid-cols-3 gap-1 text-[11px]">
            <label class="flex items-center gap-1"><input type="checkbox" :checked="settings.practice" @change="update({ practice: !settings.practice })" />先試玩</label>
            <label class="flex items-center gap-1"><input type="checkbox" :checked="settings.intro" @change="update({ intro: !settings.intro })" />說明動畫</label>
            <label class="flex items-center gap-1"><input type="checkbox" :checked="settings.requireNickname" @change="update({ requireNickname: !settings.requireNickname })" />要求取名</label>
          </div>
          <GamePicker class="compact-picker" :settings="settings" :player-count="connected.length" @update="update" />
        </div>
      </div>
    </aside>

    <!-- Leave: a door in the bottom-left corner, outside the panel -->
    <button type="button" class="door-btn absolute bottom-3 left-3 z-10" data-testid="close-room" title="關閉房間" aria-label="關閉房間" @click="closeRoom">
      <span class="text-2xl leading-none" aria-hidden="true">🚪</span><span class="text-[11px] font-black">離開</span>
    </button>

    <div class="absolute bottom-3 left-[5.25rem] z-10 flex max-w-[calc(100%-min(21rem,30vw)-6.5rem)] gap-2 overflow-x-auto pb-1" data-testid="lobby-players" aria-label="玩家資訊">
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
.lobby-panel > * { flex-shrink: 0; }
.compact-picker :deep([data-testid="open-gallery"]) { padding-block: .6rem; font-size: 1rem; }
.compact-picker :deep(.rounded-2xl) { padding: .55rem .7rem; }
.door-btn {
  display: grid; place-items: center; width: 4.25rem; height: 4.75rem; padding-top: .2rem;
  border: 2px solid #120b2e; border-radius: 10px 10px 4px 4px;
  background: linear-gradient(180deg, #8a5a2b, #5e3a17); color: #fff3dc;
  box-shadow: 0 5px 0 #3a230d, 0 9px 16px rgba(0,0,0,.4); transition: transform .08s, box-shadow .08s, filter .15s;
}
.door-btn:hover { filter: brightness(1.1); }
.door-btn:active { transform: translateY(4px); box-shadow: 0 1px 0 #3a230d; }
.door-btn:focus-visible { outline: 3px solid #fff3b0; outline-offset: 3px; }
</style>
