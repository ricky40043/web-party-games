import { sceneCleanup } from './scene-cleanup'
import * as THREE from 'three'
import { registerPrewarm } from './prewarm'
import { GpuPacer } from '../gpu-pacer'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { hostQuality, type QualityProfile } from './quality'
import { enhanceEngineScene } from './detailed-enhancer'
import { FlatBackdrop, type FlatBackdropOptions } from './flat-backdrop'
import type { AssetManager } from './asset-system'
import { clearAudienceCamera, setAudienceCamera } from './audience'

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
  private readonly skyTop: number
  private readonly skyBottom: number
  private scenery?: {scene:THREE.Scene;camera:THREE.Camera;root:THREE.Object3D;resize:(aspect:number)=>void;syncCamera?:(camera:THREE.PerspectiveCamera)=>void}
  /** 正交鏡頭遊戲的獨立背景（見 useFlatBackdrop） */
  flat?: FlatBackdrop
  private envRT: THREE.WebGLRenderTarget | null = null
  private composer: EffectComposer | null = null
  private bloomPass: UnrealBloomPass | null = null
  private unsubQuality: (() => void) | null = null
  private unregisterPrewarm: (() => void) | null = null
  private lastRenderMs = 0
  private pacer: GpuPacer | null = null
  private detailedChecked = false
  private detailedAssets: AssetManager | null = null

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
    const initialProfile = hostQuality.profile
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: initialProfile.antialias,
        powerPreference: 'high-performance',
        alpha: false,
      })
      // 回報實際 GPU 名稱給自動畫質系統（若為軟體繪圖或弱效顯卡立即自動切輕量）
      try {
        const gl = renderer.getContext()
        const dbg = gl.getExtension('WEBGL_debug_renderer_info')
        const gpuName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '') : ''
        if (gpuName) hostQuality.reportRenderer(gpuName)
      } catch {
        /* ignore */
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, hostQuality.profile.maxDpr))
      renderer.shadowMap.enabled = hostQuality.profile.shadows
      renderer.shadowMap.type = THREE.PCFSoftShadowMap
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1.08
      renderer.outputColorSpace = THREE.SRGBColorSpace
    } catch {
      // jsdom 等無 WebGL 測試環境下安全降級
      renderer = null
    }
    this.renderer = renderer
    if (renderer) this.pacer = new GpuPacer(renderer.getContext() as WebGL2RenderingContext)
    this.canvas.dataset.renderEngine = renderer ? 'webgl' : 'fallback'

    // 漸層天空穹頂
    this.skyTop = skyTop
    this.skyBottom = skyBottom
    this.skyDome=createSkyDome(skyTop, skyBottom)
    this.skyDome.userData.isSkyDome = true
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
    if (this.renderer) {
      this.applyQuality(hostQuality.profile)
      this.unsubQuality = hostQuality.subscribe((snap) => this.applyQuality(snap.profile))
      this.unregisterPrewarm = registerPrewarm({
        renderer: this.renderer,
        passes: () => [{ scene: this.scene, camera: this.camera, target: this.offscreenTarget() }, ...(this.scenery ? [this.scenery] : []), ...(this.flat ? [this.flat] : [])],
      })
    }
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObs = new ResizeObserver(() => this.resize())
      this.resizeObs.observe(this.container)
    }
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        if (!this.disposed) this.ensureDetailedEnhanced()
      })
    }
  }

  /** 即時套用畫質檔位（不重啟遊戲、不斷線）：DPR、陰影、PMREM 環境反射、Bloom 後處理 */
  applyQuality(profile: QualityProfile) {
    if (this.disposed || !this.renderer) return
    const renderer = this.renderer
    const dpr = Math.min(window.devicePixelRatio || 1, profile.maxDpr)
    renderer.setPixelRatio(dpr)
    renderer.shadowMap.enabled = profile.shadows
    this.sun.castShadow = profile.shadows
    if (profile.shadows && this.sun.shadow.mapSize.x !== profile.shadowMapSize) {
      this.sun.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize)
      this.sun.shadow.map?.dispose()
      this.sun.shadow.map = null
    }

    // PMREM 環境反射（High / Ultra 開啟，Low / Medium 關閉以節省 GPU）
    if (profile.envReflections) {
      if (!this.envRT) {
        try {
          const pmrem = new THREE.PMREMGenerator(renderer)
          const room = new RoomEnvironment()
          this.envRT = pmrem.fromScene(room, 0.04)
          room.dispose()
          pmrem.dispose()
        } catch {
          this.envRT = null
        }
      }
      this.scene.environment = this.envRT?.texture ?? null
      this.scene.environmentIntensity = profile.envIntensity
    } else {
      this.scene.environment = null
      this.scene.environmentIntensity = 0
    }

    // 輕量 Bloom 後處理（僅 Ultra 開啟，降檔時立即切回原生直出渲染零開銷）
    if (profile.bloom) {
      if (!this.composer) {
        try {
          const w = this.container.clientWidth || 1280
          const h = this.container.clientHeight || 720
          const composer = new EffectComposer(renderer)
          composer.addPass(new RenderPass(this.scene, this.camera))
          const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), profile.bloomStrength, 0.45, 0.86)
          composer.addPass(bloom)
          composer.addPass(new OutputPass())
          this.composer = composer
          this.bloomPass = bloom
        } catch {
          this.composer = null
          this.bloomPass = null
        }
      } else if (this.bloomPass) {
        this.bloomPass.strength = profile.bloomStrength
      }
    }
    this.canvas.dataset.qualityTier = profile.tier
    this.resize()
  }

  resize() {
    if (this.disposed || !this.renderer) return
    const w = this.container.clientWidth || 1280
    const h = this.container.clientHeight || 720
    this.camera.aspect = w / Math.max(1, h)
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(w, h, false)
    this.composer?.setSize(w, h)
  }

  /** Optional independent 3D environment pass. Render behind the entire game,
   * without depth/collision interactions or moving the gameplay camera. */
  setScenery(layer:{scene:THREE.Scene;camera:THREE.Camera;root:THREE.Object3D;resize:(aspect:number)=>void;syncCamera?:(camera:THREE.PerspectiveCamera)=>void}) {
    this.scenery=layer
    layer.resize(this.camera.aspect)
  }

  /** 正交鏡頭遊戲在建構時呼叫，之後用 renderFlat 取代直接呼叫 renderer.render。 */
  useFlatBackdrop(options: FlatBackdropOptions = {}) {
    this.flat = new FlatBackdrop(options)
    // 天空用遊戲自己設計的配色；實景環境圖只負責打光（options.photoSky 才拿來當天空）
    if (!options.photoSky) this.flat.scene.add(createSkyDome(this.skyTop, this.skyBottom))
  }

  /** 自訂鏡頭的遊戲用這個，不要直接呼叫 renderer.render，落後時才跳得過 */
  renderWith(camera: THREE.Camera) {
    if (this.disposed || !this.renderer || this.pacer?.shouldSkip()) return
    this.renderer.render(this.scene, camera)
    this.pacer?.submitted()
  }

  renderFlat(camera: THREE.Camera) {
    if (this.disposed || !this.renderer || this.pacer?.shouldSkip()) return
    this.drawFlat(this.renderer, camera)
    this.pacer?.submitted()
  }

  private drawFlat(renderer: THREE.WebGLRenderer, camera: THREE.Camera) {
    this.ensureDetailedEnhanced()
    const flat = this.flat
    if (!flat?.ready) {
      renderer.render(this.scene, camera)
      return
    }
    if (flat.camera.aspect !== this.camera.aspect) {
      flat.camera.aspect = this.camera.aspect
      flat.camera.updateProjectionMatrix()
    }
    const oldClear = renderer.autoClear, oldBackground = this.scene.background, oldSky = this.skyDome.visible
    try {
      renderer.autoClear = true
      renderer.render(flat.scene, flat.camera)
      renderer.autoClear = false
      renderer.clearDepth()
      this.scene.background = null
      this.skyDome.visible = false
      renderer.render(this.scene, camera)
    } finally {
      renderer.autoClear = oldClear
      this.scene.background = oldBackground
      this.skyDome.visible = oldSky
    }
  }

  ensureDetailedEnhanced() {
    if (this.disposed || !this.renderer || this.detailedChecked) return
    this.detailedChecked = true
    const gameId = this.container.dataset.gameId
    if (gameId) {
      this.detailedAssets = enhanceEngineScene(this, gameId)
    }
  }

  /** Custom camera/viewport scenes use this same opt-in audit before or after rendering. */
  captureCharacterAudit() {
    if (this.disposed || !this.renderer) return
    this.ensureDetailedEnhanced()
    if (this.auditCharacters) {
      const actors: unknown[] = []
      this.scene.traverseVisible(object => {
        if (object.userData.partyCharacterAudit) actors.push(object.userData.partyCharacterAudit)
      })
      this.canvas.dataset.partyCharacterAudit = JSON.stringify(actors)
    }
  }

  /** Where render() draws the main scene: the bloom buffer, or null for straight to the canvas. */
  private offscreenTarget() {
    return hostQuality.profile.bloom && this.composer && !this.scenery?.root.visible && !this.flat ? this.composer.readBuffer : null
  }

  hasSceneryLayer(): boolean {
    return Boolean(this.scenery?.root.visible)
  }

  hideSkyDome() {
    this.skyDome.visible = false
  }

  render() {
    if (this.disposed || !this.renderer || this.pacer?.shouldSkip()) return
    this.draw(this.renderer)
    this.pacer?.submitted()
  }

  private draw(renderer: THREE.WebGLRenderer) {
    this.ensureDetailedEnhanced()
    const nowMs = performance.now()
    if (this.lastRenderMs > 0) hostQuality.reportFrameTime(nowMs - this.lastRenderMs, nowMs)
    this.lastRenderMs = nowMs

    this.captureCharacterAudit()
    setAudienceCamera(this.camera, this.scene)
    const layer=this.scenery
    if(!layer?.root.visible){
      this.canvas.dataset.sceneryPass='inactive'
      if (hostQuality.profile.bloom && this.composer) this.composer.render()
      else renderer.render(this.scene,this.camera)
      return
    }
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
    this.scene.userData.partyEngineDisposed = true
    clearAudienceCamera(this.scene)
    this.detailedAssets?.dispose()
    this.detailedAssets = null
    this.unregisterPrewarm?.()
    this.unregisterPrewarm = null
    this.unsubQuality?.()
    this.unsubQuality = null
    this.resizeObs?.disconnect()
    this.resizeObs = null
    this.envRT?.dispose()
    this.envRT = null
    this.scene.environment = null
    this.composer?.dispose()
    this.composer = null
    this.bloomPass = null
    const geometries = new Set<THREE.BufferGeometry>()
    const materials = new Set<THREE.Material>()
    const textures = new Set<THREE.Texture>()
    const collectObject = (obj: THREE.Object3D) => {
      if (obj instanceof THREE.InstancedMesh) obj.dispose()
      const geo = (obj as THREE.Mesh).geometry
      if (geo) geometries.add(geo)
      const mat = (obj as THREE.Mesh).material
      if (Array.isArray(mat)) {
        for (const m of mat) if (m) materials.add(m)
      } else if (mat) {
        materials.add(mat)
      }
    }
    // 回呼可能移除子節點，先收集完再執行。
    const cleanup: (() => void)[] = []
    this.scene.traverse(obj => {
      const release = sceneCleanup.get(obj)
      if (release) cleanup.push(release)
    })
    for (const release of cleanup) release()
    this.scene.traverse(collectObject)
    this.scenery?.scene.traverse(collectObject)
    this.scenery = undefined
    this.flat?.scene.traverse(collectObject)
    this.flat = undefined
    for (const m of materials) {
      collectMaterialTextures(m, textures)
      m.dispose()
    }
    for (const t of textures) {
      if (t.userData?.shared === true) continue
      t.dispose()
    }
    for (const g of geometries) g.dispose()
    this.pacer?.dispose()
    this.renderer?.dispose()
    // dispose() 不會釋放 WebGL context；瀏覽器同時最多約 16 個，一場派對連玩十幾款就會用完，
    // 之後的遊戲變慢或卡住。主動丟掉 context 才會真的釋放。
    this.renderer?.forceContextLoss()
    this.canvas.remove()
  }
}

