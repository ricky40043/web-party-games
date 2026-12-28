import type * as THREE from 'three'

/** What a stage needs to be able to prepare: every scene it draws, with the camera it draws it with. */
export interface Prewarmable {
  readonly renderer: Pick<THREE.WebGLRenderer, 'compileAsync' | 'initTexture' | 'getRenderTarget' | 'setRenderTarget'>
  passes(): { scene: THREE.Scene; camera: THREE.Camera; target?: THREE.WebGLRenderTarget | null }[]
}

/** Main-thread time for texture uploads per frame, so the countdown itself stays smooth. */
const UPLOAD_BUDGET_MS = 6
const SCAN_EVERY_MS = 250

/**
 * Compiles shaders and uploads textures for the whole stage while the countdown runs. Without it, anything that
 * is hidden at first (the podium, a power-up, the first burst of particles) is prepared in the frame it appears,
 * and that frame takes 100–500 ms.
 */
export class Prewarmer {
  private readonly materials = new WeakSet<THREE.Material>()
  private readonly textures = new WeakSet<THREE.Texture>()
  private uploads: THREE.Texture[] = []
  private compiling = false
  private scanAt = -Infinity

  constructor(private readonly stage: Prewarmable, private readonly clock: () => number = () => performance.now()) {}

  tick() {
    const start = this.clock()
    if (!this.compiling && start - this.scanAt >= SCAN_EVERY_MS) {
      this.scanAt = start
      this.scan()
    }
    while (this.uploads.length && this.clock() - start < UPLOAD_BUDGET_MS) this.stage.renderer.initTexture(this.uploads.shift()!)
  }

  /** Models arrive one by one, so look again regularly and only prepare what is new. */
  private scan() {
    const fresh = this.stage.passes().filter(({ scene }) => this.collect(scene))
    if (!fresh.length) return
    this.compiling = true
    const { renderer } = this.stage, before = renderer.getRenderTarget()
    // three.js picks tone mapping and output colour by target, so compile against the one the pass really draws to.
    const jobs = fresh.map(({ scene, camera, target }) => {
      renderer.setRenderTarget(target ?? null)
      return renderer.compileAsync(scene, camera)
    })
    renderer.setRenderTarget(before)
    void Promise.all(jobs)
      .catch(() => {})
      .then(() => { this.compiling = false })
  }

  private collect(scene: THREE.Scene) {
    let found = false
    scene.traverse((object) => {
      const material = (object as THREE.Mesh).material
      for (const m of Array.isArray(material) ? material : material ? [material] : []) {
        if (this.materials.has(m)) continue
        this.materials.add(m)
        found = true
        for (const value of Object.values(m) as unknown[]) {
          const t = value as THREE.Texture | null
          if (!t?.isTexture || !t.image || (t as { isRenderTargetTexture?: boolean }).isRenderTargetTexture || this.textures.has(t)) continue
          this.textures.add(t)
          this.uploads.push(t)
        }
      }
    })
    return found
  }
}

const live = new Set<Prewarmer>()

/** Registers a stage for as long as it exists; returns the function that removes it. */
export function registerPrewarm(stage: Prewarmable) {
  const warmer = new Prewarmer(stage)
  live.add(warmer)
  return () => { live.delete(warmer) }
}

/** Whether anything on screen can be prepared; 2D games have nothing to do. */
export const hasPrewarm = () => live.size > 0

/** Called once per frame by the runtime, only between "loaded" and "start". */
export function prewarmTick() {
  live.forEach((warmer) => warmer.tick())
}
