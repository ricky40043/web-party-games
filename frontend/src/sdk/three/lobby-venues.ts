import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { fitStaticProp } from './static-props'

export type LobbyVenueId = 'sky_castle' | 'cyber_rooftop' | 'sakura_shrine' | 'beach_resort'

export interface LobbyVenueInfo {
  id: LobbyVenueId
  name: string
  emoji: string
  bg: number
  fog: number
  hdri: string
}

export const LOBBY_VENUES: readonly LobbyVenueInfo[] = [
  { id: 'sky_castle', name: '星光浮島', emoji: '✨', bg: 0x16123a, fog: 0x201a52, hdri: 'aarfontein_dusk_1k.hdr' },
  { id: 'cyber_rooftop', name: '霓虹天台', emoji: '🌃', bg: 0x0e0b24, fog: 0x151138, hdri: 'bergen_1k.hdr' },
  { id: 'sakura_shrine', name: '古韻庭園', emoji: '🌸', bg: 0xd9a79c, fog: 0xe3b8ac, hdri: 'aarfontein_pan_1k.hdr' },
  { id: 'beach_resort', name: '陽光海島', emoji: '🏖️', bg: 0x67c8f5, fog: 0x89d9fb, hdri: 'blaubeuren_church_square_1k.hdr' },
]

export const LOBBY_PROP_META: Record<string, { label: string; verb: string; emoji: string; color: number; glb: string; height: number }> = {
  bomb: { label: '手榴彈', verb: '投擲', emoji: '💣', color: 0xff4d4f, glb: 'game-assets/weapons/stick_grenade.glb', height: 0.72 },
  shuriken: { label: '苦無', verb: '射出', emoji: '🗡️', color: 0x38bdf8, glb: 'game-assets/weapons/kunai.glb', height: 0.75 },
  hammer: { label: '步槍', verb: '射擊', emoji: '🔫', color: 0xfacc15, glb: 'game-assets/weapons/akmn.glb', height: 0.52 },
  pie: { label: '重型鐵鎚', verb: '重砸', emoji: '🔨', color: 0xd97706, glb: 'game-assets/weapons/sledgehammer_01.glb', height: 1.38 },
  snowball: { label: '軍刀', verb: '揮砍', emoji: '⚔️', color: 0x0284c7, glb: 'game-assets/weapons/wooden_handle_saber.glb', height: 1.48 },
}

export function normalizeLobbyVenue(v?: string): LobbyVenueId {
  if (v === 'sky_castle' || v === 'cyber_rooftop' || v === 'sakura_shrine' || v === 'beach_resort') return v
  return 'sky_castle'
}

const assetBase = () => import.meta.env.BASE_URL
const gltfLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const texLoader = new THREE.TextureLoader()
const rgbeLoader = new RGBELoader()

const glbCache = new Map<string, Promise<THREE.Group>>()
const hdriCache = new Map<string, Promise<THREE.Texture>>()
interface SharedTexture {
  tex: THREE.Texture
  loaded: boolean
  waiting: { onLoad?: () => void; onError?: () => void }[]
}
const sharedTextureCache = new Map<string, SharedTexture>()

function loadGlbTemplate(relPath: string): Promise<THREE.Group> {
  let p = glbCache.get(relPath)
  if (!p) {
    p = gltfLoader.loadAsync(assetBase() + relPath).then((gltf) => gltf.scene)
    glbCache.set(relPath, p)
    p.catch(() => glbCache.delete(relPath)) // 失敗不留在快取，下次進場再試
  }
  return p
}

function loadHdri(file: string): Promise<THREE.Texture> {
  let p = hdriCache.get(file)
  if (!p) {
    p = rgbeLoader.loadAsync(assetBase() + 'game-assets/hdri/' + file).then((tex) => {
      tex.mapping = THREE.EquirectangularReflectionMapping
      return tex
    })
    hdriCache.set(file, p)
    p.catch(() => hdriCache.delete(file))
  }
  return p
}

