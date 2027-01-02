import type { Object3D } from 'three'

// 只持有弱參照。直接銷毀引擎的場景也能取消附在物件上的工作。
export const sceneCleanup = new WeakMap<Object3D, () => void>()
