import * as THREE from 'three'

export interface ThreeEngineOptions {
  /** 天空頂部顏色 */
  skyTop?: number
  /** 天空地平線顏色 */
  skyBottom?: number
  /** 霧效顏色與範圍 */
  fogColor?: number
  fogNear?: number
  fogFar?: number
  /** 相機視野 */
  fov?: number
}

/**
 * 共用 Low Poly 3D 遊戲引擎封裝（Three.js）。
 * - 掛載於 GameContext.stage（16:9 容器），自動處理 ResizeObserver 與 DPR 上限（≤2）
 * - 內建派對卡通風格陽光三點照明 + 柔和陰影 + 天空漸層穹頂
 * - destroy() 完整釋放所有 geometry / material / texture / WebGLRenderer，零記憶體洩漏
 */
export class PartyThreeEngine {
  readonly scene: THREE.Scene
  readonly camera: THREE.PerspectiveCamera
  readonly renderer: THREE.WebGLRenderer | null
  readonly sun: THREE.DirectionalLight
  readonly canvas: HTMLCanvasElement
  private resizeObs: ResizeObserver | null = null
  private disposed = false
  private readonly auditCharacters = (globalThis as typeof globalThis & { __partyCharacterAudit?: boolean }).__partyCharacterAudit === true
  private readonly skyDome: THREE.Mesh
  private scenery?: {scene:THREE.Scene;camera:THREE.Camera;root:THREE.Object3D;resize:(aspect:number)=>void;syncCamera?:(camera:THREE.PerspectiveCamera)=>void}

  constructor(
    private container: HTMLElement,
    opts: ThreeEngineOptions = {},
  ) {
    this.scene = new THREE.Scene()
    const skyTop = opts.skyTop ?? 0x38bdf8
    const skyBottom = opts.skyBottom ?? 0xe0f2fe
    this.scene.background = new THREE.Color(skyBottom)
    if (opts.fogColor !== undefined) {
      this.scene.fog = new THREE.Fog(opts.fogColor, opts.fogNear ?? 60, opts.fogFar ?? 180)
    }

    this.camera = new THREE.PerspectiveCamera(opts.fov ?? 45, 16 / 9, 0.2, 400)
    this.camera.position.set(0, 12, 20)

    this.canvas = document.createElement('canvas')
    this.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'
    this.container.appendChild(this.canvas)

    let renderer: THREE.WebGLRenderer | null = null
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
      renderer.shadowMap.enabled = true
      renderer.shadowMap.type = THREE.PCFSoftShadowMap
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1.08
      renderer.outputColorSpace = THREE.SRGBColorSpace
    } catch {
      // jsdom 等無 WebGL 測試環境下安全降級
      renderer = null
    }
    this.renderer = renderer
    this.canvas.dataset.renderEngine = renderer ? 'webgl' : 'fallback'

    // 漸層天空穹頂
    this.skyDome=createSkyDome(skyTop, skyBottom)
    this.scene.add(this.skyDome)

    // 半球光（天藍 + 暖草地反射）
    const hemi = new THREE.HemisphereLight(0xcceeff, 0x66bb6a, 0.85)
    hemi.position.set(0, 50, 0)
    this.scene.add(hemi)

    // 溫暖主太陽光（含柔和陰影）
    const sun = new THREE.DirectionalLight(0xfff6e0, 1.35)
    sun.position.set(24, 38, 22)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.camera.near = 5
    sun.shadow.camera.far = 130
    const d = 42
    sun.shadow.camera.left = -d
    sun.shadow.camera.right = d
    sun.shadow.camera.top = d
    sun.shadow.camera.bottom = -d
    sun.shadow.bias = -0.0005
    this.scene.add(sun)
    this.scene.add(sun.target)
    this.sun = sun

    // 柔和逆光補光（勾勒 Low Poly 輪廓）
    const rim = new THREE.DirectionalLight(0x93c5fd, 0.45)
    rim.position.set(-22, 18, -26)
    this.scene.add(rim)