/** 同一張貼圖全場共用。載完才通知，失敗就從快取移除，下次進場會重新下載。 */
function loadSharedTexture(
  url: string,
  repeatX: number,
  repeatY: number,
  isColor: boolean,
  onLoad?: () => void,
  onError?: () => void,
): THREE.Texture {
  const key = `${url}@${repeatX}x${repeatY}`
  const cached = sharedTextureCache.get(key)
  if (cached) {
    if (cached.loaded) onLoad?.()
    else cached.waiting.push({ onLoad, onError })
    return cached.tex
  }
  const waiting: SharedTexture['waiting'] = [{ onLoad, onError }]
  const tex = texLoader.load(
    url,
    () => {
      entry.loaded = true
      for (const w of waiting.splice(0)) w.onLoad?.()
    },
    undefined,
    () => {
      sharedTextureCache.delete(key)
      for (const w of waiting.splice(0)) w.onError?.()
    },
  )
  const entry: SharedTexture = { tex, loaded: false, waiting }
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace
  tex.userData.shared = true
  sharedTextureCache.set(key, entry)
  return tex
}

function makePbrMaterial(
  folder: string,
  repeatX = 4,
  repeatY = 4,
  overrides: Partial<THREE.MeshStandardMaterialParameters> = {},
  isAlive: () => boolean = () => true,
  timers?: ReturnType<typeof setTimeout>[],
): THREE.MeshStandardMaterial {
  const base = `${assetBase()}game-assets/materials/${folder}/`
  const normalUrl = `${base}normalMap.jpg`
  const roughnessUrl = `${base}roughnessMap.jpg`
  const detailKeySuffix = `@${repeatX}x${repeatY}`
  let detailAttached = false
  let fallbackTimer: ReturnType<typeof setTimeout> | undefined

  const mat = new THREE.MeshStandardMaterial({
    roughness: 0.85,
    metalness: 0.08,
    ...overrides,
  })

  // 沒有圖片的貼圖會畫成黑色，載入失敗時退回材質原色
  const dropMap = (slot: 'map' | 'normalMap' | 'roughnessMap') => {
    if (!isAlive()) return
    mat[slot] = null
    mat.needsUpdate = true
  }

  const attachDetailMaps = () => {
    if (detailAttached || !isAlive()) return
    detailAttached = true
    if (fallbackTimer !== undefined) {
      clearTimeout(fallbackTimer)
      fallbackTimer = undefined
    }
    mat.normalMap = loadSharedTexture(normalUrl, repeatX, repeatY, false, undefined, () => dropMap('normalMap'))
    mat.roughnessMap = loadSharedTexture(roughnessUrl, repeatX, repeatY, false, undefined, () => dropMap('roughnessMap'))
    mat.needsUpdate = true
  }

  // Load albedo map immediately so the venue renders with full textures right away;
  // defer secondary PBR maps (normal/roughness) until albedo finishes or 150ms fallback
  // unless already present in the shared texture cache.
  const detailsCached =
    sharedTextureCache.get(`${normalUrl}${detailKeySuffix}`)?.loaded
    && sharedTextureCache.get(`${roughnessUrl}${detailKeySuffix}`)?.loaded

  mat.map = loadSharedTexture(`${base}map.jpg`, repeatX, repeatY, true, () => {
    if (!detailsCached) attachDetailMaps()
  }, () => dropMap('map'))

  if (detailsCached) {
    attachDetailMaps()
  } else {
    fallbackTimer = setTimeout(attachDetailMaps, 150)
    timers?.push(fallbackTimer)
  }

  return mat
}

function placeGlb(
  parent: THREE.Object3D,
  relPath: string,
  placements: readonly { x: number; y?: number; z: number; height: number; rotY?: number; tint?: number }[],
  isAlive: () => boolean,
  onPlaced?: (objs: THREE.Object3D[]) => void,
) {
  loadGlbTemplate(relPath)
    .then((tpl) => {
      if (!isAlive()) return
      const created: THREE.Object3D[] = []
      for (const p of placements) {
        const fitted = fitStaticProp(tpl.clone(true), p.height)
        fitted.position.set(p.x, p.y ?? 0, p.z)
        fitted.rotation.y = p.rotY ?? 0
        if (p.tint !== undefined) {
          fitted.traverse((o) => {
            if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) {
              o.material = o.material.clone()
              o.material.color.lerp(new THREE.Color(p.tint!), 0.45)
            }
          })
        }
        parent.add(fitted)
        created.push(fitted)
      }
      onPlaced?.(created)
    })
    .catch(() => {
      /* ignore optional prop load errors in headless tests */
    })
}

