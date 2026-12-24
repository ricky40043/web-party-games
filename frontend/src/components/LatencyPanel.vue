<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { inputLatency } from '@/sdk/latency'
import { useSocketStore } from '@/stores/socket'

const socket = useSocketStore()
const stats = ref(inputLatency.percentiles())
const direct = ref(socket.directCount())
const t = setInterval(() => {
  stats.value = inputLatency.percentiles()
  direct.value = socket.directCount()
}, 1000)
onBeforeUnmount(() => clearInterval(t))
</script>

<template>
  <div class="rounded-2xl bg-black/70 px-4 py-3 font-mono text-sm" data-testid="latency-panel">
    <div class="font-bold text-party-300">輸入延遲（手機→主畫面，實測）</div>
    <div>樣本 {{ stats.n }}　p50 {{ stats.p50.toFixed(0) }}ms　p95 {{ stats.p95.toFixed(0) }}ms　p99 {{ stats.p99.toFixed(0) }}ms</div>
    <div data-testid="direct-count">直連手機 {{ direct }} 支（其餘走伺服器）</div>
    <div class="text-white/60">主畫面↔伺服器 RTT {{ socket.rtt }}ms（含時鐘校正誤差）</div>
  </div>
</template>
