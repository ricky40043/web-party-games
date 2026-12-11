<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { motionSupport, requestMotionPermission, subscribeMotion, vibrate } from '@/controllers/motion'
import { phonePreferences, phoneSetupRequested, savePhonePreferences } from '@/controllers/phone-preferences'

const dialog = ref<HTMLDialogElement | null>(null)
const windowIsSecure = window.isSecureContext
const supportsMotion = [motionSupport(), motionSupport(true)].some(support => support === 'ok' || support === 'needs-permission')
const supportsVibration = typeof navigator.vibrate === 'function'
const motion = ref(false)
const vibration = ref(false)
const checking = ref(false)
const savedHere = ref(false)
const shakeStatus = ref('')
const tiltStatus = ref('')
const vibrationStatus = ref('')
let attempt = 0
let stopProbe: (() => void) | undefined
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
  attempt++
  stopProbe?.()
  checking.value = false
  savedHere.value = false
  shakeStatus.value = tiltStatus.value = vibrationStatus.value = ''
  dialog.value?.close()
  phoneSetupRequested.value = false
}

function skip() {
  if (firstVisit.value) savePhonePreferences({ motion: false, vibration: false })
  close()
}

async function confirm() {
  const current = ++attempt
  stopProbe?.()
  phoneSetupRequested.value = true
  savePhonePreferences({ motion: motion.value, vibration: vibration.value })
  savedHere.value = true
  shakeStatus.value = tiltStatus.value = vibrationStatus.value = ''
  if (vibration.value) testVibration()
  if (!motion.value) return

  checking.value = true
  shakeStatus.value = tiltStatus.value = '等待感測器…'
  // 重新按下設定時請瀏覽器確認目前的授權，舊分頁紀錄可能已失效。
  const [motionAllowed, orientationAllowed] = await Promise.all([
    requestMotionPermission(false, true),
    requestMotionPermission(true, true),
  ])
  if (current !== attempt) return
  probeMotion(motionAllowed, orientationAllowed)
}

function testVibration() {
  vibrationStatus.value = vibrate([120, 80, 120])
    ? '已送出兩次短震動。若沒感覺，請檢查手機的震動設定。'
    : '瀏覽器未接受震動。請確認裝置支援且已開啟震動。'
}

function probeMotion(motionAllowed: boolean, orientationAllowed: boolean) {
  let moved = !motionAllowed
  let tilted = !orientationAllowed
  let origin: { beta: number; gamma: number } | undefined
  shakeStatus.value = motionAllowed ? '請輕晃手機' : '未取得動作感測權限'
  tiltStatus.value = orientationAllowed ? '請向左右傾斜手機' : '未取得方向感測權限'
  if (moved && tilted) { checking.value = false; return }

  const shake = motionAllowed ? subscribeMotion(sample => {
    if (moved || (Math.hypot(sample.x, sample.y, sample.z) < 0.3 && (sample.rotation ?? 0) < 5)) return
    moved = true
    shakeStatus.value = '已偵測到晃動'
    if (tilted) stopProbe?.()
  }) : null
  const tilt = orientationAllowed ? subscribeMotion(() => {}, (beta, gamma) => {
    origin ??= { beta, gamma }
    if (tilted || Math.abs(beta - origin.beta) + Math.abs(gamma - origin.gamma) < 3) return
    tilted = true
    tiltStatus.value = '已偵測到傾斜'
    if (moved) stopProbe?.()
  }) : null
  const timeout = setTimeout(() => {
    if (!moved) shakeStatus.value = shake?.receiving() ? '有收到資料，未偵測到晃動' : '沒有收到動作感測資料'
    if (!tilted) tiltStatus.value = tilt?.receiving() ? '有收到資料，未偵測到傾斜' : '沒有收到方向感測資料'
    stopProbe?.()
  }, 5000)
  stopProbe = () => {
    clearTimeout(timeout)
    shake?.stop()
    tilt?.stop()
    checking.value = false
    stopProbe = undefined
  }
}

function changeOptions() {
  savedHere.value = false
  shakeStatus.value = tiltStatus.value = vibrationStatus.value = ''
}

onBeforeUnmount(() => { attempt++; stopProbe?.() })
</script>

<template>
  <Teleport to="body">
    <dialog v-if="open" ref="dialog" data-testid="phone-controller-setup" aria-labelledby="phone-setup-title"
      class="fixed inset-0 m-auto w-11/12 max-w-sm rounded-3xl border border-white/20 bg-[#2a1d5c] p-5 text-white shadow-2xl backdrop:bg-black/70"
      @cancel.prevent="skip">
      <h2 id="phone-setup-title" class="text-xl font-black">要開啟手機體感與震動嗎？</h2>
      <p class="mt-2 text-sm leading-relaxed text-white/75">設定一次，後續遊戲會自動沿用。</p>
      <fieldset class="mt-4 flex flex-col gap-2" aria-label="控制器功能" :disabled="checking" @change="changeOptions">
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
      <div v-if="shakeStatus || vibrationStatus" class="mt-3 space-y-1 text-sm text-white/85" role="status">
        <p v-if="shakeStatus">晃動：{{ shakeStatus }}</p>
        <p v-if="tiltStatus">傾斜：{{ tiltStatus }}</p>
        <p v-if="vibrationStatus">{{ vibrationStatus }}</p>
        <button v-if="vibrationStatus" type="button" class="min-h-10 font-bold underline" @click="testVibration">再試震動</button>
      </div>
      <div class="mt-5 flex flex-wrap gap-2">
        <button v-if="supportsMotion || supportsVibration" type="button" class="btn-primary min-h-11 flex-1 !px-3 !py-2 text-sm" :disabled="checking" @click="confirm">
          {{ checking ? '正在測試…' : savedHere ? '重新測試' : '儲存並測試' }}
        </button>
        <button type="button" class="btn-ghost min-h-11 flex-1 !px-3 !py-2 text-sm" @click="skip">{{ firstVisit ? '先用觸控' : savedHere ? '完成' : '取消' }}</button>
      </div>
    </dialog>
  </Teleport>
</template>
