/**
 * Canonical humanoid rig shared by the offline converter (scripts/animations) and the
 * browser runtime. A canonical clip stores, per humanoid bone and frame, the WORLD-space
 * rotation delta Q relative to that bone's T-pose orientation, expressed in a canonical
 * frame (Y up, character faces +Z, character's left = +X), plus the hips position in
 * hip-height units. Any skeleton whose T-pose we can derive can then be driven:
 *   world_i(t) = Q_i(t) · W_i^T          (W^T = bone world rotation in T-pose)
 *   local_i(t) = (W_p^T)^-1 · Q_h(t)^-1 · Q_i(t) · W_i^T
 * where p is the bone's real parent and h the nearest humanoid ancestor (bones between
 * h and i keep their rest pose). This is the VRM "normalized humanoid" idea, generalised
 * so A-pose rigs, extra twist bones and missing optional bones all work.
 *
 * Only depends on three, so Node (type stripping) can import it directly.
 */
import * as THREE from 'three'

export const HUMANOID_BONES = [
  'hips', 'spine', 'chest', 'upperChest', 'neck', 'head',
  'leftShoulder', 'leftUpperArm', 'leftLowerArm', 'leftHand',
  'rightShoulder', 'rightUpperArm', 'rightLowerArm', 'rightHand',
  'leftUpperLeg', 'leftLowerLeg', 'leftFoot', 'leftToes',
  'rightUpperLeg', 'rightLowerLeg', 'rightFoot', 'rightToes',
] as const
export type HumanoidBone = typeof HUMANOID_BONES[number]

export const HUMANOID_PARENT: Record<HumanoidBone, HumanoidBone | null> = {
  hips: null, spine: 'hips', chest: 'spine', upperChest: 'chest', neck: 'upperChest', head: 'neck',
  leftShoulder: 'upperChest', leftUpperArm: 'leftShoulder', leftLowerArm: 'leftUpperArm', leftHand: 'leftLowerArm',
  rightShoulder: 'upperChest', rightUpperArm: 'rightShoulder', rightLowerArm: 'rightUpperArm', rightHand: 'rightLowerArm',
  leftUpperLeg: 'hips', leftLowerLeg: 'leftUpperLeg', leftFoot: 'leftLowerLeg', leftToes: 'leftFoot',
  rightUpperLeg: 'hips', rightLowerLeg: 'rightUpperLeg', rightFoot: 'rightLowerLeg', rightToes: 'rightFoot',
}
export const REQUIRED_BONES: readonly HumanoidBone[] = [
  'hips', 'spine', 'head', 'leftUpperArm', 'leftLowerArm', 'rightUpperArm', 'rightLowerArm',
  'leftUpperLeg', 'leftLowerLeg', 'leftFoot', 'rightUpperLeg', 'rightLowerLeg', 'rightFoot',
]

/** Clips and grips find bones by name, so a mesh sharing its bone's name (Seed-san's "head_1") would be animated instead. */
export function giveBonesTheirNames(root: THREE.Object3D) {
  const bones = new Set<string>()
  root.traverse(o => { if ((o as THREE.Bone).isBone) bones.add(o.name) })
  root.traverse(o => { if (!(o as THREE.Bone).isBone && (o as THREE.Mesh).isMesh && bones.has(o.name)) o.name += '_mesh' })
}

