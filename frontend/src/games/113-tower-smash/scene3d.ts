import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import { SEGMENTS, HITS_PER_SEGMENT } from './logic'

const STEP = 0.55
const BASE_Y = 0.45
function material(color: THREE.ColorRepresentation) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.68, flatShading: true })
}
export interface TowerRig {
  root: THREE.Group
  char: three.PartyCharacter
  hammer: THREE.Group
  blocks: THREE.Group[]
  brokenAt: number[]
  glow: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>
  lastHit: number
  playerColor: string
}

export function buildTowerArena(players: RosterPlayer[]) {
  const root = new THREE.Group()
  const rigs = new Map<string, TowerRig>()
  const chars = new Map<string, three.PartyCharacter>()
  const cols = Math.min(4, players.length)
  const rows = Math.ceil(players.length / cols)
  const floor = new THREE.Mesh(new THREE.BoxGeometry(25, 0.35, 18), material(0x334155))
  floor.position.y = -0.23
  floor.receiveShadow = true
  floor.userData.cameraDecor=true
  root.add(floor)
  const disc = new THREE.CylinderGeometry(0.68, 0.68, 0.48, 8)
  const stripe = new THREE.CylinderGeometry(0.7, 0.7, 0.10, 8)
  const bolt = new THREE.BoxGeometry(0.23, 0.15, 0.04)
  const platformGeo = new THREE.BoxGeometry(4.55, 0.28, 3.8)
  const trimGeo = new THREE.BoxGeometry(4.58, 0.12, 3.83)
  const handleGeo = new THREE.CylinderGeometry(0.07, 0.09, 1.42, 8)
  const hammerGeo = new THREE.BoxGeometry(0.56, 0.52, 0.78)
  const dark = material(0x1e293b)
  const steel = material(0xcbd5e1)
  const amber = material(0xfbbf24)
  const wood = material(0xa16207)
  players.forEach((p, i) => {
    const row = Math.floor(i / cols)
    const rowCount = Math.min(cols, players.length - row * cols)
    const x = (i % cols - (rowCount - 1) / 2) * 4.85
    const z = rows === 1 ? 0 : row === 0 ? -4 : 3
    const y = rows === 2 && row === 0 ? 2.2 : 0
    const station = new THREE.Group()
    station.position.set(x, y, z)
    root.add(station)
    const playerMat = material(p.hex)
    const base = new THREE.Mesh(platformGeo, dark)
    base.position.y = -0.14
    base.receiveShadow = true
    station.add(base)
    const trim = new THREE.Mesh(trimGeo, playerMat)
    trim.position.y = -0.31
    station.add(trim)
    if (y) {
      const riser = new THREE.Mesh(new THREE.BoxGeometry(4.4, y, 3.65), material(0x475569))
      riser.position.y = -y / 2 - 0.35
      station.add(riser)
    }
    const char = new three.PartyCharacter(p, i)
    char.root.position.set(-1.28, 0, 0.2)
    char.setFacing(Math.PI / 2)
    station.add(char.root)
    chars.set(p.id, char)
    const hammer = new THREE.Group()
    hammer.position.set(-0.72, 0.82, 0)
    const handle = new THREE.Mesh(handleGeo, wood)
    handle.position.y = 0.7
    const head = new THREE.Mesh(hammerGeo, steel)
    head.position.y = 1.4
    hammer.add(handle, head)
    station.add(hammer)
    char.hold(hammer, { turn: three.HOLD_UPRIGHT, grip: new THREE.Vector3(0, 0.25, 0), both: true })
    const blocks: THREE.Group[] = []
    for (let j = 0; j < SEGMENTS; j++) {
      const group = new THREE.Group()
      group.position.set(1.05, BASE_Y + j * STEP, 0)
      const body = new THREE.Mesh(disc, j % 2 ? playerMat : steel)
      body.castShadow = true
      const band = new THREE.Mesh(stripe, j === SEGMENTS - 1 ? amber : dark)
      band.position.y = 0.04
      const badge = new THREE.Mesh(bolt, amber)
      badge.position.set(0, 0.04, 0.64)
      group.add(body, band, badge)
      station.add(group)
      blocks.push(group)
    }
    const glow = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.78, 16),
      new THREE.MeshBasicMaterial({ color: 0xffe080, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
    )
    glow.position.set(1.05, BASE_Y, 0.72)
    station.add(glow)
    rigs.set(p.id, { root: station, char, hammer, blocks, brokenAt: Array(SEGMENTS).fill(-Infinity), glow, lastHit: -Infinity, playerColor: p.hex })
  })
  for(const post of [three.createBalloonPost(-10.6,-7,0),three.createBalloonPost(10.6,-7,3)]){post.userData.cameraDecor=true;root.add(post)}
  const podium = new three.PodiumRig()
  const look = new THREE.Vector3(0, rows === 2 ? 2.7 : 2.1, -0.2)
  const dist = rows === 2 ? 27 : Math.max(13, cols * 4.7)
  const camera = rows===1 ? new THREE.Vector3(0,5.5+Math.max(0,cols-2)*.6,Math.max(12,cols*4.2+3.5)) : new THREE.Vector3(0,look.y+dist*.58,look.z+dist*.86)
  return { root, rigs, chars, podium, camera, look }
}

export function updateTower(rig: TowerRig, hits: number, now: number, dt: number, hitsPerSegment = HITS_PER_SEGMENT) {
  const removed = Math.floor(hits / hitsPerSegment)
  const damage = hits % hitsPerSegment
  for (let i = 0; i < rig.blocks.length; i++) {
    const block = rig.blocks[i]
    if (i < removed) {
      const age = now - rig.brokenAt[i]
      block.visible = age >= 0 && age < 0.58
      if (block.visible) {
        block.position.set(1.05 + age * 1.2, BASE_Y + 4 * age - 5 * age * age, age * 2.4)
        block.rotation.set(age * 6, age * 4, age * 5)
        block.scale.setScalar(Math.max(0.05, 1 - age / 0.64))
      }
    } else {
      block.visible = true
      block.rotation.set(0, 0, 0)
      block.position.set(1.05, THREE.MathUtils.lerp(block.position.y, BASE_Y + (i - removed) * STEP, Math.min(1, dt * 22)), 0)
      const pulse = i === removed ? Math.max(0, 1 - (now - rig.lastHit) * 11) * 0.14 : 0
      block.scale.set(i === removed ? 1 - damage * 0.045 + pulse : 1, 1 - pulse, 1)
    }
  }
  const age = now - rig.lastHit
  const strike = Math.max(0, 1 - age / 0.16)
  rig.hammer.rotation.z = -0.24 - strike * 1.65
  rig.glow.visible = age >= 0 && age < 0.15
  rig.glow.material.opacity = rig.glow.visible ? 0.9 * (1 - age / 0.15) : 0
  rig.glow.scale.setScalar(1 + Math.min(1, Math.max(0, age * 6)) * 0.5)
}
