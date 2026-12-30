import * as THREE from 'three'
import { PLAYABLE_CHARACTER_MODELS } from './playable-character-models'

/** NDC（標準化裝置座標）安全可視範圍：x/y 皆介於 [-1, 1] */
export interface SafeNdcRect {
  left: number
  right: number
  bottom: number
  top: number
}

/** 頒獎台單一高台頂面座標（相對於舞台原點 origin） */
export interface PodiumSpotSpec {
  x: number
  y: number
  z: number
}

/** 單一角色的頒獎站位結果 */
export interface AwardPlacement {
  index: number
  rank: number
  onPodium: boolean
  position: THREE.Vector3
  facingYaw: number
}

/** 單一角色的包絡尺寸（相對於腳底原點 y = 0） */
export interface CharacterEnvelope {
  footY: number
  headY: number
  labelTopY: number
  radius: number
}

/** 頒獎鏡頭動態包絡求解結果 */
export interface AwardCameraFraming {
  baseDist: number
  distBreath: number
  orbitMax: number
  elevationY: number
  lookAt: THREE.Vector3
}

/** 站位與包絡計算輸入 */
export interface AwardEntrySpec {
  rank: number
  character?: string
  labelVisible?: boolean
  /** 供測試模擬極端高矮差角色用 */
  heightOverride?: number
}

/** 總頒獎舞台（FinalStandings 左側 lg:col-span-8 容器）：避開底部前三名榮耀徽章列與左右邊框 */
export const GRAND_AWARD_SAFE_NDC: SafeNdcRect = {
  left: -0.92,
  right: 0.90,
  bottom: -0.58,
  top: 0.90,
}

/** 單局 3D 頒獎台（16:9 視口）：避開上方標題與右側 488px「完整排名」積分榜 */
export const PODIUM_RIG_SAFE_NDC: SafeNdcRect = {
  left: -0.94,
  right: 0.41,
  bottom: -0.88,
  top: 0.78,
}

/** 12 隻原創動物角色 ID（站位間距與包絡半徑會特別放寬） */
export const ANIMAL_CHARACTER_IDS = [
  'bunny',
  'bear',
  'cat',
  'frog',
  'fox',
  'penguin',
  'panda',
  'chick',
  'otter',
  'dino',
  'owl',
  'pig',
] as const

const ANIMAL_ID_SET: ReadonlySet<string> = new Set(ANIMAL_CHARACTER_IDS)
const ORIGIN_ZERO = new THREE.Vector3(0, 0, 0)
const BASE_NORMALIZED_HEIGHT = 2.35
const DEFAULT_ENVELOPE_HEIGHT = 2.40
const LABEL_TOP_HEIGHT = 3.12

/**
 * 計算 1～12 人（重點覆蓋 2～8 人）的頒獎站位。
 * - 前 3 順位固定站上金銀銅高台，維持主角視覺重心。
 * - 第 4 名以後改採兩翼微向後收的半月弧形，避免往鏡頭前衝被切邊或互相遮擋。
 */
export function layoutAwardPlacements(
  entries: readonly { rank: number; character?: string; labelVisible?: boolean }[],
  podiumSpots: readonly PodiumSpotSpec[],
  origin: THREE.Vector3 = ORIGIN_ZERO,
): AwardPlacement[] {
  return entries.map((entry, idx) => {
    const spot = idx < 3 ? podiumSpots[idx] : undefined
    if (spot) {
      return {
        index: idx,
        rank: entry.rank,
        onPodium: true,
        position: new THREE.Vector3(origin.x + spot.x, origin.y + spot.y, origin.z + spot.z),
        facingYaw: 0,
      }
    }
    const side = idx % 2 === 0 ? 1 : -1
    const slot = Math.floor(Math.max(0, idx - 3) / 2)
    const x = side * (4.75 + slot * 1.75)
    const z = 0.55 - slot * 0.95
    const facingYaw = -side * (0.22 + slot * 0.08)
    return {
      index: idx,
      rank: entry.rank,
      onPodium: false,
      position: new THREE.Vector3(origin.x + x, origin.y, origin.z + z),
      facingYaw,
    }
  })
}

/**
 * 估算角色在頒獎台上的世界空間包絡尺寸（腳底、頭頂、名牌頂端、水平半徑）。
 */
