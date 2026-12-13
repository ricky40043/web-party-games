import * as THREE from 'three'
import { hostArtStyle } from '@/sdk/three/art-style'
import { AssetManager } from '@/sdk/three/asset-system'
import { escapeField, fieldAt, geometry, shipX, type SpaceFrame } from './visual'

export const VOYAGE_MODEL_IDS = ['rhythm.meteor', 'rhythm.ship', 'rhythm.crystal'] as const
const RAD = Math.PI / 180

/** The cameras share the same scene and imported model instances across all host tiles. */
export class VoyageHost3D {
  readonly canvas = document.createElement('canvas')
  private renderer: THREE.WebGLRenderer | null = null
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(50, 1, .1, 200)
  private assets = new AssetManager(hostArtStyle.resolveEffective('297-star-voyage'))
  private rocks: THREE.Group[] = []
  private crystal?: THREE.Group
  private ship?: THREE.Group
  private sky?: THREE.Texture
  private closed = false
  private width = 1
  private height = 1

  constructor(private stage: HTMLElement, private phone = false) {
    this.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none'
    this.canvas.dataset.testid = phone ? 'voyage-phone-3d' : 'voyage-host-3d'
    this.canvas.dataset.assetStatus = 'loading'
    this.canvas.dataset.artStyle = this.assets.style
    this.canvas.dataset.detailedReady = 'false'
    stage.append(this.canvas)
    this.scene.background = new THREE.Color(0x071412)
    const fill = new THREE.HemisphereLight(0xe4f5d0, 0x162f34, 2)
    const key = new THREE.DirectionalLight(0xffdab3, 3)
    key.position.set(-3, 5, 2)
    const rim = new THREE.DirectionalLight(0x9afbd9, 2)
    rim.position.set(4, -1, -5)
    this.scene.add(fill, key, rim, this.assets.root)
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' })
      this.renderer.setPixelRatio(1)
      this.renderer.outputColorSpace = THREE.SRGBColorSpace
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping
      this.canvas.dataset.renderEngine = 'webgl'
    } catch {
      this.canvas.dataset.renderEngine = 'unavailable'
    }
  }

  async load() {
    if (!this.renderer) {
      this.canvas.dataset.assetStatus = 'webgl-unavailable'
      return
    }
    const placement = { x: 0, z: 0, height: 1, y: -.5 }
    const results = await Promise.allSettled([
      this.assets.placeModel(VOYAGE_MODEL_IDS[0], Array.from({ length: 9 }, () => placement)),
      this.assets.placeModel(VOYAGE_MODEL_IDS[1], [placement]),
      this.assets.placeModel(VOYAGE_MODEL_IDS[2], [placement]),
      new THREE.TextureLoader().loadAsync('/game-assets/rhythm-kenney/sky.png').then(texture => {
        if (this.closed) {
          texture.dispose()
          return
        }
        texture.colorSpace = THREE.SRGBColorSpace
        texture.mapping = THREE.EquirectangularReflectionMapping
        this.sky = texture
        this.scene.background = texture
      }),
    ] as const)
    if (this.closed) return
    const pivots = (batch: THREE.Group) => [...batch.children].map(object => {
      const pivot = new THREE.Group()
      pivot.add(object)
      pivot.visible = false
      this.scene.add(pivot)
      return pivot
    })
    if (results[0].status === 'fulfilled') this.rocks = pivots(results[0].value)
    if (results[1].status === 'fulfilled') this.ship = pivots(results[1].value)[0]
    if (results[2].status === 'fulfilled') this.crystal = pivots(results[2].value)[0]
    this.canvas.dataset.assetIds = VOYAGE_MODEL_IDS.filter((_, i) => results[i].status === 'fulfilled').join(',') + (this.sky ? ',rhythm.sky' : '')
    this.canvas.dataset.assetStatus = results.every(result => result.status === 'fulfilled') ? 'loaded' : 'failed'
  }

  begin(w: number, h: number) {
    const renderer = this.renderer
    if (!renderer) return
    const width = Math.max(1, Math.min(this.phone ? 740 : 1600, this.stage.clientWidth || w))
    const height = Math.max(1, Math.round(width * h / w))
    if (width !== this.width || height !== this.height) {
      this.width = width
      this.height = height
      renderer.setSize(width, height, false)
    }
    renderer.autoClear = false
    renderer.setScissorTest(false)
    renderer.setViewport(0, 0, width, height)
    renderer.setClearColor(0x060e0c, 1)
    renderer.clear()
    renderer.setScissorTest(true)
  }

  render(x: number, y: number, w: number, h: number, fullW: number, fullH: number, frame: SpaceFrame) {
    const renderer = this.renderer
    if (!renderer) return
    const sx = this.width / fullW, sy = this.height / fullH
    const viewport = [Math.round(x * sx), Math.round((fullH - y - h) * sy), Math.max(1, Math.round(w * sx)), Math.max(1, Math.round(h * sy))] as const
    renderer.setViewport(...viewport)
    renderer.setScissor(...viewport)
    renderer.clearDepth()
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    const { cx, cy, r, rx } = geometry(w, h, this.phone)
    const tan = Math.tan(this.camera.fov * RAD / 2)
    const project = (object: THREE.Group, px: number, py: number, z: number, size: number) => {
      object.position.set((px / w * 2 - 1) * z * tan * this.camera.aspect, (1 - py / h * 2) * z * tan, -z)
      object.scale.setScalar(size / h * 2 * z * tan)
    }
    const field = fieldAt(frame)
    const formation = field && escapeField(field, frame.song, cx, cy, r, rx)
    this.rocks.forEach((object, i) => {
      const rock = formation && formation.rocks[i]
      object.visible = !!rock
      if (!rock || !formation) return
      const { progress } = formation
      project(object, rock.x, rock.y, 5 + (1 - progress) * 38, r * (.13 + .21 * progress))
      object.rotation.set(frame.song * .00046 + rock.i, rock.i * 1.32 + frame.song * .00058, rock.i * .72)
    })
    if (this.ship) {
      this.ship.visible = !!field
      project(this.ship, shipX(cx, rx, frame.roll), cy + r * .74, 3.8, r * .23)
      this.ship.rotation.set(.36, Math.PI, Math.sin(frame.roll * RAD) * .62)
    }
    if (this.crystal) {
      this.crystal.visible = !field
      project(this.crystal, cx, cy, 6, r * .15)
      this.crystal.rotation.set(.35, frame.song * .0013, -frame.roll * RAD)
    }
    this.scene.backgroundRotation.set(0, frame.song * .00004, -frame.roll * RAD * .69)
    renderer.render(this.scene, this.camera)
  }

  end() { this.renderer?.setScissorTest(false) }

  dispose() {
    if (this.closed) return
    this.closed = true
    this.sky?.dispose()
    this.assets.dispose()
    this.scene.clear()
    this.renderer?.dispose()
    this.renderer?.forceContextLoss()
    this.canvas.remove()
  }
}
