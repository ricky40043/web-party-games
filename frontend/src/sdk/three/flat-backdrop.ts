import * as THREE from 'three'
import type { DetailedThemeId } from './detailed-themes'

export interface FlatBackdropOptions {
  /** 背景透視鏡頭的位置與注視點（公尺，地面 y=0） */
  eye?: [number, number, number]
  look?: [number, number, number]
  fov?: number
  /** 背景主題；未指定時沿用該遊戲精細版設定 */
  theme?: DetailedThemeId
  /** 佈景離中心的距離 */
  radius?: number
  /** 地面乘色，讓偏白的沙地或石材回到該有的顏色 */
  ground?: number
  sunset?: boolean
  /** 用實景環境圖當天空（例如城市街景），否則用遊戲自己的漸層天空 */
  photoSky?: boolean
}

/**
 * 正交鏡頭（平面橫向）遊戲的真實背景。
 * Three.js 無法用正交鏡頭畫 360° 環境圖，會變成一片白；所以天空、地面與佈景放在獨立場景，
 * 先用透視鏡頭畫好，再把遊戲疊上去。只在精細版素材載入後啟用，Q 版維持原本的漸層天空。
 */
export class FlatBackdrop {
  readonly scene = new THREE.Scene()
  readonly camera: THREE.PerspectiveCamera
  ready = false
  constructor(readonly options: FlatBackdropOptions = {}) {
    this.camera = new THREE.PerspectiveCamera(options.fov ?? 40, 16 / 9, 0.5, 400)
    this.camera.position.set(...(options.eye ?? [0, 3.4, 24]))
    this.camera.lookAt(new THREE.Vector3(...(options.look ?? [0, 6.2, 0])))
    this.camera.updateMatrixWorld()
    const warm = options.sunset === true
    this.scene.add(new THREE.HemisphereLight(warm ? 0xffd9b0 : 0xdcefff, warm ? 0x8a5a3c : 0x7c8a66, 0.5))
    const sun = new THREE.DirectionalLight(warm ? 0xffb070 : 0xfff3dc, 1.25)
    sun.position.set(-14, 26, 22)
    this.scene.add(sun)
    this.scene.fog = new THREE.Fog(warm ? 0xf2b184 : 0xc9dfea, 50, 190)
  }
}