function addMesh(parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(g, m)
  o.position.set(x, y, z)
  parent.add(o)
  return o
}

export interface BuiltLobbyVenue {
  group: THREE.Group
  update: (t: number) => void
  dispose: () => void
}

export function buildLobbyVenue(scene: THREE.Scene, venueId: LobbyVenueId): BuiltLobbyVenue {
  const info = LOBBY_VENUES.find((v) => v.id === venueId) ?? LOBBY_VENUES[0]
  scene.background = new THREE.Color(info.bg)
  scene.fog = new THREE.Fog(info.fog, 28, 76)

  let alive = true
  const group = new THREE.Group()
  const animators: Array<(t: number) => void> = []
  const detailTimers: ReturnType<typeof setTimeout>[] = []
  const pbr = (
    folder: string,
    repeatX = 4,
    repeatY = 4,
    overrides: Partial<THREE.MeshStandardMaterialParameters> = {},
  ) => makePbrMaterial(folder, repeatX, repeatY, overrides, () => alive, detailTimers)

  // Apply real HDRI environment map for realistic PBR reflections
  loadHdri(info.hdri)
    .then((env) => {
      if (alive) scene.environment = env
    })
    .catch(() => {})

  if (venueId === 'sky_castle') {
    // Real Marble + Stone Tiles PBR floating island
    const marbleMat = pbr('marble_012', 5, 5, { roughness: 0.42, metalness: 0.12 })
    const tilesMat = pbr('tiles_141', 6, 6, { roughness: 0.62, metalness: 0.15 })
    const ruinsMat = pbr('rabdentse_ruins_wall', 4, 2, { roughness: 0.8 })
    const goldTrim = pbr('metal_064', 8, 1, { color: 0xf6c453, roughness: 0.3, metalness: 0.78 })

    addMesh(group, new THREE.CylinderGeometry(12.0, 8.6, 2.2, 48), ruinsMat, 0, -1.14, 0)
    addMesh(group, new THREE.CylinderGeometry(11.8, 12.0, 0.16, 48), tilesMat, 0, -0.09, 0)
    addMesh(group, new THREE.BoxGeometry(14.8, 0.08, 14.8), marbleMat, 0, -0.02, 0)

    for (const x of [-7.45, 7.45]) addMesh(group, new THREE.BoxGeometry(0.18, 0.24, 15.0), goldTrim, x, 0.11, 0)
    for (const z of [-7.45, 7.45]) addMesh(group, new THREE.BoxGeometry(15.0, 0.24, 0.18), goldTrim, 0, 0.11, z)

    // Real KayKit decorated stone pillars around the floating island
    const pillarSpots = Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8
      return { x: Math.cos(a) * 9.8, z: Math.sin(a) * 9.8, height: 4.2, rotY: -a }
    })
    placeGlb(group, 'game-assets/kaykit-dungeon/pillar_decorated.glb', pillarSpots, () => alive)

    // Grand temple arched walls & stairs in the back
    placeGlb(
      group,
      'game-assets/kaykit-dungeon/wall_arched.glb',
      [
        { x: -3.2, z: -9.2, height: 4.4, rotY: 0 },
        { x: 3.2, z: -9.2, height: 4.4, rotY: 0 },
      ],
      () => alive,
    )
    placeGlb(group, 'game-assets/kaykit-dungeon/stairs.glb', [{ x: 0, z: -8.6, height: 1.8, rotY: 0 }], () => alive)

    // Real lit torches at the 4 corners
    placeGlb(
      group,
      'game-assets/kaykit-dungeon/torch_lit.glb',
      [
        { x: -6.8, z: -6.8, height: 2.2 },
        { x: 6.8, z: -6.8, height: 2.2 },
        { x: -6.8, z: 6.8, height: 2.2 },
        { x: 6.8, z: 6.8, height: 2.2 },
      ],
      () => alive,
    )

    // Distant floating starlight sanctuaries using real space modules
    placeGlb(
      group,
      'game-assets/scenery/space/basemodule_A.gltf',
      [
        { x: -16, y: 2.5, z: -14, height: 5.5, rotY: 0.6 },
        { x: 17, y: 3.2, z: -12, height: 5.2, rotY: -0.8 },
      ],
      () => alive,
      (objs) => {
        animators.push((t) => {
          objs.forEach((o, i) => {
            o.position.y = (i === 0 ? 2.5 : 3.2) + Math.sin(t * 0.9 + i * 2) * 0.45
            o.rotation.y += 0.002
          })
        })
      },
    )

    // Subtle golden star ring orbiting the island
    const starRing = addMesh(group, new THREE.TorusGeometry(13.8, 0.09, 10, 72), goldTrim, 0, 1.1, 0)
    starRing.rotation.x = Math.PI / 2
    animators.push((t) => {
      starRing.rotation.z = t * 0.18
    })
  } else if (venueId === 'cyber_rooftop') {
    // Real Asphalt + Metal PBR rooftop
    const asphaltMat = pbr('asphalt_033', 5, 5, { roughness: 0.72, metalness: 0.15 })
    const metalMat = pbr('metal_064', 6, 6, { color: 0x3b426b, roughness: 0.35, metalness: 0.75 })
    const neonCyan = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x22d3ee, emissiveIntensity: 1.2, roughness: 0.2 })
    const neonPink = new THREE.MeshStandardMaterial({ color: 0xf472b6, emissive: 0xf472b6, emissiveIntensity: 1.2, roughness: 0.2 })

    addMesh(group, new THREE.CylinderGeometry(12.2, 13.0, 1.0, 48), metalMat, 0, -0.52, 0)
    addMesh(group, new THREE.BoxGeometry(15.0, 0.08, 15.0), asphaltMat, 0, -0.02, 0)
    for (const x of [-7.5, 7.5]) addMesh(group, new THREE.BoxGeometry(0.1, 0.1, 15.2), neonCyan, x, 0.1, 0)
    for (const z of [-7.5, 7.5]) addMesh(group, new THREE.BoxGeometry(15.2, 0.1, 0.1), neonPink, 0, 0.1, z)

    // Real city buildings skyline & streetlights
    placeGlb(
      group,
      'game-assets/scenery/city/building_A.gltf',
      [
        { x: -17, y: -5, z: -15, height: 15, rotY: 0.4 },
        { x: 16, y: -5, z: -16, height: 16, rotY: -0.5 },
        { x: -20, y: -5, z: 4, height: 14, rotY: 1.2 },
      ],
      () => alive,
    )
    placeGlb(
      group,
      'game-assets/scenery/city/building_B.gltf',
      [
        { x: -5, y: -5, z: -20, height: 17, rotY: 0 },
        { x: 6, y: -5, z: -19, height: 14, rotY: -0.2 },
        { x: 20, y: -5, z: 5, height: 15, rotY: -1.3 },
      ],
      () => alive,
    )
    placeGlb(
      group,
      'game-assets/scenery/city/streetlight.gltf',
      [
        { x: -8.2, z: -8.2, height: 4.5, rotY: Math.PI / 4 },
        { x: 8.2, z: -8.2, height: 4.5, rotY: -Math.PI / 4 },
        { x: -8.2, z: 8.2, height: 4.5, rotY: (3 * Math.PI) / 4 },
        { x: 8.2, z: 8.2, height: 4.5, rotY: (-3 * Math.PI) / 4 },
      ],
      () => alive,
    )
    placeGlb(group, 'game-assets/scenery/space/basemodule_B.gltf', [{ x: 0, z: -10.5, height: 4.2, rotY: 0 }], () => alive)
  } else if (venueId === 'sakura_shrine') {
    // Real Grass + Wooden Planks + Ruins Stone PBR courtyard
    const grassMat = pbr('grass_005', 8, 8, { roughness: 0.92 })
    const planksMat = pbr('planks_040', 5, 5, { roughness: 0.78 })
    const stoneMat = pbr('rabdentse_ruins_wall', 5, 2, { roughness: 0.85 })

    addMesh(group, new THREE.CylinderGeometry(24, 24, 0.2, 48), grassMat, 0, -0.52, 0)
    addMesh(group, new THREE.CylinderGeometry(12.0, 12.6, 0.8, 48), stoneMat, 0, -0.4, 0)
    addMesh(group, new THREE.BoxGeometry(14.8, 0.08, 14.8), planksMat, 0, -0.02, 0)

    // Real oak trees (tinted soft sakura pink) + red dungeon banners + arched walls + lit torches
    const treeSpots = [
      { x: -10.2, z: -7.5, height: 6.2, rotY: 0.5, tint: 0xffb7d5 },
      { x: 10.2, z: -7.5, height: 6.4, rotY: 2.1, tint: 0xffc6de },
      { x: -10.5, z: 5.5, height: 5.8, rotY: 1.3, tint: 0xffb7d5 },
      { x: 10.5, z: 5.5, height: 6.0, rotY: 3.4, tint: 0xffc6de },
    ]
    placeGlb(group, 'game-assets/nature/oak_trees.glb', treeSpots, () => alive)
    placeGlb(
      group,
      'game-assets/scenery/dungeon/banner_red.glb',
      [
        { x: -4.2, z: -8.2, height: 3.8, rotY: 0 },
        { x: 4.2, z: -8.2, height: 3.8, rotY: 0 },
      ],
      () => alive,
    )
    placeGlb(group, 'game-assets/kaykit-dungeon/wall_arched.glb', [{ x: 0, z: -9.4, height: 4.8, rotY: 0 }], () => alive)
    placeGlb(
      group,
      'game-assets/kaykit-dungeon/torch_lit.glb',
      [
        { x: -6.5, z: -6.5, height: 2.3 },
        { x: 6.5, z: -6.5, height: 2.3 },
        { x: -6.5, z: 6.5, height: 2.3 },
        { x: 6.5, z: 6.5, height: 2.3 },
      ],
      () => alive,
    )
  } else {
    // beach_resort: Real Sand Ground + Wood Boardwalk PBR + Ocean + Dolphins, Crabs, Trees, Barrels
    const sandMat = pbr('ground_054', 7, 7, { color: 0xffe4a8, roughness: 0.92 })
    const woodMat = pbr('wood_099', 6, 6, { roughness: 0.78 })
    const oceanMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.16, metalness: 0.25 })

    const ocean = addMesh(group, new THREE.CylinderGeometry(38, 38, 0.25, 48), oceanMat, 0, -0.62, 0)
    addMesh(group, new THREE.CylinderGeometry(12.6, 14.2, 0.85, 48), sandMat, 0, -0.42, 0)
    addMesh(group, new THREE.BoxGeometry(14.6, 0.08, 14.6), woodMat, 0, -0.02, 0)

    placeGlb(
      group,
      'game-assets/nature/oak_trees.glb',
      [
        { x: -10.0, z: -7.2, height: 5.8, rotY: 0.8 },
        { x: 10.0, z: -7.2, height: 6.0, rotY: 2.4 },
      ],
      () => alive,
    )
    placeGlb(
      group,
      'game-assets/kaykit-dungeon/barrel_large.glb',
      [
        { x: -8.4, z: 1.5, height: 1.3 },
        { x: -8.9, z: 2.6, height: 1.15 },
        { x: 8.5, z: -2.0, height: 1.3 },
      ],
      () => alive,
    )
    placeGlb(
      group,
      'game-assets/animals/crab.glb',
      [
        { x: -8.8, z: 5.2, height: 0.85, rotY: 0.7 },
        { x: 8.9, z: 4.8, height: 0.85, rotY: -0.9 },
      ],
      () => alive,
    )
    placeGlb(
      group,
      'game-assets/animals/dolphin.glb',
      [
        { x: -15.5, y: -0.1, z: -6, height: 1.8, rotY: 0.6 },
        { x: 15.5, y: -0.1, z: -4, height: 1.8, rotY: -0.8 },
      ],
      () => alive,
      (objs) => {
        animators.push((t) => {
          ocean.position.y = -0.62 + Math.sin(t * 1.3) * 0.05
          objs.forEach((d, idx) => {
            d.position.y = -0.25 + Math.sin(t * 2.1 + idx * 2.2) * 0.55
            d.rotation.x = Math.cos(t * 2.1 + idx * 2.2) * 0.25
          })
        })
      },
    )
  }

  scene.add(group)
  return {
    group,
    update: (t: number) => {
      for (const fn of animators) fn(t)
    },
    dispose: () => {
      alive = false
      for (const timer of detailTimers) clearTimeout(timer)
      detailTimers.length = 0
    },
  }
}

