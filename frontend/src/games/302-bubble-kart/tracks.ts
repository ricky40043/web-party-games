export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface TrackSample {
  x: number
  y: number
  z: number
  /** 單位前進切線方向 (x, z) */
  tx: number
  tz: number
  /** 坡度俯仰角（弧度：正值為上坡、負值為下坡） */
  pitch: number
  /** 單位右側法線方向 (x, z) */
  rx: number
  rz: number
  /** 累計弧長（公尺） */
  dist: number
}

export interface TrackAssetPlacement {
  assetId: string
  x: number
  y: number
  z: number
  height: number
  rotationY: number
  tint?: number
  emissive?: number
  emissiveIntensity?: number
}

export interface Track3DDefinition {
  id: number
  name: string
  theme: 'town' | 'glacier' | 'desert' | 'forest' | 'neon'
  skyTop: number
  skyBottom: number
  fogColor: number
  groundColor: number
  roadColor: number
  curbA: number
  curbB: number
  railColor: number
  hdriId: string
  groundMaterialId: string
  roadMaterialId: string
  roadHalfWidth: number
  totalLength: number
  samples: TrackSample[]
  boostIndices: number[]
  itemBoxIndices: number[]
  /** 真實 GLB/glTF 路邊場景資產擺放清單 */
  glbProps: TrackAssetPlacement[]
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
}

/** 3D Catmull-Rom 封閉樣條取樣，展開為帶真實高低坡度與 pitch 的 3D 賽道骨架 */
function buildSamples(control: Vec3[], subdivisions = 14): { samples: TrackSample[]; totalLength: number } {
  const n = control.length
  const raw: Vec3[] = []
  for (let i = 0; i < n; i++) {
    const p0 = control[(i - 1 + n) % n]!
    const p1 = control[i]!
    const p2 = control[(i + 1) % n]!
    const p3 = control[(i + 2) % n]!
    for (let s = 0; s < subdivisions; s++) {
      const t = s / subdivisions
      const t2 = t * t
      const t3 = t2 * t
      const evalAxis = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
      raw.push({
        x: evalAxis(p0.x, p1.x, p2.x, p3.x),
        y: Math.max(0, evalAxis(p0.y, p1.y, p2.y, p3.y)),
        z: evalAxis(p0.z, p1.z, p2.z, p3.z),
      })
    }
  }

  const m = raw.length
  const samples: TrackSample[] = []
  let acc = 0
  for (let i = 0; i < m; i++) {
    const prev = raw[(i - 1 + m) % m]!
    const cur = raw[i]!
    const next = raw[(i + 1) % m]!
    if (i > 0) {
      acc += Math.hypot(cur.x - prev.x, cur.y - prev.y, cur.z - prev.z)
    }
    const dx = next.x - prev.x
    const dy = next.y - prev.y
    const dz = next.z - prev.z
    const hLen = Math.hypot(dx, dz) || 1
    const tx = dx / hLen
    const tz = dz / hLen
    const pitch = Math.atan2(dy, hLen)
    const rx = -tz
    const rz = tx
    samples.push({ x: cur.x, y: cur.y, z: cur.z, tx, tz, pitch, rx, rz, dist: acc })
  }
  const last = raw[m - 1]!
  const first = raw[0]!
  const totalLength = acc + Math.hypot(first.x - last.x, first.y - last.y, first.z - last.z)
  return { samples, totalLength }
}

