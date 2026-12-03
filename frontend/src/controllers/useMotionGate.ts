import { onBeforeUnmount, ref } from 'vue'
import { motionSupport, requestMotionPermission, subscribeMotion, type MotionSample } from './motion'

/** 說明階段即可授權並訂閱；控制器保留至回合結束，正式開始不必再次點擊。 */
export function useMotionGate(onSample: (s: MotionSample) => void, onOrientation?: (beta: number, gamma: number) => void) {
  const support = motionSupport()
  const fallback = ref(support === 'insecure' || support === 'unsupported')
  const active = ref(false)
  const pending = ref(false)
  const message = ref(
    support === 'insecure' ? '需要 HTTPS 才能使用體感，已改用按鍵操作' : support === 'unsupported' ? '這台裝置不支援體感，已改用按鍵操作' : '',
  )
  let sub: ReturnType<typeof subscribeMotion> | null = null
  let watchdog: ReturnType<typeof setTimeout> | null = null
  let generation = 0
  let disposed = false

  async function enable() {
    if (disposed || pending.value || active.value || support === 'insecure' || support === 'unsupported') return
    const attempt = ++generation
    pending.value = true
    fallback.value = false
    message.value = '正在確認體感權限…'
    // 必須直接從按鈕點擊觸發，不能先 await 其他工作（iOS）。
    const ok = support !== 'needs-permission' || await requestMotionPermission(Boolean(onOrientation))
    if (disposed || attempt !== generation) return
    pending.value = false
    if (!ok) {
      fallback.value = true
      message.value = '沒有取得體感權限，已改用按鍵操作'
      return
    }
    message.value = '正在確認感測器…'
    const ready = () => {
      if (active.value) return
      active.value = true
      pending.value = false
      message.value = ''
      if (watchdog) clearTimeout(watchdog)
      watchdog = null
    }
    sub = subscribeMotion(
      s => { if (!onOrientation) ready(); onSample(s) },
      onOrientation ? (beta, gamma) => { ready(); onOrientation(beta, gamma) } : undefined,
    )
    pending.value = true
    watchdog = setTimeout(() => {
      if (!active.value) {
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
    pending.value = false
    if (watchdog) clearTimeout(watchdog)
    watchdog = null
  }

  function useFallback(on: boolean) {
    if (on) {
      stop()
      fallback.value = true
      message.value = ''
    } else {
      // 玩家主動選擇體感的同一次點擊就請求權限，無須再點一次。
      void enable()
    }
  }

  onBeforeUnmount(() => { disposed = true; stop() })
  return { support, fallback, active, pending, message, enable, stop, useFallback }
}
