import { batchOak } from './oak'
import { closeRockShell, ROCK_SHELL_ID } from './rock-shell'
import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'
import registryJson from './asset-registry.json'
import { fitStaticProp } from './static-props'
import { hostQuality, type QualityProfile, type QualityTier } from './quality'
import type { ArtStyle } from './art-style'

export interface PbrMapRef {
  url: string
  bytes: number
  sha256: string
}

export type PbrMapSlot = 'map' | 'normalMap' | 'roughnessMap' | 'emissiveMap'

export interface AssetVariant {
  type: 'procedural' | 'glb' | 'split-glb' | 'pbr' | 'hdri'
  factory?: string
  url?: string
  parts?: string[]
  expectedSha256?: string
  bytes?: number
  sha256?: string
  maps?: Partial<Record<PbrMapSlot, PbrMapRef>>
}

/** 依畫質層級篩選實際會載入的 PBR 貼圖槽位，供正式載入與預載共用。 */
export function selectPbrMapSlots(
  maps: AssetVariant['maps'] | undefined,
  tier: QualityTier,
): Partial<Record<PbrMapSlot, PbrMapRef>> {
  if (!maps) return {}
  const selected: Partial<Record<PbrMapSlot, PbrMapRef>> = {}
  if (maps.map) selected.map = maps.map
  if (tier !== 'low') {
    if (maps.normalMap) selected.normalMap = maps.normalMap
    if (maps.roughnessMap) selected.roughnessMap = maps.roughnessMap
  }
  if (maps.emissiveMap) selected.emissiveMap = maps.emissiveMap
  return selected
}

export interface AssetEntry {
  id: string
  category: string
  author: string
  license: string
  sourceUrl: string
  variants: {
    classic: AssetVariant
    detailed: AssetVariant
  }
}

export const ASSET_CATALOG: readonly AssetEntry[] = registryJson as unknown as AssetEntry[]
export const ASSET_REGISTRY = new Map<string, AssetEntry>(ASSET_CATALOG.map((e) => [e.id, e]))

export function resolveAssetVariant(id: string, style: ArtStyle): AssetVariant | null {
  const entry = ASSET_REGISTRY.get(id)
  if (!entry) return null
  return entry.variants[style] ?? entry.variants.classic
}

export interface AssetLoadDiagnostic {
  id: string
  style: ArtStyle
  status: 'loaded' | 'failed'
  loadMs: number
  isFallback: boolean
  error?: string
}

export interface ModelPlacement {
  x: number
  y?: number
  z: number
  height: number
  rotationY?: number
  scaleX?: number
  scaleZ?: number
  /** 選用：套用冷暖覆色（例如雪地岩石覆霜、太空暗岩） */
  tint?: number
  /** 選用：微幅自發光補色（例如雪岩冷藍光、熔岩微紅） */
  emissive?: number
  emissiveIntensity?: number
}

function disposeObject3DResources(roots: Iterable<THREE.Object3D>) {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  const textures = new Set<THREE.Texture>()
  const skeletons = new Set<THREE.Skeleton>()
  for (const root of roots) {
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return
      if (obj instanceof THREE.SkinnedMesh) skeletons.add(obj.skeleton)
      if (obj.geometry) geometries.add(obj.geometry)
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (const m of mats) if (m) materials.add(m)
    })
  }
  for (const m of materials) {
    for (const v of Object.values(m)) {
      if (v instanceof THREE.Texture) textures.add(v)
    }
    m.dispose()
  }
  textures.forEach((t) => t.dispose())
  geometries.forEach((g) => g.dispose())
  skeletons.forEach(s => s.dispose())
}

/**
 * 全平台共用雙版本 3D 資產管理器（單一場景生命週期）。
 * 整合 AssetRegistry、AssetCache（請求去重）、MaterialLibrary、EnvironmentLibrary 與 AssetDiagnostics。
 * 呼叫 dispose() 時會完整釋放所有 GPU Geometry / Material / Texture / PMREM 資源。
 */
