<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { motionSupport, requestMotionPermission, vibrate } from '@/controllers/motion'
import { phonePreferences, phoneSetupRequested, savePhonePreferences } from '@/controllers/phone-preferences'
import { useUIStore } from '@/stores/ui'

const ui = useUIStore()
const dialog = ref<HTMLDialogElement | null>(null)
const windowIsSecure = window.isSecureContext
const supportsMotion = [motionSupport(), motionSupport(true)].some(support => support === 'ok' || support === 'needs-permission')
const supportsVibration = typeof navigator.vibrate === 'function'
const motion = ref(false)
const vibration = ref(false)
const firstVisit = computed(() => !phonePreferences.value?.confirmed)
const open = computed(() => firstVisit.value || phoneSetupRequested.value)

watch(dialog, element => {
  if (!element) return
  const saved = phonePreferences.value
  motion.value = supportsMotion && (!saved?.confirmed || saved.motion)
  vibration.value = supportsVibration && (!saved?.confirmed || saved.vibration)
  element.showModal()
}, { flush: 'post' })

function close() {
  dialog.value?.close()
  phoneSetupRequested.value = false
}

function skip() {
  if (firstVisit.value) savePhonePreferences({ motion: false, vibration: false })
  close()
}

async function confirm() {
  savePhonePreferences({ motion: motion.value, vibration: vibration.value })
  if (vibration.value) vibrate(20)
  // 在同一個點擊中開始兩個權限請求，再關閉站內視窗。
  const permissions = motion.value && Promise.all([requestMotionPermission(), requestMotionPermission(true)])
  close()
  if (!permissions) return
  const [motionAllowed, orientationAllowed] = await permissions
  if (!motionAllowed && !orientationAllowed) ui.showWarning('未取得體感權限，遊戲會使用觸控操作。')
  else if (!motionAllowed || !orientationAllowed) ui.showWarning('部分體感功能無法使用，對應遊戲會改用觸控。')
}
</script>

<template>
  <Teleport to="body">
    <dialog v-if="open" ref="dialog" data-testid="phone-controller-setup" aria-labelledby="phone-setup-title"
      class="fixed inset-0 m-auto w-11/12 max-w-sm rounded-3xl border border-white/20 bg-[#2a1d5c] p-5 text-white shadow-2xl backdrop:bg-black/70"
      @cancel.prevent="skip">
      <h2 id="phone-setup-title" class="text-xl font-black">要開啟手機體感與震動嗎？</h2>
      <p class="mt-2 text-sm leading-relaxed text-white/75">設定一次，後續遊戲會自動沿用。</p>
      <fieldset class="mt-4 flex flex-col gap-2" aria-label="控制器功能">
        <label v-if="supportsMotion" class="flex min-h-11 items-center gap-3 text-sm font-bold">
          <input v-model="motion" type="checkbox" class="h-5 w-5 shrink-0 accent-amber-400" />
          體感操作（搖晃、揮動或傾斜手機）
        </label>
        <p v-else class="text-sm text-white/70">{{ windowIsSecure ? '目前的瀏覽器不支援體感操作。' : '請透過 HTTPS 開啟頁面才能使用體感。' }}</p>
        <label v-if="supportsVibration" class="flex min-h-11 items-center gap-3 text-sm font-bold">
          <input v-model="vibration" type="checkbox" class="h-5 w-5 shrink-0 accent-amber-400" />
          手機震動回饋
        </label>
        <p v-else class="text-sm text-white/70">目前的瀏覽器不支援網頁震動。</p>
      </fieldset>
      <div class="mt-5 flex flex-wrap gap-2">
        <button v-if="supportsMotion || supportsVibration" type="button" class="btn-primary min-h-11 flex-1 !px-3 !py-2 text-sm" @click="confirm">
          {{ motion || vibration ? '啟用所選功能' : '儲存設定' }}
        </button>
        <button type="button" class="btn-ghost min-h-11 flex-1 !px-3 !py-2 text-sm" @click="skip">{{ firstVisit ? '先用觸控' : '取消' }}</button>
      </div>
    </dialog>
  </Teleport>
</template>
