import * as THREE from 'three'
import { AssetManager, type ModelPlacement } from './asset-system'
import { DETAILED_THEMES, GAME_DETAILED_PROFILES, type DetailedThemeConfig } from './detailed-themes'
import { hostArtStyle, DETAILED_READY_GAMES } from './art-style'

export interface EnhanceableEngine {
  readonly scene: THREE.Scene
  readonly camera: THREE.PerspectiveCamera
  readonly canvas: HTMLCanvasElement
  hasSceneryLayer(): boolean
  hideSkyDome(): void
}

const CROWD_IDS = ['crowd.knight.01', 'crowd.mage.01', 'crowd.barbarian.01', 'crowd.rogue.01'] as const

/**
 * 判斷一個 Mesh 是否屬於大型靜態地面／牆面／平台（排除角色、文字招牌、透明特效、天空穹頂）。
 */
function isEnhanceableStaticSurface(obj: THREE.Object3D): obj is THREE.Mesh {
  if (!(obj instanceof THREE.Mesh)) return false
  if (obj instanceof THREE.InstancedMesh || obj instanceof THREE.SkinnedMesh) return false
  if (!obj.visible) return false
  if (obj.userData?.partyCharacterAudit || obj.userData?.isSkyDome || obj.userData?.skipDetailedPbr) return false

  // 排除任何掛在 PartyCharacter 或 Podium 或 AssetManager 底下的物件
  let cur: THREE.Object3D | null = obj.parent
  while (cur) {
    if (cur.userData?.partyCharacterAudit || cur.name === 'detailed-assets' || cur.name === 'podium-rig') return false
    cur = cur.parent
  }

  const mat = obj.material
  if (!mat || Array.isArray(mat)) return false
  if (!(mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshToonMaterial || mat instanceof THREE.MeshLambertMaterial || mat instanceof THREE.MeshPhongMaterial)) {
    return false
  }
  // 已有貼圖（例如跑道線、招牌、CanvasTexture）或半透明特效一律保留原樣
  if (mat.map || mat.transparent || mat.opacity < 0.99) return false

  const geo = obj.geometry
  if (!geo) return false
  if (!geo.boundingBox) geo.computeBoundingBox()
  const bb = geo.boundingBox
  if (!bb) return false

  const size = new THREE.Vector3()
  bb.getSize(size)
  // 考慮世界縮放
  const worldScale = new THREE.Vector3()
  obj.getWorldScale(worldScale)
  const wx = Math.abs(size.x * worldScale.x)
  const wy = Math.abs(size.y * worldScale.y)
  const wz = Math.abs(size.z * worldScale.z)

  // 排除巨大天空球（半徑 > 120）
  if (wx > 240 && wy > 240 && wz > 240) return false

  // 只升級大面積靜態表面（地面、草皮、平台、牆面、看台）
  const dims = [wx, wy, wz].sort((a, b) => b - a)
  const area = dims[0] * dims[1]
  return area >= 18 && dims[0] >= 4.5
}

/**
 * 依 Mesh 原本顏色（HSL）與主題，選擇最合適的 PBR 貼圖與柔和乘色（保留原本紅藍陣營／危險區色調辨識度）。
 */
function pickPbrForSurface(
  color: THREE.Color,
  theme: DetailedThemeConfig,
): { pbrId: string; tint: THREE.Color; roughness: number; metalness: number } {
  const hsl = { h: 0, s: 0, l: 0 }
  color.getHSL(hsl)

  // 保留原色但稍微提亮避免 PBR 貼圖疊乘後過暗
  const tint = color.clone().lerp(new THREE.Color(0xffffff), 0.45)

  // 綠色系 → 真實草地
  if (hsl.s > 0.18 && hsl.h >= 0.2 && hsl.h <= 0.46) {
    return { pbrId: 'material.grass.01', tint, roughness: 0.92, metalness: 0.02 }
  }
  // 高亮白／淺雪藍 → 雪地或大理石
  if (hsl.l > 0.78 && hsl.s < 0.25) {
    return {
      pbrId: theme.id === 'snow' ? 'material.snow.01' : 'material.marble.01',
      tint,
      roughness: theme.id === 'snow' ? 0.88 : 0.62,
      metalness: 0.05,
    }
  }
  // 橘紅岩漿感（在 dungeon 主題）
  if (theme.id === 'dungeon' && hsl.s > 0.45 && (hsl.h < 0.11 || hsl.h > 0.94)) {
    return { pbrId: 'material.lava.01', tint: new THREE.Color(0xffffff), roughness: 0.75, metalness: 0.05 }
  }
  // 暖棕／黃沙／木色 → 木板或沙土
  if (hsl.s > 0.16 && hsl.h >= 0.05 && hsl.h < 0.18) {
    return {
      pbrId: theme.id === 'beach' ? 'material.sand.01' : 'material.planks.01',
      tint,
      roughness: 0.86,
      metalness: 0.04,
    }
  }
  // 深灰／黑（馬路、柏油、金屬地板）
  if (hsl.s < 0.22 && hsl.l < 0.42) {
    return {
      pbrId: theme.id === 'space' ? 'material.metal.01' : 'material.asphalt.01',
      tint: tint.clone().lerp(new THREE.Color(0xffffff), 0.25),
      roughness: theme.id === 'space' ? 0.45 : 0.84,
      metalness: theme.id === 'space' ? 0.35 : 0.06,
    }
  }
  // 其餘交給主題預設地面 PBR（保留原色調）
  return {
    pbrId: theme.groundPbr,
    tint,
    roughness: 0.84,
    metalness: theme.id === 'space' ? 0.22 : 0.05,
  }
}

