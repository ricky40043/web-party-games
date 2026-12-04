<script setup lang="ts">
import { computed } from 'vue'
import type { PhoneVisual, Point } from '@/sdk/phone-visual'
const props = defineProps<{ visual: PhoneVisual; stroke: Point[] }>()
const linked = computed(() => { const v=props.visual; return v.kind==='stars' ? v.linked.map(i=>v.points[i]).filter(Boolean) : [] })
const path = (pts: Point[]) => pts.map(p => (p.x*100)+','+(p.y*100)).join(' ')
</script>
<template>
  <svg v-if="visual.kind==='draw'" viewBox="0 0 100 100" preserveAspectRatio="none" class="pointer-events-none absolute inset-0 h-full w-full">
    <polyline :points="path(stroke)" fill="none" stroke="#fde047" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>
  <svg v-else-if="visual.kind==='stars'" viewBox="0 0 100 100" preserveAspectRatio="none" class="pointer-events-none absolute inset-0 h-full w-full bg-slate-950">
    <polyline :points="path(linked)" fill="none" stroke="#facc15" stroke-width="1.1"/>
    <g v-for="(p,i) in visual.points" :key="i">
      <circle :cx="p.x*100" :cy="p.y*100" :r="p.mark?2.8:1.7" :fill="p.lit?'#facc15':p.mark?'#4ade80':'#dbeafe'" />
      <text v-if="p.mark" :x="p.x*100" :y="p.y*100-3.7" fill="white" font-size="3.8" text-anchor="middle">{{p.mark}}</text>
    </g>
  </svg>
  <svg v-else-if="visual.kind==='cookie'" viewBox="0 0 100 100" preserveAspectRatio="none" class="pointer-events-none absolute inset-0 h-full w-full">
    <circle cx="50" cy="50" r="49" fill="#edb568" stroke="#a05b24" stroke-width="2"/>
    <polyline v-for="(cut,i) in visual.cuts" :key="i" :points="path(cut)" stroke="#784218" stroke-width="2" fill="none"/>
    <g v-for="(p,i) in visual.markers" :key="i"><circle :cx="p.x*100" :cy="p.y*100" :r="p.own?4:3" :fill="p.color" :stroke="p.own?'white':'#50321c'" stroke-width="1.2"/><text :x="p.x*100" :y="p.y*100-5" fill="#40240d" font-size="3.5" text-anchor="middle">{{p.name}}</text></g>
  </svg>
  <div v-else-if="visual.kind==='price'" class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 p-3">
    <span class="text-6xl">{{visual.symbol}}</span><strong>{{visual.title}}</strong><span class="text-xs">{{visual.detail}}</span>
    <strong class="text-2xl text-yellow-300">{{visual.value}}</strong>
    <div class="relative h-3 w-full rounded-full bg-slate-500"><span class="absolute top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full bg-yellow-300" :style="{left:visual.position*100+'%'}"/></div>
    <div class="flex w-full justify-between text-xs"><span>NT$0</span><span>{{visual.max}}</span></div>
    <span class="text-xs">左右拖曳，放開鎖定</span>
  </div>
  <div v-else-if="visual.kind==='scratch'" class="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
    <div class="absolute inset-0 grid grid-cols-3 grid-rows-3 bg-slate-200">
      <div v-for="(v,i) in visual.cells" :key="i" class="grid place-items-center border border-slate-400 text-4xl">{{v ?? ''}}</div>
    </div>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" class="absolute inset-0 h-full w-full">
      <path :d="Array.from(visual.mask).map((v,i)=>v==='1'?'M'+(i%visual.resolution*100/visual.resolution)+','+(Math.floor(i/visual.resolution)*100/visual.resolution)+'h'+(100/visual.resolution+.05)+'v'+(100/visual.resolution+.05)+'h-'+(100/visual.resolution+.05)+'z':'').join('')" fill="#94a3b8"/>
    </svg>
  </div>
</template>