/** Name patterns per humanoid bone. Matched against lower-cased names with separators removed. */
const PATTERNS: Record<HumanoidBone, RegExp[]> = {
  hips: [/^(jbipc)?hips?$/, /^pelvis$/, /^(mixamorig)?hips$/, /^jointhipmaster$/, /^gpelvis$/, /^hip$/],
  spine: [/^(jbipc)?spine$/, /^spine0?1$/, /^tospine$/, /^gspine1?$/, /^jointtorso$/, /^lowerbody$/],
  chest: [/^(jbipc)?chest$/, /^spine0?2$/, /^spine1$/, /^gspine2$/, /^jointtorso2$/, /^upperbody$/],
  upperChest: [/^(jbipc)?upperchest$/, /^spine0?3$/, /^spine2$/, /^upperbodyb$/, /^upperbody2$/],
  neck: [/^(jbipc)?neck(01)?$/, /^gneck$/, /^jointneck$/],
  head: [/^(jbipc)?head$/, /^ghead$/, /^jointhead$/],
  leftShoulder: [/^(jbipl)?shoulderl$/, /^leftshoulder$/, /^claviclel$/, /^lshoulder$/, /^jointleftshoulder$/, /^gclavicleL$/i],
  leftUpperArm: [/^(jbipl)?upperarml$/, /^leftarm$/, /^upperarml$/, /^larm$/, /^jointleftarm$/, /^gupperarml$/],
  leftLowerArm: [/^(jbipl)?lowerarml$/, /^leftforearm$/, /^forearml$/, /^lowerarml$/, /^lelbow$/, /^leftelbow$/, /^jointleftelbow$/, /^gforearml$/],
  leftHand: [/^(jbipl)?handl$/, /^lefthand$/, /^lwrist$/, /^leftwrist$/, /^jointlefthand$/, /^jointleftwrist$/, /^ghandl$/],
  rightShoulder: [/^(jbipr)?shoulderr$/, /^rightshoulder$/, /^clavicler$/, /^rshoulder$/, /^jointrightshoulder$/, /^gclavicler$/],
  rightUpperArm: [/^(jbipr)?upperarmr$/, /^rightarm$/, /^upperarmr$/, /^rarm$/, /^jointrightarm$/, /^gupperarmr$/],
  rightLowerArm: [/^(jbipr)?lowerarmr$/, /^rightforearm$/, /^forearmr$/, /^lowerarmr$/, /^relbow$/, /^rightelbow$/, /^jointrightelbow$/, /^gforearmr$/],
  rightHand: [/^(jbipr)?handr$/, /^righthand$/, /^rwrist$/, /^rightwrist$/, /^jointrighthand$/, /^jointrightwrist$/, /^ghandr$/],
  leftUpperLeg: [/^(jbipl)?upperlegl$/, /^leftupleg$/, /^thighl$/, /^leftleg$/, /^lleg$/, /^jointlefthip$/, /^gthighl$/],
  leftLowerLeg: [/^(jbipl)?lowerlegl$/, /^leftleg$/, /^calfl$/, /^shinl$/, /^leftknee$/, /^lknee$/, /^jointleftknee$/, /^gcalfl$/],
  leftFoot: [/^(jbipl)?footl$/, /^leftfoot$/, /^leftankle$/, /^lankle$/, /^lfoot$/, /^jointleftfoot$/, /^gfootl$/],
  leftToes: [/^(jbipl)?toebasel$/, /^lefttoebase$/, /^balll$/, /^lefttoe$/, /^ltoe$/, /^jointlefttoe$/, /^gtoel$/, /^toesl$/],
  rightUpperLeg: [/^(jbipr)?upperlegr$/, /^rightupleg$/, /^thighr$/, /^rightleg$/, /^rleg$/, /^jointrighthip$/, /^gthighr$/],
  rightLowerLeg: [/^(jbipr)?lowerlegr$/, /^rightleg$/, /^calfr$/, /^shinr$/, /^rightknee$/, /^rknee$/, /^jointrightknee$/, /^gcalfr$/],
  rightFoot: [/^(jbipr)?footr$/, /^rightfoot$/, /^rightankle$/, /^rankle$/, /^rfoot$/, /^jointrightfoot$/, /^gfootr$/],
  rightToes: [/^(jbipr)?toebaser$/, /^righttoebase$/, /^ballr$/, /^righttoe$/, /^rtoe$/, /^jointrighttoe$/, /^gtoer$/, /^toesr$/],
}

export function normalizeBoneName(name: string) {
  return name.toLowerCase()
    .replace(/^mixamorig\d*[:_]?/, '')
    .replace(/^\d+\.?!?/, '')        // "24.joint_LeftHip" (MMD exports; three.js drops the dot → "24joint_LeftHip")
    .replace(/[\s_.:\-|]/g, '')
    .replace(/^jbipc/, '')
    .replace(/^jbip([lr])(.+)$/, '$2$1')   // VRoid J_Bip_L_UpperArm → upperarml
}