export class AssetManager {
  readonly root = new THREE.Group()
  private readonly gltfLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  private readonly texLoader = new THREE.TextureLoader()
  private readonly rgbeLoader = new RGBELoader()

  private readonly gltfCache = new Map<string, Promise<GLTF>>()
  private readonly mapCache = new Map<string, Promise<THREE.Texture>>()
  private readonly loadedRoots = new Set<THREE.Object3D>()
  private readonly ownedMaterials = new Set<THREE.Material>()
  private readonly ownedTextures = new Set<THREE.Texture>()
  private readonly diagnostics: AssetLoadDiagnostic[] = []
  private disposed = false

  constructor(
    public readonly style: ArtStyle,
    private readonly getQuality: () => QualityProfile = () => hostQuality.profile,
  ) {
    this.root.name = `AssetManagerRoot:${style}`
  }

  getDiagnostics(): readonly AssetLoadDiagnostic[] {
    return this.diagnostics
  }

  hasLoadedDetailedAssets(): boolean {
    return this.diagnostics.some((d) => d.style === 'detailed' && d.status === 'loaded' && !d.isFallback)
  }

  /** 載入並快取單一 GLB/glTF 資產模板（支援 glb 與 split-glb 請求去重） */
  loadGltf(id: string): Promise<GLTF> {
    if (this.disposed) return Promise.reject(new Error('AssetManager disposed'))
    const variant = resolveAssetVariant(id, this.style)
    const isGlb = variant?.type === 'glb' && !!variant.url
    const isSplitGlb = variant?.type === 'split-glb' && !!variant.parts?.length
    if (!variant || (!isGlb && !isSplitGlb)) {
      return Promise.reject(new Error(`No GLB variant for asset "${id}" in style "${this.style}"`))
    }
    const existing = this.gltfCache.get(id)
    if (existing) return existing

    const start = performance.now()
    const loadPromise: Promise<GLTF> = isGlb
      ? this.gltfLoader.loadAsync(variant.url!)
      : Promise.all(
          variant.parts!.map((u) =>
            fetch(u).then((res) => {
              if (!res.ok) throw new Error(`HTTP ${res.status} for ${u}`)
              return res.arrayBuffer()
            }),
          ),
        ).then(async (chunks) => {
          const total = chunks.reduce((s, b) => s + b.byteLength, 0)
          const merged = new Uint8Array(total)
          let offset = 0
          for (const c of chunks) {
            merged.set(new Uint8Array(c), offset)
            offset += c.byteLength
          }
          if (variant.expectedSha256 && globalThis.crypto?.subtle) {
            const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', merged.buffer))
            const hex = Array.from(hash, b => b.toString(16).padStart(2, '0')).join('')
            if (hex !== variant.expectedSha256) throw new Error('Asset SHA256 mismatch: ' + id)
          }
          return this.gltfLoader.parseAsync(merged.buffer, '')
        })

    const job = loadPromise
      .then((gltf) => {
        if (this.disposed) {
          disposeObject3DResources([gltf.scene])
          throw new Error('AssetManager disposed')
        }
        if (id === 'nature.tree.oak.01') batchOak(gltf.scene)
        if (id === ROCK_SHELL_ID) closeRockShell(gltf.scene)
        this.loadedRoots.add(gltf.scene)
        this.diagnostics.push({
          id,
          style: this.style,
          status: 'loaded',
          loadMs: Math.round(performance.now() - start),
          isFallback: false,
        })
        return gltf
      })
      .catch((err) => {
        this.gltfCache.delete(id)
        this.diagnostics.push({
          id,
          style: this.style,
          status: 'failed',
          loadMs: Math.round(performance.now() - start),
          isFallback: true,
          error: String(err),
        })
        throw err
      })

    this.gltfCache.set(id, job)
    return job
  }

