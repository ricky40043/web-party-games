import * as THREE from 'three'

export type CameraPresetName =
  | 'boss-raid'
  | 'top-down-arena'
  | 'racing-chase'
  | 'parkour-runner'
  | 'ball-sport'
  | 'fixed-stage'

export interface CameraTarget {
  id: string
  x: number
  y?: number
  z: number
  height?: number
  radius?: number
  weight?: number
  active?: boolean
}

export interface CameraBounds {
  minX?: number
  maxX?: number
  minZ?: number
  maxZ?: number
}

export interface GroupCameraConfig {
  preset: CameraPresetName
  /** 鏡頭相對於群組中心的方向單位向量（例如斜俯視 [0, 0.55, 0.84]） */
  direction: [number, number, number]
  /** LookAt 偏移量（例如略抬高看角色上半身與魔王） */
  lookAtOffset: [number, number, number]
  fov: number
  minDistance: number
  maxDistance: number
  /** 群組安全邊距比例（預設 0.14 = 14%） */
  marginRatio: number
  /** HUD 上下安全邊距補償係數 */
  hudSafetyFactor: number
  /** Zoom out 反應時間常數（秒，建議 0.2~0.5） */
  zoomOutTau: number
  /** Zoom in 反應時間常數（秒，建議 0.8~1.5） */
  zoomInTau: number
  /** 中心點平滑移動時間常數（秒） */
  panTau: number
  /** 玩家重新集中後開始回縮前的等待時間（秒，建議 0.5~1.0） */
  contractHoldSec: number
  /** 視野變化 dead zone（建議 0.05~0.10） */
  deadZoneRatio: number
  bounds?: CameraBounds
}

export const CAMERA_PRESETS: Readonly<Record<CameraPresetName, GroupCameraConfig>> = {
  'boss-raid': {
    preset: 'boss-raid',
    direction: [0, 0.52, 0.85],
    lookAtOffset: [0, 1.35, 0.4],
    fov: 43,
    minDistance: 13.5,
    maxDistance: 29.5,
    marginRatio: 0.15,
    hudSafetyFactor: 1.12,
    zoomOutTau: 0.28,
    zoomInTau: 1.05,
    panTau: 0.24,
    contractHoldSec: 0.65,
    deadZoneRatio: 0.06,
  },
  'top-down-arena': {
    preset: 'top-down-arena',
    direction: [0, 0.72, 0.69],
    lookAtOffset: [0, 0.5, 0.2],
    fov: 44,
    minDistance: 11.5,
    maxDistance: 28.0,
    marginRatio: 0.14,
    hudSafetyFactor: 1.12,
    zoomOutTau: 0.26,
    zoomInTau: 1.1,
    panTau: 0.22,
    contractHoldSec: 0.7,
    deadZoneRatio: 0.06,
  },
  'racing-chase': {
    preset: 'racing-chase',
    direction: [0, 0.5, 0.86],
    lookAtOffset: [0, 0.7, -1.8],
    fov: 46,
    minDistance: 12.0,
    maxDistance: 30.0,
    marginRatio: 0.14,
    hudSafetyFactor: 1.1,
    zoomOutTau: 0.24,
    zoomInTau: 1.0,
    panTau: 0.2,
    contractHoldSec: 0.6,
    deadZoneRatio: 0.06,
  },
  'parkour-runner': {
    preset: 'parkour-runner',
    direction: [0, 0.44, 0.9],
    lookAtOffset: [0, 1.1, -1.2],
    fov: 45,
    minDistance: 11.5,
    maxDistance: 27.0,
    marginRatio: 0.14,
    hudSafetyFactor: 1.1,
    zoomOutTau: 0.25,
    zoomInTau: 1.0,
    panTau: 0.2,
    contractHoldSec: 0.6,
    deadZoneRatio: 0.06,
  },
  'ball-sport': {
    preset: 'ball-sport',
    direction: [0, 0.66, 0.75],
    lookAtOffset: [0, 0.6, 0],
    fov: 44,
    minDistance: 12.0,
    maxDistance: 26.0,
    marginRatio: 0.14,
    hudSafetyFactor: 1.1,
    zoomOutTau: 0.24,
    zoomInTau: 1.05,
    panTau: 0.2,
    contractHoldSec: 0.65,
    deadZoneRatio: 0.06,
  },
  'fixed-stage': {
    preset: 'fixed-stage',
    direction: [0, 0.48, 0.88],
    lookAtOffset: [0, 1.2, 0],
    fov: 44,
    minDistance: 16.0,
    maxDistance: 16.0,
    marginRatio: 0.1,
    hudSafetyFactor: 1.0,
    zoomOutTau: 0.3,
    zoomInTau: 1.0,
    panTau: 0.3,
    contractHoldSec: 0.8,
    deadZoneRatio: 0.08,
  },
}

export type CameraMotionState = 'focused' | 'expanding' | 'holding' | 'contracting'

