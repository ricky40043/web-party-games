import { attachOaks } from './oak'
import * as THREE from 'three'
import { AssetManager, type ModelPlacement } from './asset-system'
import { blocksKeepClear, DETAILED_THEMES, GAME_DETAILED_PROFILES, type DetailedThemeConfig, type KeepClearArea } from './detailed-themes'
import { createSurfaceTexture } from './procedural-textures'
import type { FlatBackdrop } from './flat-backdrop'
import { hostArtStyle, DETAILED_READY_GAMES } from './art-style'

export interface EnhanceableEngine {
  readonly scene: THREE.Scene
  readonly camera: THREE.PerspectiveCamera
  readonly canvas: HTMLCanvasElement
  hasSceneryLayer(): boolean
  hideSkyDome(): void
  readonly flat?: FlatBackdrop
}

const CROWD_IDS = ['crowd.knight.01', 'crowd.mage.01', 'crowd.barbarian.01', 'crowd.rogue.01'] as const

export interface SupportSurface {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  topY: number
  radius?: number
  cx?: number
  cz?: number
  /** 山丘、錐體等頂面不平的物件：高度要向下打射線量，不能用外框最高點 */
  mesh?: THREE.Object3D
}

/** 頒獎台與台前鏡頭的淨空範圍 */
export function podiumKeepClear(scene: THREE.Scene): KeepClearArea | undefined {
  const podium = scene.getObjectByName('podium-rig')
  if (!podium) return undefined
  const { x, z } = podium.position
  return { minX: x - 14, maxX: x + 14, minZ: z - 8, maxZ: z + 26 }
}

/** 113–295 已有獨立背景層（expansion-world），前景層疊放遠景 props/crowd 會造成懸空穿幫，僅單場景或 flat 模式允許擺放。 */
export function shouldPlaceEnhancerBackdrop(engine: Pick<EnhanceableEngine, 'hasSceneryLayer' | 'flat'>): boolean {
  if (engine.flat) return true
  if (engine.hasSceneryLayer()) return false
  return true
}

function isSkippedForSupport(obj: THREE.Object3D): boolean {
  if (!obj.visible) return true
  if (obj.userData?.partyCharacterAudit || obj.userData?.isSkyDome) return true
  let cur: THREE.Object3D | null = obj.parent
  while (cur) {
    if (cur.userData?.partyCharacterAudit || cur.name === 'detailed-assets' || cur.name === 'podium-rig') return true
    cur = cur.parent
  }
  return false
}

function pushBoxSupport(out: SupportSurface[], box: THREE.Box3, geo: THREE.BufferGeometry, mesh: THREE.Object3D) {
  if (box.isEmpty()) return
  const sx = box.max.x - box.min.x
  const sz = box.max.z - box.min.z
  if (!Number.isFinite(sx) || !Number.isFinite(sz) || !Number.isFinite(box.max.y)) return
  if (sx < 2.0 || sz < 2.0) return
  if (box.max.y < -6 || box.max.y > 6.5) return
  const surface: SupportSurface = {
    minX: box.min.x,
    maxX: box.max.x,
    minZ: box.min.z,
    maxZ: box.max.z,
    topY: box.max.y,
  }
  if (geo.type === 'CylinderGeometry' && Math.abs(sx - sz) < 0.5) {
    surface.radius = Math.min(sx, sz) / 2
    surface.cx = (box.min.x + box.max.x) / 2
    surface.cz = (box.min.z + box.max.z) / 2
  }
  if (isRoundProp(geo) || geo.type === 'ConeGeometry') surface.mesh = mesh
  out.push(surface)
}

