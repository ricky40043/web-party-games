/**
 * Global character-animation quality, independent from art style (Classic / Detailed)
 * and from render quality. Legacy = original clips; Standard = mocap + retargeting +
 * blending + ground contact; Enhanced = Standard + foot IK.
 */
export type MotionQuality = 'legacy' | 'standard' | 'enhanced'
export const MOTION_QUALITY_LABEL: Record<MotionQuality, string> = { legacy: '舊版動作', standard: '標準（真人動捕）', enhanced: '強化（動捕＋腳掌貼地）' }
// v2: default switched back to legacy until the VRoid skirt issue in sitting/lying poses is fixed.
const KEY = 'wpg.motionQuality.v2'
let current: MotionQuality = read()
const subs = new Set<(q: MotionQuality) => void>()
function read(): MotionQuality {
  try { const v = globalThis.localStorage?.getItem(KEY); if (v === 'legacy' || v === 'standard' || v === 'enhanced') return v } catch { /* storage blocked */ }
  return 'legacy'
}
export const motionQuality = {
  get: () => current,
  set(q: MotionQuality) { current = q; try { globalThis.localStorage?.setItem(KEY, q) } catch { /* ignore */ } subs.forEach(s => s(q)) },
  subscribe(fn: (q: MotionQuality) => void) { subs.add(fn); return () => { subs.delete(fn) } },
}
