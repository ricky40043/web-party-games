import { shallowRef } from 'vue'

type PhonePreferences = { motion: boolean; vibration: boolean }
const storageKey = 'wpg.phonePreferences'

function loadPreferences(): PhonePreferences | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null')
    if (typeof value?.motion === 'boolean' && typeof value?.vibration === 'boolean') return value
  } catch { /* 設定仍可在此頁使用 */ }
  return null
}

export const phonePreferences = shallowRef(loadPreferences())

export function savePhonePreferences(value: PhonePreferences) {
  phonePreferences.value = value
  try { sessionStorage.setItem(storageKey, JSON.stringify(value)) } catch { /* 設定仍可在此頁使用 */ }
}

export function isTouchDevice() {
  return navigator.maxTouchPoints > 0 || !!window.matchMedia?.('(any-pointer: coarse)').matches
}
