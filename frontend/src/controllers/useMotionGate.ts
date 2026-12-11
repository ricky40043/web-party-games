import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { motionSupport, pendingMotionPermission, requestMotionPermission, subscribeMotion, type MotionSample } from './motion'
import { phonePreferences } from './phone-preferences'

/**
 * 體感控制器共用的開關流程：
 * 檢查支援 → （iOS）在點擊中要權限 → 收到感測資料才啟用。
 * 任何一步失敗都自動切到觸控替代，玩家也可以隨時手動切換。
 */
export function useMotionGate(onSample: (s: MotionSample) => void, onOrientation?: (beta: number, gamma: number) => void) {
  const needOrientation = Boolean(onOrientation)
  const support = motionSupport(needOrientation)
  const motionChoice = computed(() => phonePreferences.value?.motion)
  const canUseMotion = computed(() => motionChoice.value !== false && (support === 'ok' || support === 'needs-permission'))
  const fallback = ref(!canUseMotion.value)
  const active = ref(false)
  const checking = ref(false)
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
    checking.value = true
    message.value = ''
    const ok = await requestMotionPermission(needOrientation, true)
    if (request !== generation) return
    if (!ok) {
      checking.value = false
      fallback.value = true
      message.value = deniedMessage
      return
    }
    startListening()
  }

  function startListening() {
    stop()
    fallback.value = false
    checking.value = true
    message.value = ''
    const ready = () => {
      if (active.value) return
      active.value = true
      checking.value = false
      clearWatchdog()
    }
    sub = subscribeMotion(sample => {
      if (!onOrientation) ready()
      onSample(sample)
    }, onOrientation && ((beta, gamma) => {
      ready()
      onOrientation(beta, gamma)
    }))
    armWatchdog()
  }

  function clearWatchdog() {
    if (watchdog !== null) clearTimeout(watchdog)
    watchdog = null
  }

  function armWatchdog() {
    clearWatchdog()
    if (!sub || active.value || document.hidden) return
    watchdog = setTimeout(() => {
      if (sub && !sub.receiving()) {
        stop()
        fallback.value = true
        message.value = '讀不到感測器資料。可重試體感，或繼續使用觸控。'
      }
    }, 3500)
  }

  function stop() {
    generation++
    sub?.stop()
    sub = null
    active.value = false
    checking.value = false
    clearWatchdog()
  }

  function useFallback(on: boolean) {
    fallback.value = on
    if (on) stop()
    else void enable()
  }

  async function applyMotionChoice() {
    stop()
    if (!canUseMotion.value) {
      fallback.value = true
      if (motionChoice.value === false) message.value = ''
      return
    }
    const request = generation
    const pending = pendingMotionPermission(needOrientation)
    fallback.value = motionChoice.value === true
    if (pending) {
      checking.value = true
      await pending
    }
    if (request !== generation || !canUseMotion.value) return
    checking.value = false
    // 只沿用進場時的授權，掛載控制器時不觸發瀏覽器提示。
    if (motionSupport(needOrientation) === 'ok') startListening()
    else if (motionChoice.value === true) message.value = deniedMessage
  }

  onMounted(() => {
    document.addEventListener('visibilitychange', armWatchdog)
    void applyMotionChoice()
  })
  watch(phonePreferences, applyMotionChoice)

  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', armWatchdog)
    stop()
  })
  return { canUseMotion, fallback, active, checking, message, enable, stop, useFallback }
}
