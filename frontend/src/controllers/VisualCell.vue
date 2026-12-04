<script setup lang="ts">
import { computed } from 'vue'
import type { VisualCell } from '@/sdk/phone-visual'

const props = defineProps<{ cell: VisualCell; image?: string; rows: number; cols: number }>()
const artworkStyle = computed(() => {
  const p = props.cell.piece
  if (p === undefined || !props.image) return {}
  const x = p % props.cols, y = Math.floor(p / props.cols)
  return {
    backgroundImage: 'url(' + props.image + ')',
    backgroundSize: props.cols * 100 + '% ' + props.rows * 100 + '%',
    backgroundPosition: (props.cols > 1 ? x / (props.cols - 1) * 100 : 0) + '% ' + (props.rows > 1 ? y / (props.rows - 1) * 100 : 0) + '%',
    transform: 'rotate(' + (props.cell.rotation ?? 0) + 'deg)',
  }
})
</script>
<template>
  <div data-testid="visual-cell" :data-piece="cell.piece" :data-rotation="cell.rotation ?? 0" :data-selected="cell.selected ? 'true' : 'false'" class="pointer-events-none relative flex h-full w-full min-h-0 min-w-0 flex-col items-center justify-center overflow-hidden rounded-lg"
    :style="{ backgroundColor: cell.color, color: cell.ink, opacity: cell.muted ? .52 : 1, boxShadow: cell.selected ? 'inset 0 0 0 3px #facc15' : undefined }">
    <div v-if="image && cell.piece !== undefined" class="aspect-square max-h-full w-full bg-no-repeat" :style="artworkStyle" />
    <span v-if="cell.text" class="relative text-[clamp(12px,4.6vw,27px)] font-black leading-none" :style="{ transform: image ? undefined : 'rotate(' + (cell.rotation ?? 0) + 'deg)', textShadow: image ? '0 1px 3px #000' : undefined }" :class="image ? 'absolute bottom-1 right-1 rounded bg-black/60 px-1 text-sm text-white' : ''">{{ cell.text }}</span>
    <span v-if="cell.detail" class="relative mt-1 text-[10px] font-black leading-none">{{ cell.detail }}</span>
  </div>
</template>