/** 沿賽道兩側產生密集真實 GLB 路燈/旗幟（近景速度參考物）＋遠景主題大樓/巨石/樹木 */
function buildRealGlbProps(
  samples: TrackSample[],
  theme: Track3DDefinition['theme'],
  roadHalfWidth: number,
): TrackAssetPlacement[] {
  const out: TrackAssetPlacement[] = []
  const n = samples.length

  const isClearOfOtherRoad = (px: number, pz: number, minClear: number, selfIdx: number) => {
    for (let j = 0; j < n; j += 3) {
      const diff = Math.min(Math.abs(j - selfIdx), n - Math.abs(j - selfIdx))
      if (diff <= 4) continue
      const o = samples[j]!
      if (Math.hypot(px - o.x, pz - o.z) < minClear) return false
    }
    return true
  }

  // 1. 近景路邊柱（路燈／火把／旗幟）：每 11 個樣本一側交替，兼顧高速視差與穩定 60 FPS！
  for (let i = 3; i < n; i += 11) {
    const s = samples[i]!
    const rotY = Math.atan2(s.tx, s.tz)
    const side = (i / 11) % 2 === 0 ? 1 : -1
    const off = roadHalfWidth + 3.4
    const px = s.x + s.rx * side * off
    const pz = s.z + s.rz * side * off
    if (!isClearOfOtherRoad(px, pz, roadHalfWidth + 2, i)) continue

    if (theme === 'town') {
      out.push({
        assetId: 'scenery.city.lamp.01',
        x: px,
        y: s.y,
        z: pz,
        height: 8.5,
        rotationY: rotY + (side > 0 ? Math.PI / 2 : -Math.PI / 2),
      })
    } else if (theme === 'neon') {
      out.push({
        assetId: 'scenery.city.lamp.01',
        x: px,
        y: s.y,
        z: pz,
        height: 9.5,
        rotationY: rotY + (side > 0 ? Math.PI / 2 : -Math.PI / 2),
        tint: side > 0 ? 0x22d3ee : 0xec4899,
        emissive: side > 0 ? 0x22d3ee : 0xec4899,
        emissiveIntensity: 0.75,
      })
    } else if (theme === 'desert') {
      out.push({
        assetId: i % 22 === 3 ? 'scenery.dungeon.torch.01' : 'scenery.dungeon.banner.01',
        x: px,
        y: s.y,
        z: pz,
        height: 7.5,
        rotationY: rotY,
      })
    } else if (theme === 'glacier') {
      out.push({
        assetId: 'scenery.dungeon.pillar.01',
        x: px,
        y: s.y,
        z: pz,
        height: 8.0,
        rotationY: rotY,
        tint: 0xbae6fd,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.2,
      })
    } else {
      out.push({
        assetId: i % 22 === 3 ? 'scenery.dungeon.banner.01' : 'nature.tree.oak.01',
        x: px,
        y: s.y,
        z: pz,
        height: i % 22 === 3 ? 7.5 : 11,
        rotationY: rotY + i,
      })
    }
  }

  // 2. 中遠景大型主題地標（精選 ~14 處，避免過度負載確保 60 FPS）
  for (let i = 6; i < n; i += 12) {
    const s = samples[i]!
    const side = (i / 7) % 2 === 0 ? 1 : -1
    const off = roadHalfWidth + 18 + ((i * 11) % 22)
    const px = s.x + s.rx * side * off
    const pz = s.z + s.rz * side * off
    if (!isClearOfOtherRoad(px, pz, roadHalfWidth + 10, i)) continue
    const rotY = Math.atan2(s.tx, s.tz) + (side > 0 ? Math.PI : 0)

    if (theme === 'town') {
      const pick = i % 3
      out.push({
        assetId: pick === 0 ? 'scenery.city.building_a.01' : pick === 1 ? 'scenery.city.building_b.01' : 'nature.tree.oak.01',
        x: px,
        y: 0,
        z: pz,
        height: pick === 2 ? 14 : 24 + (i % 4) * 5,
        rotationY: rotY,
      })
    } else if (theme === 'glacier') {
      const pick = i % 4
      out.push({
        assetId: pick === 0 ? 'animal.polar_bear.01' : pick === 1 ? 'nature.tree.oak.01' : 'nature.rock.boulder.01',
        x: px,
        y: 0,
        z: pz,
        height: pick === 0 ? 10 : pick === 1 ? 15 : 14 + (i % 3) * 4,
        rotationY: rotY,
        tint: pick === 0 ? undefined : 0xdbeafe,
      })
    } else if (theme === 'desert') {
      const pick = i % 3
      out.push({
        assetId: pick === 0 ? 'scenery.dungeon.pillar.01' : 'nature.rock.boulder.01',
        x: px,
        y: -0.5,
        z: pz,
        height: pick === 0 ? 18 : 13 + (i % 3) * 4,
        rotationY: rotY,
        tint: 0xd97706,
      })
    } else if (theme === 'forest') {
      out.push({
        assetId: i % 3 === 0 ? 'nature.rock.boulder.01' : 'nature.tree.oak.01',
        x: px,
        y: 0,
        z: pz,
        height: i % 3 === 0 ? 10 : 16 + (i % 4) * 3,
        rotationY: rotY + i * 0.7,
      })
    } else {
      out.push({
        assetId: i % 2 === 0 ? 'scenery.space.module_a.01' : 'scenery.space.module_b.01',
        x: px,
        y: Math.max(0, s.y - 4),
        z: pz,
        height: 18 + (i % 3) * 5,
        rotationY: rotY,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.25,
      })
    }
  }

  return out
}

