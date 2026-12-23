/**
 * Offline converter: free mocap / hand-keyed sources → canonical humanoid clip packs.
 *   node tools/animations/build-clips.ts [--only id1,id2] [--src ~/.cache/wpg3d/anim-src]
 * Reads tools/animations/clips.json (curation list), writes
 *   public/animations/packs/<pack>.json  and  src/animations/catalog/animation-catalog.json
 * Idempotent: a clip is rebuilt only when its source SHA256 or recipe changes.
 */
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { BVHLoader } from 'three/addons/loaders/BVHLoader.js'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { HUMANOID_BONES, HUMANOID_PARENT, buildHumanoidRig, detectBoneMap, missingRequired, sampleCanonicalPose, type HumanoidBone } from '../../src/animations/core/humanoid.ts'

const args = process.argv.slice(2)
const arg = (k: string, d = '') => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d }
const SRC = arg('--src', path.join(os.homedir(), '.cache/wpg3d/anim-src'))
const ONLY = new Set(arg('--only').split(',').filter(Boolean))
const HERE = path.dirname(new URL(import.meta.url).pathname)
const FRONT = path.resolve(HERE, '../..')
const OUT_PACKS = path.join(FRONT, 'public/animations/packs')
const OUT_CATALOG = path.join(FRONT, 'src/animations/catalog/animation-catalog.json')
const CACHE = path.join(SRC, '.canonical-cache')
fs.mkdirSync(OUT_PACKS, { recursive: true }); fs.mkdirSync(CACHE, { recursive: true }); fs.mkdirSync(path.dirname(OUT_CATALOG), { recursive: true })

interface SourceDef { file: string; rmFile?: string; boneMap?: Partial<Record<HumanoidBone, string>>; take?: string; restFile?: string; author: string; license: string; licenseUrl: string; url: string; mocap: boolean }
interface ClipRecipe {
  /** Sources that ship one GLB per clip: the clip's own file, next to the source's `file`. */
  file?: string
  id: string; name: string; category: string; pack: string; source: string; take?: string
  airborne?: boolean; loop?: boolean; cycle?: [number, number]; trim?: [number, number] | 'auto'; window?: [number, number]
  locomotion?: boolean; facing?: 'median'; rootMotion?: 'inplace' | 'keep'; events?: Record<string, number>; notes?: string
  speedScale?: number
  /** Original gesture layered over the captured body motion (see applyOverlay). */
  overlay?: OverlayKind
  /** Take hips (position + rotation) and legs from another, earlier clip (e.g. rowing arms over a seated body). */
  lowerFrom?: string
  /** Stretch this clip's upper body to one cycle of the `lowerFrom` loop, keep that clip's stride speed, and
   *  blend the spine/head this far (0–1) toward it (arms stay this clip's). */
  lowerFit?: number
}
const recipes: { sources: Record<string, SourceDef>; clips: ClipRecipe[] } = JSON.parse(fs.readFileSync(path.join(HERE, 'clips.json'), 'utf8'))

const sha = (b: Buffer | string) => crypto.createHash('sha256').update(b).digest('hex')

// ---------- source loading (Node: strip images so GLTFLoader never touches DOM) ----------
function stripGlbImages(buf: Buffer): ArrayBuffer {
  const jsonLen = buf.readUInt32LE(12)
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'))
  delete json.images; delete json.textures; delete json.samplers
  for (const m of json.materials ?? []) { delete m.pbrMetallicRoughness?.baseColorTexture; delete m.pbrMetallicRoughness?.metallicRoughnessTexture; delete m.normalTexture; delete m.occlusionTexture; delete m.emissiveTexture; delete m.extensions }
  if (json.extensionsUsed) json.extensionsUsed = json.extensionsUsed.filter((e: string) => !/texture/i.test(e))
  if (json.extensionsRequired) json.extensionsRequired = json.extensionsRequired.filter((e: string) => !/texture/i.test(e))
  let js = Buffer.from(JSON.stringify(json), 'utf8'); const pad = (4 - (js.length % 4)) % 4; js = Buffer.concat([js, Buffer.alloc(pad, 0x20)])
  const rest = buf.subarray(20 + jsonLen)
  const head = Buffer.alloc(20); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + js.length + rest.length, 8); head.writeUInt32LE(js.length, 12); head.writeUInt32LE(0x4e4f534a, 16)
  const out = Buffer.concat([head, js, rest]); return out.buffer.slice(out.byteOffset, out.byteOffset + out.length)
}
const glbCache = new Map<string, Promise<{ scene: THREE.Object3D; animations: THREE.AnimationClip[] }>>()
function loadGlb(file: string) {
  if (!glbCache.has(file)) glbCache.set(file, new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(stripGlbImages(fs.readFileSync(file)), '') as any)
  return glbCache.get(file)!
}
function loadBvh(file: string) {
  const res = new BVHLoader().parse(fs.readFileSync(file, 'utf8'))
  const root = new THREE.Group(); root.add(res.skeleton.bones[0])
  return { root, clip: res.clip }
}

