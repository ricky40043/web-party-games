import * as THREE from 'three'

/** A tapering, moving plume between the animated jaw and the floor telegraph.
 * Geometry is generated once. The emitter and target use the parent's coordinate space. */
export class DragonBreath extends THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  constructor() {
    const geometry = new THREE.BufferGeometry()
    const points: number[] = [],
      indices: number[] = []
    const sides = 32,
      slices = 32
    for (let i = 0; i <= slices; i++)
      for (let j = 0; j < sides; j++) {
        const angle = (j * 2 * Math.PI) / sides
        points.push(i / slices, Math.cos(angle), Math.sin(angle))
        const a = i * sides + j,
          b = i * sides + ((j + 1) % sides)
        if (i < slices) indices.push(a, b, a + sides, b, b + sides, a + sides)
      }
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
    geometry.setIndex(indices)
    super(
      geometry,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          mouth: { value: new THREE.Vector3() },
          target: { value: new THREE.Vector3() },
          clock: { value: 0 },
        },
        vertexShader: `
        uniform vec3 mouth, target;
        uniform float clock;
        varying float age, wave;
        void main(){
          age = position.x;
          vec3 axis = normalize(target - mouth);
          vec3 right = normalize(cross(axis,vec3(0.,1.,0.)));
          vec3 up = cross(right,axis);
          float roll = clock * 12.;
          wave = sin(age*26.-roll+position.y*4.)*.52 + sin(age*38.-roll*1.5+position.z*5.)*.32;
          float radius = .072 + age*(.71 + wave*.32);
          vec3 pt = mix(mouth,target,age);
          pt += radius*(position.y*right + position.z*up);
          pt.y += .18*sin(age*3.14159);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(pt,1.);
        }`,
        fragmentShader: `
        varying float age, wave;
        void main(){
          float heat = clamp(1.-age+.34*wave,0.,1.);
          vec3 color = mix(vec3(1.,.045,.006),vec3(1.,.88,.34),heat*heat);
          gl_FragColor = vec4(color,(.43+.24*heat)*(1.-smoothstep(.70,1.,age-wave*.09)));
        }`,
      }),
    )
    this.frustumCulled = false
    this.visible = false
  }

  emit(mouth: THREE.Object3D, now: number, x: number, z: number) {
    const u = this.material.uniforms
    this.parent!.worldToLocal(mouth.getWorldPosition(u.mouth.value))
    u.target.value.set(x, 0.38, z)
    u.clock.value = now
  }
}
