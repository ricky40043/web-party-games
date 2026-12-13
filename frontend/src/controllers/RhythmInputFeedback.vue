<script setup lang="ts">
import { ref } from 'vue'

type Point = { x: number; y: number }
type Effect = { id: number; point: Point; color: string; hit: boolean }
const center = { x: 50, y: 50 }
const effects = ref<Effect[]>([])
const badge = ref<{ id: number; label: string; color: string; grade?: string }>()
let serial = 0
let lastJudgment = -Infinity
let lastSuccess = -Infinity
const colors: Record<string, string> = {
  'perfect+': '#ffe48c', perfect: '#ffe48c', great: '#84ffcf', good: '#91e9ff', miss: '#ff8e9e',
}

function ripple(point: Point, color: string, hit: boolean) {
  effects.value = [...effects.value.slice(-11), { id: ++serial, point, color, hit }]
}

function remove(id: number) {
  effects.value = effects.value.filter(effect => effect.id !== id)
}

function input(point = center, label = '已觸碰') {
  ripple(point, '#b0f2ff', false)
  if (performance.now() - lastJudgment >= 270) badge.value = { id: ++serial, label, color: '#c7f6ff' }
}

function judgment(grade: string, point = center, label = grade.toUpperCase()) {
  const now = performance.now()
  ripple(point, colors[grade] ?? colors.good, grade !== 'miss')
  // An expired note must not bury a successful press that just landed.
  if (grade === 'miss' && now - lastSuccess < 350) return
  lastJudgment = now
  if (grade !== 'miss') lastSuccess = now
  badge.value = { id: ++serial, label, color: colors[grade] ?? colors.good, grade }
}

function reset() {
  effects.value = []
  badge.value = undefined
  lastJudgment = lastSuccess = -Infinity
}

defineExpose({ input, judgment, reset })
</script>

<template>
  <div class="feedback" aria-hidden="true">
    <span v-for="effect in effects" :key="effect.id" class="ripple" :class="{ hit: effect.hit }"
      :style="{ left: effect.point.x + '%', top: effect.point.y + '%', '--flash': effect.color }"
      @animationend="remove(effect.id)" />
    <span v-if="badge" :key="badge.id" class="badge" :style="{ '--flash': badge.color }"
      :data-grade="badge.grade" data-testid="rhythm-input-feedback"
      @animationend="event => { if (event.target === event.currentTarget && badge) badge = undefined }">{{ badge.label }}</span>
  </div>
</template>

<style scoped>
.feedback{position:absolute;inset:0;z-index:3;pointer-events:none;overflow:hidden}
.ripple{position:absolute;width:26px;height:26px;border:3px solid var(--flash);border-radius:50%;background:radial-gradient(circle,var(--flash),transparent 67%);box-shadow:0 0 8px var(--flash);animation:pulse .35s ease-out both}
.ripple.hit{width:37px;height:37px;animation-duration:.49s}
.badge{position:absolute;top:3%;left:50%;translate:-50% 0;padding:4px 10px;border-radius:9px;background:#061324f5;border:1px solid var(--flash);color:var(--flash);font-size:clamp(12px,3.7vw,19px);font-weight:900;line-height:1.15;white-space:nowrap;box-shadow:0 0 10px #051223;animation:announce .58s ease-out both}
@keyframes pulse{0%{transform:translate(-50%,-50%) scale(.35);opacity:1}65%{opacity:.75}100%{transform:translate(-50%,-50%) scale(1.85);opacity:0}}
@keyframes announce{0%,78%{opacity:1}100%{opacity:0}}
@media(prefers-reduced-motion:reduce){.ripple{animation-name:steady}@keyframes steady{0%,70%{transform:translate(-50%,-50%);opacity:1}100%{transform:translate(-50%,-50%);opacity:0}}}
</style>