export interface CameraDiagnostics {
  preset: CameraPresetName
  state: CameraMotionState
  activeTargetCount: number
  distance: number
  desiredDistance: number
  fov: number
  cameraPosition: [number, number, number]
  lookAtTarget: [number, number, number]
}

function expSmooth(current: number, target: number, dt: number, tau: number): number {
  if (tau <= 0 || dt <= 0) return target
  const alpha = 1 - Math.exp(-dt / tau)
  return current + (target - current) * alpha
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

/**
 * 全平台共用動態多人鏡頭控制器（Dynamic Group Camera System）。
 * - 玩家集中時拉近，讓主角與主要道具具有充足畫面佔比。
 * - 玩家分散時快速拉遠，確保活躍玩家與重要目標不離開安全可視範圍。
 * - 玩家重新集中時，經過短暫回縮等待與 dead zone 判斷後緩慢平滑拉近，避免反覆抖動。
 * - 自動忽略 active === false 的離線、淘汰或死亡玩家。
 */
export class GroupCameraController {
  readonly config: GroupCameraConfig
  private readonly dirUnit: THREE.Vector3
  private readonly lookAtOffset: THREE.Vector3
  private currentTarget = new THREE.Vector3()
  private currentDistance: number
  private desiredDistance: number
  private contractHoldTimer = 0
  private initialized = false
  private state: CameraMotionState = 'focused'
  private lastActiveCount = 0

  constructor(presetOrConfig: CameraPresetName | Partial<GroupCameraConfig>) {
    const base =
      typeof presetOrConfig === 'string'
        ? CAMERA_PRESETS[presetOrConfig]
        : CAMERA_PRESETS[presetOrConfig.preset ?? 'top-down-arena']
    this.config = typeof presetOrConfig === 'string' ? { ...base } : { ...base, ...presetOrConfig }
    this.dirUnit = new THREE.Vector3(...this.config.direction).normalize()
    this.lookAtOffset = new THREE.Vector3(...this.config.lookAtOffset)
    this.currentDistance = this.config.minDistance
    this.desiredDistance = this.config.minDistance
  }

  /** 依目前有效目標集合計算目標群組中心與所需最小安全鏡頭距離 */
  computeFraming(
    targets: readonly CameraTarget[],
    aspect: number,
  ): { center: THREE.Vector3; requiredDistance: number; activeCount: number } {
    const active = targets.filter((t) => t.active !== false)
    if (active.length === 0) {
      return {
        center: this.currentTarget.clone(),
        requiredDistance: this.config.minDistance,
        activeCount: 0,
      }
    }

    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    let weightSum = 0
    let wx = 0
    let wy = 0
    let wz = 0

    for (const t of active) {
      const r = t.radius ?? 0.9
      const h = t.height ?? 1.8
      const y = t.y ?? 0
      const w = t.weight ?? 1
      minX = Math.min(minX, t.x - r)
      maxX = Math.max(maxX, t.x + r)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y + h)
      minZ = Math.min(minZ, t.z - r)
      maxZ = Math.max(maxZ, t.z + r)
      wx += t.x * w
      wy += (y + h * 0.45) * w
      wz += t.z * w
      weightSum += w
    }

    // 結合幾何包圍盒中心與加權中心，避免單一偏遠目標把鏡頭拉離主群組過多
    const boxCx = (minX + maxX) * 0.5
    const boxCz = (minZ + maxZ) * 0.5
    const cx = boxCx * 0.72 + (wx / weightSum) * 0.28
    const cy = ((minY + maxY) * 0.5) * 0.6 + (wy / weightSum) * 0.4
    const cz = boxCz * 0.72 + (wz / weightSum) * 0.28

    const bounds = this.config.bounds
    const clampedX = bounds ? clamp(cx, bounds.minX ?? -Infinity, bounds.maxX ?? Infinity) : cx
    const clampedZ = bounds ? clamp(cz, bounds.minZ ?? -Infinity, bounds.maxZ ?? Infinity) : cz

    const spanX = Math.max(2.2, maxX - minX)
    const spanY = Math.max(1.8, maxY - minY)
    const spanZ = Math.max(2.2, maxZ - minZ)

    const vFovRad = THREE.MathUtils.degToRad(this.config.fov)
    const tanHalfV = Math.tan(vFovRad * 0.5)
    const safeAspect = Number.isFinite(aspect) && aspect > 0.3 ? aspect : 16 / 9
    const tanHalfH = tanHalfV * safeAspect

    // 斜俯視投影：Z 跨度依相機仰角投影至螢幕垂直高度
    const sinPitch = clamp(this.dirUnit.y, 0.25, 0.99)
    const cosPitch = Math.sqrt(Math.max(0.01, 1 - sinPitch * sinPitch))
    const projectedHalfH = (spanZ * sinPitch + spanY * cosPitch) * 0.5
    const projectedHalfW = spanX * 0.5

    const margin = (1 + this.config.marginRatio) * this.config.hudSafetyFactor
    const distForH = (projectedHalfH * margin) / tanHalfV + spanZ * cosPitch * 0.45
    const distForW = (projectedHalfW * margin) / tanHalfH + spanZ * cosPitch * 0.35

    const rawDist = Math.max(distForH, distForW)
    const requiredDistance = clamp(rawDist, this.config.minDistance, this.config.maxDistance)

    return {
      center: new THREE.Vector3(clampedX, cy, clampedZ),
      requiredDistance,
      activeCount: active.length,
    }
  }

  /** 每幀更新相機位置與 LookAt Target（支援 snap=true 做開場瞬間定位） */
  update(
    camera: THREE.PerspectiveCamera | THREE.OrthographicCamera,
    targets: readonly CameraTarget[],
    dt: number,
    options: { snap?: boolean; aspect?: number } = {},
  ): CameraDiagnostics {
    const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0, 0.1)
    const aspect =
      options.aspect ??
      (camera instanceof THREE.PerspectiveCamera && camera.aspect > 0 ? camera.aspect : 16 / 9)

    const { center, requiredDistance, activeCount } = this.computeFraming(targets, aspect)
    this.lastActiveCount = activeCount
    this.desiredDistance = requiredDistance

    const desiredLookAt = center.clone().add(this.lookAtOffset)

    if (!this.initialized || options.snap) {
      this.currentTarget.copy(desiredLookAt)
      this.currentDistance = requiredDistance
      this.contractHoldTimer = 0
      this.state = 'focused'
      this.initialized = true
    } else {
      // 平滑更新 LookAt 目標
      this.currentTarget.x = expSmooth(this.currentTarget.x, desiredLookAt.x, safeDt, this.config.panTau)
      this.currentTarget.y = expSmooth(this.currentTarget.y, desiredLookAt.y, safeDt, this.config.panTau)
      this.currentTarget.z = expSmooth(this.currentTarget.z, desiredLookAt.z, safeDt, this.config.panTau)

      const delta = requiredDistance - this.currentDistance
      const deadZone = this.currentDistance * this.config.deadZoneRatio

      if (delta > deadZone * 0.5) {
        // 玩家分散：快速拉遠，若差異很大則進一步加速防止玩家出框
        const urgentFactor = delta > this.currentDistance * 0.25 ? 0.65 : 1.0
        this.currentDistance = expSmooth(
          this.currentDistance,
          requiredDistance,
          safeDt,
          this.config.zoomOutTau * urgentFactor,
        )
        this.contractHoldTimer = 0
        this.state = 'expanding'
      } else if (delta < -deadZone) {
        // 玩家重新集中：先等待回縮緩衝時間再緩慢拉近
        this.contractHoldTimer += safeDt
        if (this.contractHoldTimer >= this.config.contractHoldSec) {
          this.currentDistance = expSmooth(
            this.currentDistance,
            requiredDistance,
            safeDt,
            this.config.zoomInTau,
          )
          this.state = 'contracting'
        } else {
          this.state = 'holding'
        }
      } else {
        this.contractHoldTimer = Math.max(0, this.contractHoldTimer - safeDt)
        this.state = 'focused'
      }
    }

    const pos = this.currentTarget.clone().addScaledVector(this.dirUnit, this.currentDistance)
    camera.position.copy(pos)
    camera.lookAt(this.currentTarget)

    if (camera instanceof THREE.PerspectiveCamera) {
      if (Math.abs(camera.fov - this.config.fov) > 0.01) {
        camera.fov = this.config.fov
        camera.updateProjectionMatrix()
      }
    } else if (camera instanceof THREE.OrthographicCamera) {
      const zoomRatio = this.config.minDistance / Math.max(1, this.currentDistance)
      if (Math.abs(camera.zoom - zoomRatio) > 0.005) {
        camera.zoom = clamp(zoomRatio, 0.35, 2.0)
        camera.updateProjectionMatrix()
      }
    }
    camera.updateMatrixWorld(true)

    return this.getDiagnostics(camera)
  }

  getDiagnostics(camera?: THREE.Camera): CameraDiagnostics {
    const pos = camera
      ? ([Number(camera.position.x.toFixed(2)), Number(camera.position.y.toFixed(2)), Number(camera.position.z.toFixed(2))] as [number, number, number])
      : ([0, 0, 0] as [number, number, number])
    return {
      preset: this.config.preset,
      state: this.state,
      activeTargetCount: this.lastActiveCount,
      distance: Number(this.currentDistance.toFixed(2)),
      desiredDistance: Number(this.desiredDistance.toFixed(2)),
      fov: this.config.fov,
      cameraPosition: pos,
      lookAtTarget: [
        Number(this.currentTarget.x.toFixed(2)),
        Number(this.currentTarget.y.toFixed(2)),
        Number(this.currentTarget.z.toFixed(2)),
      ],
    }
  }
}
