<script setup lang="ts">
import { computed } from 'vue'
import type { PhoneVisual, Point } from '@/sdk/phone-visual'
const props = defineProps<{ visual: PhoneVisual; stroke: Point[] }>()
const linked = computed(() => { const v=props.visual; return v.kind==='stars' ? v.linked.map(i=>v.points[i]).filter(Boolean) : [] })
/** 星空寬（高固定 100）；照原比例置中，不拉伸 */
const starW = computed(() => props.visual.kind==='stars' ? (props.visual.aspect ?? 1) * 100 : 100)
const starPath = (pts: Point[]) => pts.map(p => (p.x*starW.value)+','+(p.y*100)).join(' ')
const path = (pts: Point[]) => pts.map(p => (p.x*100)+','+(p.y*100)).join(' ')

// 先在 script 縮窄 union，再將穩定的區域變數交給 callback。
// Vue template 中的 props 型別縮窄不一定會保留到 map callback。
const scratchMaskPath = computed(() => {
  const visual = props.visual
  if (visual.kind !== 'scratch') return ''
  const { mask, resolution } = visual
  if (resolution <= 0) return ''
  const step = 100 / resolution
  const size = step + .05
  return Array.from(mask).map((v, i) => {
    if (v !== '1') return ''
    const x = (i % resolution) * step
    const y = Math.floor(i / resolution) * step
    return 'M' + x + ',' + y + 'h' + size + 'v' + size + 'h-' + size + 'z'
  }).join('')
})
</script>
<template>
  <svg v-if="visual.kind==='draw'" viewBox="0 0 100 100" preserveAspectRatio="none" class="pointer-events-none absolute inset-0 h-full w-full">
    <polyline :points="path(stroke)" fill="none" stroke="#fde047" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>
  <svg v-else-if="visual.kind==='stars'" data-testid="star-field" :viewBox="'0 0 '+starW+' 100'" preserveAspectRatio="xMidYMid meet" class="pointer-events-none absolute inset-0 h-full w-full">
    <rect :width="starW" height="100" rx="3" fill="#0b1636" stroke="#334a7a" stroke-width=".6"/>
    <polyline :points="starPath(linked)" fill="none" stroke="#facc15" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    <g v-for="(p,i) in visual.points" :key="i">
      <circle v-if="p.lit" :cx="p.x*starW" :cy="p.y*100" r="5" fill="#facc15" opacity=".25"/>
      <circle :cx="p.x*starW" :cy="p.y*100" :r="p.lit?3.2:p.mark?3:2.4" :fill="p.lit?'#facc15':p.mark?'#4ade80':'#dbeafe'" />
      <text v-if="p.mark" :x="p.x*starW" :y="p.y*100-3.9" fill="white" font-size="3.8" text-anchor="middle">{{p.mark}}</text>
    </g>
    <text v-if="linked.length" :x="starW/2" y="97" fill="#facc15" font-size="4" text-anchor="middle">已連 {{linked.length}} 顆</text>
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
      <path :d="scratchMaskPath" fill="#94a3b8"/>
    </svg>
  </div>
</template>