interface Sampled { fps: number; frames: number; rot: Float32Array; hips: Float32Array; foot?: Float32Array; stride?: number }
const NB = HUMANOID_BONES.length

/** Ground speed (hip heights / s) implied by in-place locomotion: how fast the planted foot slides back. */
function strideSpeed(feet: { y: number; z: number }[][], fps: number) {
  const v: number[] = []
  for (const tr of feet) {
    const low = Math.min(...tr.map(p => p.y))
    for (let f = 1; f < tr.length; f++) if (tr[f].y < low + 0.08 && tr[f - 1].y < low + 0.08) v.push((tr[f - 1].z - tr[f].z) * fps)
  }
  v.sort((a, b) => a - b)
  return v.length ? Math.max(0, v[v.length >> 1]) : 0
}

async function sampleSource(r: ClipRecipe, s: SourceDef): Promise<Sampled> {
  const file = path.join(SRC, r.file ? path.join(path.dirname(s.file), r.file) : r.locomotion && s.rmFile ? s.rmFile : s.file)
  let root: THREE.Object3D, clip: THREE.AnimationClip
  if (file.endsWith('.glb')) {
    const g = await loadGlb(file)
    root = g.scene
    clip = g.animations.find(a => a.name === r.take)!
    if (!clip) throw new Error(`take ${r.take} not in ${s.file}`)
  } else {
    const b = loadBvh(path.join(SRC, path.dirname(s.file), r.take!))
    root = b.root; clip = b.clip
  }
  const map = detectBoneMap(root, s.boneMap)
  const miss = missingRequired(map)
  if (miss.length) throw new Error(`${r.id}: source missing bones ${miss.join(',')}`)
  // Reference pose for the T-pose derivation: the rest pose, or for BVH (whose zero pose is
  // not anatomical) the first frame of the same actor's neutral standing take.
  const mixer = new THREE.AnimationMixer(root)
  if (s.restFile) {
    // '@self': the take's own frame 0 is a T-pose (CMU conversions); actors differ in bone lengths per take.
    const ref = file.endsWith('.glb') ? null : loadBvh(s.restFile === '@self' ? path.join(SRC, path.dirname(s.file), r.take!) : path.join(SRC, s.restFile))
    if (ref) {
      const rm = new THREE.AnimationMixer(ref.root); rm.clipAction(ref.clip).play(); rm.setTime(0); ref.root.updateMatrixWorld(true)
      ref.root.traverse(o => { const t = root.getObjectByName(o.name); if (t && o !== ref.root) { t.quaternion.copy(o.quaternion); t.position.copy(o.position) } })
    }
  }
  const rig = buildHumanoidRig(root, map)
  const action = mixer.clipAction(clip); action.play()
  const fps = 30
  const [t0, t1] = r.window ?? [0, clip.duration]
  const frames = Math.max(1, Math.round((Math.min(t1, clip.duration) - t0) * fps) + 1)
  const rot = new Float32Array(frames * NB * 4), hips = new Float32Array(frames * 3), foot = new Float32Array(frames)
  const feet: { y: number; z: number }[][] = [[], []]
  const pose = new Map<HumanoidBone, THREE.Quaternion>(), hp = new THREE.Vector3(), fp = new THREE.Vector3()
  const rootInv = () => new THREE.Matrix4().copy(root.matrixWorld).invert()
  for (let f = 0; f < frames; f++) {
    mixer.setTime(Math.min(clip.duration, t0 + f / fps))
    pose.clear(); sampleCanonicalPose(root, rig, pose, hp)
    HUMANOID_BONES.forEach((b, i) => pose.get(b)!.toArray(rot, (f * NB + i) * 4))
    hp.toArray(hips, f * 3)
    const ri = rootInv()
    const fy = (n: THREE.Object3D) => fp.setFromMatrixPosition(new THREE.Matrix4().multiplyMatrices(ri, n.matrixWorld)).y
    ;[map.leftFoot!, map.rightFoot!].forEach((n, k) => { fp.setFromMatrixPosition(new THREE.Matrix4().multiplyMatrices(ri, n.matrixWorld)); feet[k].push({ y: fp.y / rig.hipHeight, z: fp.z / rig.hipHeight }) })
    foot[f] = (Math.min(fy(map.leftFoot!), fy(map.rightFoot!)) - rig.ankleY) / rig.hipHeight
  }
  return { fps, frames, rot, hips, foot, stride: strideSpeed(feet, fps) }
}