interface RawTrack3D {
  id: number
  name: string
  theme: Track3DDefinition['theme']
  skyTop: number
  skyBottom: number
  fogColor: number
  groundColor: number
  roadColor: number
  curbA: number
  curbB: number
  railColor: number
  hdriId: string
  groundMaterialId: string
  roadMaterialId: string
  roadHalfWidth: number
  control: Vec3[]
  boostFracs: number[]
  itemFracs: number[]
}

/** 5 條大尺度 3D 跑跑卡丁車賽道（真實 0m~38m 雲霄飛車高低起伏＋單圈 1,600m~2,100m） */
const RAW_TRACKS_3D: RawTrack3D[] = [
  {
    id: 1,
    name: '城鎮高架公路',
    theme: 'town',
    skyTop: 0x2563eb,
    skyBottom: 0xbae6fd,
    fogColor: 0xb8dcff,
    groundColor: 0x3f8f4f,
    roadColor: 0x333c4d,
    curbA: 0xef4444,
    curbB: 0xf8fafc,
    railColor: 0xe2e8f0,
    hdriId: 'hdri.day.01',
    groundMaterialId: 'material.grass.01',
    roadMaterialId: 'material.asphalt.01',
    roadHalfWidth: 13.5,
    control: [
      { x: 0, y: 1, z: 225 },
      { x: 185, y: 18, z: 225 }, // 衝出起點立刻爬上 18m 大高架坡！
      { x: 330, y: 34, z: 150 }, // 制高點俯瞰全城
      { x: 355, y: 10, z: 15 },  // 24m 急降大下坡俯衝！
      { x: 255, y: 2, z: -95 },
      { x: 125, y: 22, z: -45 }, // 二段高架跳坡
      { x: 55, y: 32, z: -185 },
      { x: -125, y: 16, z: -235 },
      { x: -295, y: 2, z: -165 },
      { x: -335, y: 20, z: -5 },
      { x: -280, y: 10, z: 165 },
      { x: -155, y: 1, z: 225 },
    ],
    boostFracs: [0.06, 0.22, 0.42, 0.62, 0.79, 0.92],
    itemFracs: [0.14, 0.34, 0.56, 0.82],
  },
  {
    id: 2,
    name: '冰河極速雪谷',
    theme: 'glacier',
    skyTop: 0x0284c7,
    skyBottom: 0xe0f2fe,
    fogColor: 0xd0ecff,
    groundColor: 0xdbeafe,
    roadColor: 0x204772,
    curbA: 0x0ea5e9,
    curbB: 0xffffff,
    railColor: 0x7dd3fc,
    hdriId: 'hdri.snow.01',
    groundMaterialId: 'material.snow.01',
    roadMaterialId: 'material.asphalt.01',
    roadHalfWidth: 14.5,
    control: [
      { x: 0, y: 2, z: 245 },
      { x: 215, y: 24, z: 240 },
      { x: 375, y: 38, z: 120 },
      { x: 340, y: 12, z: -70 },
      { x: 195, y: 2, z: -215 },
      { x: 10, y: 26, z: -165 },
      { x: -175, y: 34, z: -245 },
      { x: -345, y: 14, z: -115 },
      { x: -360, y: 2, z: 85 },
      { x: -225, y: 16, z: 225 },
    ],
    boostFracs: [0.07, 0.25, 0.46, 0.68, 0.88],
    itemFracs: [0.16, 0.38, 0.62, 0.84],
  },
  {
    id: 3,
    name: '沙漠金字塔遺跡',
    theme: 'desert',
    skyTop: 0xd97706,
    skyBottom: 0xfef3c7,
    fogColor: 0xf5d69b,
    groundColor: 0xd4a359,
    roadColor: 0x5c4c3f,
    curbA: 0xf59e0b,
    curbB: 0xfef9c3,
    railColor: 0xb45309,
    hdriId: 'hdri.dusk.01',
    groundMaterialId: 'material.sand.01',
    roadMaterialId: 'material.asphalt.01',
    roadHalfWidth: 13.5,
    control: [
      { x: 0, y: 1, z: 235 },
      { x: 205, y: 20, z: 230 },
      { x: 345, y: 34, z: 145 },
      { x: 240, y: 8, z: 15 },
      { x: 365, y: 26, z: -125 },
      { x: 210, y: 36, z: -245 },
      { x: 0, y: 12, z: -185 },
      { x: -195, y: 28, z: -255 },
      { x: -355, y: 6, z: -125 },
      { x: -250, y: 22, z: 15 },
      { x: -340, y: 10, z: 165 },
      { x: -180, y: 1, z: 235 },
    ],
    boostFracs: [0.08, 0.28, 0.5, 0.72, 0.9],
    itemFracs: [0.18, 0.4, 0.64, 0.85],
  },
  {
    id: 4,
    name: '森林髮夾山道',
    theme: 'forest',
    skyTop: 0x047857,
    skyBottom: 0xa7f3d0,
    fogColor: 0x99e0c0,
    groundColor: 0x1e5631,
    roadColor: 0x333942,
    curbA: 0x22c55e,
    curbB: 0xfef08a,
    railColor: 0x92400e,
    hdriId: 'hdri.valley.01',
    groundMaterialId: 'material.grass.01',
    roadMaterialId: 'material.asphalt.01',
    roadHalfWidth: 13.0,
    control: [
      { x: 0, y: 1, z: 235 },
      { x: 205, y: 16, z: 235 },
      { x: 345, y: 32, z: 155 },
      { x: 210, y: 24, z: 70 },
      { x: 355, y: 38, z: -35 },
      { x: 280, y: 18, z: -195 },
      { x: 90, y: 4, z: -245 },
      { x: -20, y: 22, z: -105 },
      { x: -155, y: 34, z: -235 },
      { x: -335, y: 14, z: -155 },
      { x: -240, y: 26, z: -5 },
      { x: -345, y: 10, z: 145 },
      { x: -180, y: 1, z: 235 },
    ],
    boostFracs: [0.07, 0.24, 0.46, 0.7, 0.89],
    itemFracs: [0.15, 0.36, 0.58, 0.8],
  },
  {
    id: 5,
    name: '太空霓虹雲霄道',
    theme: 'neon',
    skyTop: 0x1e1b4b,
    skyBottom: 0x4c1d95,
    fogColor: 0x1e1b4b,
    groundColor: 0x09081a,
    roadColor: 0x1c1d30,
    curbA: 0xec4899,
    curbB: 0x22d3ee,
    railColor: 0x38bdf8,
    hdriId: 'hdri.studio.01',
    groundMaterialId: 'material.volcanic_tiles.01',
    roadMaterialId: 'material.asphalt.01',
    roadHalfWidth: 14.0,
    control: [
      { x: 0, y: 4, z: 255 },
      { x: 245, y: 26, z: 255 },
      { x: 395, y: 42, z: 135 },
      { x: 370, y: 14, z: -75 },
      { x: 210, y: 30, z: -165 },
      { x: 255, y: 8, z: -265 },
      { x: 0, y: 36, z: -285 },
      { x: -255, y: 16, z: -245 },
      { x: -385, y: 38, z: -75 },
      { x: -340, y: 14, z: 125 },
      { x: -210, y: 4, z: 255 },
    ],
    boostFracs: [0.06, 0.2, 0.38, 0.56, 0.74, 0.9],
    itemFracs: [0.14, 0.33, 0.52, 0.72, 0.87],
  },
]

