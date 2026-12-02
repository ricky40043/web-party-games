<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ROOM_CODE_LENGTH, sanitizeRoomCode } from '@/utils/roomCode'

const props = defineProps<{ modelValue: string; testid?: string; autofocus?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: string]; submit: [] }>()

const el = ref<HTMLInputElement | null>(null)
const focused = ref(false)
const digits = computed(() => props.modelValue.split(''))
const active = computed(() => Math.min(props.modelValue.length, ROOM_CODE_LENGTH - 1))

function onInput(e: Event) {
  const input = e.target as HTMLInputElement
  const clean = sanitizeRoomCode(input.value)
  input.value = clean
  emit('update:modelValue', clean)
}

onMounted(() => {
  if (props.autofocus) el.value?.focus()
})
defineExpose({ focus: () => el.value?.focus() })
</script>

<template>
  <div class="relative mx-auto w-full max-w-[20rem]">
    <div class="grid grid-cols-4 gap-3" aria-hidden="true">
      <div
        v-for="i in ROOM_CODE_LENGTH"
        :key="i"
        class="relative grid aspect-[4/5] place-items-center rounded-2xl border-2 text-5xl font-black shadow-inner transition-all duration-150"
        :class="
          focused && active === i - 1
            ? 'scale-105 border-party-400 bg-white/20 ring-4 ring-party-400/30'
            : digits[i - 1]
              ? 'border-white/50 bg-white/15'
              : 'border-white/20 bg-black/25'
        "
      >
        <span v-if="digits[i - 1]" class="animate-pop-in text-white">{{ digits[i - 1] }}</span>
        <span v-else-if="focused && active === i - 1" class="h-9 w-0.5 animate-pulse rounded bg-party-300" />
        <span v-else class="text-white/20">·</span>
      </div>
    </div>
    <!-- 真正接收輸入的欄位：透明、蓋在方格上，點方格就會叫出數字鍵盤，也能貼上 -->
    <input
      ref="el"
      :value="modelValue"
      :data-testid="testid"
      type="text"
      inputmode="numeric"
      pattern="[0-9]*"
      autocomplete="one-time-code"
      :maxlength="ROOM_CODE_LENGTH"
      aria-label="4 碼房號"
      class="absolute inset-0 h-full w-full cursor-pointer bg-transparent text-[16px] text-transparent caret-transparent opacity-0 outline-none"
      @input="onInput"
      @focus="focused = true"
      @blur="focused = false"
      @keyup.enter="emit('submit')"
    />
  </div>
</template>
