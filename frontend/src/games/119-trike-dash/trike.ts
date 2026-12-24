import * as THREE from 'three'
import { three } from '@/sdk'
import { box, mesh, mat } from '@/sdk/expansion-round'

const WHEEL = { front: 0.324, rear: 0.281 }
/** In the trike's own space (nose +Z): where the pelvis, the hands and the pedal treads are. */
const SADDLE = new THREE.Vector3(0, 0.66, -0.02), GRIP = new THREE.Vector3(0.41, 0.975, 0.35), TREAD = 0.034

export interface Trike {
  /** The model has arrived; until then a plain stand-in is shown. */
  readonly ready: boolean
  /** Turns wheels, crank and pedals for the distance travelled, without slipping. */
  roll(distance: number): void
  /** Sits the rider down: hands round the grips, feet on the pedals; one arm up once `done`. */
  seat(rider: three.PartyCharacter, done: boolean, now: number): void
}

/** A child's tricycle heading along +X of `parent`, painted in the player's colour. */
export function buildTrike(parent: THREE.Group, assets: three.AssetManager, hex: string): Trike {
  const g = new THREE.Group(), standIn = new THREE.Group()
  g.rotation.y = Math.PI / 2
  g.add(standIn); parent.add(g)
  box(standIn, 0.16, 0.12, 1.2, hex, 0, 0.45, 0)
  for (const [x, z, r] of [[0, 0.65, WHEEL.front], [-0.6, -0.61, WHEEL.rear], [0.6, -0.61, WHEEL.rear]]) {
    const tyre = mesh(standIn, new THREE.TorusGeometry(r - 0.05, 0.05, 8, 20), mat(0x1e293b), x, r, z)
    tyre.rotation.y = Math.PI / 2
  }
  const part = new Map<string, THREE.Object3D>(), arm = new Map<string, THREE.Vector3>()
  let ready = false
  assets.loadGltf('vehicle.trike.01').then(gltf => {
    const model = gltf.scene.clone(true)
    model.traverse(o => {
      part.set(o.name, o)
      if (!(o instanceof THREE.Mesh)) return
      o.castShadow = o.receiveShadow = true
      if ((o.material as THREE.Material).name === 'paint') { o.material = (o.material as THREE.MeshStandardMaterial).clone(); o.material.color.set(hex) }
    })
    for (const n of ['pedalL', 'pedalR']) arm.set(n, part.get(n)!.position.clone().sub(part.get('crank')!.position))
    standIn.removeFromParent()
    g.add(model)
    ready = true
  }).catch(() => { /* the stand-in stays */ })
  const spot = (v: THREE.Vector3) => g.localToWorld(v.clone())
  return {
    get ready() { return ready },
    roll(distance) {
      if (!ready) return
      const front = distance / WHEEL.front
      part.get('wheelFront')!.rotation.x = part.get('crank')!.rotation.x = front
      for (const n of ['wheelRearL', 'wheelRearR']) part.get(n)!.rotation.x = distance / WHEEL.rear
      for (const [n, a] of arm) part.get(n)!.position.copy(a).applyAxisAngle(new THREE.Vector3(1, 0, 0), front).add(part.get('crank')!.position)
    },
    seat(rider, done, now) {
      if (!ready) return
      g.updateWorldMatrix(true, true)
      const turn = g.getWorldQuaternion(new THREE.Quaternion()), dir = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyQuaternion(turn)
      const grip = (side: number) => ({ at: spot(new THREE.Vector3(side * GRIP.x, GRIP.y, GRIP.z)), fingers: dir(0, -0.35, 1), palm: dir(0, -1, -0.35), fist: 1 })
      const foot = (n: string) => ({ at: spot(part.get(n)!.position.clone().add(new THREE.Vector3(0, TREAD, 0))) })
      rider.pin({
        hips: spot(SADDLE), leftHand: grip(1), leftFoot: foot('pedalL'), rightFoot: foot('pedalR'),
        rightHand: done ? { at: spot(new THREE.Vector3(-0.4, 1.75 + Math.sin(now * 9) * 0.08, 0.1)), fingers: dir(0, 1, 0), palm: dir(0, 0, 1), fist: 1 } : grip(-1),
      })
    },
  }
}
