import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { motionSupport, pendingMotionPermission, requestMotionPermission, subscribeMotion, type MotionSample } from './motion'
import { phonePreferences } from './phone-preferences'

/**
 * 體感控制器共用的開關流程：
 * 檢查支援 → （iOS）在點擊中要權限 → 訂閱 → 1.5 秒內沒有收到任何資料就判定不支援
 * 任何一步失敗都自動切到觸控替代，玩家也可以隨時手動切換。
 */
export function useMotionGate(onSample: (s: MotionSample) => void, onOrientation?: (beta: number, gamma: number) => void) {
  const needOrientation = Boolean(onOrientation)
  const support = motionSupport(needOrientation)
  const motionChoice = computed(() => phonePreferences.value?.motion)
  const canUseMotion = computed(() => motionChoice.value !== false && (support === 'ok' || support === 'needs-permission'))
  const fallback = ref(!canUseMotion.value)
  const active = ref(false)
  const deniedMessage = '沒有取得體感權限，已改用按鍵操作'
  const message = ref(
    support === 'insecure' ? '需要 HTTPS 才能使用體感，已改用按鍵操作'
      : support === 'unsupported' ? '這台裝置不支援體感，已改用按鍵操作' : '',
  )
  let sub: ReturnType<typeof subscribeMotion> | null = null
  let watchdog: ReturnType<typeof setTimeout> | null = null
  let generation = 0

  async function enable() {
    if (!canUseMotion.value) return
    stop()
    const request = generation
    if (motionSupport(needOrientation) === 'needs-permission') {
      const ok = await requestMotionPermission(needOrientation)
      if (request !== generation) return
      if (!ok) {
        fallback.value = true
        message.value = deniedMessage
        return
      }
    }
    if (request !== generation) return
    fallback.value = false
    sub = subscribeMotion(onSample, onOrientation)
    active.value = true
    message.value = ''
    watchdog = setTimeout(() => {
      if (sub && !sub.receiving()) {
        stop()
        fallback.value = true
        message.value = '讀不到感測器資料，已改用按鍵操作'
      }
    }, 1500)
  }

  function stop() {
    generation++
    sub?.stop()
    sub = null
    active.value = false
    if (watchdog) clearTimeout(watchdog)
    watchdog = null
  }

  function useFallback(on: boolean) {
    fallback.value = on
    if (on) stop()
    else if (motionSupport(needOrientation) === 'ok') void enable()
  }

  async function applyMotionChoice() {
    if (!canUseMotion.value) {
      stop()
      fallback.value = true
      if (motionChoice.value === false) message.value = ''
      return
    }
    const request = generation
    const pending = pendingMotionPermission(needOrientation)
    if (pending || motionChoice.value === true) fallback.value = !active.value
    if (pending) await pending
    if (request !== generation || !canUseMotion.value) return
    // 只沿用進場時的授權，掛載控制器時不觸發瀏覽器提示。
    if (motionSupport(needOrientation) === 'ok') void enable()
    else if (motionChoice.value === true) message.value = deniedMessage
  }

  onMounted(applyMotionChoice)
  watch([motionChoice, () => phonePreferences.value?.confirmed], applyMotionChoice)

  onBeforeUnmount(stop)
  return { canUseMotion, fallback, active, message, enable, stop, useFallback }
}