// ---------- original gesture overlays ----------
// Gestures keyed for this project where the free capture sets have no clean take (one-hand greeting,
// clapping, gendered cheers). The captured body motion (legs, hips, spine, head) is kept; only the arms
// listed by the overlay are replaced, blended in/out. Canonical frame: Y up, +Z forward, character left
// +X, so the right arm's T-pose direction is -X, the left arm's +X, and an arm's bone axis is X.
const deg = THREE.MathUtils.degToRad
/** Rz·Ry·Rx (Rx = twist about the arm's own axis first). */
const qe = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(deg(x), deg(y), deg(z), 'ZYX'))
type OverlayKind = 'wave-right' | 'wave-cute' | 'clap' | 'cheer-fist' | 'cheer-arms-up'
type Pose = [HumanoidBone, THREE.Quaternion][]
const PALM = -90 // twist that turns the palm forward (right arm) / inward-forward (left arm)
const OVERLAYS: Record<OverlayKind, { raise: number; lower: number; pose: (t: number, sw: number) => Pose; extra?: (t: number) => Pose }> = {
  // right hand beside the head, palm forward, forearm swinging from the elbow
  'wave-right': {
    raise: 0.38, lower: 0.42,
    pose: (_t, sw) => [
      ['rightShoulder', qe(0, 6, -14)],
      ['rightUpperArm', qe(PALM, 16, -52)],
      ['rightLowerArm', qe(PALM, 10, -100 + 24 * sw)],
      ['rightHand', qe(PALM, 10, -100 + 32 * sw)],
    ],
    extra: () => [['head', qe(0, -6, -7)], ['upperChest', qe(0, -3, -3)]],
  },
  // feminine greeting: hand beside the face at cheek height, small quick waves, other hand at the chest, head tilted
  'wave-cute': {
    raise: 0.3, lower: 0.35,
    pose: (_t, sw) => [
      ['rightShoulder', qe(0, 4, -6)],
      ['rightUpperArm', qe(PALM, 30, 38)],
      ['rightLowerArm', qe(PALM, 18, -96 + 16 * sw)],
      ['rightHand', qe(PALM, 18, -96 + 30 * sw)],
      ['leftUpperArm', qe(PALM, -40, -55)], ['leftLowerArm', qe(PALM, -125, 25)], ['leftHand', qe(PALM, -125, 25)],
    ],
    extra: () => [['head', qe(0, -8, -12)], ['upperChest', qe(0, -2, -3)]],
  },
  // both hands meet in front of the chest and open again (~2.4 claps per second)
  clap: {
    raise: 0.3, lower: 0.35,
    pose: (_t, sw) => {
      const open = (1 + sw) / 2 // 0 = hands together, 1 = apart
      return [
        ['rightUpperArm', qe(PALM, 58 - 8 * open, 58)], ['leftUpperArm', qe(PALM, -58 + 8 * open, -58)],
        ['rightLowerArm', qe(PALM, 128 - 30 * open, 28)], ['leftLowerArm', qe(PALM, -128 + 30 * open, -28)],
        ['rightHand', qe(PALM, 128 - 30 * open, 28)], ['leftHand', qe(PALM, -128 + 30 * open, -28)],
      ]
    },
  },
  // masculine cheer: right fist punched up above the head, pumping
  'cheer-fist': {
    raise: 0.25, lower: 0.4,
    pose: (_t, sw) => {
      const pump = (1 + sw) / 2
      return [
        ['rightShoulder', qe(0, 4, -18)],
        ['rightUpperArm', qe(PALM, 8, -58 - 22 * pump)],
        ['rightLowerArm', qe(PALM, 6, -92 - 6 * pump)],
        ['rightHand', qe(PALM, 6, -92 - 6 * pump)],
        ['leftUpperArm', qe(PALM, -20, 62)], ['leftLowerArm', qe(PALM, -95, 30)], ['leftHand', qe(PALM, -95, 30)],
      ]
    },
    extra: () => [['head', qe(-8, 0, 0)], ['upperChest', qe(-4, 0, 0)]],
  },
  // feminine cheer: both arms up in a V, hands waving, over a two-foot jumping body
  'cheer-arms-up': {
    raise: 0.25, lower: 0.35,
    pose: (_t, sw) => [
      ['rightShoulder', qe(0, 4, -16)], ['leftShoulder', qe(0, -4, 16)],
      ['rightUpperArm', qe(PALM, 12, -62)], ['leftUpperArm', qe(PALM, -12, 62)],
      ['rightLowerArm', qe(PALM, 10, -78 + 16 * sw)], ['leftLowerArm', qe(PALM, -10, 78 + 16 * sw)],
      ['rightHand', qe(PALM, 10, -78 + 26 * sw)], ['leftHand', qe(PALM, -10, 78 + 26 * sw)],
    ],
    extra: () => [['head', qe(-10, 0, 0)]],
  },
}
const OVERLAY_HZ: Record<OverlayKind, number> = { 'wave-right': 2.1, 'wave-cute': 3.2, clap: 2.4, 'cheer-fist': 1.8, 'cheer-arms-up': 2.2 }
function applyOverlay(c: Sampled, kind: OverlayKind, loop: boolean) {
  const o = OVERLAYS[kind]; if (!o) throw new Error(`unknown overlay ${kind}`)
  const ix = (b: HumanoidBone) => HUMANOID_BONES.indexOf(b)
  const dur = (c.frames - 1) / c.fps
  const hz = loop ? Math.max(1, Math.round(OVERLAY_HZ[kind] * dur)) / dur : OVERLAY_HZ[kind] // whole cycles per loop
  const cur = new THREE.Quaternion(), tgt = new THREE.Quaternion(), tmp = new THREE.Quaternion()
  for (let f = 0; f < c.frames; f++) {
    const t = f / c.fps
    const w = loop ? 1 : THREE.MathUtils.smootherstep(t, 0, o.raise) * (1 - THREE.MathUtils.smootherstep(t, dur - o.lower, dur))
    const env = loop ? 1 : THREE.MathUtils.smoothstep(t, o.raise * 0.6, o.raise + 0.25) * (1 - THREE.MathUtils.smoothstep(t, dur - o.lower - 0.25, dur - o.lower * 0.5))
    const sw = Math.sin((t - (loop ? 0 : o.raise * 0.6)) * hz * Math.PI * 2) * env
    for (const [b, q] of o.pose(t, sw)) {
      const k = (f * NB + ix(b)) * 4
      cur.fromArray(c.rot, k); tgt.copy(q)
      if (cur.dot(tgt) < 0) tgt.set(-tgt.x, -tgt.y, -tgt.z, -tgt.w)
      tmp.copy(cur).slerp(tgt, w).toArray(c.rot, k)
    }
    for (const [b, q] of o.extra?.(t) ?? []) { // relative tweak on top of the captured pose
      const k = (f * NB + ix(b)) * 4
      cur.fromArray(c.rot, k); tmp.copy(q).multiply(cur); cur.slerp(tmp, w).toArray(c.rot, k)
    }
  }
}

