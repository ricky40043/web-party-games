<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import { getTileStyle, type Battle2048PlayerView, type Direction } from './logic'

const props = defineProps<{
  config: ControllerConfig
  state: ControllerState
  sender: InputSender | null
  disabled?: boolean
}>()

const view = computed(() => (props.state.battle2048View as Battle2048PlayerView | undefined) ?? null)
const canAct = computed(() => !props.disabled && !!props.sender && view.value?.phase === 'playing')
const canReset = computed(() => canAct.value && Boolean(view.value?.stuck))

const lastPulseDir = ref<Direction | null>(null)
let pulseTimer: ReturnType<typeof setTimeout> | null = null
let touchStartX = 0
let touchStartY = 0
let touchActive = false

function clearPulse() {
  if (pulseTimer) {
    clearTimeout(pulseTimer)
    pulseTimer = null
  }
}

function sendMove(dir: Direction) {
  if (!canAct.value) return
  props.sender?.discrete('move', { dir })
  lastPulseDir.value = dir
  clearPulse()
  pulseTimer = setTimeout(() => {
    lastPulseDir.value = null
  }, 150)
}

function sendReset() {
  if (!canReset.value) return
  props.sender?.discrete('reset', {})
}

function onTouchStart(e: TouchEvent) {
  if (!canAct.value || e.touches.length === 0) return
  touchStartX = e.touches[0].clientX
  touchStartY = e.touches[0].clientY
  touchActive = true
}

function onTouchEnd(e: TouchEvent) {
  if (!touchActive || !canAct.value || e.changedTouches.length === 0) {
    touchActive = false
    return
  }
  touchActive = false
  const dx = e.changedTouches[0].clientX - touchStartX
  const dy = e.changedTouches[0].clientY - touchStartY
  const threshold = 22
  if (Math.max(Math.abs(dx), Math.abs(dy)) < threshold) return
  if (Math.abs(dx) > Math.abs(dy)) {
    sendMove(dx > 0 ? 'right' : 'left')
  } else {
    sendMove(dy > 0 ? 'down' : 'up')
  }
}

function onKeyDown(e: KeyboardEvent) {
  if (!canAct.value) return
  let dir: Direction | null = null
  if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') dir = 'up'
  else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') dir = 'down'
  else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') dir = 'left'
  else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') dir = 'right'
  if (dir) {
    e.preventDefault()
    sendMove(dir)
  }
}

function cellTileStyle(val: number): Record<string, string> {
  const st = getTileStyle(val)
  const fontSize = val >= 1024 ? 'clamp(7px, 8cqw, 16px)' : val >= 128 ? 'clamp(8px, 9.5cqw, 20px)' : 'clamp(9px, 11.5cqw, 24px)'
  return {
    background: st.bg,
    color: st.fg,
    boxShadow: st.glow ?? (val > 0 ? '0 3px 0 rgba(0,0,0,0.22)' : 'none'),
    border: st.border ? `2px solid ${st.border}` : '1px solid rgba(255,255,255,0.08)',
    fontSize,
  }
}

function isSpawnCell(r: number, c: number): boolean {
  const sp = view.value?.lastSpawn
  return Boolean(sp && sp[0] === r && sp[1] === c)
}

function isMergedCell(r: number, c: number): boolean {
  const merged = view.value?.lastMerged
  return Boolean(merged && merged.some(([mr, mc]) => mr === r && mc === c))
}

function dpadStyle(dir: Direction): Record<string, string> {
  const active = lastPulseDir.value === dir
  return {
    background: active ? 'rgba(251,191,36,0.92)' : 'rgba(255,255,255,0.14)',
    color: active ? '#1e1b4b' : '#ffffff',
    border: active ? '2px solid #fef08a' : '2px solid rgba(255,255,255,0.22)',
    transform: active ? 'scale(0.93)' : 'scale(1)',
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeyDown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown)
  clearPulse()
})
</script>