export function estimateCharacterEnvelope(
  characterId?: string,
  opts?: { labelVisible?: boolean; heightOverride?: number },
): CharacterEnvelope {
  const entry =
    characterId && Object.prototype.hasOwnProperty.call(PLAYABLE_CHARACTER_MODELS, characterId)
      ? PLAYABLE_CHARACTER_MODELS[characterId]
      : undefined
  const scale = entry?.scale ?? 1
  const lift = entry?.lift ?? 0
  const back = entry?.back ?? 0
  const footY = Math.min(0, lift)

  let headY: number
  if (opts?.heightOverride !== undefined) {
    headY = Math.max(0.4, opts.heightOverride) + Math.max(0, lift)
  } else if (scale > 1) {
    headY = Math.min(4.5, BASE_NORMALIZED_HEIGHT * scale + Math.max(0, lift) + 0.12)
  } else {
    headY = DEFAULT_ENVELOPE_HEIGHT + Math.max(0, lift)
  }

  const labelTopY = opts?.labelVisible ? Math.max(headY, LABEL_TOP_HEIGHT) : headY
  const baseRadius = characterId && ANIMAL_ID_SET.has(characterId) ? 0.78 : 0.68
  const radius =
    baseRadius * (scale > 1 ? Math.min(1.4, scale) : 1) +
    (back ? Math.min(0.6, Math.abs(back) * 0.5) : 0)

  return { footY, headY, labelTopY, radius }
}

/**
 * 依站位與角色規格產生 3D 包絡採樣點（每位角色 10 點：腳底 5 點＋頭頂/名牌頂 5 點）。
 */
export function buildEnvelopePoints(
  placements: readonly AwardPlacement[],
  entries: readonly AwardEntrySpec[],
): THREE.Vector3[] {
  const points: THREE.Vector3[] = []
  for (let i = 0; i < placements.length; i++) {
    const placement = placements[i]
    const spec = entries[i]
    const env = estimateCharacterEnvelope(spec?.character, {
      labelVisible: spec?.labelVisible,
      heightOverride: spec?.heightOverride,
    })
    const { x, y, z } = placement.position
    const bottomY = y + env.footY
    const topY = y + env.labelTopY
    const r = env.radius
    points.push(
      new THREE.Vector3(x, bottomY, z),
      new THREE.Vector3(x - r, bottomY, z),
      new THREE.Vector3(x + r, bottomY, z),
      new THREE.Vector3(x, bottomY, z - r),
      new THREE.Vector3(x, bottomY, z + r),
      new THREE.Vector3(x, topY, z),
      new THREE.Vector3(x - r, topY, z),
      new THREE.Vector3(x + r, topY, z),
      new THREE.Vector3(x, topY, z - r),
      new THREE.Vector3(x, topY, z + r),
    )
  }
  return points
}

/** 將一組 3D 世界點透過指定相機投影至 NDC 座標 */
export function projectPointsToNdc(
  camera: THREE.PerspectiveCamera,
  points: readonly THREE.Vector3[],
): THREE.Vector3[] {
  camera.updateMatrixWorld(true)
  camera.updateProjectionMatrix()
  return points.map((p) => p.clone().project(camera))
}

export interface FitAwardCameraParams {
  points: readonly THREE.Vector3[]
  count: number
  aspect: number
  fovDeg: number
  safeNdc: SafeNdcRect
  origin?: THREE.Vector3
  defaultDist: number
  defaultDistBreath: number
  defaultOrbitMax: number
  defaultLookAt: THREE.Vector3
  defaultCamY: number
  camBreathY?: number
  minAspect?: number
}

/**
 * 依據所有角色包絡點、容器長寬比、FOV 與安全可視框，反算最小且優雅的環繞鏡頭參數。
 * - 3 人以內若預設近距鏡頭已能包住全部極值角度，直接沿用原值維持既有構圖。
 * - 4～8 人平滑縮小環繞擺幅並往後拉遠，確保在整個擺動週期內全員頭腳皆在安全框內。
 */
