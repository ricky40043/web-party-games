<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, ref, watch } from 'vue'
import { CHARACTERS, CHARACTER_GROUPS, characterGroup } from '@/players'

const props = withDefaults(defineProps<{ modelValue: string; allowRandom?: boolean; testPrefix?: string }>(), {
  allowRandom: false,
  testPrefix: 'character',
})
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const group = ref(characterGroup(props.modelValue))
const query = ref('')
const CharacterScene = defineAsyncComponent(() => import('./CharacterScene.vue'))
const pending = ref('')
const confirmButton = ref<HTMLButtonElement|null>(null)
let origin:HTMLElement|null=null
async function previewCharacter(id:string,event:MouseEvent) { origin=event.currentTarget as HTMLElement;pending.value=id;await nextTick();confirmButton.value?.focus() }
async function closePreview() { pending.value='';await nextTick();origin?.focus();origin=null }
function confirmSelection() { if(pending.value)emit('update:modelValue',pending.value);void closePreview() }
const visible = computed(() => Object.entries(CHARACTERS).filter(([id,c]) => {
  const q=query.value.trim().toLowerCase()
  return q ? [id,c.label,characterGroup(id)].some(s=>s.toLowerCase().includes(q)) : characterGroup(id) === group.value
}))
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
    <input v-model="query" type="search" class="field mb-2 w-full text-sm" placeholder="搜尋角色或動漫系列" :data-testid="testPrefix + '-search'" />
    <div class="mb-2 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto" aria-label="角色系列">
      <button v-for="series in CHARACTER_GROUPS" :key="series" type="button"
        :data-testid="testPrefix + '-group-' + series"
        :aria-pressed="group === series"
        class="rounded-lg border px-2 py-1.5 text-xs font-bold"
        :class="group === series ? 'border-party-300 bg-white/20' : 'border-white/15 bg-white/5'"
        @click="group = series; query = ''">{{ series }}</button>
    </div>
    <p v-if="modelValue && CHARACTERS[modelValue]" class="mb-2 text-xs text-white/75">已選擇：{{ CHARACTERS[modelValue].label }}</p>
    <p v-if="!visible.length" class="py-4 text-center text-sm text-white/60">沒有符合的角色</p>
    <div class="grid max-h-72 grid-cols-4 gap-2 overflow-y-auto sm:grid-cols-6">
      <button
        v-for="[id, c] in visible"
        :key="id"
        type="button"
        :data-testid="testPrefix + '-' + id"
        :aria-pressed="modelValue === id"
        class="flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl border py-2.5 transition active:scale-95"
        :class="modelValue === id ? 'border-party-300 bg-party-400 text-[#2a1a00] shadow-md' : 'border-transparent bg-white/10 text-white hover:bg-white/20'"
        @click="previewCharacter(id,$event)"
      >
        <span class="text-3xl leading-none" aria-hidden="true" :style="c.swatch ? { background: c.swatch, borderRadius: '50%', padding: '4px' } : undefined">{{ c.emoji }}</span>
        <span class="text-[11px] font-bold leading-tight">{{ c.label }}</span>
      </button>
    </div>
    <Teleport to="body">
      <div v-if="pending" role="dialog" aria-modal="true" aria-label="角色詳細預覽" data-testid="character-preview"
        class="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-black/80 p-4" @keydown.esc.prevent.stop="closePreview">
        <section class="card flex w-full max-w-md flex-col gap-3 p-4">
          <h2 class="text-center text-2xl font-black">{{ CHARACTERS[pending]?.label }}</h2>
          <p class="text-center text-xs text-white/70">{{ characterGroup(pending) }}・拖曳旋轉角色</p>
          <CharacterScene :key="pending" :preview="pending" class="h-64 w-full rounded-xl" />
          <button type="button" ref="confirmButton" data-testid="confirm-character" class="btn-primary py-3" @click="confirmSelection">確認選角</button>
          <button type="button" data-testid="cancel-character" class="btn-ghost py-2" @click="closePreview">返回，不更改</button>
        </section>
      </div>
    </Teleport>
  </fieldset>
</template>
