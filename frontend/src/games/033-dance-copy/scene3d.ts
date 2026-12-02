import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'

const NEON_PALETTE = [0xff4d6d, 0x3a86ff, 0x2ec27e, 0xffd23f, 0xc084fc, 0x22d3ee, 0xf72585]

function toonMat(color: number, roughness = 0.55, metalness = 0.08) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

export interface LaserBeam {
  pivot: THREE.Group
  mat: THREE.MeshBasicMaterial
  baseZ: number
  speed: number
  phase: number
  hueOffset: number
}

export interface FloorTile {
  mat: THREE.MeshStandardMaterial
  ix: number
  iz: number
}

export interface DiscoSceneRefs {
  stage: three.ShowStageRefs
  podium: three.PodiumRig
  discoBall: THREE.Group
  discoLight: THREE.PointLight
  lasers: LaserBeam[]
  woofers: THREE.Mesh[]
  floorTiles: FloorTile[]
  playerTiles: Map<string, { mat: THREE.MeshStandardMaterial; flash: number; color: THREE.Color }>
  playerBasePos: Map<string, THREE.Vector3>
  updateAmbient(dt: number, timeSec: number, beatIndex: number, beatPulse: number): void
  flashPlayer(playerId: string, hexColor: string | number, isError?: boolean): void
}

/**
 * 建立 3D 迪斯可霓虹舞廳舞台：
 * - 以共用 buildShowStage 建立 16:9 巨型 3D LED 大螢幕與前排 1～8 隻動物舞者
 * - 鋪設隨拍點閃爍的發光格紋舞池＋每位玩家腳下專屬霓虹舞步磚
 * - 懸掛旋轉鏡面迪斯可球、兩側重低音音箱塔、雷射聚光燈柱與氣球柱
 * - 內建偏遠區域 3D 頒獎台（PodiumRig）
 */
