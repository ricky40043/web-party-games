<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'

withDefaults(
  defineProps<{
    open: boolean
    title: string
    message?: string
    icon?: string
    confirmText?: string
    cancelText?: string
    danger?: boolean
  }>(),
  { message: '', icon: '🚪', confirmText: '確定', cancelText: '取消', danger: false },
)
const emit = defineEmits<{ confirm: []; cancel: [] }>()

const onKey = (e: KeyboardEvent) => e.key === 'Escape' && emit('cancel')
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <Transition name="dlg">
    <div v-if="open" class="fixed inset-0 z-[75] flex items-center justify-center bg-black/65 p-6 backdrop-blur-sm" data-testid="confirm-dialog" @click.self="emit('cancel')">
      <div class="w-full max-w-sm animate-pop-in rounded-[2rem] border border-white/15 bg-[#2a1d5c] p-6 text-center shadow-2xl">
        <div class="text-5xl">{{ icon }}</div>
        <h2 class="mt-3 text-xl font-black">{{ title }}</h2>
        <p v-if="message" class="mt-2 text-sm leading-relaxed text-white/75">{{ message }}</p>
        <div class="mt-6 flex flex-col gap-2.5">
          <button
            data-testid="confirm-yes"
            class="btn py-3.5 text-lg"
            :class="danger ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/30 hover:bg-rose-400' : 'bg-party-400 text-[#2a1a00] hover:bg-party-300'"
            @click="emit('confirm')"
          >
            {{ confirmText }}
          </button>
          <button data-testid="confirm-no" class="btn-ghost py-3 text-base" @click="emit('cancel')">{{ cancelText }}</button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.dlg-enter-active,
.dlg-leave-active {
  transition: opacity 0.2s ease;
}
.dlg-enter-from,
.dlg-leave-to {
  opacity: 0;
}
</style>
