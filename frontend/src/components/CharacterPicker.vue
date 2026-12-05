<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { CHARACTERS, CHARACTER_GROUPS, characterGroup } from '@/players'

const props = withDefaults(defineProps<{ modelValue: string; allowRandom?: boolean; testPrefix?: string }>(), {
  allowRandom: false,
  testPrefix: 'character',
})
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const group = ref(characterGroup(props.modelValue))
const visible = computed(() => Object.entries(CHARACTERS).filter(([id]) => characterGroup(id) === group.value))
watch(() => props.modelValue, id => { if (id) group.value = characterGroup(id) })
</script>

<template>
  <fieldset class="min-w-0">
    <legend class="mb-2 text-sm font-black tracking-wide text-white/80">🐾 選擇角色</legend>
    <button
      v-if="allowRandom"
      type="button"
      :data-testid="testPrefix + '-random'"
      :aria-pressed="!modelValue"
      class="mb-2 w-full rounded-xl border px-3 py-2 text-sm font-bold"
      :class="!modelValue ? 'border-party-300 bg-party-400 text-[#2a1a00]' : 'border-white/20 bg-white/10'"
      @click="emit('update:modelValue', '')"
    >🎲 隨機分配</button>
    <div class="mb-2 flex flex-wrap gap-1.5" aria-label="角色系列">
      <button v-for="series in CHARACTER_GROUPS" :key="series" type="button"
        :data-testid="testPrefix + '-group-' + series"
        :aria-pressed="group === series"
        class="rounded-lg border px-2 py-1.5 text-xs font-bold"
        :class="group === series ? 'border-party-300 bg-white/20' : 'border-white/15 bg-white/5'"
        @click="group = series">{{ series }}</button>
    </div>
    <p v-if="modelValue && CHARACTERS[modelValue]" class="mb-2 text-xs text-white/75">已選擇：{{ CHARACTERS[modelValue].label }}</p>
    <div class="grid grid-cols-4 gap-2 sm:grid-cols-6">
      <button
        v-for="[id, c] in visible"
        :key="id"
        type="button"
        :data-testid="testPrefix + '-' + id"
        :aria-pressed="modelValue === id"
        class="flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl border py-2.5 transition active:scale-95"
        :class="modelValue === id ? 'border-party-300 bg-party-400 text-[#2a1a00] shadow-md' : 'border-transparent bg-white/10 text-white hover:bg-white/20'"
        @click="emit('update:modelValue', id as string)"
      >
        <span class="text-3xl leading-none" aria-hidden="true" :style="c.swatch ? { background: c.swatch, borderRadius: '50%', padding: '4px' } : undefined">{{ c.emoji }}</span>
        <span class="text-[11px] font-bold leading-tight">{{ c.label }}</span>
      </button>
    </div>
  </fieldset>
</template>