/**
 * 計算適當的 PBR 貼圖 UV repeat，支援一般 Plane/Box 與世界公尺 UV 的 ShapeGeometry。
 */
function computeSurfaceRepeat(mesh: THREE.Mesh): [number, number] {
  const geo = mesh.geometry
  if (geo.type === 'ShapeGeometry' || geo.type === 'ExtrudeGeometry') {
    return [0.16, 0.16]
  }
  if (!geo.boundingBox) geo.computeBoundingBox()
  const size = new THREE.Vector3()
  geo.boundingBox?.getSize(size)
  const scale = new THREE.Vector3()
  mesh.getWorldScale(scale)
  const dims = [
    Math.abs(size.x * scale.x),
    Math.abs(size.y * scale.y),
    Math.abs(size.z * scale.z),
  ].sort((a, b) => b - a)
  const rx = Math.max(1, Math.min(32, Math.round(dims[0] / 5.5)))
  const ry = Math.max(1, Math.min(32, Math.round(dims[1] / 5.5)))
  return [rx, ry]
}

/**
 * 共用 3D 精細場景升級器：
 * 在 `detailed` 模式下，對已納入 `DETAILED_READY_GAMES` 且尚未自訂 `detailedScene` 的遊戲，
 * 自動套用對應主題的真實 HDRI 光照／天空、智慧 PBR 地面材質、以及安全遠景 3D 建築／樹木／觀眾群。
 * 切回 `classic`（Q 版）時完全不介入，100% 保留原始畫面與遊戲邏輯。
 */