export const TRACKS_3D: Track3DDefinition[] = RAW_TRACKS_3D.map((t) => {
  const { samples, totalLength } = buildSamples(t.control, 14)
  const n = samples.length
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const s of samples) {
    if (s.x < minX) minX = s.x
    if (s.x > maxX) maxX = s.x
    if (s.z < minZ) minZ = s.z
    if (s.z > maxZ) maxZ = s.z
  }
  return {
    id: t.id,
    name: t.name,
    theme: t.theme,
    skyTop: t.skyTop,
    skyBottom: t.skyBottom,
    fogColor: t.fogColor,
    groundColor: t.groundColor,
    roadColor: t.roadColor,
    curbA: t.curbA,
    curbB: t.curbB,
    railColor: t.railColor,
    hdriId: t.hdriId,
    groundMaterialId: t.groundMaterialId,
    roadMaterialId: t.roadMaterialId,
    roadHalfWidth: t.roadHalfWidth,
    totalLength,
    samples,
    boostIndices: t.boostFracs.map((f) => Math.floor(f * n) % n),
    itemBoxIndices: t.itemFracs.map((f) => Math.floor(f * n) % n),
    glbProps: buildRealGlbProps(samples, t.theme, t.roadHalfWidth),
    bounds: { minX: minX - 24, maxX: maxX + 24, minZ: minZ - 24, maxZ: maxZ + 24 },
  }
})

export function resolveTrack3D(trackOption: number, random: () => number): Track3DDefinition {
  if (trackOption === 0) {
    const idx = Math.floor(random() * TRACKS_3D.length) % TRACKS_3D.length
    return TRACKS_3D[idx]!
  }
  return TRACKS_3D.find((t) => t.id === trackOption) ?? TRACKS_3D[0]!
}

export function getTrack3D(trackId: number): Track3DDefinition {
  return TRACKS_3D.find((t) => t.id === trackId) ?? TRACKS_3D[0]!
}
