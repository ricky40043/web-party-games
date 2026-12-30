<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { MAX_PLAYLIST, catalogById, controllerLabel, coreCategories, difficultyLabel, type CatalogEntry } from '@/catalog'
import { loadGame, playableGames } from '@/games/registry'
import type { ResolvedGame } from '@/sdk/types'
import type { Settings } from '@/stores/room'
import GameCover from './GameCover.vue'
import GamePreview from './GamePreview.vue'

/**
 * 全螢幕遊戲選單。
 * - 封面牆：所有遊戲的封面，選到的打勾。
 * - 點一款就「展開」：大大的玩法動畫＋文字說明，旁邊是小小的遊戲列表可以切換。
 * - 底部一直顯示已選的清單（依順序）。
 */
const props = defineProps<{ settings: Settings; playerCount: number }>()
const emit = defineEmits<{ update: [patch: Partial<Settings>]; close: [] }>()

const search = ref('')
const category = ref('全部')
const statusFilter = ref<'all' | 'stable' | 'beta'>('all')
const stableCount = playableGames.filter(g => g.implementationStatus === 'done').length
const betaCount = playableGames.filter(g => g.implementationStatus === 'in-progress').length
function filterStatus(value: 'all' | 'stable' | 'beta') {
  statusFilter.value = value
  focusId.value = null
}
const matchingGames = computed(() => playableGames.filter(g =>
  (statusFilter.value === 'all' || g.implementationStatus === (statusFilter.value === 'beta' ? 'in-progress' : 'done')) &&
  (!search.value || g.name.includes(search.value) || g.mechanic.includes(search.value) || String(g.number).includes(search.value)),
))
const categories = computed(() => ['全部', ...coreCategories, ...new Set(playableGames.map(g => g.category).filter(c => !coreCategories.some(k => k === c)))])
const categoryCounts = computed(() => {
  const counts: Record<string, number> = { '全部': matchingGames.value.length }
  for (const g of matchingGames.value) counts[g.category] = (counts[g.category] ?? 0) + 1
  return counts
})
const filtered = computed(() => matchingGames.value.filter(g => category.value === '全部' || g.category === category.value))
function selectCategory(value: string) {
  category.value = value
  focusId.value = null
}
const playlist = computed(() => props.settings.playlist ?? [])
const picked = computed(() => new Set(playlist.value))
const orderOf = (id: string) => playlist.value.indexOf(id) + 1
const full = computed(() => playlist.value.length >= MAX_PLAYLIST)
const fullText = `一場最多 ${MAX_PLAYLIST} 款，先移除幾款才能再選`
const tooMany = (g: CatalogEntry) => props.playerCount > g.maxPlayers

function toggle(id: string) {
  const g = catalogById[id]
  if (!g) return
  if (picked.value.has(id)) {
    emit('update', { playlist: playlist.value.filter((x) => x !== id) })
  } else if (!tooMany(g) && !full.value) {
    emit('update', { selectionMode: 'custom', playlist: [...playlist.value, id] })
  }
}
function removeAt(i: number) {
  const list = playlist.value.slice()
  list.splice(i, 1)
  emit('update', { playlist: list })
}