/** 收集場景中可供背景觀眾與地面道具站立的合法固體支撐面（排除水面、岩漿、透明物與高空棚頂）。 */
export function collectSupportSurfaces(scene: THREE.Scene, gameId: string): SupportSurface[] {
  scene.updateMatrixWorld(true)
  const out: SupportSurface[] = []
  const tmpBox = new THREE.Box3()
  const instMat = new THREE.Matrix4()
  const worldMat = new THREE.Matrix4()

  scene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || obj instanceof THREE.SkinnedMesh) return
    if (isSkippedForSupport(obj)) return
    const mat = obj.material
    if (!mat || Array.isArray(mat)) return
    if (mat.transparent || mat.opacity < 0.99) return
    const color = (mat as THREE.MeshStandardMaterial).color
    if (color && (isWaterSurface(gameId, color) || isLavaSurface(gameId, color))) return
    const geo = obj.geometry
    if (!geo) return
    if (!geo.boundingBox) geo.computeBoundingBox()
    if (!geo.boundingBox) return

    if (obj instanceof THREE.InstancedMesh) {
      for (let i = 0; i < obj.count; i++) {
        obj.getMatrixAt(i, instMat)
        worldMat.multiplyMatrices(obj.matrixWorld, instMat)
        tmpBox.copy(geo.boundingBox).applyMatrix4(worldMat)
        pushBoxSupport(out, tmpBox, geo, obj)
      }
    } else {
      tmpBox.setFromObject(obj)
      pushBoxSupport(out, tmpBox, geo, obj)
    }
  })

  return out
}

/** 查詢座標 (x, z) 下方最高合法支撐面頂面高度；無支撐面回傳 null（避免物件懸空）。 */
export function findSupportSurfaceY(surfaces: readonly SupportSurface[], x: number, z: number, margin = 0.45): number | null {
  let best: number | null = null
  let ray: THREE.Raycaster | undefined
  for (const s of surfaces) {
    if (best !== null && s.topY <= best) continue
    if (s.radius !== undefined && s.cx !== undefined && s.cz !== undefined) {
      if (Math.hypot(x - s.cx, z - s.cz) > s.radius - margin) continue
    } else {
      if (x < s.minX + margin || x > s.maxX - margin || z < s.minZ + margin || z > s.maxZ - margin) continue
    }
    let y = s.topY
    if (s.mesh) {
      ray ??= new THREE.Raycaster()
      ray.set(new THREE.Vector3(x, s.topY + 1, z), new THREE.Vector3(0, -1, 0))
      const hit = ray.intersectObject(s.mesh, false)[0]
      if (!hit) continue
      y = hit.point.y
    }
    if (best === null || y > best) best = y
  }
  return best
}

/** 雲、雪球、岩塊等球狀物：地面與磚牆材質貼上去會變成鏽鐵球或黑磚，一律保留遊戲自己的樣子。 */
export function isRoundProp(geo: THREE.BufferGeometry): boolean {
  return /^(Dodecahedron|Icosahedron|Octahedron|Sphere)Geometry$/.test(geo.type)
}

/** 半埋在地面的綠色大圓球是遠處的山丘，要有草地質感；樹冠、雲、岩塊不是。 */
export function isGrassHill(mesh: THREE.Mesh): boolean {
  if (!isRoundProp(mesh.geometry)) return false
  const color = (mesh.material as THREE.MeshStandardMaterial).color
  if (!color) return false
  const { h, s } = color.getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace)
  if (h < 0.2 || h > 0.47 || s < 0.15) return false
  mesh.updateWorldMatrix(true, false)
  const box = new THREE.Box3().setFromObject(mesh)
  const height = box.max.y - box.min.y
  return box.max.x - box.min.x >= 9 && box.min.y < 0 && (box.max.y + box.min.y) / 2 < height * 0.2
}

/**
 * 每場最多替換約 `limit` 塊大面積表面。同顏色同形狀的面要換就整組換：
 * 名額在一組球台或一圈地板中間用完，會變成一半有紋路、一半沒有。
 */
