<script setup lang="ts">
import { computed, ref } from 'vue'
import { catalogById, controllerLabel } from '@/catalog'
import { stableGames } from '@/games/registry'
import type { Settings } from '@/stores/room'
import GameCover from './GameCover.vue'
import GameGallery from './GameGallery.vue'

const props = defineProps<{ settings: Settings; playerCount: number }>()
const emit = defineEmits<{ update: [patch: Partial<Settings>] }>()

const playlist = computed(() => props.settings.playlist ?? [])
const galleryOpen = ref(false)

function openGallery() {
  if (props.settings.selectionMode !== 'custom') emit('update', { selectionMode: 'custom' })
  galleryOpen.value = true
}
function remove(i: number) {
  const list = playlist.value.slice()
  list.splice(i, 1)
  emit('update', { playlist: list })
}
function move(i: number, d: number) {
  const list = playlist.value.slice()
  const j = i + d
  if (j < 0 || j >= list.length) return
  ;[list[i], list[j]] = [list[j], list[i]]
  emit('update', { playlist: list })
}
const totalSeconds = computed(() => playlist.value.reduce((s, id) => s + (catalogById[id]?.duration ?? 0), 0))
</script>

<template>
  <div class="flex min-h-0 flex-col gap-3">
    <div class="flex gap-2">
      <button
        data-testid="mode-random"
        class="btn flex-1 py-2"
        :class="settings.selectionMode === 'random' ? 'bg-party-400 text-black' : 'bg-white/10'"
        @click="emit('update', { selectionMode: 'random' })"
      >
        🎲 隨機
      </button>
      <button
        data-testid="mode-custom"
        class="btn flex-1 py-2"
        :class="settings.selectionMode === 'custom' ? 'bg-party-400 text-black' : 'bg-white/10'"
        @click="emit('update', { selectionMode: 'custom' })"
      >
        📋 自選
      </button>
    </div>

    <div v-if="settings.selectionMode === 'random'" class="rounded-2xl bg-black/20 p-3">
      <label class="flex items-center justify-between gap-3 font-bold">
        <span>場次</span>
        <input
          data-testid="rounds"
          type="range"
          min="1"
          max="20"
          :value="settings.rounds"
          class="flex-1 accent-amber-400"
          @change="emit('update', { rounds: Number(($event.target as HTMLInputElement).value) })"
        />
        <span class="w-10 text-right text-2xl">{{ settings.rounds }}</span>
      </label>
      <p class="mt-1 text-xs text-white/60">從 {{ stableGames.length }} 款正式版遊戲隨機抽，抽完一輪才會重複</p>
    </div>

    <template v-else>
      <div v-if="playlist.length" class="flex min-h-0 flex-1 flex-col gap-1.5">
        <div class="flex items-center justify-between px-1 text-xs text-white/70">
          <span>已選 {{ playlist.length }} 款・約 {{ Math.ceil(totalSeconds / 60) }} 分鐘遊戲時間</span>
          <button
            data-testid="reset-playlist"
            class="rounded-full bg-rose-500/20 px-2.5 py-0.5 font-bold text-rose-200 transition hover:bg-rose-500/35"
            @click="emit('update', { playlist: [] })"
          >
            ↺ 重置重選
          </button>
        </div>
        <div class="min-h-0 flex-1 space-y-1.5 overflow-y-auto rounded-2xl bg-black/20 p-2" data-testid="playlist">
          <div v-for="(id, i) in playlist" :key="`${id}-${i}`" class="flex items-center gap-2 rounded-xl bg-white/10 p-1.5 text-sm">
            <span class="w-6 text-center font-black text-party-300">{{ i + 1 }}</span>
            <GameCover :id="id" class="!w-16 shrink-0 !rounded-lg" />
            <span class="min-w-0 flex-1">
              <span class="block truncate font-bold">{{ catalogById[id]?.name ?? id }} <span v-if="catalogById[id]?.implementationStatus === 'in-progress'" class="text-xs font-bold text-amber-200">測試版</span></span>
              <span class="block text-[11px] text-white/50">{{ catalogById[id] ? controllerLabel[catalogById[id].controllerType] : '' }}・{{ catalogById[id]?.duration }} 秒</span>
            </span>
            <button class="px-1" title="往前" @click="move(i, -1)">▲</button>
            <button class="px-1" title="往後" @click="move(i, 1)">▼</button>
            <button class="px-1 text-rose-300" title="移除" @click="remove(i)">✕</button>
          </div>
        </div>
      </div>
      <p v-else class="rounded-2xl bg-black/20 p-3 text-sm text-white/60">還沒選遊戲。打開遊戲選單，看封面和玩法動畫來挑。</p>
    </template>

    <button data-testid="open-gallery" class="btn-blue mt-auto py-4 text-xl" @click="openGallery">
      🎮 {{ settings.selectionMode === 'custom' && playlist.length ? '繼續選遊戲' : '打開遊戲選單' }}
    </button>

    <Teleport to="body">
      <GameGallery v-if="galleryOpen" :settings="settings" :player-count="playerCount" @update="emit('update', $event)" @close="galleryOpen = false" />
    </Teleport>
  </div>
</template>