export function createLobbyPropMesh(kind: string): THREE.Group {
  const g = new THREE.Group()
  if (kind === 'bullet') {
    // High-contrast fiery orange + bright gold tracer beam (clearly visible even on bright marble)
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.035, 2.4, 8),
      new THREE.MeshBasicMaterial({ color: 0xffd700 }),
    )
    core.rotation.x = Math.PI / 2
    const glow = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.08, 2.7, 8),
      new THREE.MeshBasicMaterial({ color: 0xff4500, transparent: true, opacity: 0.8 }),
    )
    glow.rotation.x = Math.PI / 2
    g.add(core, glow)
    return g
  }
  if (kind === 'slash') {
    // High-contrast deep blue + electric cyan sword slash crescent arc (pops on marble & dark floors)
    const outer = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 2.35, 28, 1, -Math.PI * 0.48, Math.PI * 0.96),
      new THREE.MeshBasicMaterial({ color: 0x0284c7, transparent: true, opacity: 0.92, side: THREE.DoubleSide }),
    )
    outer.rotation.x = -Math.PI / 2
    const inner = new THREE.Mesh(
      new THREE.RingGeometry(1.45, 2.18, 28, 1, -Math.PI * 0.44, Math.PI * 0.88),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.95, side: THREE.DoubleSide }),
    )
    inner.rotation.x = -Math.PI / 2
    inner.position.y = 0.02
    const edge = new THREE.Mesh(
      new THREE.RingGeometry(1.92, 2.12, 28, 1, -Math.PI * 0.4, Math.PI * 0.8),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.98, side: THREE.DoubleSide }),
    )
    edge.rotation.x = -Math.PI / 2
    edge.position.y = 0.04
    g.add(outer, inner, edge)
    return g
  }
  if (kind === 'slam') {
    // Heavy war-hammer golden-orange shockwave rings
    const outer = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 1.05, 28),
      new THREE.MeshBasicMaterial({ color: 0xea580c, transparent: true, opacity: 0.92, side: THREE.DoubleSide }),
    )
    outer.rotation.x = -Math.PI / 2
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.78, 1.6, 14, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.78, side: THREE.DoubleSide }),
    )
    pillar.position.y = 0.8
    g.add(outer, pillar)
    return g
  }
  if (kind === 'kunai') {
    // Straight-flying kunai with high-contrast deep-blue/cyan wind streak trail
    const streak = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.14, 2.0, 8),
      new THREE.MeshBasicMaterial({ color: 0x0284c7, transparent: true, opacity: 0.82 }),
    )
    streak.rotation.x = Math.PI / 2
    streak.position.z = -0.95
    g.add(streak)
    loadGlbTemplate(LOBBY_PROP_META.shuriken.glb)
      .then((tpl) => {
        const fitted = fitStaticProp(tpl.clone(true), 0.95)
        // Kunai native tip points toward (0, -0.152, +0.108); rotate -0.95 rad around X so the sharp tip points straight forward (+Z)
        fitted.rotation.x = -0.95
        const box = new THREE.Box3().setFromObject(fitted)
        fitted.position.sub(box.getCenter(new THREE.Vector3()))
        g.add(fitted)
      })
      .catch(() => {})
    return g
  }
  const lookupKey = kind === 'grenade' ? 'bomb' : kind
  const meta = LOBBY_PROP_META[lookupKey] ?? LOBBY_PROP_META.bomb
  loadGlbTemplate(meta.glb)
    .then((tpl) => {
      const fitted = fitStaticProp(tpl.clone(true), meta.height)
      const box = new THREE.Box3().setFromObject(fitted)
      const c = box.getCenter(new THREE.Vector3())
      fitted.position.sub(c)
      g.add(fitted)
    })
    .catch(() => {})
  return g
}