function collectMaterialTextures(m: THREE.Material, out: Set<THREE.Texture>) {
  const anyMat = m as unknown as Record<string, unknown>
  for (const key of ['map', 'alphaMap', 'emissiveMap', 'normalMap', 'roughnessMap']) {
    const tex = anyMat[key] as THREE.Texture | undefined
    if (tex && typeof tex.dispose === 'function') out.add(tex)
  }
}

function createSkyDome(topHex: number, bottomHex: number): THREE.Mesh {
  const geo = new THREE.SphereGeometry(220, 32, 20)
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(topHex) },
      bottomColor: { value: new THREE.Color(bottomHex) },
      sunDir: { value: new THREE.Vector3(0.42, 0.48, -0.77).normalize() },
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
      uniform vec3 sunDir;
      varying vec3 vPos;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.04;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vPos);
        float h = clamp(dir.y, -0.2, 1.0);
        float t = clamp(pow(max(h, 0.0), 0.52), 0.0, 1.0);
        vec3 sky = mix(bottomColor, topColor, t);

        // 地平線大氣柔和霧帶
        float horizonGlow = exp(-abs(h) * 7.5);
        vec3 hazeCol = mix(bottomColor, vec3(1.0, 0.96, 0.9), 0.25);
        sky = mix(sky, hazeCol, horizonGlow * 0.35);

        // 判斷日夜：較亮的天空加太陽光暈與白雲，深色夜空加繁星與月暈
        float skyLuma = dot(topColor, vec3(0.299, 0.587, 0.114));
        float sunDot = max(dot(dir, sunDir), 0.0);
        vec3 sunTint = skyLuma > 0.26 ? vec3(1.0, 0.95, 0.82) : vec3(0.78, 0.88, 1.0);
        sky += sunTint * (pow(sunDot, 10.0) * 0.22 + pow(sunDot, 140.0) * 0.55);

        if (h > 0.02) {
          vec2 cloudUv = dir.xz / (h + 0.22) * 1.45;
          float n1 = fbm(cloudUv + vec2(1.7, 3.1));
          float n2 = fbm(cloudUv * 2.1 - vec2(4.2, 1.3));
          float clouds = smoothstep(0.50, 0.78, n1 * 0.72 + n2 * 0.28);
          float fade = smoothstep(0.02, 0.22, h) * (1.0 - smoothstep(0.75, 1.0, h) * 0.35);
          if (skyLuma > 0.22) {
            vec3 cloudLight = mix(vec3(0.95, 0.97, 1.0), vec3(1.0, 0.94, 0.84), pow(sunDot, 3.0) * 0.6);
            vec3 cloudShadow = mix(bottomColor, topColor, 0.35);
            vec3 cloudCol = mix(cloudShadow, cloudLight, smoothstep(0.48, 0.82, n1));
            sky = mix(sky, cloudCol, clouds * fade * 0.52);
          } else {
            // 夜空繁星與薄雲
            vec2 starCell = floor(dir.xz / (h + 0.15) * 42.0);
            float star = step(0.986, hash21(starCell)) * smoothstep(0.08, 0.35, h);
            sky += vec3(0.92, 0.96, 1.0) * star * 0.75;
            sky = mix(sky, topColor * 1.35 + vec3(0.08, 0.1, 0.16), clouds * fade * 0.22);
          }
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  })
  return new THREE.Mesh(geo, mat)
}
