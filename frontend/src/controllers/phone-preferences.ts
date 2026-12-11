import { shallowRef } from 'vue'

type PhoneOptions = { motion: boolean; vibration: boolean }
type PhonePreferences = PhoneOptions & { confirmed: boolean }
const storageKey = 'wpg.phonePreferences'

function loadPreferences(): PhonePreferences | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null')
    if (typeof value?.motion === 'boolean' && typeof value?.vibration === 'boolean') {
      return { motion: value.motion, vibration: value.vibration, confirmed: value.confirmed === true }
    }
  } catch { /* 設定仍可在此頁使用 */ }
  return null
}

export const phonePreferences = shallowRef(loadPreferences())
export const phoneSetupRequested = shallowRef(false)

export function savePhonePreferences(options: PhoneOptions) {
  const value = { ...options, confirmed: true }
  phonePreferences.value = value
  try { sessionStorage.setItem(storageKey, JSON.stringify(value)) } catch { /* 設定仍可在此頁使用 */ }
}

export function isTouchDevice() {
  return navigator.maxTouchPoints > 0 || !!window.matchMedia?.('(any-pointer: coarse)').matches
    || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
}
