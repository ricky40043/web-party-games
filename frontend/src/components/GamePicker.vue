<script setup lang="ts">
import { computed, ref } from 'vue'
import { catalogById, controllerLabel } from '@/catalog'
import { playableGames } from '@/games/registry'
import type { Settings } from '@/stores/room'

const props = defineProps<{ settings: Settings; playerCount: number }>()
const emit = defineEmits<{ update: [patch: Partial<Settings>] }>()

const search = ref('')
const category = ref('全部')
const categories = computed(() => ['全部', ...new Set(playableGames.map((g) => g.category))])
const filtered = computed(() =>
  playableGames.filter(
    (g) =>
      (category.value === '全部' || g.category === category.value) &&
      (!search.value || g.name.includes(search.value) || g.mechanic.includes(search.value)),
  ),
)
const playlist = computed(() => props.settings.playlist ?? [])

function add(id: string) {
  emit('update', { selectionMode: 'custom', playlist: [...playlist.value, id] })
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
function addAll() {
  emit('update', { selectionMode: 'custom', playlist: filtered.value.map((g) => g.gameId) })
}
function resetSelection() {
  search.value = ''
  category.value = '全部'
  if (playlist.value.length) emit('update', { playlist: [] })
}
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
        📋 自選順序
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
      <p class="mt-1 text-xs text-white/60">從 {{ playableGames.length }} 款已完成的遊戲隨機抽，抽完一輪才會重複</p>
    </div>

    <template v-else>
      <div v-if="playlist.length" class="flex flex-col gap-1.5">
        <div class="flex items-center justify-between px-1 text-xs text-white/70">
          <span>已選 {{ playlist.length }} 款</span>
          <button
            data-testid="reset-playlist"
            class="rounded-full bg-rose-500/20 px-2.5 py-0.5 font-bold text-rose-200 transition hover:bg-rose-500/35"
            @click="resetSelection"
          >
            ↺ 重置重選
          </button>
        </div>
        <div class="max-h-40 space-y-1 overflow-y-auto rounded-2xl bg-black/20 p-2" data-testid="playlist">
          <div v-for="(id, i) in playlist" :key="`${id}-${i}`" class="flex items-center gap-2 rounded-xl bg-white/10 px-2 py-1 text-sm">
            <span class="w-6 text-center font-black text-party-300">{{ i + 1 }}</span>
            <span class="flex-1 truncate font-bold">{{ catalogById[id]?.name ?? id }}</span>
            <button class="px-1" @click="move(i, -1)">▲</button>
            <button class="px-1" @click="move(i, 1)">▼</button>
            <button class="px-1 text-rose-300" @click="remove(i)">✕</button>
          </div>
        </div>
      </div>
      <p v-else class="rounded-2xl bg-black/20 p-3 text-sm text-white/60">點下面的遊戲加入清單，可以重複、可以調整順序。</p>
    </template>

    <div class="flex gap-2">
      <input v-model="search" class="field py-2 text-sm" placeholder="搜尋遊戲…" data-testid="game-search" />
      <button v-if="settings.selectionMode === 'custom'" class="btn-ghost shrink-0 px-3 py-2 text-sm" @click="addAll">全部加入</button>
    </div>
    <div class="flex flex-wrap gap-1.5">
      <button
        v-for="c in categories"
        :key="c"
        class="rounded-full px-3 py-1 text-xs font-bold"
        :class="category === c ? 'bg-sky2-400 text-black' : 'bg-white/10'"
        @click="category = c"
      >
        {{ c }}
      </button>
    </div>
    <div class="grid min-h-0 flex-1 auto-rows-min content-start grid-cols-2 gap-2 overflow-y-auto pr-1">
      <button
        v-for="g in filtered"
        :key="g.gameId"
        :data-testid="`pick-${g.gameId}`"
        class="rounded-2xl bg-white/10 p-3 text-left transition hover:bg-white/20 disabled:opacity-40"
        :disabled="playerCount > g.maxPlayers"
        @click="add(g.gameId)"
      >
        <div class="font-black">{{ String(g.number).padStart(3, '0') }} {{ g.name }}</div>
        <div class="mt-1 text-xs text-white/60">{{ g.category }}・{{ controllerLabel[g.controllerType] }}・{{ g.duration }} 秒</div>
      </button>
    </div>
  </div>
</template>
