<script setup lang="ts">
import { computed } from 'vue'
import atlas from '@/assets/character-portraits.webp'
import { characterEmoji } from '@/players'
import { portraitColumns, portraitIndex, portraitRows } from '@/sdk/character-portrait-index'
import { APPROVED_CHARACTER_MODELS } from '@/sdk/three/approved-character-models'

const props = defineProps<{ character: string }>()
// A reviewed 3D model ships its own render; use it so the picker matches the in-game model.
const modelPortrait = computed(() => {
  const entry = Object.prototype.hasOwnProperty.call(APPROVED_CHARACTER_MODELS, props.character) ? APPROVED_CHARACTER_MODELS[props.character] : undefined
  return entry?.portrait ? import.meta.env.BASE_URL + 'character-models/' + entry.portrait : ''
})
const frame = computed(() => {
  const i = Object.prototype.hasOwnProperty.call(portraitIndex, props.character) ? portraitIndex[props.character] : undefined
  if (i === undefined) return undefined
  const x = (i % portraitColumns) * 100 / Math.max(1, portraitColumns - 1)
  const y = Math.floor(i / portraitColumns) * 100 / Math.max(1, portraitRows - 1)
  return {
    backgroundImage: `url("${atlas}")`,
    backgroundSize: `${portraitColumns * 100}% ${portraitRows * 100}%`,
    backgroundPosition: `${x}% ${y}%`,
  }
})
</script>

<template>
  <img v-if="modelPortrait" :src="modelPortrait" alt="" loading="lazy" decoding="async" draggable="false"
    class="aspect-square w-full rounded-lg border border-white/15 bg-indigo-950 object-cover shadow-sm"
    aria-hidden="true" data-testid="character-portrait" data-source="model" :data-character="character" />
  <span v-else-if="frame" class="aspect-square w-full rounded-lg border border-white/15 bg-indigo-950 bg-no-repeat shadow-sm"
    aria-hidden="true" data-testid="character-portrait" :data-character="character" :style="frame" />
  <span v-else class="grid aspect-square w-full place-items-center rounded-lg bg-indigo-950 text-3xl" aria-hidden="true">
    {{ characterEmoji(character) }}
  </span>
</template>
