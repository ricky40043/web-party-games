<script setup lang="ts">
import { computed, ref } from 'vue'
import { motionSupport, requestMotionPermission, vibrate } from '@/controllers/motion'
import { isTouchDevice, phonePreferences, savePhonePreferences } from '@/controllers/phone-preferences'

const supportsMotion = [motionSupport(), motionSupport(true)].some(support => support === 'ok' || support === 'needs-permission')
const supportsVibration = typeof navigator.vibrate === 'function'
const show = isTouchDevice() && (supportsMotion || supportsVibration)
const editing = ref(false)
const busy = ref(false)
const motion = ref(false)
const vibration = ref(false)
const notice = ref('')
const open = computed(() => !phonePreferences.value || editing.value)

function edit() {
  motion.value = supportsMotion && (phonePreferences.value?.motion ?? false)
  vibration.value = supportsVibration && (phonePreferences.value?.vibration ?? false)
  editing.value = true
}

async function apply(enableMotion: boolean, enableVibration: boolean) {
  busy.value = true
  notice.value = ''
  savePhonePreferences({ motion: enableMotion, vibration: enableVibration })
  if (enableVibration) vibrate(20)
  if (enableMotion) {
    const [motionAllowed, orientationAllowed] = await Promise.all([
      requestMotionPermission(),
      requestMotionPermission(true),
    ])
    if (!motionAllowed && !orientationAllowed) notice.value = '未取得體感權限，遊戲會使用觸控操作。'
    else if (!motionAllowed || !orientationAllowed) notice.value = '部分體感功能無法使用，對應遊戲會改用觸控。'
  }
  editing.value = false
  busy.value = false
}
</script>

<template>
  <section v-if="show" aria-label="手機控制器設定">
    <fieldset v-if="open || busy" class="card flex flex-col gap-2.5 !p-3" :disabled="busy">
      <h2 class="text-sm font-black text-white">遊戲時要開啟哪些功能？</h2>
      <label v-if="supportsMotion" class="flex min-h-10 items-center gap-2.5 text-sm text-white/90">
        <input v-model="motion" type="checkbox" class="h-5 w-5 accent-amber-400" />
        體感操作（搖晃、揮動或傾斜手機）
      </label>
      <label v-if="supportsVibration" class="flex min-h-10 items-center gap-2.5 text-sm text-white/90">
        <input v-model="vibration" type="checkbox" class="h-5 w-5 accent-amber-400" />
        手機震動回饋
      </label>
      <p v-else class="text-xs text-white/65">目前的瀏覽器不支援網頁震動。</p>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="btn-primary min-h-11 flex-1 !px-3 !py-2 text-sm" @click="apply(motion, vibration)">
          {{ busy ? '等待瀏覽器授權…' : '套用設定' }}
        </button>
        <button v-if="!phonePreferences" type="button" class="btn-ghost min-h-11 !px-3 !py-2 text-sm" @click="apply(false, false)">先用觸控</button>
      </div>
    </fieldset>
    <div v-else class="flex flex-wrap items-center gap-x-3">
      <button type="button" class="min-h-11 px-1 text-sm font-bold text-white/80 underline" @click="edit">手機控制器設定</button>
      <p v-if="notice" role="status" class="text-xs text-amber-200">{{ notice }}</p>
    </div>
  </section>
</template>