export function buildDiscoScene(players: RosterPlayer[]): DiscoSceneRefs {
  const screenW = 14.0
  const screenH = 7.88 // 精準 16:9
  const stage = three.buildShowStage(players, {
    floorColor: 0x160b36,
    wallColor: 0x0e0626,
    screenW,
    screenH,
  })
  const root = stage.root

  // 1. 額外派對氣球柱（左右前翼，營造立體包圍感）
  root.add(three.createBalloonPost(-10.8, 2.2, 1))
  root.add(three.createBalloonPost(10.8, 2.2, 4))

  // 2. 發光迪斯可格紋舞池地板
  const floorTiles: FloorTile[] = []
  const tileGeo = new THREE.BoxGeometry(1.55, 0.05, 1.35)
  const cols = 10
  const rows = 5
  for (let ix = 0; ix < cols; ix++) {
    for (let iz = 0; iz < rows; iz++) {
      const col = NEON_PALETTE[(ix + iz * 2) % NEON_PALETTE.length]
      const mat = new THREE.MeshStandardMaterial({
        color: 0x1e1348,
        emissive: col,
        emissiveIntensity: 0.12,
        roughness: 0.35,
        metalness: 0.15,
      })
      const tile = new THREE.Mesh(tileGeo, mat)
      const x = (ix - (cols - 1) / 2) * 1.72
      const z = -2.8 + iz * 1.52
      tile.position.set(x, 0.025, z)
      tile.receiveShadow = true
      root.add(tile)
      floorTiles.push({ mat, ix, iz })
    }
  }

  // 3. 每位玩家腳下專屬發光霓虹舞步墊＋記錄原始站位
  const playerTiles = new Map<string, { mat: THREE.MeshStandardMaterial; flash: number; color: THREE.Color }>()
  const playerBasePos = new Map<string, THREE.Vector3>()
  const padGeo = new THREE.CylinderGeometry(0.86, 0.94, 0.09, 6)
  players.forEach((p) => {
    const ch = stage.chars.get(p.id)
    if (!ch) return
    playerBasePos.set(p.id, ch.root.position.clone())

    const pColor = new THREE.Color(p.hex)
    const mat = new THREE.MeshStandardMaterial({
      color: pColor,
      emissive: pColor.clone(),
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.2,
    })
    const pad = new THREE.Mesh(padGeo, mat)
    pad.position.set(ch.root.position.x, 0.05, ch.root.position.z)
    pad.receiveShadow = true
    root.add(pad)
    playerTiles.set(p.id, { mat, flash: 0, color: pColor })
  })

  // 4. 懸掛式 3D 閃亮鏡面迪斯可球
  const discoPivot = new THREE.Group()
  discoPivot.position.set(0, 11.3, -0.6)
  root.add(discoPivot)

  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.6, 8), toonMat(0x94a3b8, 0.3, 0.8))
  rod.position.y = 2.4
  discoPivot.add(rod)

  const discoBall = new THREE.Group()
  discoPivot.add(discoBall)

  const ballCore = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.08, 1),
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.28,
      roughness: 0.14,
      metalness: 0.92,
      flatShading: true,
    }),
  )
  discoBall.add(ballCore)

  // 迪斯可球外圈鏡面彩片
  const facetGeo = new THREE.BoxGeometry(0.24, 0.24, 0.08)
  for (let ring = -2; ring <= 2; ring++) {
    const lat = ring * 0.42
    const r = Math.cos(lat) * 1.12
    const y = Math.sin(lat) * 1.12
    const count = Math.max(6, Math.round(14 * Math.cos(lat)))
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 + ring * 0.3
      const facetMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: NEON_PALETTE[(k + ring + 4) % NEON_PALETTE.length],
        emissiveIntensity: 0.55,
        roughness: 0.1,
        metalness: 0.85,
      })
      const f = new THREE.Mesh(facetGeo, facetMat)
      f.position.set(Math.cos(a) * r, y, Math.sin(a) * r)
      f.lookAt(0, 0, 0)
      discoBall.add(f)
    }
  }

  const discoLight = new THREE.PointLight(0xf72585, 2.6, 26, 1.4)
  discoLight.position.set(0, 10.0, 0.4)
  root.add(discoLight)

  // 5. 兩側重低音音箱塔（低音單體隨節拍震動）
  const woofers: THREE.Mesh[] = []
  for (const side of [-1, 1]) {
    const tower = new THREE.Group()
    tower.position.set(side * 9.5, 0, -1.6)
    tower.rotation.y = -side * 0.32
    root.add(tower)

    const cabinet = new THREE.Mesh(new THREE.BoxGeometry(2.1, 4.9, 1.8), toonMat(0x1e1b4b, 0.55, 0.2))
    cabinet.position.y = 2.45
    cabinet.castShadow = true
    cabinet.receiveShadow = true
    tower.add(cabinet)

    const accentTrim = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.16, 1.9),
      new THREE.MeshStandardMaterial({
        color: side < 0 ? 0xff4d6d : 0x3a86ff,
        emissive: side < 0 ? 0xff4d6d : 0x3a86ff,
        emissiveIntensity: 0.75,
      }),
    )
    accentTrim.position.y = 4.92
    tower.add(accentTrim)

    for (const wy of [1.4, 3.55]) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.68, 0.08, 8, 18),
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          emissive: side < 0 ? 0xf72585 : 0x22d3ee,
          emissiveIntensity: 0.7,
        }),
      )
      ring.position.set(0, wy, 0.92)
      tower.add(ring)

      const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.24, 0.22, 12), toonMat(0x0f172a, 0.35, 0.3))
      cone.rotation.x = Math.PI / 2
      cone.position.set(0, wy, 0.88)
      tower.add(cone)
      woofers.push(cone)
    }
  }

  // 6. 霓虹雷射聚光燈柱（隨拍點掃射）
  const lasers: LaserBeam[] = []
  const beamGeo = new THREE.ConeGeometry(1.6, 15.5, 14, 1, true)
  beamGeo.translate(0, -7.75, 0)
  const laserSpecs = [
    { x: -9.6, y: 11.4, z: -3.2, baseZ: -0.45, speed: 1.5, phase: 0, hueOffset: 0.0 },
    { x: -5.4, y: 11.8, z: -3.6, baseZ: -0.22, speed: 1.9, phase: 1.4, hueOffset: 0.25 },
    { x: 5.4, y: 11.8, z: -3.6, baseZ: 0.22, speed: 1.9, phase: 2.8, hueOffset: 0.55 },
    { x: 9.6, y: 11.4, z: -3.2, baseZ: 0.45, speed: 1.5, phase: 4.1, hueOffset: 0.78 },
  ]
  for (const sp of laserSpecs) {
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.6, 8), toonMat(0x0f172a, 0.4, 0.6))
    housing.position.set(sp.x, sp.y + 0.15, sp.z)
    root.add(housing)

    const pivot = new THREE.Group()
    pivot.position.set(sp.x, sp.y, sp.z)
    root.add(pivot)

    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color().setHSL(sp.hueOffset, 1, 0.58),
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    const beam = new THREE.Mesh(beamGeo, mat)
    pivot.add(beam)
    lasers.push({ pivot, mat, baseZ: sp.baseZ, speed: sp.speed, phase: sp.phase, hueOffset: sp.hueOffset })
  }

  // 7. 3D 頒獎台（置於偏遠 Z=80 區域，賽後切換鏡頭）
  const podium = new three.PodiumRig(new THREE.Vector3(0, 0, 80))

  return {
    stage,
    podium,
    discoBall,
    discoLight,
    lasers,
    woofers,
    floorTiles,
    playerTiles,
    playerBasePos,

    flashPlayer(playerId: string, hexColor: string | number, isError = false) {
      const tile = playerTiles.get(playerId)
      if (tile) {
        tile.mat.emissive.set(isError ? 0xff2a4b : hexColor)
        tile.flash = 1.0
      }
      const deskLight = stage.deskLights.get(playerId)
      if (deskLight) {
        deskLight.emissive.set(isError ? 0xff2a4b : hexColor)
        deskLight.emissiveIntensity = isError ? 1.8 : 2.1
      }
    },

    updateAmbient(dt: number, timeSec: number, beatIndex: number, beatPulse: number) {
      stage.updateAmbient(dt, timeSec)

      // 迪斯可球旋轉與彩光切換
      discoBall.rotation.y += dt * (0.85 + beatPulse * 0.6)
      discoBall.rotation.x = Math.sin(timeSec * 0.6) * 0.14
      const hue = (timeSec * 0.14 + beatIndex * 0.12) % 1
      discoLight.color.setHSL(hue, 0.95, 0.58)
      discoLight.intensity = 2.2 + beatPulse * 1.8

      // 雷射光束隨節拍掃射
      for (const l of lasers) {
        l.pivot.rotation.z = l.baseZ + Math.sin(timeSec * l.speed + l.phase) * 0.42
        l.pivot.rotation.x = 0.28 + Math.cos(timeSec * l.speed * 0.7 + l.phase) * 0.18
        l.mat.color.setHSL((l.hueOffset + timeSec * 0.08) % 1, 1, 0.58)
        l.mat.opacity = 0.13 + beatPulse * 0.16
      }

      // 重低音單體隨四拍大鼓震動
      const wooferScale = 1 + beatPulse * 0.18
      for (const w of woofers) {
        w.scale.set(wooferScale, 1 + beatPulse * 0.28, wooferScale)
      }

      // 迪斯可格紋地板波浪閃爍
      for (const t of floorTiles) {
        const lit = (t.ix + t.iz + Math.max(0, beatIndex)) % 3 === 0
        t.mat.emissiveIntensity = lit ? 0.34 + beatPulse * 0.42 : 0.07
      }

      // 玩家專屬舞步墊與搶答台燈光衰減回歸
      playerTiles.forEach((pt, id) => {
        if (pt.flash > 0) {
          pt.flash = Math.max(0, pt.flash - dt * 2.8)
          pt.mat.emissiveIntensity = 0.38 + pt.flash * 1.45
          if (pt.flash === 0) pt.mat.emissive.copy(pt.color)
        } else {
          pt.mat.emissiveIntensity = 0.3 + beatPulse * 0.16
        }
        const dl = stage.deskLights.get(id)
        if (dl && dl.emissiveIntensity > 0.5) {
          dl.emissiveIntensity = Math.max(0.48, dl.emissiveIntensity - dt * 3.6)
          if (dl.emissiveIntensity <= 0.5) dl.emissive.copy(pt.color)
        }
      })
    },
  }
}
