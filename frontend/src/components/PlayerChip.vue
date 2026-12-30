<script setup lang="ts">
import { colorHex } from '@/players'
import CharacterPortrait from './CharacterPortrait.vue'
import type { PlayerView } from '@/stores/room'

/** wrap：名次表用。長名字縮一級並換行，看得到全名；兩行仍不高於頭像，列高不變。 */
defineProps<{ player: PlayerView; showReady?: boolean; size?: 'sm' | 'md' | 'lg'; wrap?: boolean }>()
</script>

<template>
  <div class="flex min-w-0 items-center gap-3" :class="player.connected ? '' : 'opacity-45'">
    <div
      class="grid shrink-0 place-items-center overflow-hidden rounded-full border-4 border-white shadow-lg"
      :class="size === 'lg' ? 'h-20 w-20 text-5xl' : size === 'sm' ? 'h-9 w-9 text-xl' : 'h-14 w-14 text-3xl'"
      :style="{ background: colorHex(player.color) }"
    >
      <CharacterPortrait :character="player.character" avatar />
    </div>
    <div class="min-w-0">
      <div
        class="font-black"
        :class="[wrap ? 'leading-tight [overflow-wrap:anywhere]' : 'truncate', size === 'lg' ? 'text-2xl' : wrap && [...player.name].length > 9 ? 'text-sm' : 'text-base']"
        data-testid="chip-name"
      >{{ player.name }}</div>
      <div v-if="showReady" class="text-sm font-bold" :class="!player.connected ? 'text-white/50' : player.ready ? 'text-emerald-300' : 'text-white/60'">
        {{ !player.connected ? '離線' : player.ready ? '✔ 準備好了' : '準備中…' }}
      </div>
    </div>
  </div>
</template>