  /** 批次放置靜態或場景 3D 模型（統一落地與高度正規化，自動支援 SkinnedMesh 骨架克隆，絕不影響遊戲物理座標） */
  async placeModel(id: string, placements: readonly ModelPlacement[]): Promise<THREE.Group> {
    const gltf = await this.loadGltf(id)
    if (this.disposed) throw new Error('AssetManager disposed')
    let hasSkinned = false
    gltf.scene.traverse((obj) => {
      if ((obj as THREE.SkinnedMesh).isSkinnedMesh) hasSkinned = true
    })
    const batch = new THREE.Group()
    batch.name = `asset:${id}`
    for (const p of placements) {
      const cloned = hasSkinned ? cloneSkinned(gltf.scene) : gltf.scene.clone(true)
      const fitted = fitStaticProp(cloned, p.height)
      fitted.position.set(p.x, p.y ?? 0, p.z)
      fitted.rotation.y = p.rotationY ?? 0
      if (p.scaleX !== undefined) fitted.scale.x *= p.scaleX
      if (p.scaleZ !== undefined) fitted.scale.z *= p.scaleZ
      fitted.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true
          obj.receiveShadow = true
          if (p.tint !== undefined || p.emissive !== undefined) {
            const cloneMat = (m: THREE.Material) => {
              const cm = m.clone()
              if (cm instanceof THREE.MeshStandardMaterial) {
                if (p.tint !== undefined) cm.color.setHex(p.tint)
                if (p.emissive !== undefined) {
                  cm.emissive.setHex(p.emissive)
                  cm.emissiveIntensity = p.emissiveIntensity ?? 0.35
                }
              }
              return cm
            }
            obj.material = Array.isArray(obj.material) ? obj.material.map(cloneMat) : cloneMat(obj.material)
          }
        }
      })
      batch.add(fitted)
    }
    this.root.add(batch)
    return batch
  }

  /** 載入含骨架與動畫的 GLB 模型（回傳已正規化的 group、AnimationMixer 與動畫清單） */
  async loadAnimatedModel(
    id: string,
    height: number,
  ): Promise<{ group: THREE.Group; mixer: THREE.AnimationMixer; clips: THREE.AnimationClip[] }> {
    const gltf = await this.loadGltf(id)
    if (this.disposed) throw new Error('AssetManager disposed')
    // Animated skinned meshes use the loaded scene directly for reliable bone bindings
    const group = fitStaticProp(gltf.scene, height)
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true
        obj.receiveShadow = true
      }
    })
    const mixer = new THREE.AnimationMixer(gltf.scene)
    this.root.add(group)
    return { group, mixer, clips: gltf.animations }
  }

  /**
   * 共用 MaterialLibrary：載入 PBR 材質（依目前 Render Quality 自動決定是否啟用 Normal/Roughness，
   * 讓精細版美術在低畫質電腦也能流暢運行）。
   */
  async loadPbrMaterial(
    id: string,
    options: {
      repeat?: [number, number]
      roughness?: number
      metalness?: number
      emissiveIntensity?: number
      color?: THREE.ColorRepresentation
    } = {},
  ): Promise<THREE.MeshStandardMaterial> {
    if (this.disposed) throw new Error('AssetManager disposed')
    const variant = resolveAssetVariant(id, this.style)
    if (!variant || variant.type !== 'pbr' || !variant.maps) {
      throw new Error(`No PBR variant for material "${id}" in style "${this.style}"`)
    }
    const start = performance.now()
    const quality = this.getQuality()
    const repeat = options.repeat ?? [1, 1]

    const loadTex = async (url: string, isColor: boolean): Promise<THREE.Texture> => {
      let shared = this.mapCache.get(url)
      if (!shared) {
        shared = this.texLoader.loadAsync(url)
        this.mapCache.set(url, shared)
        shared.catch(() => this.mapCache.delete(url))
      }
      // Clones share one image, so the GPU keeps a single copy however many surfaces use it. Cloning marks the image
      // as changed, which would upload it again; put its version back.
      const source = (await shared).source, version = source.version
      const tex = (await shared).clone()
      source.version = version
      if (this.disposed) {
        tex.dispose()
        throw new Error('AssetManager disposed')
      }
      tex.wrapS = THREE.RepeatWrapping
      tex.wrapT = THREE.RepeatWrapping
      tex.repeat.set(repeat[0], repeat[1])
      tex.anisotropy = quality.tier === 'low' ? 1 : quality.tier === 'medium' ? 4 : 8
      if (isColor) tex.colorSpace = THREE.SRGBColorSpace
      this.ownedTextures.add(tex)
      return tex
    }

    const matOpts: THREE.MeshStandardMaterialParameters = {
      roughness: options.roughness ?? 0.82,
      metalness: options.metalness ?? 0.06,
      color: options.color ?? 0xffffff,
    }

    const selectedMaps = selectPbrMapSlots(variant.maps, quality.tier)
    const tasks: Promise<void>[] = []
    if (selectedMaps.map) {
      tasks.push(
        loadTex(selectedMaps.map.url, true).then((t) => {
          matOpts.map = t
        }),
      )
    }
    if (selectedMaps.normalMap) {
      tasks.push(
        loadTex(selectedMaps.normalMap.url, false).then((t) => {
          matOpts.normalMap = t
        }),
      )
    }
    if (selectedMaps.roughnessMap) {
      tasks.push(
        loadTex(selectedMaps.roughnessMap.url, false).then((t) => {
          matOpts.roughnessMap = t
          matOpts.roughness = 1.0
        }),
      )
    }
    if (selectedMaps.emissiveMap) {
      tasks.push(
        loadTex(selectedMaps.emissiveMap.url, true).then((t) => {
          matOpts.emissiveMap = t
          matOpts.emissive = new THREE.Color(0xffffff)
          matOpts.emissiveIntensity = options.emissiveIntensity ?? 1.4
        }),
      )
    }

    await Promise.all(tasks)
    const mat = new THREE.MeshStandardMaterial(matOpts)
    this.ownedMaterials.add(mat)
    this.diagnostics.push({
      id,
      style: this.style,
      status: 'loaded',
      loadMs: Math.round(performance.now() - start),
      isFallback: false,
    })
    return mat
  }

  /**
   * 共用 EnvironmentLibrary：載入 Poly Haven HDRI 作為場景環境光（與可選天空背景）。
   * 依 Render Quality 自動調整環境反射強度。
   */
  async applyHdri(
    scene: THREE.Scene,
    id: string,
    options: { asBackground?: boolean; backgroundBlurriness?: number } = {},
  ): Promise<THREE.Texture | null> {
    if (this.disposed) return null
    const variant = resolveAssetVariant(id, this.style)
    if (!variant || variant.type !== 'hdri' || !variant.url) return null
    const start = performance.now()
    try {
      const tex = await this.rgbeLoader.loadAsync(variant.url)
      if (this.disposed) {
        tex.dispose()
        return null
      }
      tex.mapping = THREE.EquirectangularReflectionMapping
      this.ownedTextures.add(tex)
      const quality = this.getQuality()
      scene.environment = tex
      if ('environmentIntensity' in scene) {
        ;(scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity =
          quality.tier === 'low' ? 0.35 : Math.max(0.55, quality.envIntensity)
      }
      if (options.asBackground) {
        scene.background = tex
        if ('backgroundBlurriness' in scene && options.backgroundBlurriness !== undefined) {
          ;(scene as THREE.Scene & { backgroundBlurriness: number }).backgroundBlurriness =
            options.backgroundBlurriness
        }
      }
      this.diagnostics.push({
        id,
        style: this.style,
        status: 'loaded',
        loadMs: Math.round(performance.now() - start),
        isFallback: false,
      })
      return tex
    } catch (err) {
      this.diagnostics.push({
        id,
        style: this.style,
        status: 'failed',
        loadMs: Math.round(performance.now() - start),
        isFallback: true,
        error: String(err),
      })
      return null
    }
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.root.removeFromParent()
    this.root.clear()
    disposeObject3DResources(this.loadedRoots)
    this.loadedRoots.clear()
    this.ownedMaterials.forEach((m) => m.dispose())
    this.ownedMaterials.clear()
    this.ownedTextures.forEach((t) => t.dispose())
    this.ownedTextures.clear()
    this.mapCache.clear()
    this.gltfCache.clear()
  }
}
