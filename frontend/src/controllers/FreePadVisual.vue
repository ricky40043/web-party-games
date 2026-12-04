<script setup lang="ts">
import type { PhoneVisual, Point } from '@/sdk/phone-visual'
defineProps<{ visual: PhoneVisual; stroke: Point[] }>()
const path = (pts: Point[]) => pts.map(p => (p.x*100)+','+(p.y*100)).join(' ')
</script>
<template>
  <svg v-if="visual.kind==='draw'" viewBox="0 0 100 100" preserveAspectRatio="none" class="pointer-events-none absolute inset-0 h-full w-full">
    <polyline :points="path(visual.closed && visual.points.length ? [...visual.points,visual.points[0]] : visual.points)" fill="none" stroke="#94a3b8" stroke-dasharray="2 2" stroke-width="1.1"/>
    <polyline :points="path(stroke)" fill="none" stroke="#fde047" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>
  <svg v-else-if="visual.kind==='stars'" viewBox="0 0 100 100" preserveAspectRatio="none" class="pointer-events-none absolute inset-0 h-full w-full bg-slate-950">
    <polyline :points="path(visual.linked.map(i=>visual.points[i]).filter(Boolean))" fill="none" stroke="#facc15" stroke-width="1.1"/>
    <g v-for="(p,i) in visual.points" :key="i">
      <circle :cx="p.x*100" :cy="p.y*100" :r="p.mark?2.8:1.7" :fill="p.lit?'#facc15':p.mark?'#4ade80':'#dbeafe'" />
      <text v-if="p.mark" :x="p.x*100" :y="p.y*100-3.7" fill="white" font-size="3.8" text-anchor="middle">{{p.mark}}</text>
    </g>
  </svg>
  <div v-else-if="visual.kind==='scratch'" class="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
    <div class="absolute inset-0 grid grid-cols-3 grid-rows-3 bg-slate-200">
      <div v-for="(v,i) in visual.cells" :key="i" class="grid place-items-center border border-slate-400 text-4xl">{{v ?? ''}}</div>
    </div>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" class="absolute inset-0 h-full w-full">
      <path :d="Array.from(visual.mask).map((v,i)=>v==='1'?'M'+(i%visual.resolution*100/visual.resolution)+','+(Math.floor(i/visual.resolution)*100/visual.resolution)+'h'+(100/visual.resolution+.05)+'v'+(100/visual.resolution+.05)+'h-'+(100/visual.resolution+.05)+'z':'').join('')" fill="#94a3b8"/>
    </svg>
  </div>
</template>
