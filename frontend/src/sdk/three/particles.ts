import * as THREE from 'three'

export type ParticleKind = 'dust' | 'confetti' | 'spark'

interface Particle {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  vx: number
  vy: number
  vz: number
  rx: number
  ry: number
  rz: number
  life: number
  maxLife: number
  gravity: number
  baseScale: number
  kind: ParticleKind
  active: boolean
}

const CONFETTI_COLORS = [0xff4d6d, 0xffd23f, 0x3a86ff, 0x2ec27e, 0xff8c1a, 0xc084fc, 0x22d3ee]

/**
 * 輕量 3D 粒子池（煙塵、彩紙、星光火花）。
 */
export class ParticleSystem {
  readonly group = new THREE.Group()
  private pool: Particle[] = []
  private dustGeo = new THREE.DodecahedronGeometry(0.24, 0)
  private confettiGeo = new THREE.BoxGeometry(0.22, 0.04, 0.14)
  private sparkGeo = new THREE.OctahedronGeometry(0.16, 0)

  /** Finished particles, kept hidden in the group. Disposing the last material of a kind would also drop its
   * shader, and the next burst would stop the game for as long as it takes to compile it again. */
  private readonly idle: Record<ParticleKind, THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[]> = { dust: [], confetti: [], spark: [] }

  constructor(private random: () => number = Math.random) {
    for (const kind of ['dust', 'confetti', 'spark'] as const) this.rest(kind, this.create(kind))
  }

  private create(kind: ParticleKind) {
    const mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>(
      kind === 'dust' ? this.dustGeo : kind === 'confetti' ? this.confettiGeo : this.sparkGeo,
      kind === 'dust' ? new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.95, transparent: true, opacity: 0.85 })
        : kind === 'confetti' ? new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.1 })
          : new THREE.MeshStandardMaterial({ emissiveIntensity: 0.6, roughness: 0.3 }),
    )
    this.group.add(mesh)
    return mesh
  }

  private rest(kind: ParticleKind, mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>) {
    mesh.visible = false
    this.idle[kind].push(mesh)
  }

  private take(kind: ParticleKind) {
    const mesh = this.idle[kind].pop() ?? this.create(kind)
    mesh.visible = true
    mesh.scale.setScalar(1)
    mesh.rotation.set(0, 0, 0)
    return mesh
  }

  spawnDust(x: number, y: number, z: number, count = 3) {
    for (let i = 0; i < count; i++) {
      const mesh = this.take('dust')
      mesh.material.opacity = 0.85
      mesh.position.set(x + (this.random() - 0.5) * 0.4, y + 0.15, z + (this.random() - 0.5) * 0.4)
      this.pool.push({
        mesh,
        vx: -1.5 - this.random() * 2.2,
        vy: 0.9 + this.random() * 1.4,
        vz: (this.random() - 0.5) * 1.4,
        rx: (this.random() - 0.5) * 4,
        ry: (this.random() - 0.5) * 4,
        rz: 0,
        life: 0,
        maxLife: 0.42 + this.random() * 0.22,
        gravity: -1.8,
        baseScale: 0.65 + this.random() * 0.6,
        kind: 'dust',
        active: true,
      })
    }
  }

  spawnConfetti(x: number, y: number, z: number, count = 48) {
    for (let i = 0; i < count; i++) {
      const color = CONFETTI_COLORS[Math.floor(this.random() * CONFETTI_COLORS.length)]
      const mesh = this.take('confetti')
      mesh.material.color.set(color)
      mesh.position.set(x + (this.random() - 0.5) * 1.2, y + this.random() * 1.4, z + (this.random() - 0.5) * 2.2)
      const angle = this.random() * Math.PI * 2
      const speed = 2.5 + this.random() * 6.5
      this.pool.push({
        mesh,
        vx: Math.cos(angle) * speed,
        vy: 5.5 + this.random() * 6.5,
        vz: Math.sin(angle) * speed,
        rx: (this.random() - 0.5) * 14,
        ry: (this.random() - 0.5) * 14,
        rz: (this.random() - 0.5) * 14,
        life: 0,
        maxLife: 2.2 + this.random() * 1.5,
        gravity: -8.5,
        baseScale: 0.9 + this.random() * 0.7,
        kind: 'confetti',
        active: true,
      })
    }
  }

  spawnSparks(x: number, y: number, z: number, colorHex: number, count = 8) {
    for (let i = 0; i < count; i++) {
      const mesh = this.take('spark')
      mesh.material.color.set(colorHex)
      mesh.material.emissive.set(colorHex)
      mesh.position.set(x, y, z)
      const a = this.random() * Math.PI * 2
      const sp = 2.2 + this.random() * 4
      this.pool.push({
        mesh,
        vx: Math.cos(a) * sp,
        vy: 2 + this.random() * 4,
        vz: Math.sin(a) * sp,
        rx: 8,
        ry: 8,
        rz: 4,
        life: 0,
        maxLife: 0.5 + this.random() * 0.35,
        gravity: -10,
        baseScale: 0.7 + this.random() * 0.5,
        kind: 'spark',
        active: true,
      })
    }
  }

  update(dt: number) {
    for (let i = this.pool.length - 1; i >= 0; i--) {
      const p = this.pool[i]
      p.life += dt
      if (p.life >= p.maxLife) {
        this.rest(p.kind, p.mesh)
        this.pool.splice(i, 1)
        continue
      }
      p.vy += p.gravity * dt
      if (p.kind === 'confetti') {
        p.vx *= 0.985
        p.vz *= 0.985
        if (p.vy < -2.6) p.vy = -2.6
      }
      p.mesh.position.x += p.vx * dt
      p.mesh.position.y = Math.max(0.05, p.mesh.position.y + p.vy * dt)
      p.mesh.position.z += p.vz * dt
      p.mesh.rotation.x += p.rx * dt
      p.mesh.rotation.y += p.ry * dt
      p.mesh.rotation.z += p.rz * dt

      const t = p.life / p.maxLife
      if (p.kind === 'dust') {
        const s = p.baseScale * (0.6 + t * 1.1)
        p.mesh.scale.setScalar(s)
        ;(p.mesh.material as THREE.MeshStandardMaterial).opacity = Math.max(0, 0.85 * (1 - t))
      } else {
        const s = p.baseScale * (t > 0.75 ? (1 - t) / 0.25 : 1)
        p.mesh.scale.setScalar(Math.max(0.01, s))
      }
    }
  }

  dispose() {
    for (const mesh of [...this.pool.map((p) => p.mesh), ...Object.values(this.idle).flat()]) {
      this.group.remove(mesh)
      mesh.material.dispose()
    }
    this.pool = []
    for (const list of Object.values(this.idle)) list.length = 0
    this.dustGeo.dispose()
    this.confettiGeo.dispose()
    this.sparkGeo.dispose()
  }
}
