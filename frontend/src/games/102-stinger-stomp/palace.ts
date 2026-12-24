import * as THREE from 'three'
import type { BossState } from './logic'

/** Decorative animation only. All positions are deterministic, independent of the game RNG. */
export class Palace {
  private clock = { value: 0 }
  private drops = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 10, 7),
    new THREE.MeshStandardMaterial({
      color: 0xffa319,
      emissive: 0xc75500,
      emissiveIntensity: 0.56,
      roughness: 0.17,
      metalness: 0.24,
    }),
    32,
  )
  private origin = new THREE.Vector3()
  private drop = new THREE.Object3D()
  private impact = -Infinity
  private phase?: BossState

  constructor(root: THREE.Group, scene: THREE.Scene) {
    const meshMaterials = new Set<THREE.MeshStandardMaterial>()
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      o.receiveShadow = true
      for (const m of Array.isArray(o.material) ? o.material : [o.material])
        if (m instanceof THREE.MeshStandardMaterial) meshMaterials.add(m)
    })
    for (const m of meshMaterials) {
      // Darken the outer tile courses next to the parapet and keep the central landing zone bright.
      if (m.name.startsWith('Wax')) {
        m.onBeforeCompile = (shader) => {
          shader.vertexShader =
            'varying vec2 waxXZ;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
              #include <begin_vertex>
              waxXZ=position.xz;
            `)
          shader.fragmentShader =
            'varying vec2 waxXZ;\n' + shader.fragmentShader.replace('#include <color_fragment>',`
              #include <color_fragment>
              vec2 distanceToWall=vec2(17.6,8.9)-abs(waxXZ-vec2(0.,1.1));
              float border=smoothstep(0.,4.4,min(distanceToWall.x,distanceToWall.y));
              diffuseColor.rgb*=mix(vec3(.62,.4,.44),vec3(1.,.98,1.05),border);
            `)
        }
      }
      if (m.name === 'Stream') {
        m.onBeforeCompile = (shader) => {
          shader.uniforms.elapsed = this.clock
          shader.vertexShader =
            'varying vec3 honey;\n' +
            shader.vertexShader.replace(
              '#include <begin_vertex>',
              `
            #include <begin_vertex>
            honey = position;`,
            )
          shader.fragmentShader =
            'uniform float elapsed; varying vec3 honey;\n' +
            shader.fragmentShader.replace(
              '#include <emissivemap_fragment>',
              `
            #include <emissivemap_fragment>
            float stream = honey.y * 5.4 + elapsed * 8.5 + sin(honey.x*5.0 + honey.z*6.0);
            float sheen = pow(.5+.5*cos(stream), 6.);
            totalEmissiveRadiance += vec3(.61,.32,.037)*sheen;`,
            )
        }
      }
    }
    const pollen = new THREE.BufferGeometry()
    const seeds = new Float32Array(164 * 3)
    for (let i = 0; i < seeds.length; i += 3) {
      seeds[i] = Math.sin(i * 42.12) * 20
      seeds[i + 1] = (i * 0.137) % 8
      seeds[i + 2] = Math.cos(i * 12.85) * 12
    }
    pollen.setAttribute('position', new THREE.BufferAttribute(seeds, 3))
    const gold = new THREE.ShaderMaterial({
      uniforms: { clock: this.clock },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        uniform float clock;
        varying float sparkle;
        void main(){
          vec3 p=position;
          p.y=mod(p.y+clock*.62,9.);
          p.x+=.55*sin(clock*1.3+position.z+p.y);
          vec4 view=modelViewMatrix*vec4(p,1.);
          sparkle=sin(p.y*.349)*(.6+.4*sin(clock*3.+position.x));
          gl_Position=projectionMatrix*view;
          gl_PointSize=clamp(300.*sparkle/max(1.,-view.z),1.,16.);
        }`,
      fragmentShader: `
        varying float sparkle;
        void main(){
          vec2 d=abs(gl_PointCoord*2.-1.);
          float ray=max(0.,1.-length(d)-6.*d.x*d.y);
          gl_FragColor=vec4(1.,.77,.28,ray*sparkle);
        }`,
    })
    this.drops.frustumCulled = false
    this.drops.visible = false
    scene.add(new THREE.Points(pollen, gold), this.drops)
  }

  update(now: number, state: BossState, x: number, z: number) {
    this.clock.value = now
    if (this.phase === 'dive' && state === 'rest') {
      this.impact = now
      this.origin.set(x, 0, z)
    }
    this.phase = state
    const t = now - this.impact
    this.drops.visible = t < 0.88
    if (!this.drops.visible) return
    for (let i = 0; i < this.drops.count; i++) {
      const a = i * 2.39996
      const r = 1.27 + (1.9 + (i % 5) * 0.81) * t
      const h = 0.21 + (4.35 + (i % 7) * 0.94) * t - 12 * t * t
      const radius = h > 0 ? (0.061 + 0.022 * (i % 4)) * (1 - t) : 0
      this.drop.position.set(this.origin.x + r * Math.sin(a), h, this.origin.z + r * Math.cos(a))
      this.drop.scale.set(radius, radius * (1 + Math.abs(4.35 + (i % 7) * 0.94 - 24 * t) * 0.13), radius)
      this.drop.updateMatrix()
      this.drops.setMatrixAt(i, this.drop.matrix)
    }
    this.drops.instanceMatrix.needsUpdate = true
  }
}
