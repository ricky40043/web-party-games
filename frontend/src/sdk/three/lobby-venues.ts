import * as THREE from 'three'

export type LobbyVenueId = 'cyber_rooftop' | 'sakura_shrine' | 'beach_resort' | 'sky_castle'

export interface LobbyVenueInfo {
  id: LobbyVenueId
  name: string
  emoji: string
  bg: number
  fog: number
}

export const LOBBY_VENUES: readonly LobbyVenueInfo[] = [
  { id: 'cyber_rooftop', name: '霓虹天台', emoji: '🌃', bg: 0x100c2a, fog: 0x16113a },
  { id: 'sakura_shrine', name: '櫻花神社', emoji: '🌸', bg: 0xf7b9a1, fog: 0xf5c3ae },
  { id: 'beach_resort', name: '陽光海島', emoji: '🏖️', bg: 0x6fd3ff, fog: 0x8de0ff },
  { id: 'sky_castle', name: '星光浮島', emoji: '✨', bg: 0x1c1747, fog: 0x261f5e },
]

export const LOBBY_PROP_META: Record<string, { label: string; emoji: string; color: number }> = {
  bomb: { label: '派對炸彈', emoji: '💣', color: 0xff4d4f },
  shuriken: { label: '手裡劍', emoji: '✴️', color: 0x38bdf8 },
  pie: { label: '奶油派', emoji: '🥧', color: 0xfef3c7 },
  snowball: { label: '巨型雪球', emoji: '❄️', color: 0xe0f2fe },
  hammer: { label: '充氣大槌', emoji: '🔨', color: 0xfacc15 },
}

export function normalizeLobbyVenue(v?: string): LobbyVenueId {
  if (v === 'cyber_rooftop' || v === 'sakura_shrine' || v === 'beach_resort' || v === 'sky_castle') return v
  return 'cyber_rooftop'
}

const stdMat = (color: number, roughness = 0.72, metalness = 0.08, emissive = 0x000000, emissiveIntensity = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive, emissiveIntensity })

function addMesh(parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(g, m)
  o.position.set(x, y, z)
  parent.add(o)
  return o
}

export interface BuiltLobbyVenue {
  group: THREE.Group
  update: (t: number) => void
}