export type BoneMap = Partial<Record<HumanoidBone, THREE.Object3D>>

/**
 * Builds a humanoid map by name. Ambiguous names ("LeftLeg" is the thigh in CATS/MMD
 * exports but the shin in Mixamo) are resolved by hierarchy: a lowerLeg must descend
 * from the chosen upperLeg. Explicit maps (e.g. VRM humanoid metadata) win.
 */
export function detectBoneMap(root: THREE.Object3D, explicit?: Partial<Record<HumanoidBone, string>>): BoneMap {
  const nodes: THREE.Object3D[] = []
  root.traverse(o => { if ((o as THREE.Bone).isBone || o.type === 'Bone' || o.children.length) nodes.push(o) })
  const map: BoneMap = {}
  const used = new Set<THREE.Object3D>()
  const isDesc = (n: THREE.Object3D, anc?: THREE.Object3D) => { if (!anc) return true; for (let p = n.parent; p; p = p.parent) if (p === anc) return true; return false }
  if (explicit) for (const [bone, name] of Object.entries(explicit)) {
    const n = name ? root.getObjectByName(name) : undefined
    if (n) { map[bone as HumanoidBone] = n; used.add(n) }
  }
  for (const bone of HUMANOID_BONES) {
    if (map[bone]) continue
    const parentBone = HUMANOID_PARENT[bone]
    // Nearest mapped humanoid ancestor constrains the search.
    let anc: THREE.Object3D | undefined
    for (let pb = parentBone; pb && !anc; pb = HUMANOID_PARENT[pb]) anc = map[pb]
    for (const re of PATTERNS[bone]) {
      const hit = nodes.find(n => !used.has(n) && re.test(normalizeBoneName(n.name)) && isDesc(n, anc))
      if (hit) { map[bone] = hit; used.add(hit); break }
    }
  }
  // Mixamo "LeftLeg" can be grabbed as upperLeg when "LeftUpLeg" also exists; fix ordering.
  for (const side of ['left', 'right'] as const) {
    const up = map[`${side}UpperLeg`], low = map[`${side}LowerLeg`]
    if (up && low && isDesc(up, low)) { map[`${side}UpperLeg`] = low; map[`${side}LowerLeg`] = up }
  }
  // Spine chains shorter than ours: shift so chest exists when only spine+upperChest found.
  if (!map.chest && map.upperChest) { map.chest = map.upperChest; delete map.upperChest }
  return map
}

export function missingRequired(map: BoneMap) { return REQUIRED_BONES.filter(b => !map[b]) }

const v = () => new THREE.Vector3()
const q = () => new THREE.Quaternion()
const worldPos = (o: THREE.Object3D, rootInv: THREE.Matrix4) => v().setFromMatrixPosition(new THREE.Matrix4().multiplyMatrices(rootInv, o.matrixWorld))
const worldRot = (o: THREE.Object3D, rootInv: THREE.Matrix4) => { const m = new THREE.Matrix4().multiplyMatrices(rootInv, o.matrixWorld); const s = v(), p = v(), r = q(); m.decompose(p, r, s); return r }