export function enhanceEngineScene(engine: EnhanceableEngine, gameId: string): AssetManager | null {
  if (!gameId) return null
  if (engine.canvas.dataset.detailedScene) return null

  const style = hostArtStyle.resolveEffective(gameId)
  engine.canvas.dataset.artStyle = style
  if (style !== 'detailed' || !DETAILED_READY_GAMES.has(gameId)) {
    engine.canvas.dataset.detailedScene = style === 'classic' ? 'classic' : 'wip'
    return null
  }

  const profile = GAME_DETAILED_PROFILES[gameId]
  const theme = DETAILED_THEMES[profile?.theme ?? 'meadow']
  const assets = new AssetManager('detailed')
  engine.scene.add(assets.root)
  engine.canvas.dataset.detailedScene = 'loading'
  engine.canvas.dataset.detailedTheme = theme.id

  const tasks: Promise<unknown>[] = []

  // 1. 套用真實 360° HDRI 環境光與（條件允許時）天空背景
  const useHdriBg = (profile?.hdriBackground ?? theme.hdriBackground) && !engine.hasSceneryLayer()
  tasks.push(
    assets
      .applyHdri(engine.scene, theme.hdri, {
        asBackground: useHdriBg,
        backgroundBlurriness: theme.backgroundBlurriness,
      })
      .then(() => {
        if (useHdriBg) engine.hideSkyDome()
      })
      .catch(() => {
        /* 容錯：保留原本 skyDome */
      }),
  )

  // 2. 智慧升級場景中的大型靜態地面／牆面為真實 PBR 材質（保留原色調辨識度）
  const surfaces: THREE.Mesh[] = []
  engine.scene.traverse((obj) => {
    if (isEnhanceableStaticSurface(obj)) surfaces.push(obj)
  })
  // 限制單場最多替換 18 塊主要大面積表面，兼顧畫質與載入速度
  for (const mesh of surfaces.slice(0, 18)) {
    const oldMat = mesh.material as THREE.MeshStandardMaterial
    const color = oldMat.color ? oldMat.color.clone() : new THREE.Color(0xffffff)
    const { pbrId, tint, roughness, metalness } = pickPbrForSurface(color, theme)
    const repeat = computeSurfaceRepeat(mesh)
    tasks.push(
      assets
        .loadPbrMaterial(pbrId, { repeat, roughness, metalness, color: tint })
        .then((pbrMat) => {
          mesh.material = pbrMat
          mesh.receiveShadow = true
        })
        .catch(() => {
          /* 容錯：保留原材質 */
        }),
    )
  }

  // 2.5 自動原位升級場景中所有共用 Low Poly 圓樹（createTree）為寫實橡樹
  const classicTrees: THREE.Object3D[] = []
  engine.scene.updateMatrixWorld(true)
  engine.scene.traverse((obj) => {
    if (obj.userData?.isClassicTree && obj.visible) classicTrees.push(obj)
  })
  if (classicTrees.length > 0) {
    const wp = new THREE.Vector3()
    const treePlacements: ModelPlacement[] = classicTrees.slice(0, 16).map((t, idx) => {
      t.getWorldPosition(wp)
      const s = Number(t.userData?.classicTreeScale) || 1
      return {
        x: wp.x,
        y: wp.y,
        z: wp.z,
        height: Math.max(4.2, Math.min(9.5, 4.8 * s)),
        rotationY: idx * 1.15,
      }
    })
    tasks.push(
      assets
        .placeModel('nature.tree.oak.01', treePlacements)
        .then(() => {
          classicTrees.forEach((t) => {
            t.visible = false
          })
        })
        .catch(() => {
          /* 容錯：保留原本圓樹 */
        }),
    )
  }

  // 3. 在相機正對面的遠景弧線擺放安全 3D 佈景與 3D 觀眾（絕不遮擋鏡頭與場地內操作）
  const camPos = engine.camera.position.clone()
  const camDir = new THREE.Vector3()
  engine.camera.getWorldDirection(camDir)
  // 計算相機水平朝向角（遠景在相機視線前方更遠處）
  const fwdX = Math.abs(camDir.x) + Math.abs(camDir.z) > 0.05 ? camDir.x : 0
  const fwdZ = Math.abs(camDir.x) + Math.abs(camDir.z) > 0.05 ? camDir.z : -1
  const baseAngle = Math.atan2(fwdX, fwdZ)

  // 估計場地中心點（相機視線與 y=0 的交點，或原點）
  const center = new THREE.Vector3(0, 0, 0)
  if (camDir.y < -0.08 && camPos.y > 0.5) {
    const t = -camPos.y / camDir.y
    if (t > 1 && t < 120) {
      center.set(camPos.x + camDir.x * t, 0, camPos.z + camDir.z * t)
    }
  }
  const camDist = Math.max(12, Math.min(48, Math.hypot(camPos.x - center.x, camPos.z - center.z)))
  const baseRadius = profile?.backdropRadius ?? Math.max(16, camDist * 0.95)

  if (!profile?.skipProps) {
    for (const spec of theme.props) {
      const placements: ModelPlacement[] = spec.angles.map((offset) => {
        const a = baseAngle + offset
        const r = baseRadius * spec.radiusScale
        const x = center.x + Math.sin(a) * r
        const z = center.z + Math.cos(a) * r
        const rotY = spec.faceCenter ? Math.atan2(center.x - x, center.z - z) : offset * 1.7
        return {
          x,
          y: spec.yOffset ?? 0,
          z,
          height: spec.height,
          rotationY: rotY,
          tint: spec.tint,
          emissive: spec.emissive,
          emissiveIntensity: spec.emissiveIntensity,
        }
      })
      tasks.push(
        assets.placeModel(spec.id, placements).catch(() => {
          /* 容錯 */
        }),
      )
    }
  }

  if (theme.crowd && !profile?.skipCrowd) {
    const crowdSpec = theme.crowd
    const byRole: Record<string, ModelPlacement[]> = {}
    for (const id of CROWD_IDS) byRole[id] = []
    for (let i = 0; i < crowdSpec.count; i++) {
      const frac = crowdSpec.count === 1 ? 0 : i / (crowdSpec.count - 1) - 0.5
      const a = baseAngle + frac * crowdSpec.spreadArc
      const r = baseRadius * crowdSpec.radiusScale + (i % 2) * 1.1
      const x = center.x + Math.sin(a) * r
      const z = center.z + Math.cos(a) * r
      const role = CROWD_IDS[i % CROWD_IDS.length]
      byRole[role].push({
        x,
        y: 0,
        z,
        height: crowdSpec.height,
        rotationY: Math.atan2(center.x - x, center.z - z),
      })
    }
    for (const role of CROWD_IDS) {
      if (byRole[role].length > 0) {
        tasks.push(
          assets.placeModel(role, byRole[role]).catch(() => {
            /* 容錯 */
          }),
        )
      }
    }
  }

  void Promise.all(tasks).then(() => {
    engine.canvas.dataset.detailedScene = 'loaded'
  })

  return assets
}