export function pickSurfaces(all: THREE.Mesh[], limit = 18): THREE.Mesh[] {
  const key = (m: THREE.Mesh) => `${m.geometry.type}:${(m.material as THREE.MeshStandardMaterial).color?.getHexString()}`
  const chosen = new Set(all.slice(0, limit).map(key))
  return all.filter((m, i) => i < limit || chosen.has(key(m))).slice(0, limit * 3)
}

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

  // groundRound：貼在地上的雪坡，要和地面同材質，否則會變成一塊死白
  if (isRoundProp(geo)) return obj.userData.groundRound === true || isGrassHill(obj)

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

/** 岩漿面：032、062、070 只認鮮豔的橘紅；212、272、286、291 的岩漿原本畫成粉橘色。 */
export function isLavaSurface(gameId: string, color: THREE.Color): boolean {
  const id = gameId.slice(0, 3)
  const pastel = id === '212' || id === '272' || id === '286' || id === '291'
  if (!pastel && id !== '032' && id !== '062' && id !== '070') return false
  const { h, s, l } = color.getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace)
  return (h < 0.09 || h > 0.97) && s > (pastel ? 0.5 : 0.8) && l > 0.3 && l < 0.65
}

/** 甲板上有灰岩塊、灰球、白球、淺色尖刺、淡色光環或場邊界線要看清楚的遊戲，甲板壓暗。 */
const DARK_DECK = new Set(['163', '177', '194', '279', '285', '288'])

/**
 * 依 Mesh 原本顏色（HSL）與主題，選擇最合適的 PBR 貼圖與柔和乘色（保留原本紅藍陣營／危險區色調辨識度）。
 */
function pickPbrForSurface(
  gameId: string,
  color: THREE.Color,
  theme: DetailedThemeConfig,
): { pbrId: string; tint: THREE.Color; roughness: number; metalness: number } {
  const hsl = { h: 0, s: 0, l: 0 }
  color.getHSL(hsl)

  // 保留原色但稍微提亮避免 PBR 貼圖疊乘後過暗。
  // 太空甲板的磁磚本來就亮，維持中灰，白色格線、白球和名牌才看得見
  const deck = theme.id === 'space' && hsl.l < 0.42
  const tint = color.clone().lerp(new THREE.Color(0xffffff), deck ? 0.16 : 0.45)
  if (theme.id === 'space' && DARK_DECK.has(gameId.slice(0, 3))) tint.multiplyScalar(0.42)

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
  // 岩漿只給真的有岩漿的遊戲；其餘暖色是泥土、岩壁或木框
  if (isLavaSurface(gameId, color)) {
    return { pbrId: 'material.lava.01', tint: new THREE.Color(0xffffff), roughness: 0.75, metalness: 0.05 }
  }
  if (theme.id === 'dungeon' && hsl.s > 0.45 && hsl.h >= 0.03 && hsl.h < 0.11) {
    return { pbrId: 'material.sand.01', tint, roughness: 0.9, metalness: 0.02 }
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
      pbrId: theme.id === 'space' ? 'material.tiles.01' : 'material.asphalt.01',
      tint: deck ? tint : tint.clone().lerp(new THREE.Color(0xffffff), 0.25),
      roughness: theme.id === 'space' ? 0.45 : 0.84,
      metalness: theme.id === 'space' ? 0.35 : 0.06,
    }
  }
  // 其餘交給主題預設地面 PBR（保留原色調）
  return {
    pbrId: theme.groundPbr,
    // 火山磚貼圖本身幾乎是黑的，不提亮的話深色角色會融進地板
    tint: theme.groundPbr === 'material.volcanic_tiles.01' ? tint.clone().multiplyScalar(1.9) : tint,
    roughness: 0.84,
    metalness: theme.id === 'space' ? 0.22 : 0.05,
  }
}