/** Canonical T-pose direction from a bone to its humanoid child, if the bone is aligned. */
function tposeDirection(bone: HumanoidBone): THREE.Vector3 | null {
  if (bone === 'spine' || bone === 'chest' || bone === 'upperChest' || bone === 'neck') return new THREE.Vector3(0, 1, 0)
  if (bone === 'leftShoulder' || bone === 'leftUpperArm' || bone === 'leftLowerArm') return new THREE.Vector3(1, 0, 0)
  if (bone === 'rightShoulder' || bone === 'rightUpperArm' || bone === 'rightLowerArm') return new THREE.Vector3(-1, 0, 0)
  if (bone.endsWith('UpperLeg') || bone.endsWith('LowerLeg')) return new THREE.Vector3(0, -1, 0)
  return null
}
/** A back bent further than this at rest is the character's own posture, not a modelling accident: keep it. */
const HUNCH = 0.5
const FOOT_DIR = new THREE.Vector3(0, -0.55, 1).normalize()
function childOf(bone: HumanoidBone, map: BoneMap): THREE.Object3D | undefined {
  const order: Partial<Record<HumanoidBone, HumanoidBone[]>> = {
    spine: ['chest', 'upperChest', 'neck'], chest: ['upperChest', 'neck', 'head'], upperChest: ['neck', 'head'], neck: ['head'],
    leftShoulder: ['leftUpperArm'], leftUpperArm: ['leftLowerArm'], leftLowerArm: ['leftHand'],
    rightShoulder: ['rightUpperArm'], rightUpperArm: ['rightLowerArm'], rightLowerArm: ['rightHand'],
    leftUpperLeg: ['leftLowerLeg'], leftLowerLeg: ['leftFoot'], rightUpperLeg: ['rightLowerLeg'], rightLowerLeg: ['rightFoot'],
    leftFoot: ['leftToes'], rightFoot: ['rightToes'],
  }
  for (const c of order[bone] ?? []) if (map[c]) return map[c]
  return undefined
}

export interface RigBinding {
  bone: HumanoidBone
  node: THREE.Object3D
  /** Nearest mapped humanoid ancestor (whose Q drives this bone's parent frame). */
  driver: HumanoidBone | null
  /** (W_parent^T)^-1 in model space. */
  parentInv: THREE.Quaternion
  /** W_i^T in model space. */
  tpose: THREE.Quaternion
}
export interface HumanoidRig {
  map: BoneMap
  bindings: RigBinding[]
  /** Model-space rotation taking canonical frame (+Z forward) to the model's frame. */
  facing: THREE.Quaternion
  hipHeight: number
  ankleY: number
  hipsRestPos: THREE.Vector3
  hipsParentInv: THREE.Matrix4
  missing: HumanoidBone[]
}

/**
 * Derives the T-pose of an arbitrary humanoid skeleton from its current pose (normally
 * the bind/rest pose) and returns everything needed to drive it. Does not leave the
 * skeleton modified.
 */