export function fitAwardCamera(params: FitAwardCameraParams): AwardCameraFraming {
  const origin = params.origin ?? ORIGIN_ZERO
  const safeAspect = Math.max(params.minAspect ?? 0.5, params.aspect || 16 / 9)
  const camBreathY = params.camBreathY ?? 0
  const orbitMax =
    params.count <= 3
      ? params.defaultOrbitMax
      : Math.max(0.14, params.defaultOrbitMax - (params.count - 3) * 0.036)
  const distBreath =
    params.count <= 3 ? params.defaultDistBreath : Math.min(params.defaultDistBreath, 0.35)

  if (params.points.length === 0) {
    return {
      baseDist: params.defaultDist,
      distBreath,
      orbitMax,
      elevationY: params.defaultCamY,
      lookAt: params.defaultLookAt.clone(),
    }
  }

  const probe = new THREE.PerspectiveCamera(params.fovDeg, safeAspect, 0.2, 200)
  const proj = new THREE.Vector3()
  const orbitSamples = [-orbitMax, -orbitMax * 0.5, 0, orbitMax * 0.5, orbitMax]
  const distOffsets = distBreath > 0 ? [-distBreath, distBreath] : [0]
  const yOffsets = camBreathY > 0 ? [-camBreathY, camBreathY] : [0]
  const { safeNdc } = params

  const allPointsInside = (dist: number, lookAt: THREE.Vector3, elevationY: number): boolean => {
    for (const orbit of orbitSamples) {
      const sinO = Math.sin(orbit)
      const cosO = Math.cos(orbit)
      for (const dOff of distOffsets) {
        const d = Math.max(1, dist + dOff)
        for (const yOff of yOffsets) {
          probe.position.set(
            origin.x + sinO * d,
            origin.y + elevationY + yOff,
            origin.z + cosO * d,
          )
          probe.lookAt(lookAt)
          probe.updateMatrixWorld(true)
          for (const p of params.points) {
            proj.copy(p).project(probe)
            if (
              proj.z <= -1 ||
              proj.z >= 1 ||
              proj.x < safeNdc.left ||
              proj.x > safeNdc.right ||
              proj.y < safeNdc.bottom ||
              proj.y > safeNdc.top
            ) {
              return false
            }
          }
        }
      }
    }
    return true
  }

  // 快速路徑：3 人以內若預設近距構圖已全部在安全框內，完全保留原運鏡
  if (
    params.count <= 3 &&
    allPointsInside(params.defaultDist, params.defaultLookAt, params.defaultCamY)
  ) {
    return {
      baseDist: params.defaultDist,
      distBreath: params.defaultDistBreath,
      orbitMax: params.defaultOrbitMax,
      elevationY: params.defaultCamY,
      lookAt: params.defaultLookAt.clone(),
    }
  }

  const box = new THREE.Box3()
  for (const p of params.points) box.expandByPoint(p)
  const boxCenter = box.getCenter(new THREE.Vector3()).sub(origin)
  const ndcCenterX = (safeNdc.left + safeNdc.right) / 2
  const ndcCenterY = (safeNdc.bottom + safeNdc.top) / 2
  const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(params.fovDeg * 0.5))

  const buildPoseForDist = (dist: number) => {
    const halfH = dist * tanHalfFov
    const halfW = halfH * safeAspect
    const lookAt = new THREE.Vector3(
      origin.x + boxCenter.x - ndcCenterX * halfW,
      origin.y + boxCenter.y - ndcCenterY * halfH,
      origin.z + boxCenter.z,
    )
    const elevationY = lookAt.y - origin.y + Math.max(1.5, dist * 0.16)
    return { lookAt, elevationY }
  }

  let lo = params.defaultDist
  const loPose = buildPoseForDist(lo)
  if (allPointsInside(lo, loPose.lookAt, loPose.elevationY)) {
    return {
      baseDist: lo,
      distBreath,
      orbitMax,
      elevationY: loPose.elevationY,
      lookAt: loPose.lookAt,
    }
  }

  let hi = Math.max(params.defaultDist, 12)
  while (hi < 120) {
    const hiPose = buildPoseForDist(hi)
    if (allPointsInside(hi, hiPose.lookAt, hiPose.elevationY)) break
    hi *= 1.35
  }
  hi = Math.min(hi, 120)

  for (let i = 0; i < 26; i++) {
    const mid = (lo + hi) * 0.5
    const midPose = buildPoseForDist(mid)
    if (allPointsInside(mid, midPose.lookAt, midPose.elevationY)) hi = mid
    else lo = mid
  }

  const finalPose = buildPoseForDist(hi)
  return {
    baseDist: hi,
    distBreath,
    orbitMax,
    elevationY: finalPose.elevationY,
    lookAt: finalPose.lookAt,
  }
}
