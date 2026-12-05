import * as THREE from 'three'
import { CHARACTERS } from '@/players'
import { PartyCharacter } from '@/sdk/three/characters'

const tile = 112
const columns = 12
const ids = Object.keys(CHARACTERS)
const rows = Math.ceil(ids.length / columns)
const sheet = document.createElement('canvas')
sheet.width = tile * columns
sheet.height = tile * rows
const ctx = sheet.getContext('2d', { willReadFrequently: true })!

const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
renderer.setSize(tile, tile, false)
renderer.setClearColor(0x000000, 0)
renderer.outputColorSpace = THREE.SRGBColorSpace
const scene = new THREE.Scene()
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 30)
scene.add(new THREE.HemisphereLight(0xfff4e5, 0x5984ae, 1.9))
function light(color: number, intensity: number, x: number, y: number, z: number) {
  const lamp = new THREE.DirectionalLight(color, intensity)
  lamp.position.set(x, y, z)
  scene.add(lamp)
}
light(0xffeee2, 2.05, -4, 5, 6)
light(0x62acff, 1.55, 4, 3, -4)

function dispose(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  root.traverse(o => {
    if (o instanceof THREE.Mesh) {
      geometries.add(o.geometry)
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) materials.add(m)
    } else if (o instanceof THREE.Sprite) {
      o.material.map?.dispose()
      materials.add(o.material)
    }
  })
  geometries.forEach(geo => geo.dispose())
  materials.forEach(material => material.dispose())
  root.removeFromParent()
}

function tileBackground(id: string, x: number, y: number) {
  // A restrained jewel palette supports the model. It is not used to prove uniqueness.
  const seed = Array.from(id).reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 0)
  const hue = [208, 238, 267, 295, 176, 192, 322, 35][seed % 8]
  const glow = ctx.createRadialGradient(x + 43, y + 37, 4, x + 56, y + 56, 80)
  glow.addColorStop(0, `hsl(${hue} 44% 33%)`)
  glow.addColorStop(.65, `hsl(${hue} 41% 20%)`)
  glow.addColorStop(1, `hsl(${hue} 36% 11%)`)
  ctx.fillStyle = glow
  ctx.fillRect(x, y, tile, tile)
  ctx.strokeStyle = 'rgba(255,255,255,.13)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.arc(x + 56, y + 59, 44, 0, 2 * Math.PI)
  ctx.stroke()
}

type PortraitResult = { dataUrl: string; ids: string[]; columns: number; rows: number; modelHashes: string[] }
async function generate(): Promise<PortraitResult> {
  const modelHashes: string[] = []
  for (const [index, id] of ids.entries()) {
    const c = new PartyCharacter({
      id: 'portrait', name: '', avatar: '', color: 'blue', hex: '#3a86ff',
      character: id, emoji: CHARACTERS[id].emoji,
    })
    c.setLabelVisible(false)
    c.setFacing(.23)
    scene.add(c.root)
    c.root.updateMatrixWorld(true)
    const bounds = new THREE.Box3()
    c.root.traverse(o => {
      if (o instanceof THREE.Mesh) bounds.expandByObject(o)
    })
    const center = bounds.getCenter(new THREE.Vector3())
    const size = bounds.getSize(new THREE.Vector3())
    // Bust framing retains head silhouette, color, and upper outfit at a glance.
    const crop = Math.max(size.y * .74, size.x * .92, .8)
    const target = new THREE.Vector3(center.x, bounds.max.y - crop * .48, center.z)
    camera.left = camera.bottom = -crop / 2
    camera.right = camera.top = crop / 2
    camera.position.copy(target).add(new THREE.Vector3(.18, .13, 6))
    camera.lookAt(target)
    camera.updateProjectionMatrix()
    renderer.render(scene, camera)
    // Hash the transparent model-only picture separately: colored tile backgrounds
    // cannot mask duplicate characters in the generated output.
    const modelBytes = new TextEncoder().encode(renderer.domElement.toDataURL())
    const digest = await crypto.subtle.digest('SHA-256', modelBytes)
    modelHashes.push(Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join(''))
    const x = index % columns * tile, y = Math.floor(index / columns) * tile
    tileBackground(id, x, y)
    ctx.drawImage(renderer.domElement, x, y)
    dispose(c.root)
  }
  renderer.dispose()
  return { dataUrl: sheet.toDataURL('image/webp', .9), ids, columns, rows, modelHashes }
}

declare global {
  interface Window { generateCharacterPortraits: () => Promise<PortraitResult> }
}
window.generateCharacterPortraits = generate
