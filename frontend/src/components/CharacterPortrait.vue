<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import atlas from '@/assets/character-portraits.webp'
import { characterEmoji } from '@/players'
import { portraitColumns, portraitIndex, portraitRows } from '@/sdk/character-portrait-index'
import { PLAYABLE_CHARACTER_MODELS } from '@/sdk/three/playable-character-models'

import { portraitBgClass, portraitImgClass } from './character-portrait-framing'

const props = defineProps<{ character: string; view?: 'head' | 'full'; avatar?: boolean }>()
const fullFallback = ref(false)
watch(() => [props.character, props.view], () => { fullFallback.value = false })
const imgClass = computed(() => portraitImgClass(props.character, { view: props.view, avatar: props.avatar }))
const bgClass = computed(() => portraitBgClass(Boolean(props.avatar)))
// A reviewed 3D model ships its own render; use it so the picker matches the in-game model.
const modelPortrait = computed(() => {
  const entry = Object.prototype.hasOwnProperty.call(PLAYABLE_CHARACTER_MODELS, props.character) ? PLAYABLE_CHARACTER_MODELS[props.character] : undefined
  if (!entry?.portrait) return ''
  const file = props.view === 'full' && !fullFallback.value ? entry.portrait.replace(/\.webp$/, '-full.webp') : entry.portrait
  return import.meta.env.BASE_URL + 'character-models/' + file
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
    class="aspect-square w-full"
    :class="imgClass"
    @error="fullFallback = true"
    aria-hidden="true" data-testid="character-portrait" data-source="model" :data-character="character" />
  <span v-else-if="frame" class="aspect-square w-full bg-no-repeat"
    :class="bgClass"
    aria-hidden="true" data-testid="character-portrait" :data-character="character" :style="frame" />
  <span v-else class="grid aspect-square w-full place-items-center text-3xl" :class="bgClass" aria-hidden="true">
    {{ characterEmoji(character) }}
  </span>
</template>
