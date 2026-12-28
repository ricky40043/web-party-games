<script setup lang="ts">
import { isTouchDevice, phoneSetupRequested } from './phone-preferences'

const touchDevice = isTouchDevice()
defineProps<{
  active: boolean
  checking: boolean
  fallback: boolean
  message: string
  canUseMotion: boolean
  safetyNotice?: boolean
  compact?: boolean
  verb: string
}>()
defineEmits<{ enable: []; fallback: [on: boolean] }>()
</script>

<template>
  <div class="pad-surface flex h-full w-full flex-col">
    <div
      v-if="safetyNotice && !fallback"
      class="mx-3 text-center font-bold text-amber-100"
      :class="compact ? 'mt-1 rounded-xl bg-amber-400/20 px-2.5 py-1 text-[11px] leading-tight' : 'mx-4 mt-2 rounded-2xl bg-amber-400/20 px-4 py-2 text-sm'"
    >
      ⚠️ 請握緊手機、手腕繞上繩子更安全，並和旁邊的人保持一個手臂以上的距離
    </div>
    <div
      v-if="message"
      class="mx-3 text-center"
      :class="compact ? 'mt-1 rounded-xl bg-sky-400/20 px-2.5 py-1 text-xs leading-tight' : 'mx-4 mt-2 rounded-2xl bg-sky-400/20 px-4 py-2 text-sm'"
    >{{ message }}</div>

    <div class="relative min-h-0 flex-1">
      <slot v-if="fallback" name="fallback" />
      <div v-else-if="!active" class="flex h-full flex-col items-center justify-center text-center" :class="compact ? 'gap-2 p-2' : 'gap-5 p-6'">
        <div :class="compact ? 'text-3xl' : 'text-6xl'">📳</div>
        <p class="font-bold" :class="compact ? 'text-sm' : 'text-lg'">這款遊戲要{{ verb }}手機</p>
        <p v-if="checking" role="status" class="text-white/75" :class="compact ? 'text-xs' : 'text-sm'">正在確認手機感測器…</p>
        <button v-else data-testid="enable-motion" class="btn-primary w-full max-w-xs" :class="compact ? 'py-2.5 text-base' : 'py-5 text-xl'" @click="$emit('enable')">啟用體感</button>
      </div>
      <slot v-else />
    </div>

    <div class="flex flex-wrap justify-center gap-2" :class="compact ? 'pb-1 pt-0.5' : 'pb-2 pt-1'">
      <button
        v-if="canUseMotion"
        data-testid="toggle-fallback"
        class="rounded-full bg-white/10 text-white/80"
        :class="compact ? 'px-3 py-1 text-xs' : 'px-4 py-1.5 text-sm'"
        @click="$emit('fallback', !fallback)"
      >
        {{ fallback ? '改用體感' : '改用按鍵操作' }}
      </button>
      <button v-if="touchDevice && fallback" type="button" class="rounded-full bg-white/10 px-4 py-1.5 text-sm text-white/80" @click="phoneSetupRequested = true">手機控制器設定</button>
    </div>
  </div>
</template>