    this.resize()
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObs = new ResizeObserver(() => this.resize())
      this.resizeObs.observe(this.container)
    }
  }

  resize() {
    if (this.disposed || !this.renderer) return
    const w = this.container.clientWidth || 1280
    const h = this.container.clientHeight || 720
    this.camera.aspect = w / Math.max(1, h)
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(w, h, false)
  }

  /** Optional independent 3D environment pass. Render behind the entire game,
   * without depth/collision interactions or moving the gameplay camera. */
  setScenery(layer:{scene:THREE.Scene;camera:THREE.Camera;root:THREE.Object3D;resize:(aspect:number)=>void;syncCamera?:(camera:THREE.PerspectiveCamera)=>void}) {
    this.scenery=layer
    layer.resize(this.camera.aspect)
  }

  /** Custom camera/viewport scenes use this same opt-in audit before or after rendering. */
  captureCharacterAudit() {
    if (this.disposed || !this.renderer) return
    if (this.auditCharacters) {
      const actors: unknown[] = []
      this.scene.traverseVisible(object => {
        if (object.userData.partyCharacterAudit) actors.push(object.userData.partyCharacterAudit)
      })
      this.canvas.dataset.partyCharacterAudit = JSON.stringify(actors)
    }
  }

  render() {
    if (this.disposed || !this.renderer) return
    this.captureCharacterAudit()
    const renderer=this.renderer, layer=this.scenery
    if(!layer?.root.visible){this.canvas.dataset.sceneryPass='inactive';renderer.render(this.scene,this.camera);return}
    layer.resize(this.camera.aspect)
    layer.syncCamera?.(this.camera)
    const oldClear=renderer.autoClear, oldBackground=this.scene.background, oldSky=this.skyDome.visible
    try{
      renderer.autoClear=true
      renderer.render(layer.scene,layer.camera)
      renderer.autoClear=false
      renderer.clearDepth()
      this.scene.background=null
      this.skyDome.visible=false
      renderer.render(this.scene,this.camera)
      this.canvas.dataset.sceneryPass='rendered'
    }finally{
      renderer.autoClear=oldClear
      this.scene.background=oldBackground
      this.skyDome.visible=oldSky
    }
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.resizeObs?.disconnect()
    this.resizeObs = null
    const disposeObject=(obj:THREE.Object3D) => {
      if(obj instanceof THREE.InstancedMesh)obj.dispose()
      if ((obj as THREE.Mesh).geometry) {
        ;(obj as THREE.Mesh).geometry.dispose()
      }
      const mat = (obj as THREE.Mesh).material
      if (Array.isArray(mat)) mat.forEach((m) => disposeMaterial(m))
      else if (mat) disposeMaterial(mat)
    }
    this.scene.traverse(disposeObject)
    this.scenery?.scene.traverse(disposeObject)
    this.scenery=undefined
    this.renderer?.dispose()
    // dispose() 不會釋放 WebGL context；瀏覽器同時最多約 16 個，一場派對連玩十幾款就會用完，
    // 之後的遊戲變慢或卡住。主動丟掉 context 才會真的釋放。
    this.renderer?.forceContextLoss()
    this.canvas.remove()
  }
}

function disposeMaterial(m: THREE.Material) {
  const anyMat = m as any
  for (const key of ['map', 'alphaMap', 'emissiveMap', 'normalMap', 'roughnessMap']) {
    if (anyMat[key] && typeof anyMat[key].dispose === 'function') anyMat[key].dispose()
  }
  m.dispose()
}

function createSkyDome(topHex: number, bottomHex: number): THREE.Mesh {
  const geo = new THREE.SphereGeometry(220, 24, 16)
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(topHex) },
      bottomColor: { value: new THREE.Color(bottomHex) },
    },
    vertexShader: `
      varying vec3 vPos;
      void main() {
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 bottomColor;
      varying vec3 vPos;
      void main() {
        float h = normalize(vPos).y;
        float t = clamp(pow(max(h, 0.0), 0.55), 0.0, 1.0);
        gl_FragColor = vec4(mix(bottomColor, topColor, t), 1.0);
      }
    `,
  })
  return new THREE.Mesh(geo, mat)
}