// ---------- post processing ----------
function poseDist(c: Sampled, a: number, b: number) {
  let d = 0
  for (let i = 0; i < NB; i++) { const oa = (a * NB + i) * 4, ob = (b * NB + i) * 4; let dot = 0; for (let k = 0; k < 4; k++) dot += c.rot[oa + k] * c.rot[ob + k]; d += 1 - Math.abs(dot) }
  d += Math.abs(c.hips[a * 3 + 1] - c.hips[b * 3 + 1]) * 2
  return d
}
function slice(c: Sampled, a: number, b: number): Sampled {
  return { fps: c.fps, frames: b - a + 1, rot: c.rot.slice(a * NB * 4, (b + 1) * NB * 4), hips: c.hips.slice(a * 3, (b + 1) * 3), foot: c.foot?.slice(a, b + 1) }
}
/** Repairs single/double-frame capture glitches (pose jumps far above the take's median). */
function despike(c: Sampled) {
  const d = new Float32Array(c.frames)
  for (let f = 1; f < c.frames; f++) d[f] = poseDist(c, f - 1, f)
  const med = [...d].sort((a, b) => a - b)[Math.floor(c.frames / 2)] || 1e-4
  let fixed = 0
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion()
  for (let f = 1; f < c.frames - 2; f++) {
    for (const span of [1, 2]) {
      const g = f + span; if (g >= c.frames) continue
      if (d[f] > med * 8 && d[g] > med * 8 && poseDist(c, f - 1, g) < med * 4 * span) {
        for (let k = f; k < g; k++) {
          const w = (k - f + 1) / (span + 1)
          for (let i = 0; i < NB; i++) { const o = (k * NB + i) * 4; qa.fromArray(c.rot, ((f - 1) * NB + i) * 4); qb.fromArray(c.rot, (g * NB + i) * 4); qa.slerp(qb, w).toArray(c.rot, o) }
          for (let j = 0; j < 3; j++) c.hips[k * 3 + j] = c.hips[(f - 1) * 3 + j] * (1 - w) + c.hips[g * 3 + j] * w
        }
        fixed++; break
      }
    }
  }
  return fixed
}
/** Keeps the active part of a take (pose speed above 12% of its peak), padded by 0.35 s. */
function autoTrim(c: Sampled) {
  const e = new Float32Array(c.frames)
  for (let f = 1; f < c.frames; f++) e[f] = poseDist(c, f - 1, f)
  const sm = e.map((_, f) => { let a = 0, m = 0; for (let j = Math.max(1, f - 3); j <= Math.min(c.frames - 1, f + 3); j++) { a += e[j]; m++ } return a / Math.max(1, m) })
  const sorted = [...sm].sort((x, y) => x - y), peak = sorted[Math.floor(sorted.length * 0.95)], th = peak * 0.12
  let a = sm.findIndex(x => x > th), b = c.frames - 1 - [...sm].reverse().findIndex(x => x > th)
  if (a < 0) return c
  const pad = Math.round(0.35 * c.fps)
  a = Math.max(0, a - pad); b = Math.min(c.frames - 1, b + pad)
  return slice(c, a, b)
}
/** Finds the most similar pair of frames one gait cycle apart, inside the middle of the take. */
function extractCycle(c: Sampled, [pmin, pmax]: [number, number]) {
  const lo = Math.floor(c.frames * 0.15), hi = Math.floor(c.frames * 0.85)
  let best = { d: Infinity, a: 0, b: c.frames - 1 }
  for (let a = lo; a < hi; a++) for (let p = Math.round(pmin * c.fps); p <= Math.round(pmax * c.fps); p++) {
    const b = a + p; if (b >= hi) break
    const d = poseDist(c, a, b) / p ** 0.15   // mild preference for longer (multi-step) cycles
    if (d < best.d) best = { d, a, b }
  }
  return { cut: slice(c, best.a, best.b), err: poseDist(c, best.a, best.b) }
}
function fixHemisphere(c: Sampled) {
  for (let i = 0; i < NB; i++) for (let f = 1; f < c.frames; f++) {
    const o = (f * NB + i) * 4, p = ((f - 1) * NB + i) * 4
    let dot = 0; for (let k = 0; k < 4; k++) dot += c.rot[o + k] * c.rot[p + k]
    if (dot < 0) for (let k = 0; k < 4; k++) c.rot[o + k] *= -1
  }
}
/** Blends the tail of a loop into its head so the wrap is seamless. */
function closeLoop(c: Sampled, blendSec = 0.2) {
  const k = Math.min(Math.floor(c.frames / 3), Math.round(blendSec * c.fps))
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion()
  for (let j = 0; j < k; j++) {
    const f = c.frames - k + j, w = (j + 1) / k
    for (let i = 0; i < NB; i++) {
      const o = (f * NB + i) * 4, o0 = (0 * NB + i) * 4
      qa.fromArray(c.rot, o); qb.fromArray(c.rot, o0); qa.slerp(qb, w * w * (3 - 2 * w)).toArray(c.rot, o)
    }
    c.hips[f * 3 + 1] += (c.hips[1] - c.hips[f * 3 + 1]) * w
  }
}
/** Removes travel. Returns average horizontal speed in hip heights per second. */
function makeInPlace(c: Sampled, loop: boolean) {
  const n = c.frames
  const dx = c.hips[(n - 1) * 3] - c.hips[0], dz = c.hips[(n - 1) * 3 + 2] - c.hips[2]
  const dur = Math.max(1e-3, (n - 1) / c.fps)
  const speed = Math.hypot(dx, dz) / dur
  if (loop) {
    const x0 = c.hips[0], z0 = c.hips[2]
    for (let f = 0; f < n; f++) { const t = f / (n - 1); c.hips[f * 3] -= x0 + dx * t; c.hips[f * 3 + 2] -= z0 + dz * t }
  } else {
    // subtract a ~0.8 s moving average: keeps weight shifts, removes travel
    const w = Math.round(0.4 * c.fps), sx = new Float32Array(n), sz = new Float32Array(n)
    for (let f = 0; f < n; f++) { let ax = 0, az = 0, m = 0; for (let j = Math.max(0, f - w); j <= Math.min(n - 1, f + w); j++) { ax += c.hips[j * 3]; az += c.hips[j * 3 + 2]; m++ } sx[f] = ax / m; sz[f] = az / m }
    for (let f = 0; f < n; f++) { c.hips[f * 3] -= sx[f]; c.hips[f * 3 + 2] -= sz[f] }
  }
  return speed
}
/** Rotates the whole clip around Y so the overall travel / starting heading faces +Z. */
function faceForward(c: Sampled, locomotion: boolean, facing?: 'median') {
  let yaw: number
  if (facing === 'median') {
    // The performer turns away soon after the start (e.g. a dance done side-on): face the heading held most of the clip.
    const ys: number[] = [], qh = new THREE.Quaternion(), f = new THREE.Vector3()
    for (let i = 0; i < c.frames; i++) { qh.fromArray(c.rot, i * NB * 4); f.set(0, 0, 1).applyQuaternion(qh); ys.push(Math.atan2(f.x, f.z)) }
    ys.sort((a, b) => a - b); yaw = ys[ys.length >> 1]
  } else if (locomotion) {
    const n = c.frames
    const dx = c.hips[(n - 1) * 3] - c.hips[0], dz = c.hips[(n - 1) * 3 + 2] - c.hips[2]
    if (Math.hypot(dx, dz) < 0.05) return
    yaw = Math.atan2(dx, dz)
  } else {
    // heading of the hips' forward axis in the first frame
    const qh = new THREE.Quaternion().fromArray(c.rot, 0)
    const f = new THREE.Vector3(0, 0, 1).applyQuaternion(qh); yaw = Math.atan2(f.x, f.z)
  }
  const R = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -yaw), q = new THREE.Quaternion(), p = new THREE.Vector3()
  for (let f = 0; f < c.frames; f++) {
    for (let i = 0; i < NB; i++) { const o = (f * NB + i) * 4; q.fromArray(c.rot, o).premultiply(R).toArray(c.rot, o) }
    p.fromArray(c.hips, f * 3).applyQuaternion(R).toArray(c.hips, f * 3)
  }
}