export function buildHumanoidRig(root: THREE.Object3D, map: BoneMap, headLift = 0): HumanoidRig {
  const missing = missingRequired(map)
  root.updateMatrixWorld(true)
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert()
  const present = HUMANOID_BONES.filter(b => map[b])
  const saved = new Map<THREE.Object3D, THREE.Quaternion>()
  for (const b of present) saved.set(map[b]!, map[b]!.quaternion.clone())

  const hips = map.hips!
  // Facing from the hips' left vector (left upper leg minus right upper leg), Y up.
  const lp = worldPos(map.leftUpperLeg ?? map.leftUpperArm!, rootInv), rp = worldPos(map.rightUpperLeg ?? map.rightUpperArm!, rootInv)
  const left = lp.sub(rp).setY(0).normalize()
  const fwd = v().crossVectors(left, new THREE.Vector3(0, 1, 0)).normalize()
  const facing = q().setFromUnitVectors(new THREE.Vector3(0, 0, 1), fwd)
  const facingInv = facing.clone().invert()

  /** Rotate node in model space by delta (applied in world). */
  const rotateWorld = (node: THREE.Object3D, delta: THREE.Quaternion) => {
    const w = worldRot(node, rootInv)
    const pInv = node.parent ? worldRot(node.parent, rootInv).invert() : q()
    // new local = P^-1 · delta · W
    node.quaternion.copy(pInv.multiply(delta).multiply(w))
    node.updateMatrixWorld(true)
  }
  const toCanon = (d: THREE.Vector3) => d.applyQuaternion(facingInv)

  // Where the face points at rest. The neck gets straightened below; the head must not tip back with it.
  const headRest = map.head ? worldRot(map.head, rootInv) : q()
  // Hips: make up = hips→spine-ish and left = +X (in canonical frame).
  {
    const up = toCanon(worldPos(map.chest ?? map.spine!, rootInv).sub(worldPos(hips, rootInv)).normalize())
    const l = toCanon(left.clone())
    const m = new THREE.Matrix4().makeBasis(l, up, v().crossVectors(l, up).normalize())
    // orthonormalise: recompute up from fwd x left
    const f = v().crossVectors(l, up).normalize(); const u = v().crossVectors(f, l).normalize()
    m.makeBasis(l, u, f)
    const cur = q().setFromRotationMatrix(m)          // canonical frame of current hips
    rotateWorld(hips, fromCanonQ(cur.invert(), facing))
  }
  let hunched = false
  for (const bone of present) {
    if (bone === 'hips') continue
    const node = map[bone]!
    const dir = tposeDirection(bone)
    const child = childOf(bone, map)
    if (dir && child) {
      const cur = toCanon(worldPos(child, rootInv).sub(worldPos(node, rootInv)).normalize())
      if (bone === 'chest' && cur.angleTo(dir) > HUNCH) hunched = true
      if (hunched && (bone === 'chest' || bone === 'neck')) continue
      if (cur.lengthSq() > 1e-8) rotateWorld(node, fromCanonQ(q().setFromUnitVectors(cur, dir), facing))
    } else if ((bone === 'leftFoot' || bone === 'rightFoot') && child) {
      const cur = toCanon(worldPos(child, rootInv).sub(worldPos(node, rootInv)).normalize())
      if (cur.lengthSq() > 1e-8) rotateWorld(node, fromCanonQ(q().setFromUnitVectors(cur, FOOT_DIR), facing))
    }
    // head, hands, toes, feet without toes: keep their rest pose relative to the parent.
  }
  if (map.head) rotateWorld(map.head, headRest.multiply(worldRot(map.head, rootInv).invert()))
  if (map.head && headLift) rotateWorld(map.head, fromCanonQ(q().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -headLift), facing))
  // Upper chest also carries the shoulder line: square it so left shoulder→right is ±X.
  const shoulderBone = map.upperChest ?? map.chest
  if (shoulderBone && map.leftUpperArm && map.rightUpperArm) {
    // (Measured after arms were aligned; only yaw/roll around the spine axis is corrected.)
    const l = toCanon(worldPos(map.leftUpperArm, rootInv).sub(worldPos(map.rightUpperArm, rootInv)).setY(0))
    if (l.lengthSq() > 1e-8) {
      const yaw = q().setFromUnitVectors(l.normalize(), new THREE.Vector3(1, 0, 0))
      if (Math.abs(2 * Math.acos(Math.min(1, Math.abs(yaw.w)))) > 0.02) rotateWorld(shoulderBone, fromCanonQ(yaw, facing))
    }
  }

  const bindings: RigBinding[] = []
  for (const bone of present) {
    const node = map[bone]!
    let driver: HumanoidBone | null = null
    for (let p = HUMANOID_PARENT[bone]; p; p = HUMANOID_PARENT[p]) if (map[p]) { driver = p; break }
    bindings.push({ bone, node, driver, parentInv: node.parent ? worldRot(node.parent, rootInv).invert() : q(), tpose: worldRot(node, rootInv) })
  }
  const hipsPos = worldPos(hips, rootInv)
  const ankle = map.leftFoot && map.rightFoot ? (worldPos(map.leftFoot, rootInv).y + worldPos(map.rightFoot, rootInv).y) / 2 : hipsPos.y * 0.08
  const hipsParentInv = hips.parent ? new THREE.Matrix4().multiplyMatrices(rootInv, hips.parent.matrixWorld).invert() : new THREE.Matrix4()
  // restore
  for (const [n, r] of saved) n.quaternion.copy(r)
  root.updateMatrixWorld(true)
  return { map, bindings, facing, hipHeight: Math.max(1e-4, hipsPos.y - ankle), ankleY: ankle, hipsRestPos: hipsPos, hipsParentInv, missing }
}
/** Converts a canonical-frame rotation into the model frame: F·R·F^-1. */
function fromCanonQ(r: THREE.Quaternion, facing: THREE.Quaternion) { return facing.clone().multiply(r).multiply(facing.clone().invert()) }