<template>
  <div
    class="b2048-phone flex h-full w-full select-none flex-col justify-between gap-2 overflow-hidden p-3 text-white"
    style="background: radial-gradient(circle at 20% 10%, rgba(124,58,237,0.45) 0%, rgba(30,27,75,0.95) 50%, rgba(15,23,42,0.98) 100%); touch-action: none;"
  >
    <div v-if="!view" class="grid flex-1 place-items-center text-center text-lg font-black text-white/75">
      正在初始化 2048 盤面…
    </div>

    <template v-else>
      <!-- 頂部狀態列 -->
      <div class="flex shrink-0 items-center justify-between gap-2">
        <div class="flex items-center gap-1.5">
          <span
            class="rounded-full px-2.5 py-1 text-xs font-black"
            :style="view.rank === 1
              ? { background: '#fbbf24', color: '#1e1b4b' }
              : { background: 'rgba(255,255,255,0.14)', color: '#e2e8f0' }"
          >
            {{ view.rank === 1 ? '👑 第 1' : `#${view.rank}/${view.totalPlayers}` }}
          </span>
          <span class="rounded-full px-2.5 py-1 text-xs font-black" style="background: rgba(245,158,11,0.22); color: #fde68a;">
            目標 {{ view.targetTile }}
          </span>
        </div>

        <span
          class="rounded-full px-3 py-1 text-sm font-black tabular-nums"
          :style="view.remainingSec <= 10 && view.phase === 'playing'
            ? { background: '#e11d48', color: '#fff' }
            : { background: 'rgba(56,189,248,0.2)', color: '#bae6fd' }"
        >
          {{ view.phase === 'ended' ? '結束' : `${view.remainingSec}s` }}
        </span>
      </div>

      <!-- 分數卡 -->
      <div class="grid shrink-0 grid-cols-3 gap-2 text-center">
        <div class="rounded-xl px-2 py-1.5" style="background: rgba(15,23,42,0.55); border: 1px solid rgba(255,255,255,0.12);">
          <div class="text-[10px] font-bold tracking-wider text-white/60">總分</div>
          <div class="text-lg font-black tabular-nums text-amber-300">{{ view.score }}</div>
        </div>
        <div class="rounded-xl px-2 py-1.5" style="background: rgba(15,23,42,0.55); border: 1px solid rgba(255,255,255,0.12);">
          <div class="text-[10px] font-bold tracking-wider text-white/60">最高方塊</div>
          <div class="text-lg font-black tabular-nums text-cyan-200">{{ view.maxTile }}</div>
        </div>
        <div class="rounded-xl px-2 py-1.5" style="background: rgba(15,23,42,0.55); border: 1px solid rgba(255,255,255,0.12);">
          <div class="text-[10px] font-bold tracking-wider text-white/60">領先</div>
          <div class="text-lg font-black tabular-nums text-white/90">{{ view.leaderScore }}</div>
        </div>
      </div>

      <div
        v-if="view.milestoneEvent"
        class="shrink-0 truncate rounded-xl px-3 py-1 text-center text-xs font-black"
        style="background: rgba(251,191,36,0.22); border: 1px solid rgba(251,191,36,0.55); color: #fef08a;"
      >
        🎉 {{ view.milestoneEvent.text }}
      </div>

      <!-- 4×4 滑動盤面 -->
      <div class="b2048-board-slot relative mx-auto flex min-h-0 w-full max-w-[340px] flex-1 items-center justify-center">
        <div
          class="b2048-phone-grid relative grid grid-cols-4 grid-rows-4 gap-1.5 rounded-2xl p-1.5"
          style="background: rgba(15,23,42,0.62); border: 2px solid rgba(255,255,255,0.16); box-shadow: 0 12px 32px rgba(0,0,0,0.35); touch-action: none;"
          @touchstart.passive="onTouchStart"
          @touchend="onTouchEnd"
        >
          <template v-for="(row, rIdx) in view.grid" :key="'r-' + rIdx">
            <div
              v-for="(val, cIdx) in row"
              :key="`c-${rIdx}-${cIdx}-${val}-${isMergedCell(rIdx, cIdx) || isSpawnCell(rIdx, cIdx) ? view.lastMoveSeq : 0}`"
              class="flex aspect-square min-h-0 min-w-0 items-center justify-center overflow-hidden rounded-xl font-black leading-none tabular-nums transition-transform duration-100"
              :class="[
                isMergedCell(rIdx, cIdx) ? 'b2048-merge' : '',
                isSpawnCell(rIdx, cIdx) ? 'b2048-spawn' : '',
              ]"
              :style="cellTileStyle(val)"
            >
              {{ val > 0 ? val : '' }}
            </div>
          </template>

          <!-- 卡死遮罩 -->
          <div
            v-if="view.stuck && view.phase === 'playing'"
            class="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-2xl p-4 text-center"
            style="background: rgba(15,23,42,0.78); backdrop-filter: blur(4px);"
          >
            <div class="text-2xl font-black text-rose-300">😅 卡死了！</div>
            <div class="text-xs font-bold text-white/85">總分 {{ view.score }} 會保留，請重置繼續衝分</div>
          </div>
        </div>
      </div>

      <!-- 十字方向鍵與重置 -->
      <div class="flex shrink-0 flex-col gap-2">
        <div class="b2048-dpad mx-auto grid w-full max-w-[270px] grid-cols-3 gap-1.5">
          <div />
          <button
            type="button"
            data-testid="b2048-up"
            aria-label="向上滑動"
            class="b2048-dpad-btn flex h-11 items-center justify-center rounded-xl text-xl font-black transition active:scale-95"
            :style="dpadStyle('up')"
            :disabled="!canAct"
            @pointerdown.prevent="sendMove('up')"
          >
            ↑
          </button>
          <div />
          <button
            type="button"
            data-testid="b2048-left"
            aria-label="向左滑動"
            class="b2048-dpad-btn flex h-11 items-center justify-center rounded-xl text-xl font-black transition active:scale-95"
            :style="dpadStyle('left')"
            :disabled="!canAct"
            @pointerdown.prevent="sendMove('left')"
          >
            ←
          </button>
          <button
            type="button"
            data-testid="b2048-down"
            aria-label="向下滑動"
            class="b2048-dpad-btn flex h-11 items-center justify-center rounded-xl text-xl font-black transition active:scale-95"
            :style="dpadStyle('down')"
            :disabled="!canAct"
            @pointerdown.prevent="sendMove('down')"
          >
            ↓
          </button>
          <button
            type="button"
            data-testid="b2048-right"
            aria-label="向右滑動"
            class="b2048-dpad-btn flex h-11 items-center justify-center rounded-xl text-xl font-black transition active:scale-95"
            :style="dpadStyle('right')"
            :disabled="!canAct"
            @pointerdown.prevent="sendMove('right')"
          >
            →
          </button>
        </div>

        <div class="flex items-center gap-2">
          <div class="flex-1 truncate text-[11px] font-bold text-white/65">
            滑動盤面 · 方向鍵 · 步數 {{ view.moves }}
          </div>
          <button
            type="button"
            data-testid="b2048-reset"
            class="shrink-0 rounded-xl px-3.5 py-2 text-xs font-black transition active:scale-95 disabled:opacity-45"
            :style="view.stuck && view.phase === 'playing'
              ? { background: 'linear-gradient(135deg,#f59e0b,#ef4444)', color: '#fff', boxShadow: '0 0 18px rgba(245,158,11,0.55)' }
              : { background: 'rgba(255,255,255,0.12)', color: '#e2e8f0', border: '1px solid rgba(255,255,255,0.2)' }"
            :disabled="!canReset"
            @pointerdown.prevent="sendReset"
            @keydown.enter.prevent="sendReset"
            @keydown.space.prevent="sendReset"
          >
            🔄 重置盤面
          </button>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.b2048-phone {
  container-type: size;
}
.b2048-board-slot {
  container-type: size;
}
.b2048-phone-grid {
  width: min(100cqw, 100cqh, 340px);
  height: min(100cqw, 100cqh, 340px);
  aspect-ratio: 1 / 1;
  container-type: size;
}
@container (max-height: 460px) {
  .b2048-phone {
    gap: 4px;
    padding: 6px 10px;
  }
  .b2048-dpad {
    gap: 4px;
  }
  .b2048-dpad-btn {
    height: 36px;
    font-size: 16px;
  }
}
.b2048-spawn {
  animation: b2048-pop 160ms ease-out both;
}
.b2048-merge {
  animation: b2048-merge-pop 190ms cubic-bezier(0.22, 1.4, 0.36, 1) both;
}
@keyframes b2048-pop {
  0% { transform: scale(0.45); opacity: 0.3; }
  100% { transform: scale(1); opacity: 1; }
}
@keyframes b2048-merge-pop {
  0% { transform: scale(0.82); }
  55% { transform: scale(1.14); }
  100% { transform: scale(1); }
}
@media (prefers-reduced-motion: reduce) {
  .b2048-spawn,
  .b2048-merge {
    animation: none;
  }
}
</style>