/** Resamples a looping clip to `frames` and blends its spine and head toward the clip supplying the legs. */
function fitUpper(c: Sampled, frames: number, lower: Int16Array, mix: number): Sampled {
  const rot = new Float32Array(frames * NB * 4), hips = new Float32Array(frames * 3), a = new THREE.Quaternion(), b = new THREE.Quaternion()
  const TRUNK: HumanoidBone[] = ['spine', 'chest', 'upperChest', 'neck', 'head']
  for (let f = 0; f < frames; f++) {
    const t = (f / (frames - 1)) * (c.frames - 1), f0 = Math.floor(t), f1 = Math.min(c.frames - 1, f0 + 1)
    HUMANOID_BONES.forEach((bone, i) => {
      a.fromArray(c.rot, (f0 * NB + i) * 4).slerp(b.fromArray(c.rot, (f1 * NB + i) * 4), t - f0)
      if (TRUNK.includes(bone)) { const o = (f * NB + i) * 4; a.slerp(b.set(lower[o] / 32767, lower[o + 1] / 32767, lower[o + 2] / 32767, lower[o + 3] / 32767).normalize(), bone === 'head' || bone === 'neck' ? Math.min(1, mix * 2) : mix) }
      a.toArray(rot, (f * NB + i) * 4)
    })
  }
  return { fps: c.fps, frames, rot, hips }
}