// ─── 展開的遊戲 ──────────────────────────────
const focusId = ref<string | null>(null)
const focus = computed(() => (focusId.value ? catalogById[focusId.value] : null))
const detail = ref<ResolvedGame | null>(null)
const listEl = ref<HTMLElement | null>(null)
watch(focusId, async (id) => {
  detail.value = null
  if (!id) return
  const def = await loadGame(id).catch(() => null)
  if (focusId.value === id) detail.value = def
  await nextTick()
  listEl.value?.querySelector(`[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest' })
})
function step(d: number) {
  const list = filtered.value
  if (!list.length) return
  const i = list.findIndex((g) => g.gameId === focusId.value)
  focusId.value = list[(i + d + list.length) % list.length].gameId
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    if (focusId.value) focusId.value = null
    else emit('close')
  } else if (focusId.value && e.key === 'ArrowRight') step(1)
  else if (focusId.value && e.key === 'ArrowLeft') step(-1)
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

const styleLabel: Record<string, string> = { ffa: '各自競賽', survival: '生存', team: '分隊對抗', asym: '一對多', coop: '全員合作' }
</script>

<template>
  <div class="fixed inset-0 z-40 flex flex-col bg-[#140e33]" data-testid="game-gallery">
    <!-- 標題列 -->
    <header class="flex items-center gap-3 border-b border-white/10 px-6 py-4">
      <button v-if="focusId" class="btn-ghost shrink-0 px-4 py-2" data-testid="gallery-back" @click="focusId = null">▦ 全部遊戲</button>
      <h2 class="shrink-0 text-3xl font-black">🎮 選擇遊戲</h2>
      <input v-model="search" class="field ml-2 !w-56 shrink-0 py-2 text-sm" placeholder="搜尋名稱、玩法或編號…" data-testid="game-search" />
      <div class="flex-1" />
      <button class="btn-primary shrink-0 px-6 py-2 text-lg" data-testid="gallery-done" @click="emit('close')">✓ 完成（已選 {{ playlist.length }}／{{ MAX_PLAYLIST }} 款）</button>
    </header>

    <div class="flex flex-wrap items-center gap-2 border-b border-white/10 px-6 py-2 text-sm">
      <button data-testid="filter-all" class="rounded-full px-3 py-1 font-bold" :class="statusFilter === 'all' ? 'bg-sky2-400 text-black' : 'bg-white/10'" @click="filterStatus('all')">全部 {{ playableGames.length }}</button>
      <button data-testid="filter-stable" class="rounded-full px-3 py-1 font-bold" :class="statusFilter === 'stable' ? 'bg-sky2-400 text-black' : 'bg-white/10'" @click="filterStatus('stable')">正式版 {{ stableCount }}</button>
      <button data-testid="filter-beta" class="rounded-full px-3 py-1 font-bold" :class="statusFilter === 'beta' ? 'bg-amber-300 text-black' : 'bg-amber-400/15 text-amber-200'" @click="filterStatus('beta')">測試版 {{ betaCount }}</button>
      <span class="text-xs text-white/60">測試版可直接自選遊玩，尚未完成正式驗收。</span>
    </div>

    <!-- 核心玩法分類：依搜尋及版本篩選即時統計 -->
    <nav aria-label="核心玩法分類" data-testid="core-category-filters" class="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-white/10 px-6 py-2">
      <button v-for="c in categories" :key="c" type="button"
        :data-testid="'category-' + c"
        :aria-pressed="category === c"
        class="rounded-full px-3 py-1 text-xs font-bold"
        :class="category === c ? 'bg-sky2-400 text-black' : 'bg-white/10 hover:bg-white/20'"
        @click="selectCategory(c)">
        {{ c }} {{ categoryCounts[c] ?? 0 }}
      </button>
    </nav>

    <!-- 封面牆 -->
    <div v-if="!focusId" class="min-h-0 flex-1 overflow-y-auto px-6 py-5">
      <div class="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-5" data-testid="gallery-grid">
        <div v-for="g in filtered" :key="g.gameId" class="group relative" :class="tooMany(g) ? 'opacity-40' : ''">
          <button class="block w-full text-left" :data-testid="`open-${g.gameId}`" @click="focusId = g.gameId">
            <GameCover :id="g.gameId" tilt class="ring-4 transition" :class="picked.has(g.gameId) ? 'ring-party-400' : 'ring-transparent group-hover:ring-white/30'" />
            <div class="mt-2 flex items-baseline gap-2 px-1">
              <span class="text-xs font-black text-white/50">{{ String(g.number).padStart(3, '0') }}</span>
              <span class="truncate text-lg font-black">{{ g.name }}</span>
            </div>
            <div class="flex flex-wrap items-center gap-2 px-1 text-xs text-white/60"><span>{{ g.category }}・{{ controllerLabel[g.controllerType] }}・{{ g.duration }} 秒</span><span v-if="g.implementationStatus === 'in-progress'" data-testid="beta-game-badge" class="shrink-0 rounded-md bg-amber-400/20 px-2 py-0.5 font-bold text-amber-200">測試版</span></div>
          </button>
          <!-- 打勾 -->
          <button
            :data-testid="`pick-${g.gameId}`"
            class="absolute right-2 top-2 grid h-10 w-10 place-items-center rounded-full border-2 text-xl font-black shadow-lg transition"
            :class="picked.has(g.gameId) ? 'border-party-300 bg-party-400 text-black' : 'border-white/60 bg-black/40 text-transparent hover:text-white/70'"
            :disabled="!picked.has(g.gameId) && (tooMany(g) || full)"
            :title="picked.has(g.gameId) ? '取消選擇' : full ? fullText : '選這款'"
            @click.stop="toggle(g.gameId)"
          >
            ✓
          </button>
          <span v-if="picked.has(g.gameId)" class="absolute left-2 top-2 rounded-full bg-party-400 px-2 py-0.5 text-sm font-black text-black shadow">#{{ orderOf(g.gameId) }}</span>
        </div>
      </div>
      <p v-if="!filtered.length" class="py-20 text-center text-white/50">找不到符合的遊戲</p>
    </div>

    <!-- 展開：小列表＋大大的玩法說明 -->
    <div v-else class="grid min-h-0 flex-1 grid-cols-[17rem_minmax(0,1fr)]">
      <aside ref="listEl" class="min-h-0 overflow-y-auto border-r border-white/10 p-3" data-testid="gallery-list">
        <button
          v-for="g in filtered"
          :key="g.gameId"
          :data-id="g.gameId"
          class="mb-1.5 flex w-full items-center gap-2 rounded-xl p-1.5 text-left transition"
          :class="g.gameId === focusId ? 'bg-white/20' : 'hover:bg-white/10'"
          @click="focusId = g.gameId"
        >
          <GameCover :id="g.gameId" class="!w-20 shrink-0 !rounded-lg" />
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-black">{{ g.name }}</span>
            <span class="block text-[11px] text-white/50">{{ String(g.number).padStart(3, '0') }}・{{ g.category }}<span v-if="g.implementationStatus === 'in-progress'" class="ml-1 text-amber-200">測試版</span></span>
          </span>
          <span v-if="picked.has(g.gameId)" class="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-party-400 text-xs font-black text-black">✓</span>
        </button>
      </aside>

      <section v-if="focus" class="min-h-0 overflow-y-auto p-6" data-testid="gallery-detail">
        <div class="mx-auto grid max-w-[1500px] grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] gap-8">
          <div class="flex flex-col gap-3">
            <GamePreview :id="focus.gameId" />
            <div class="flex items-center justify-between">
              <button class="btn-ghost px-5 py-2" @click="step(-1)">◀ 上一款</button>
              <span class="text-sm text-white/50">← → 鍵切換，Esc 回封面牆</span>
              <button class="btn-ghost px-5 py-2" @click="step(1)">下一款 ▶</button>
            </div>
          </div>
          <div class="flex min-w-0 flex-col gap-4">
            <div>
              <div class="text-sm font-bold text-party-300">{{ String(focus.number).padStart(3, '0') }}・{{ focus.category }}・{{ styleLabel[focus.playStyle] ?? focus.playStyle }}</div>
              <h3 class="mt-1 text-4xl font-black" data-testid="detail-title">{{ focus.name }}</h3>
              <p v-if="focus.implementationStatus === 'in-progress'" data-testid="beta-detail-notice" class="mt-2 rounded-xl bg-amber-400/15 p-3 text-sm font-bold text-amber-200">測試版・可在此平台直接遊玩，畫面、規則或操作仍可能有問題。</p>
              <p class="mt-2 text-lg text-white/85">{{ focus.mechanic }}</p>
            </div>
            <button
              data-testid="detail-pick"
              class="btn py-3 text-xl"
              :class="picked.has(focus.gameId) ? 'bg-party-400 text-black' : 'bg-white/15 hover:bg-white/25'"
              :disabled="!picked.has(focus.gameId) && (tooMany(focus) || full)"
              @click="toggle(focus.gameId)"
            >
              <template v-if="picked.has(focus.gameId)">✓ 已選（第 {{ orderOf(focus.gameId) }} 款）・點一下取消</template>
              <template v-else-if="tooMany(focus)">最多 {{ focus.maxPlayers }} 人，現在人太多</template>
              <template v-else-if="full">{{ fullText }}</template>
              <template v-else>＋ 選這款</template>
            </button>
            <div class="flex flex-wrap gap-2 text-sm">
              <span class="rounded-full bg-white/10 px-3 py-1">📱 {{ controllerLabel[focus.controllerType] }}</span>
              <span class="rounded-full bg-white/10 px-3 py-1">⏱ {{ focus.duration }} 秒</span>
              <span class="rounded-full bg-white/10 px-3 py-1">👥 {{ focus.minPlayers }}～{{ focus.maxPlayers }} 人</span>
              <span class="rounded-full bg-white/10 px-3 py-1">難度：{{ difficultyLabel[focus.difficulty] }}</span>
            </div>
            <div class="rounded-2xl bg-white/5 p-4">
              <div class="mb-2 font-black text-white/80">📖 怎麼玩</div>
              <ol v-if="detail" class="space-y-2.5 text-lg">
                <li v-for="(s, i) in detail.instructions" :key="`${focus.gameId}-${i}`" class="step flex gap-3" :style="{ animationDelay: `${i * 0.35}s` }">
                  <span class="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-party-400 font-black text-black">{{ i + 1 }}</span>
                  <span class="pt-0.5">{{ s }}</span>
                </li>
              </ol>
              <div v-else class="space-y-2">
                <div v-for="i in 3" :key="i" class="h-6 animate-pulse rounded bg-white/10" />
              </div>
              <p v-if="focus.scaling" class="mt-3 text-sm text-white/55">人數：{{ focus.scaling }}</p>
            </div>
          </div>
        </div>
      </section>
    </div>

    <!-- 已選清單 -->
    <footer class="flex items-center gap-3 border-t border-white/10 px-6 py-3">
      <span class="shrink-0 font-black">已選 {{ playlist.length }}／{{ MAX_PLAYLIST }} 款</span>
      <span v-if="full" class="shrink-0 rounded-full bg-amber-400/20 px-3 py-1 text-sm font-bold text-amber-200" data-testid="playlist-full">{{ fullText }}</span>
      <div class="flex min-w-0 flex-1 gap-2 overflow-x-auto py-1" data-testid="gallery-playlist">
        <div v-for="(id, i) in playlist" :key="`${id}-${i}`" class="flex shrink-0 items-center gap-2 rounded-xl bg-white/10 py-1 pl-1 pr-2 text-sm">
          <span class="w-5 text-center font-black text-party-300">{{ i + 1 }}</span>
          <GameCover :id="id" class="!w-12 !rounded-md" />
          <button class="max-w-[9rem] truncate font-bold hover:underline" @click="focusId = id">{{ catalogById[id]?.name ?? id }}</button>
          <span v-if="catalogById[id]?.implementationStatus === 'in-progress'" class="shrink-0 text-xs font-bold text-amber-200">測試版</span>
          <button class="text-rose-300" title="移除" @click="removeAt(i)">✕</button>
        </div>
        <span v-if="!playlist.length" class="text-sm text-white/50">點封面右上角的 ✓，或展開遊戲後按「選這款」</span>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.step {
  opacity: 0;
  animation: step-in 0.45s ease-out forwards;
}
@keyframes step-in {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
</style>