export function buildLobbyVenue(scene: THREE.Scene, venueId: LobbyVenueId): BuiltLobbyVenue {
  const info = LOBBY_VENUES.find((v) => v.id === venueId) ?? LOBBY_VENUES[0]
  scene.background = new THREE.Color(info.bg)
  scene.fog = new THREE.Fog(info.fog, 28, 74)

  const group = new THREE.Group()
  const animators: Array<(t: number) => void> = []

  if (venueId === 'cyber_rooftop') {
    // Base dark metallic rooftop & neon trim
    addMesh(group, new THREE.CylinderGeometry(11.8, 12.6, 0.9, 48), stdMat(0x161433, 0.55, 0.35), 0, -0.48, 0)
    addMesh(group, new THREE.BoxGeometry(15.0, 0.08, 15.0), stdMat(0x1d1a42, 0.4, 0.4), 0, -0.04, 0)

    const grid = new THREE.GridHelper(14.4, 16, 0x22d3ee, 0x5b21b6)
    grid.position.y = 0.015
    group.add(grid)

    // Glowing neon border rails
    const neonCyan = stdMat(0x22d3ee, 0.25, 0.1, 0x22d3ee, 1.1)
    const neonPink = stdMat(0xf472b6, 0.25, 0.1, 0xf472b6, 1.1)
    for (const x of [-7.5, 7.5]) {
      addMesh(group, new THREE.BoxGeometry(0.16, 0.36, 15.2), stdMat(0x25204d, 0.4, 0.5), x, 0.18, 0)
      addMesh(group, new THREE.BoxGeometry(0.08, 0.08, 15.2), neonCyan, x, 0.40, 0)
    }
    for (const z of [-7.5, 7.5]) {
      addMesh(group, new THREE.BoxGeometry(15.2, 0.36, 0.16), stdMat(0x25204d, 0.4, 0.5), 0, 0.18, z)
      addMesh(group, new THREE.BoxGeometry(15.2, 0.08, 0.08), neonPink, 0, 0.40, z)
    }

    // Back neon stage arch
    for (const x of [-5.2, 5.2]) {
      addMesh(group, new THREE.CylinderGeometry(0.24, 0.32, 6.2, 12), stdMat(0x1f1b45, 0.35, 0.6), x, 3.1, -8.3)
      addMesh(group, new THREE.CylinderGeometry(0.08, 0.08, 5.8, 10), neonPink, x, 3.1, -8.02)
    }
    addMesh(group, new THREE.BoxGeometry(11.4, 0.45, 0.55), stdMat(0x1f1b45, 0.35, 0.6), 0, 6.1, -8.3)
    addMesh(group, new THREE.BoxGeometry(10.6, 0.14, 0.18), neonCyan, 0, 5.85, -8.02)

    // Floating holographic orbs & skyline towers
    const orbs: THREE.Mesh[] = []
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6
      const r = 10.6
      const x = Math.cos(a) * r
      const z = Math.sin(a) * r
      addMesh(group, new THREE.CylinderGeometry(0.16, 0.22, 1.5, 8), stdMat(0x221d4a, 0.4, 0.5), x, 0.75, z)
      const orb = addMesh(group, new THREE.OctahedronGeometry(0.35), i % 2 ? neonCyan : neonPink, x, 2.0, z)
      orbs.push(orb)
    }
    // Distant cyberpunk skyline silhouette
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2
      const dist = 24 + (i % 3) * 4
      const h = 8 + (i % 5) * 4.5
      const w = 2.6 + (i % 2) * 1.4
      const bx = Math.cos(a) * dist
      const bz = Math.sin(a) * dist
      addMesh(group, new THREE.BoxGeometry(w, h, w), stdMat(0x151133, 0.8, 0.2), bx, h / 2 - 5, bz)
      addMesh(group, new THREE.BoxGeometry(w * 0.85, 0.18, w * 0.85), i % 2 ? neonCyan : neonPink, bx, h - 5.1, bz)
    }
    animators.push((t) => {
      orbs.forEach((orb, idx) => {
        orb.rotation.y = t * 1.4 + idx
        orb.position.y = 2.05 + Math.sin(t * 2.2 + idx * 0.7) * 0.25
      })
    })
  } else if (venueId === 'sakura_shrine') {
    // Tranquil pond surrounding a stone-and-wood shrine courtyard
    addMesh(group, new THREE.CylinderGeometry(24, 24, 0.2, 48), stdMat(0x3a7ca5, 0.2, 0.25), 0, -0.55, 0)
    addMesh(group, new THREE.CylinderGeometry(11.6, 12.2, 0.75, 48), stdMat(0x6e685f, 0.88), 0, -0.38, 0)
    addMesh(group, new THREE.BoxGeometry(14.8, 0.08, 14.8), stdMat(0xc9b79c, 0.85), 0, -0.02, 0)
    // Stone path cross
    addMesh(group, new THREE.BoxGeometry(2.8, 0.09, 14.6), stdMat(0xded5c5, 0.9), 0, -0.01, 0)
    addMesh(group, new THREE.BoxGeometry(14.6, 0.09, 2.8), stdMat(0xded5c5, 0.9), 0, -0.01, 0)

    // Vermilion wooden fence
    const redWood = stdMat(0xc8372d, 0.65)
    const darkRoof = stdMat(0x2c2a35, 0.7)
    for (const x of [-7.4, 7.4]) addMesh(group, new THREE.BoxGeometry(0.18, 0.42, 14.9), redWood, x, 0.21, 0)
    for (const z of [-7.4, 7.4]) addMesh(group, new THREE.BoxGeometry(14.9, 0.42, 0.18), redWood, 0, 0.21, z)

    // Grand Torii Gate at the back
    for (const x of [-3.4, 3.4]) {
      addMesh(group, new THREE.CylinderGeometry(0.32, 0.38, 6.2, 14), redWood, x, 3.1, -8.6)
      addMesh(group, new THREE.CylinderGeometry(0.45, 0.5, 0.55, 14), darkRoof, x, 0.28, -8.6)
    }
    addMesh(group, new THREE.BoxGeometry(9.6, 0.52, 0.65), redWood, 0, 6.1, -8.6)
    addMesh(group, new THREE.BoxGeometry(10.2, 0.28, 0.82), darkRoof, 0, 6.45, -8.6)
    addMesh(group, new THREE.BoxGeometry(7.8, 0.34, 0.36), redWood, 0, 4.95, -8.6)

    // Sakura trees & warm stone lanterns
    const trunkMat = stdMat(0x5a3e36, 0.9)
    const sakura1 = stdMat(0xffb7d5, 0.78)
    const sakura2 = stdMat(0xffd6e8, 0.78)
    const lanternGlow = stdMat(0xffdf85, 0.3, 0, 0xffc857, 1.0)
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.3
      const x = Math.cos(a) * 9.8
      const z = Math.sin(a) * 9.8
      if (z < -7.2 && Math.abs(x) < 4.8) continue
      addMesh(group, new THREE.CylinderGeometry(0.22, 0.36, 2.2, 8), trunkMat, x, 1.1, z)
      addMesh(group, new THREE.DodecahedronGeometry(1.45), i % 2 ? sakura1 : sakura2, x, 2.9, z)
      addMesh(group, new THREE.DodecahedronGeometry(1.05), i % 2 ? sakura2 : sakura1, x + 0.7, 2.5, z + 0.4)
    }
    for (const [lx, lz] of [[-5.6, -5.6], [5.6, -5.6], [-5.6, 5.6], [5.6, 5.6]]) {
      addMesh(group, new THREE.CylinderGeometry(0.2, 0.3, 1.1, 6), stdMat(0x8c877d), lx, 0.55, lz)
      addMesh(group, new THREE.BoxGeometry(0.45, 0.45, 0.45), lanternGlow, lx, 1.32, lz)
      addMesh(group, new THREE.ConeGeometry(0.55, 0.4, 4), stdMat(0x757068), lx, 1.72, lz)
    }

    // Floating sakura petals
    const petals: THREE.Mesh[] = []
    for (let i = 0; i < 24; i++) {
      const p = addMesh(
        group,
        new THREE.PlaneGeometry(0.18, 0.12),
        stdMat(0xffc0db, 0.6, 0, 0xff9ec7, 0.35),
        ((i * 7) % 14) - 7,
        1.5 + (i % 5) * 0.9,
        ((i * 11) % 14) - 7,
      )
      p.rotation.set(i, i * 0.7, 0)
      petals.push(p)
    }
    animators.push((t) => {
      petals.forEach((p, i) => {
        p.position.y = ((5.5 - ((t * 0.45 + i * 0.37) % 5.2)))
        p.position.x += Math.sin(t * 1.2 + i) * 0.004
        p.rotation.z = t * 1.5 + i
      })
    })
  } else if (venueId === 'beach_resort') {
    // Sparkling ocean + golden sand island + wooden boardwalk plaza
    const ocean = addMesh(group, new THREE.CylinderGeometry(36, 36, 0.25, 48), stdMat(0x0ea5e9, 0.2, 0.18, 0x0284c7, 0.15), 0, -0.62, 0)
    addMesh(group, new THREE.CylinderGeometry(12.2, 13.8, 0.85, 48), stdMat(0xf5d796, 0.92), 0, -0.40, 0)
    addMesh(group, new THREE.BoxGeometry(14.6, 0.08, 14.6), stdMat(0xd4a373, 0.82), 0, -0.02, 0)
    const boardMat = stdMat(0xc08b5c, 0.85)
    for (let i = -6; i <= 6; i += 2) {
      addMesh(group, new THREE.BoxGeometry(14.5, 0.09, 0.14), boardMat, 0, -0.01, i)
    }
    const ropePost = stdMat(0x8d5524, 0.85)
    for (const x of [-7.4, 7.4]) addMesh(group, new THREE.BoxGeometry(0.18, 0.40, 14.8), ropePost, x, 0.2, 0)
    for (const z of [-7.4, 7.4]) addMesh(group, new THREE.BoxGeometry(14.8, 0.40, 0.18), ropePost, 0, 0.2, z)

    // Palm trees & beach umbrellas
    const palmTrunk = stdMat(0x8b5a2b, 0.9)
    const palmLeaf = stdMat(0x22c55e, 0.72)
    for (const [px, pz] of [[-9.6, -7.2], [9.6, -7.2], [-9.8, 5.5], [9.8, 5.5], [0, -10.2]]) {
      const trunk = addMesh(group, new THREE.CylinderGeometry(0.18, 0.34, 3.8, 8), palmTrunk, px, 1.8, pz)
      trunk.rotation.z = px > 0 ? -0.14 : 0.14
      for (let f = 0; f < 5; f++) {
        const leaf = addMesh(group, new THREE.ConeGeometry(0.55, 2.2, 5), palmLeaf, px, 3.8, pz)
        leaf.rotation.set(0.95, (f * Math.PI * 2) / 5, 0)
      }
    }
    const umbColors = [0xff595e, 0xffca3a, 0x1982c4, 0x8ac926]
    const umbSpots: [number, number][] = [[-8.8, -1.5], [8.8, -1.5], [-6.2, -9.2], [6.2, -9.2]]
    umbSpots.forEach(([ux, uz], idx) => {
      addMesh(group, new THREE.CylinderGeometry(0.06, 0.06, 2.4, 8), stdMat(0xf8fafc), ux, 1.2, uz)
      addMesh(group, new THREE.ConeGeometry(1.5, 0.65, 8), stdMat(umbColors[idx % umbColors.length], 0.6), ux, 2.35, uz)
    })
    animators.push((t) => {
      ocean.position.y = -0.62 + Math.sin(t * 1.4) * 0.05
    })
  } else {
    // sky_castle: Starlight Floating Island
    addMesh(group, new THREE.CylinderGeometry(11.6, 8.2, 2.2, 48), stdMat(0xe2e8f0, 0.55, 0.15), 0, -1.12, 0)
    addMesh(group, new THREE.BoxGeometry(14.8, 0.08, 14.8), stdMat(0xf1f5f9, 0.45, 0.2), 0, -0.02, 0)
    const goldMat = stdMat(0xfbbf24, 0.28, 0.72, 0xf59e0b, 0.25)
    const crystalMat = stdMat(0xa855f7, 0.2, 0.2, 0xc084fc, 0.95)
    for (const x of [-7.4, 7.4]) addMesh(group, new THREE.BoxGeometry(0.20, 0.36, 15.0), goldMat, x, 0.18, 0)
    for (const z of [-7.4, 7.4]) addMesh(group, new THREE.BoxGeometry(15.0, 0.36, 0.20), goldMat, 0, 0.18, z)

    // Marble columns & floating crystals
    const crystals: THREE.Mesh[] = []
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8
      const x = Math.cos(a) * 9.8
      const z = Math.sin(a) * 9.8
      addMesh(group, new THREE.CylinderGeometry(0.32, 0.38, 3.6, 12), stdMat(0xf8fafc, 0.5), x, 1.8, z)
      addMesh(group, new THREE.BoxGeometry(0.95, 0.24, 0.95), goldMat, x, 3.7, z)
      const c = addMesh(group, new THREE.OctahedronGeometry(0.45), crystalMat, x, 4.7, z)
      crystals.push(c)
    }
    const ring = addMesh(group, new THREE.TorusGeometry(13.6, 0.12, 10, 64), goldMat, 0, 1.2, 0)
    ring.rotation.x = Math.PI / 2
    animators.push((t) => {
      ring.rotation.z = t * 0.25
      crystals.forEach((c, idx) => {
        c.rotation.y = t * 1.2 + idx
        c.position.y = 4.7 + Math.sin(t * 2 + idx) * 0.25
      })
    })
  }

  scene.add(group)
  return {
    group,
    update: (t: number) => {
      for (const fn of animators) fn(t)
    },
  }
}

