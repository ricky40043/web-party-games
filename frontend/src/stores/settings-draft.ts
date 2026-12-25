import { computed, onScopeDispose, ref, watch } from 'vue'
import type { Settings } from './room'

/** 伺服器沒有照單全收時，最久等這麼久就改回伺服器的版本 */
const CONFIRM_MS = 3000

/**
 * 主持人改設定時先在本機生效，等伺服器回傳同樣的內容才放掉。
 * 遊戲清單是「整份送出」：若拿還沒更新的舊清單加下一款，快速連點兩款時後一款會蓋掉前一款。
 */
export function useSettingsDraft(server: () => Settings, send: (patch: Record<string, unknown>) => boolean) {
  const draft = ref<Partial<Settings>>({})
  let timer: ReturnType<typeof setTimeout> | undefined
  const settings = computed<Settings>(() => ({ ...server(), ...draft.value }))

  function update(patch: Partial<Settings>) {
    if (!send(patch as Record<string, unknown>)) return
    draft.value = { ...draft.value, ...patch }
    clearTimeout(timer)
    timer = setTimeout(() => (draft.value = {}), CONFIRM_MS)
  }

  watch(server, (now) => {
    const rest = Object.entries(draft.value).filter(([k, v]) => JSON.stringify(now?.[k as keyof Settings]) !== JSON.stringify(v))
    if (rest.length !== Object.keys(draft.value).length) draft.value = Object.fromEntries(rest)
  })
  onScopeDispose(() => clearTimeout(timer))
  return { settings, update }
}
