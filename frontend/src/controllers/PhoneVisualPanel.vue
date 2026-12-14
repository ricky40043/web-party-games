<script setup lang="ts">
import { computed } from 'vue'
import type { PhoneVisual } from '@/sdk/phone-visual'
import type { RhythmClockSample, RhythmFeedback } from '@/sdk/rhythm-clock'
import VisualCell from './VisualCell.vue'
import PhoneMoleGrid from './PhoneMoleGrid.vue'
import PhoneRhythmCanvas from './PhoneRhythmCanvas.vue'
import { usePhoneArtwork } from './phoneArtwork'
const props = defineProps<{ visual: PhoneVisual; feedback?: RhythmFeedback | null; rhythmClock?: RhythmClockSample; strike?: { lane: number; seq: number } | null }>()
const image = usePhoneArtwork(computed(() => props.visual.kind === 'grid' ? props.visual.art : undefined))
const faceBase = [[-.62,.52],[.62,.52],[0,0],[-.45,-.54],[.45,-.54]]
</script>
<template>
  <div data-testid="phone-visual-panel" class="flex min-h-0 w-full flex-col items-center gap-1 overflow-hidden px-3 py-1">
    <p v-if="visual.title" class="shrink-0 text-center text-xs font-bold text-white/80">{{ visual.title }}</p>
    <template v-if="visual.kind === 'grid'">
      <div class="grid w-full max-w-[min(320px,34vh)] gap-1" :style="{gridTemplateColumns: 'repeat(' + visual.cols + ',minmax(0,1fr))'}">
        <div v-for="(cell,i) in visual.cells" :key="i" class="aspect-square min-w-0 rounded-lg bg-white/10"><VisualCell :cell="cell" :image="image" :rows="visual.rows" :cols="visual.cols" /></div>
      </div>
    </template>
    <PhoneRhythmCanvas v-else-if="visual.kind === 'rhythm'" :visual="visual" :feedback="feedback" :clock="rhythmClock" :strike="strike" />
    <PhoneMoleGrid v-else-if="visual.kind === 'mole'" :visual="visual" />
    <div v-else-if="visual.kind === 'text'" class="rounded-xl bg-white/10 px-5 py-2 text-center text-4xl font-black" :style="{color: visual.color}">{{ visual.text }}</div>
    <div v-else-if="visual.kind === 'figures'" class="flex w-full flex-wrap items-center justify-center gap-1">
      <div v-for="(f,i) in visual.figures" :key="i" class="w-[min(18vw,90px)] rounded-lg bg-slate-100 text-center text-xs font-bold text-slate-900">
        <svg viewBox="0 0 13 13" class="w-full">
          <template v-for="(p,j) in f.parts" :key="j">
            <circle v-if="p.kind==='circle'" :cx="p.cx" :cy="p.cy" :r="p.r" :fill="p.color" />
            <rect v-else-if="p.kind==='rect'" :x="p.x" :y="p.y" :width="p.w" :height="p.h" :fill="p.color" />
            <polygon v-else :points="p.pts.map(v=>v.join(',')).join(' ')" :fill="p.color"/>
          </template>
        </svg>
        {{ f.label }}
      </div>
    </div>
    <div v-else-if="visual.kind === 'scatter'" class="flex w-full gap-2">
      <div v-for="(side,k) in visual.sides" :key="k" class="relative aspect-square flex-1 rounded-xl bg-slate-100">
        <span v-for="(p,i) in side.items" :key="i" class="absolute leading-none" :style="{left:p.x*84+8+'%',top:p.y*84+8+'%',fontSize:p.size*3+'vw',transform:'translate(-50%,-50%) rotate('+p.rotation+'rad)'}">{{side.symbol}}</span>
      </div>
    </div>
    <div v-else-if="visual.kind === 'face'" class="flex w-full justify-center gap-2">
      <div v-for="(parts,k) in [visual.target,visual.parts]" :key="k" class="w-[min(40vw,145px)] text-center text-xs">
        <svg viewBox="-1.6 -1.4 3.2 2.8" class="w-full rounded-lg bg-slate-800">
          <rect x="-1.45" y="-1.25" width="2.9" height="2.5" rx=".2" fill="#71a9bd"/>
          <circle v-for="(v,i) in parts" :key="i" :cx="faceBase[i][0]+v.x" :cy="-(faceBase[i][1]+v.y)" :r="i<2?.24:i===2?.29:.18" :fill="i<2?'#233047':i===2?'#f6b55d':'#ca466a'" :stroke="k===1&&visual.selected===i?'#facc15':'none'" stroke-width=".06"/>
        </svg>{{ k===0?'範例':'目前' }}
      </div>
    </div>
  </div>
</template>