export function createLobbyPropMesh(kind: string): THREE.Group {
  const g = new THREE.Group()
  if (kind === 'bomb') {
    addMesh(g, new THREE.SphereGeometry(0.28, 16, 12), stdMat(0x1f2937, 0.35, 0.6))
    addMesh(g, new THREE.CylinderGeometry(0.08, 0.1, 0.12, 10), stdMat(0x9ca3af, 0.4, 0.6), 0, 0.29, 0)
    addMesh(g, new THREE.SphereGeometry(0.09, 10, 8), stdMat(0xff6b35, 0.2, 0, 0xff4d4f, 1.4), 0.06, 0.40, 0)
  } else if (kind === 'shuriken') {
    const blade = stdMat(0x38bdf8, 0.25, 0.85, 0x0ea5e9, 0.5)
    addMesh(g, new THREE.BoxGeometry(0.62, 0.06, 0.14), blade)
    addMesh(g, new THREE.BoxGeometry(0.14, 0.06, 0.62), blade)
    addMesh(g, new THREE.CylinderGeometry(0.09, 0.09, 0.09, 12), stdMat(0x0f172a, 0.3, 0.7))
  } else if (kind === 'pie') {
    addMesh(g, new THREE.CylinderGeometry(0.32, 0.24, 0.14, 16), stdMat(0xd97706, 0.75))
    addMesh(g, new THREE.SphereGeometry(0.24, 14, 10), stdMat(0xfffbeb, 0.5), 0, 0.10, 0)
    addMesh(g, new THREE.SphereGeometry(0.07, 10, 8), stdMat(0xef4444, 0.3), 0, 0.32, 0)
  } else if (kind === 'hammer') {
    const handle = addMesh(g, new THREE.CylinderGeometry(0.05, 0.05, 0.55, 8), stdMat(0x3b82f6, 0.4), 0, -0.05, 0)
    handle.rotation.z = 0.2
    const head = addMesh(g, new THREE.CylinderGeometry(0.19, 0.19, 0.52, 14), stdMat(0xfacc15, 0.35, 0.1, 0xeab308, 0.25), 0, 0.22, 0)
    head.rotation.z = Math.PI / 2
    const cap1 = addMesh(g, new THREE.CylinderGeometry(0.20, 0.20, 0.08, 14), stdMat(0xef4444, 0.4), -0.24, 0.22, 0)
    cap1.rotation.z = Math.PI / 2
    const cap2 = addMesh(g, new THREE.CylinderGeometry(0.20, 0.20, 0.08, 14), stdMat(0xef4444, 0.4), 0.24, 0.22, 0)
    cap2.rotation.z = Math.PI / 2
  } else {
    // snowball
    addMesh(g, new THREE.SphereGeometry(0.30, 16, 12), stdMat(0xf0f9ff, 0.35, 0.05, 0x7dd3fc, 0.35))
  }
  return g
}