/** 藍色的場地面在這些遊戲裡是水：用流動的水面，不要貼沙地或柏油。 */
const WATER_GAMES = new Set(['096', '139', '140', '149', '154', '156', '165', '186', '190', '233', '243', '274', '281', '283', '295'])
export function isWaterSurface(gameId: string, color: THREE.Color): boolean {
  if (!WATER_GAMES.has(gameId.slice(0, 3))) return false
  const hsl = { h: 0, s: 0, l: 0 }
  color.getHSL(hsl, THREE.SRGBColorSpace)
  return hsl.h > 0.46 && hsl.h < 0.6 && hsl.s > 0.22
}
export function makeWaterMaterial(color: THREE.Color, repeat: [number, number]): THREE.MeshStandardMaterial {
  const hsl = { h: 0, s: 0, l: 0 }
  color.getHSL(hsl, THREE.SRGBColorSpace)
  // 淺灰藍拉到同一片海的深淺，場地才像浮在水裡
  const tint = new THREE.Color().setHSL(0.533, 0.66, Math.min(0.42, Math.max(0.34, hsl.l * 0.72)), THREE.SRGBColorSpace)
  const map = createSurfaceTexture('water')
  map?.repeat.set(...repeat)
  return new THREE.MeshStandardMaterial({ color: tint, map, roughness: 0.42, metalness: 0.05 })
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

/** 平面遊戲的背景：真實天空與一直延伸到地平線的地面，載入完成才切換過去。 */
async function buildFlatGround(assets: AssetManager, flat: FlatBackdrop, theme: DetailedThemeConfig, game: THREE.Scene) {
  try {
    const [sky, ground] = await Promise.all([
      assets.applyHdri(flat.scene, flat.options.sunset ? 'hdri.dusk.01' : theme.hdri, { asBackground: flat.options.photoSky === true, backgroundBlurriness: theme.backgroundBlurriness }),
      assets.loadPbrMaterial(theme.groundPbr, { repeat: [44, 44], roughness: 0.95, metalness: 0, color: new THREE.Color(flat.options.ground ?? 0xffffff) }),
    ])
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), ground)
    floor.rotation.x = -Math.PI / 2
    flat.scene.add(floor)
    if (!sky) return
    flat.scene.environmentIntensity = 0.5
    // 平面遊戲的物件都正對鏡頭，頂光照不到正面，補一盞正面光顏色才鮮明
    const front = new THREE.DirectionalLight(0xffffff, 1.15)
    front.position.set(-3, 5, 30)
    game.add(front)
    flat.ready = true
  } catch {
    /* 容錯：保留原本漸層天空 */
  }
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
  const flat = engine.flat
  const theme = DETAILED_THEMES[flat?.options.theme ?? profile?.theme ?? 'meadow']
  const assets = new AssetManager('detailed')
  ;(flat?.scene ?? engine.scene).add(assets.root)
  engine.canvas.dataset.detailedScene = 'loading'
  engine.canvas.dataset.detailedTheme = theme.id

  const tasks: Promise<unknown>[] = []

  // 1. 套用真實 360° HDRI 環境光與（條件允許時）天空背景
  const useHdriBg = !flat && (profile?.hdriBackground ?? theme.hdriBackground) && !engine.hasSceneryLayer()
  if (flat) {
    tasks.push(buildFlatGround(assets, flat, theme, engine.scene))
    engine.scene.traverse((obj) => { if (obj.userData.classicOnly) obj.visible = false })
  } else tasks.push(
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
  // 限制單場替換的主要大面積表面數量，兼顧畫質與載入速度
  for (const mesh of pickSurfaces(surfaces)) {
    const oldMat = mesh.material as THREE.MeshStandardMaterial
    const color = oldMat.color ? oldMat.color.clone() : new THREE.Color(0xffffff)
    const { pbrId, tint, roughness, metalness } = pickPbrForSurface(gameId, color, theme)
    const repeat = computeSurfaceRepeat(mesh)
    if (isWaterSurface(gameId, color)) {
      const water = makeWaterMaterial(color, repeat)
      mesh.material = water
      mesh.receiveShadow = true
      mesh.onBeforeRender = () => water.map?.offset.set(performance.now() * 0.00002, performance.now() * 0.000035)
      continue
    }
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
    const treePlacements = classicTrees.map((_, i) => ({
      x: 0, z: 0, height: 4.6, rotationY: i * 1.15,
    }))
    tasks.push(
      assets.placeModel('nature.tree.oak.01', treePlacements)
        .then(batch => {
          engine.canvas.dataset.oaks = String(batch.children.length)
          attachOaks(classicTrees, batch)
        })
        .catch(() => {
          engine.canvas.dataset.oaks = 'fallback'
        }),
    )
  }

  // 3. 在相機正對面的遠景弧線擺放安全 3D 佈景與 3D 觀眾（絕不遮擋鏡頭與場地內操作）
  const viewer = flat?.camera ?? engine.camera
  const camPos = viewer.position.clone()
  const camDir = new THREE.Vector3()
  viewer.getWorldDirection(camDir)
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
  const baseRadius = flat?.options.radius ?? profile?.backdropRadius ?? Math.max(16, camDist * 0.95)

  // 頒獎台放在場地外，遠景環繞半徑大時會剛好繞到台上；台面、兩側站位與台前鏡頭都要淨空
  const podiumArea = podiumKeepClear(engine.scene)
  const blocked = (x: number, z: number, margin: number) =>
    blocksKeepClear(profile?.keepClear, x, z, margin) || blocksKeepClear(podiumArea, x, z, margin)

  if (shouldPlaceEnhancerBackdrop(engine)) {
    const supportSurfaces = flat ? null : collectSupportSurfaces(engine.scene, gameId)

    if (flat || !profile?.skipProps) {
      for (const spec of theme.props) {
        const allowFloating = (spec.yOffset ?? 0) < 0
        const placements: ModelPlacement[] = []
        for (const offset of spec.angles) {
          const a = baseAngle + offset
          const r = baseRadius * spec.radiusScale
          const x = center.x + Math.sin(a) * r
          const z = center.z + Math.cos(a) * r
          if (blocked(x, z, spec.height * 0.8)) continue
          let y = spec.yOffset ?? 0
          if (supportSurfaces && !allowFloating) {
            const supportY = findSupportSurfaceY(supportSurfaces, x, z)
            if (supportY === null) continue
            y = supportY + (spec.yOffset ?? 0)
          }
          const rotY = spec.faceCenter ? Math.atan2(center.x - x, center.z - z) : offset * 1.7
          placements.push({
            x,
            y,
            z,
            height: spec.height,
            rotationY: rotY,
            tint: spec.tint,
            emissive: spec.emissive,
            emissiveIntensity: spec.emissiveIntensity,
          })
        }
        if (placements.length > 0) {
          tasks.push(
            assets.placeModel(spec.id, placements).catch(() => {
              /* 容錯 */
            }),
          )
        }
      }
    }

    if (theme.crowd && !flat && !profile?.skipCrowd && supportSurfaces) {
      const crowdSpec = theme.crowd
      const byRole: Record<string, ModelPlacement[]> = {}
      for (const id of CROWD_IDS) byRole[id] = []
      for (let i = 0; i < crowdSpec.count; i++) {
        const frac = crowdSpec.count === 1 ? 0 : i / (crowdSpec.count - 1) - 0.5
        const a = baseAngle + frac * crowdSpec.spreadArc
        const r = baseRadius * crowdSpec.radiusScale + (i % 2) * 1.1
        const x = center.x + Math.sin(a) * r
        const z = center.z + Math.cos(a) * r
        if (blocked(x, z, 1)) continue
        const supportY = findSupportSurfaceY(supportSurfaces, x, z)
        if (supportY === null) continue
        const role = CROWD_IDS[i % CROWD_IDS.length]
        byRole[role].push({
          x,
          y: supportY,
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
  }

  void Promise.all(tasks).then(() => {
    engine.canvas.dataset.detailedScene = 'loaded'
  })

  return assets
}