/** Reads the canonical Q for every humanoid bone of a source rig in its current pose. */
export function sampleCanonicalPose(root: THREE.Object3D, rig: HumanoidRig, out: Map<HumanoidBone, THREE.Quaternion>, hipsOut: THREE.Vector3) {
  root.updateMatrixWorld(true)
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert()
  const fInv = rig.facing.clone().invert()
  for (const b of rig.bindings) {
    const w = worldRot(b.node, rootInv)
    const Q = w.multiply(b.tpose.clone().invert())          // model-frame delta
    out.set(b.bone, fInv.clone().multiply(Q).multiply(rig.facing)) // → canonical
  }
  // Fill canonical bones the source lacks with their parent's Q (rigid).
  for (const bone of HUMANOID_BONES) if (!out.has(bone)) { const p = HUMANOID_PARENT[bone]; out.set(bone, p ? out.get(p)!.clone() : q()) }
  const p = worldPos(rig.map.hips!, rootInv)
  p.x -= rig.hipsRestPos.x; p.z -= rig.hipsRestPos.z; p.y -= rig.ankleY
  hipsOut.copy(p.applyQuaternion(fInv).divideScalar(rig.hipHeight))
}

export interface CanonicalClip {
  id: string
  fps: number
  frames: number
  /** frames × HUMANOID_BONES.length × 4 */
  rot: Float32Array
  /** frames × 3, hips position in hip heights (x,z in-place offsets, y height above ankle) */
  hips: Float32Array
}

/** Bakes a canonical clip into a THREE.AnimationClip that drives the given rig. */
export function bakeClip(clip: CanonicalClip, rig: HumanoidRig, name = clip.id, opts: { hipsHeightOnly?: boolean } = {}): THREE.AnimationClip {
  const n = clip.frames, nb = HUMANOID_BONES.length
  const times = new Float32Array(n)
  for (let f = 0; f < n; f++) times[f] = f / clip.fps
  const idx = new Map(HUMANOID_BONES.map((b, i) => [b, i]))
  const F = rig.facing, Finv = F.clone().invert()
  const Qmodel = (f: number, b: HumanoidBone, out: THREE.Quaternion) => {
    const o = (f * nb + idx.get(b)!) * 4
    out.set(clip.rot[o], clip.rot[o + 1], clip.rot[o + 2], clip.rot[o + 3])
    return out.premultiply(F).multiply(Finv)
  }
  const tracks: THREE.KeyframeTrack[] = []
  const qi = q(), qh = q(), tmp = q()
  for (const bind of rig.bindings) {
    const values = new Float32Array(n * 4)
    let prev: THREE.Quaternion | null = null
    for (let f = 0; f < n; f++) {
      Qmodel(f, bind.bone, qi)
      if (bind.driver) Qmodel(f, bind.driver, qh).invert(); else qh.identity()
      tmp.copy(bind.parentInv).multiply(qh).multiply(qi).multiply(bind.tpose)
      if (prev && prev.dot(tmp) < 0) tmp.set(-tmp.x, -tmp.y, -tmp.z, -tmp.w)
      tmp.toArray(values, f * 4)
      prev = prev ?? q(); prev.copy(tmp)
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(`${bind.node.name}.quaternion`, times, values))
  }
  const hips = rig.map.hips!
  const pv = new Float32Array(n * 3), p = v()
  for (let f = 0; f < n; f++) {
    p.set(opts.hipsHeightOnly ? 0 : clip.hips[f * 3], clip.hips[f * 3 + 1], opts.hipsHeightOnly ? 0 : clip.hips[f * 3 + 2]).multiplyScalar(rig.hipHeight).applyQuaternion(F)
    p.x += rig.hipsRestPos.x; p.z += rig.hipsRestPos.z; p.y += rig.ankleY
    p.applyMatrix4(rig.hipsParentInv).toArray(pv, f * 3)
  }
  tracks.push(new THREE.VectorKeyframeTrack(`${hips.name}.position`, times, pv))
  return new THREE.AnimationClip(name, n > 1 ? (n - 1) / clip.fps : 0, tracks)
}
