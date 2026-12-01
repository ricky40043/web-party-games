import { onBeforeUnmount, onMounted } from 'vue'

/** 遊戲中防止螢幕休眠（瀏覽器支援時）。切回分頁時要重新申請，系統會在背景時自動釋放。 */
export function useWakeLock() {
  let lock: any = null
  const acquire = async () => {
    try {
      if ('wakeLock' in navigator && document.visibilityState === 'visible') {
        lock = await (navigator as any).wakeLock.request('screen')
      }
    } catch {
      /* 不支援或被拒絕就算了 */
    }
  }
  const onVisible = () => document.visibilityState === 'visible' && acquire()
  onMounted(() => {
    acquire()
    document.addEventListener('visibilitychange', onVisible)
  })
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', onVisible)
    lock?.release?.().catch?.(() => {})
    lock = null
  })
}