function encode(c: Sampled) {
  const r = new Int16Array(c.rot.length); for (let i = 0; i < r.length; i++) r[i] = Math.round(Math.max(-1, Math.min(1, c.rot[i])) * 32767)
  const h = new Int16Array(c.hips.length); for (let i = 0; i < h.length; i++) h[i] = Math.round(Math.max(-7.9, Math.min(7.9, c.hips[i])) * 4096)
  return { rot: Buffer.from(r.buffer).toString('base64'), hips: Buffer.from(h.buffer).toString('base64') }
}

// ---------- main ----------
const packs = new Map<string, Record<string, unknown>>()
const catalog: Record<string, unknown>[] = []
const failures: string[] = []
const srcSha = new Map<string, string>()
const fileSha = (f: string) => { if (!srcSha.has(f)) srcSha.set(f, sha(fs.readFileSync(f))); return srcSha.get(f)! }
for (const r of recipes.clips) {
  const s = recipes.sources[r.source]
  if (!s) { failures.push(`${r.id}: unknown source ${r.source}`); continue }
  const srcFile = r.file ? path.join(SRC, path.dirname(s.file), r.file) : s.file.endsWith('.glb') ? path.join(SRC, s.file) : path.join(SRC, path.dirname(s.file), r.take!)
  if (!fs.existsSync(srcFile)) { failures.push(`${r.id}: missing ${srcFile}`); continue }
  const recipeHash = sha(JSON.stringify(r) + fileSha(srcFile) + fs.readFileSync(path.join(FRONT, 'src/animations/core/humanoid.ts'), 'utf8') + fs.readFileSync(new URL(import.meta.url).pathname, 'utf8'))
  const cacheFile = path.join(CACHE, `${r.id}.json`)
  let entry: any = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, 'utf8')) : null
  if (!entry || entry.recipeHash !== recipeHash || (ONLY.size && ONLY.has(r.id))) {
    if (ONLY.size && !ONLY.has(r.id) && entry) { /* keep cached */ } else {
      try {
        let c = await sampleSource(r, s)
        const stride = c.stride ?? 0
        fixHemisphere(c)
        const spikes = despike(c)
        if (spikes) console.log(`  ${r.id}: repaired ${spikes} glitch frame(s)`)
        if (r.trim === 'auto') c = autoTrim(c)
        else if (r.trim) c = slice(c, Math.round(r.trim[0] * c.fps), Math.min(c.frames - 1, Math.round(r.trim[1] * c.fps)))
        fixHemisphere(c)
        // Ground contact: the lowest ankle over the clip rests at the rest ankle height.
        let groundShift = 0
        if (!r.airborne && c.foot) {
          groundShift = Math.min(...c.foot)
          if (Math.abs(groundShift) > 0.04) for (let f = 0; f < c.frames; f++) c.hips[f * 3 + 1] -= groundShift
          else groundShift = 0
        }
        let loopErr = 0
        if (r.loop && r.cycle) { const e = extractCycle(c, r.cycle); c = e.cut; loopErr = e.err }
        faceForward(c, !!r.locomotion, r.facing)
        if (r.overlay) applyOverlay(c, r.overlay, !!r.loop)
        if (r.lowerFrom) {
          const src = JSON.parse(fs.readFileSync(path.join(CACHE, `${r.lowerFrom}.json`), 'utf8'))
          const bRot = Buffer.from(src.rot, 'base64'), bHip = Buffer.from(src.hips, 'base64')
          const sr = new Int16Array(bRot.buffer, bRot.byteOffset, bRot.length / 2), sh = new Int16Array(bHip.buffer, bHip.byteOffset, bHip.length / 2)
          if (r.lowerFit !== undefined) c = fitUpper(c, src.frames, sr, r.lowerFit)
          const LOWER: HumanoidBone[] = ['hips', 'leftUpperLeg', 'leftLowerLeg', 'leftFoot', 'leftToes', 'rightUpperLeg', 'rightLowerLeg', 'rightFoot', 'rightToes']
          for (let f = 0; f < c.frames; f++) {
            const g = f % src.frames
            for (const b of LOWER) { const i = HUMANOID_BONES.indexOf(b); for (let k = 0; k < 4; k++) c.rot[(f * NB + i) * 4 + k] = sr[(g * NB + i) * 4 + k] / 32767 }
            for (let k = 0; k < 3; k++) c.hips[f * 3 + k] = sh[g * 3 + k] / 4096
          }
        }
        let speed = (r.rootMotion ?? 'inplace') === 'inplace' ? makeInPlace(c, !!r.loop) * (r.speedScale ?? 1) : 0
        if (r.locomotion && r.file && speed < 0.2) speed = stride // authored in place: no travel to measure
        if (r.lowerFit !== undefined) speed = JSON.parse(fs.readFileSync(path.join(CACHE, `${r.lowerFrom}.json`), 'utf8')).speed
        if (r.loop) closeLoop(c)
        fixHemisphere(c)
        const enc = encode(c)
        entry = { recipeHash, spikes, groundShift: +groundShift.toFixed(3), fps: c.fps, frames: c.frames, duration: +((c.frames - 1) / c.fps).toFixed(3), speed: +speed.toFixed(4), loopErr: +loopErr.toFixed(4), sourceFile: path.relative(SRC, srcFile), sourceSha256: fileSha(srcFile), ...enc }
        entry.convertedSha256 = sha(enc.rot + enc.hips)
        fs.writeFileSync(cacheFile, JSON.stringify(entry))
        console.log(`built ${r.id.padEnd(28)} ${entry.duration}s ${c.frames}f speed=${entry.speed} loopErr=${entry.loopErr}`)
      } catch (e) { failures.push(`${r.id}: ${(e as Error).message}`); continue }
    }
  }
  if (!entry) continue
  const pack = packs.get(r.pack) ?? {}; packs.set(r.pack, pack)
  pack[r.id] = { fps: entry.fps, frames: entry.frames, loop: !!r.loop, speed: entry.speed, rot: entry.rot, hips: entry.hips }
  catalog.push({
    id: r.id, name: r.name, category: r.category, pack: r.pack, loop: !!r.loop, duration: entry.duration, fps: entry.fps, frames: entry.frames,
    speed: entry.speed, locomotion: !!r.locomotion, events: r.events ?? {},
    source: { id: r.source, file: entry.sourceFile, take: r.take ?? null, url: s.url, author: s.author, license: s.license, licenseUrl: s.licenseUrl, mocap: s.mocap, sha256: entry.sourceSha256 },
    convertedSha256: entry.convertedSha256,
    modifications: ['retargeted to canonical humanoid', 'resampled 30 fps', (r.rootMotion ?? 'inplace') === 'inplace' ? 'root motion removed (in-place)' : 'root motion kept', ...(r.loop && r.cycle ? ['gait cycle extracted and loop-blended'] : r.loop ? ['loop seam blended'] : []), ...(entry?.spikes ? [`${entry.spikes} capture glitch frame(s) repaired`] : []), ...(entry?.groundShift ? [`grounded (hips shifted ${entry.groundShift} hip heights)`] : []), ...(r.overlay ? [`original ${r.overlay} gesture keyed for this project over the captured body motion`] : []), ...(r.trim === 'auto' ? ['idle lead-in/out trimmed'] : r.trim ? [`trimmed ${r.trim[0]}–${r.trim[1]} s`] : [])],
    notes: r.notes ?? '',
  })
}
for (const [name, pack] of packs) fs.writeFileSync(path.join(OUT_PACKS, `${name}.json`), JSON.stringify({ version: 1, bones: HUMANOID_BONES, clips: pack }))
fs.writeFileSync(OUT_CATALOG, JSON.stringify({ version: 1, bones: HUMANOID_BONES, parents: HUMANOID_PARENT, clips: catalog }, null, 1))
console.log(`\n${catalog.length} clips in ${packs.size} packs`)
if (failures.length) { console.log('FAILED:\n  ' + failures.join('\n  ')); process.exitCode = 1 }
