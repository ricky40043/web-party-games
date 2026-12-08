import { onBeforeUnmount, onMounted, ref } from 'vue'
import { motionSupport, requestMotionPermission, subscribeMotion, type MotionSample } from './motion'

/**
 * 體感控制器共用的開關流程：
 * 檢查支援 → （iOS）在點擊中要權限 → 訂閱 → 1.5 秒內沒有收到任何資料就判定不支援
 * 任何一步失敗都自動切到觸控替代，玩家也可以隨時手動切換。
 */
export function useMotionGate(onSample: (s: MotionSample) => void, onOrientation?: (beta: number, gamma: number) => void) {
  const support = motionSupport()
  // 不能用體感時一開始就是替代模式
  const fallback = ref(support === 'insecure' || support === 'unsupported')
  const active = ref(false)
  const message = ref(
    support === 'insecure' ? '需要 HTTPS 才能使用體感，已改用按鍵操作' : support === 'unsupported' ? '這台裝置不支援體感，已改用按鍵操作' : '',
  )
  let sub: ReturnType<typeof subscribeMotion> | null = null
  let watchdog: ReturnType<typeof setTimeout> | null = null
  let generation = 0

  async function enable() {
    stop()
    const request = generation
    if (support === 'needs-permission') {
      const ok = await requestMotionPermission(Boolean(onOrientation))
      if (request !== generation) return
      if (!ok) {
        fallback.value = true
        message.value = '沒有取得體感權限，已改用按鍵操作'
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
  }

  onMounted(() => {
    // 若在加入派對時已預先授權（或 Android 免彈窗），進入體感遊戲即自動啟用，不再重複詢問
    if (motionSupport() === 'ok') {
      void enable()
    }
  })

  onBeforeUnmount(stop)
  return { support, fallback, active, message, enable, stop, useFallback }
}
