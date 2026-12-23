import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import fs from 'node:fs'
import path from 'node:path'
import { HUMANOID_BONES, bakeClip, buildHumanoidRig, detectBoneMap, missingRequired, sampleCanonicalPose, type HumanoidBone } from './core/humanoid'
import { decodePack } from './core/clip-pack'
import { CLIPS, clipMeta } from './catalog'
import { CLIP_LEAD, DEFAULT_ACTIONS, EXTENDED_ACTIONS, allClipsOf, legacyOf, pickClip, profileFor, resolveAction, type MotionAction } from './actions'
import matrix from './catalog/game-animation-matrix.json'
import { HumanoidAnimator } from './core/animator'

const PACKS = path.resolve(__dirname, '../../public/animations/packs')

/** Builds a skeleton with the given naming; `aPose` drops the arms 45° like many VRM/A-pose rigs. */
function makeRig(names: Partial<Record<HumanoidBone, string>>, opts: { aPose?: boolean; scale?: number; faceMinusZ?: boolean } = {}) {
  const s = opts.scale ?? 1
  const P: Partial<Record<HumanoidBone, [HumanoidBone | null, number, number, number]>> = {
    hips: [null, 0, 1.0, 0], spine: ['hips', 0, 0.12, 0], chest: ['spine', 0, 0.15, 0], neck: ['chest', 0, 0.25, 0], head: ['neck', 0, 0.1, 0],
    leftShoulder: ['chest', 0.05, 0.2, 0], leftUpperArm: ['leftShoulder', 0.12, 0, 0], leftLowerArm: ['leftUpperArm', 0.28, 0, 0], leftHand: ['leftLowerArm', 0.25, 0, 0],
    rightShoulder: ['chest', -0.05, 0.2, 0], rightUpperArm: ['rightShoulder', -0.12, 0, 0], rightLowerArm: ['rightUpperArm', -0.28, 0, 0], rightHand: ['rightLowerArm', -0.25, 0, 0],
    leftUpperLeg: ['hips', 0.1, -0.05, 0], leftLowerLeg: ['leftUpperLeg', 0, -0.45, 0], leftFoot: ['leftLowerLeg', 0, -0.42, 0], leftToes: ['leftFoot', 0, -0.06, 0.12],
    rightUpperLeg: ['hips', -0.1, -0.05, 0], rightLowerLeg: ['rightUpperLeg', 0, -0.45, 0], rightFoot: ['rightLowerLeg', 0, -0.42, 0], rightToes: ['rightFoot', 0, -0.06, 0.12],
  }
  const root = new THREE.Group(); const bones = new Map<HumanoidBone, THREE.Bone>()
  for (const b of HUMANOID_BONES) {
    const def = P[b]; const name = names[b]; if (!def || !name) continue
    const bone = new THREE.Bone(); bone.name = name; bone.position.set(def[1] * s, def[2] * s, def[3] * s)
    let parent: HumanoidBone | null = def[0]; while (parent && !bones.has(parent)) parent = P[parent]?.[0] ?? null
    ;(parent ? bones.get(parent)! : root).add(bone); bones.set(b, bone)
  }
  if (opts.aPose) {
    bones.get('leftUpperArm')!.rotation.z = -Math.PI / 4
    bones.get('rightUpperArm')!.rotation.z = Math.PI / 4
  }
  if (opts.faceMinusZ) root.rotation.y = Math.PI
  root.updateMatrixWorld(true)
  return { root, bones }
}
const MIXAMO: Partial<Record<HumanoidBone, string>> = { hips: 'Hips', spine: 'Spine', chest: 'Spine2', neck: 'Neck', head: 'Head', leftShoulder: 'LeftShoulder', leftUpperArm: 'LeftArm', leftLowerArm: 'LeftForeArm', leftHand: 'LeftHand', rightShoulder: 'RightShoulder', rightUpperArm: 'RightArm', rightLowerArm: 'RightForeArm', rightHand: 'RightHand', leftUpperLeg: 'LeftUpLeg', leftLowerLeg: 'LeftLeg', leftFoot: 'LeftFoot', leftToes: 'LeftToeBase', rightUpperLeg: 'RightUpLeg', rightLowerLeg: 'RightLeg', rightFoot: 'RightFoot', rightToes: 'RightToeBase' }
const VROID: Partial<Record<HumanoidBone, string>> = Object.fromEntries(Object.entries(MIXAMO).map(([k]) => {
  const side = k.startsWith('left') ? 'L' : k.startsWith('right') ? 'R' : 'C'
  const base = k.replace(/^(left|right)/, '')
  const nm: Record<string, string> = { hips: 'Hips', spine: 'Spine', chest: 'Chest', neck: 'Neck', head: 'Head', Shoulder: 'Shoulder', UpperArm: 'UpperArm', LowerArm: 'LowerArm', Hand: 'Hand', UpperLeg: 'UpperLeg', LowerLeg: 'LowerLeg', Foot: 'Foot', Toes: 'ToeBase' }
  return [k, `J_Bip_${side}_${nm[base]}`]
}))
const MMD: Partial<Record<HumanoidBone, string>> = { hips: 'Hips', spine: 'Spine', chest: 'Chest', neck: 'Neck', head: 'Head', leftShoulder: 'Left shoulder', leftUpperArm: 'Left arm', leftLowerArm: 'Left elbow', leftHand: 'Left wrist', rightShoulder: 'Right shoulder', rightUpperArm: 'Right arm', rightLowerArm: 'Right elbow', rightHand: 'Right wrist', leftUpperLeg: 'Left leg', leftLowerLeg: 'Left knee', leftFoot: 'Left ankle', leftToes: 'Left toe', rightUpperLeg: 'Right leg', rightLowerLeg: 'Right knee', rightFoot: 'Right ankle', rightToes: 'Right toe' }

describe('animation catalog', () => {
  it('has at least 100 distinct, licensed clips with provenance', () => {
    expect(CLIPS.length).toBeGreaterThanOrEqual(100)
    expect(new Set(CLIPS.map(c => c.id)).size).toBe(CLIPS.length)
    for (const c of CLIPS) {
      // CMU-free: "free for use in research and commercial projects worldwide" (mocap.cs.cmu.edu)
      expect(['CC0-1.0', 'CC-BY-3.0', 'CC-BY-4.0', 'CMU-free']).toContain(c.source.license)
      expect(c.source.sha256).toMatch(/^[0-9a-f]{64}$/)
      expect(c.convertedSha256).toMatch(/^[0-9a-f]{64}$/)
      expect(c.source.url).toMatch(/^https:\/\//)
      expect(c.duration).toBeGreaterThan(0)
    }
    // Same source segment is never counted twice (mirrors / renames).
    const keys = CLIPS.map(c => `${c.source.file}#${c.source.take}#${c.duration}`)
    expect(new Set(keys).size).toBe(keys.length)
  })
  it('every pack decodes to normalized quaternions matching the catalog', () => {
    for (const f of fs.readdirSync(PACKS)) {
      const pack = decodePack(JSON.parse(fs.readFileSync(path.join(PACKS, f), 'utf8')))
      for (const [id, c] of pack) {
        const meta = clipMeta(id)!
        expect(meta.pack + '.json').toBe(f)
        expect(c.frames).toBe(meta.frames)
        expect(c.rot.length).toBe(c.frames * HUMANOID_BONES.length * 4)
        for (let i = 0; i < c.rot.length; i += 4 * 97) expect(Math.hypot(c.rot[i], c.rot[i + 1], c.rot[i + 2], c.rot[i + 3])).toBeCloseTo(1, 3)
        // Grounded hips: standing clips stay within a sane height band.
        for (let f2 = 0; f2 < c.frames; f2++) expect(Math.abs(c.hips[f2 * 3 + 1])).toBeLessThan(2.2)
      }
    }
  })
})

describe('skeleton adapters', () => {
  for (const [name, names] of [['Mixamo', MIXAMO], ['VRoid', VROID], ['MMD/CATS', MMD]] as const) {
    it(`maps ${name} naming to the humanoid`, () => {
      const { root, bones } = makeRig(names)
      const map = detectBoneMap(root)
      expect(missingRequired(map)).toEqual([])
      for (const [b, bone] of bones) expect(map[b], b).toBe(bone)
    })
  }
  it('reports missing bones instead of guessing (non-humanoid → legacy fallback)', () => {
    const { root } = makeRig({ hips: 'Hips', spine: 'Spine', head: 'Head' })
    expect(missingRequired(detectBoneMap(root))).toContain('leftUpperArm')
    const anim = new HumanoidAnimator(new THREE.AnimationMixer(root), 'test-non-humanoid', root)
    expect(anim.usable).toBe(false)
    expect(anim.reason).toMatch(/缺少人形骨架/)
  })
})

function randomPose(bones: Map<HumanoidBone, THREE.Bone>, seed: number) {
  let s = seed
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5)
  for (const [b, bone] of bones) if (b !== 'hips') bone.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 1.2, r() * 1.2, r() * 1.2)))
  bones.get('hips')!.position.y -= 0.1
}
function worldDirs(bones: Map<HumanoidBone, THREE.Bone>, root: THREE.Object3D) {
  root.updateMatrixWorld(true)
  const out = new Map<string, THREE.Vector3>()
  for (const [a, b] of [['leftUpperArm', 'leftLowerArm'], ['leftLowerArm', 'leftHand'], ['rightUpperArm', 'rightLowerArm'], ['leftUpperLeg', 'leftLowerLeg'], ['rightLowerLeg', 'rightFoot'], ['spine', 'neck']] as [HumanoidBone, HumanoidBone][])
    out.set(a, bones.get(b)!.getWorldPosition(new THREE.Vector3()).sub(bones.get(a)!.getWorldPosition(new THREE.Vector3())).normalize())
  return out
}
function capture(root: THREE.Object3D, rig: ReturnType<typeof buildHumanoidRig>) {
  const pose = new Map<HumanoidBone, THREE.Quaternion>(), hp = new THREE.Vector3()
  sampleCanonicalPose(root, rig, pose, hp)
  const rot = new Float32Array(HUMANOID_BONES.length * 4)
  HUMANOID_BONES.forEach((b, i) => pose.get(b)!.toArray(rot, i * 4))
  return { id: 't', fps: 30, frames: 1, rot, hips: new Float32Array(hp.toArray()) }
}

describe('retargeting', () => {
  it('round-trips a pose on the same skeleton exactly', () => {
    const src = makeRig(MIXAMO), dst = makeRig(MIXAMO)
    const rigS = buildHumanoidRig(src.root, detectBoneMap(src.root)), rigD = buildHumanoidRig(dst.root, detectBoneMap(dst.root))
    randomPose(src.bones, 7)
    const clip = bakeClip(capture(src.root, rigS), rigD)
    const mixer = new THREE.AnimationMixer(dst.root); mixer.clipAction(clip).play(); mixer.setTime(0)
    dst.root.updateMatrixWorld(true); src.root.updateMatrixWorld(true)
    for (const [b, bone] of src.bones) expect(dst.bones.get(b)!.getWorldPosition(new THREE.Vector3()).distanceTo(bone.getWorldPosition(new THREE.Vector3())), b).toBeLessThan(1e-4)
  })
  it('transfers limb directions across A-pose / T-pose, naming, scale and facing', () => {
    const src = makeRig(MIXAMO), dst = makeRig(VROID, { aPose: true, scale: 0.7, faceMinusZ: true })
    const rigS = buildHumanoidRig(src.root, detectBoneMap(src.root)), rigD = buildHumanoidRig(dst.root, detectBoneMap(dst.root))
    randomPose(src.bones, 11)
    const clip = bakeClip(capture(src.root, rigS), rigD)
    const mixer = new THREE.AnimationMixer(dst.root); mixer.clipAction(clip).play(); mixer.setTime(0)
    const a = worldDirs(src.bones, src.root), b = worldDirs(dst.bones, dst.root)
    const flip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI) // dst faces -Z
    for (const [k, v] of a) expect(b.get(k)!.angleTo(v.clone().applyQuaternion(flip)), k).toBeLessThan(0.02)
  })
  it('does not leave the skeleton modified after deriving the T-pose', () => {
    const { root, bones } = makeRig(MIXAMO, { aPose: true })
    const before = [...bones.values()].map(b => b.quaternion.clone())
    buildHumanoidRig(root, detectBoneMap(root))
    ;[...bones.values()].forEach((b, i) => expect(b.quaternion.angleTo(before[i])).toBeLessThan(1e-9))
  })
})

describe('semantic actions and game profiles', () => {
  it('every action resolves to existing clips and degrades to a legacy state', () => {
    for (const [a, spec] of Object.entries(DEFAULT_ACTIONS)) {
      expect(allClipsOf(spec).length, a).toBeGreaterThan(0)
      expect(['idle', 'run', 'jump', 'attack', 'swing', 'hit', 'fall', 'wave', 'victory', 'lose']).toContain(legacyOf(a as MotionAction))
    }
    expect(Object.keys(EXTENDED_ACTIONS).length).toBeGreaterThan(30)
  })
  it('profiles only reference known clips (or explicit legacy)', () => {
    for (const [p, acts] of Object.entries(matrix.profiles)) for (const [a, v] of Object.entries(acts as Record<string, string | string[] | { clips: string[]; byBody?: Record<string, string[]> }>))
      for (const c of Array.isArray(v) ? v : typeof v === 'object' ? [...v.clips, ...Object.values((v as { byBody?: Record<string, string[]> }).byBody ?? {}).flat()] : [v]) expect(c === 'legacy' || c.startsWith('@') || !!clipMeta(c), `${p}.${a}=${c}`).toBe(true)
  })
  it('women and men dance differently, idles stand upright, and every selectable character has a body type', async () => {
    const { bodyTypeOf } = await import('./body-type')
    const dance = resolveAction('dance', profileFor(null))
    // Owner's picks from the candidate reel (#35–37, #43), shared by everyone and shuffled.
    expect(dance.clips).toEqual(['dance-twist', 'dance-chicken', 'dance-macarena', 'dance-groove']); expect(dance.shuffle).toBe(true)
    for (const c of dance.clips) expect(clipMeta(c), c).toBeTruthy()
    const win = resolveAction('victory', profileFor(null))
    expect(pickClip(win, 7, 'female')).toBe('jump-joy'); expect(pickClip(win, 7, 'male')).toBe('cheer-open')
    expect(resolveAction('laugh', profileFor(null)).clips).toEqual(['laugh-point'])
    expect(resolveAction('superhero', profileFor('awards')).clips).toEqual(['superhero'])
    for (const id of [null, 'awards', '008-observation-test']) expect(resolveAction('idle', profileFor(id)).clips).not.toContain('idle')
    expect(bodyTypeOf('vroid-vivi')).toBe('female'); expect(bodyTypeOf('drive-teal')).toBe('male'); expect(bodyTypeOf('broadside-100')).toBe('neutral')
  })
  it('greeting is a single full wave in the lobby, different for women and men, and repeats at the award stage', () => {
    expect(resolveAction('wave', profileFor(null))).toMatchObject({ clips: ['wave-big'], mode: 'once' })
    expect(pickClip(resolveAction('wave', profileFor(null)), 3, 'female')).toBe('wave-hello')
    expect(pickClip(resolveAction('wave', profileFor(null)), 3, 'male')).toBe('wave-big')
    expect(pickClip(resolveAction('highfive', profileFor(null)), 0)).toBe('high-five')
    expect(resolveAction('wave', profileFor('awards'))).toMatchObject({ clips: ['wave-big'], mode: 'repeat' })
    const meta = clipMeta('wave-hello')!
    expect(meta.duration).toBeGreaterThan(1.5) // raise, several swings, lower
  })
  it('skips only the still head of a clip, never the move itself', () => {
    for (const [id, lead] of Object.entries(CLIP_LEAD)) { expect(clipMeta(id), id).toBeTruthy(); expect(lead).toBeLessThan(clipMeta(id)!.duration / 2) }
  })
  it('every humanoid game has a profile and representative games get genre motion', () => {
    expect(matrix.games.length).toBeGreaterThan(200)
    // Rounds built on the shared stages (no PartyCharacter in their own files) count too.
    expect(profileFor('181-fountain-duel').id).toBe('shoot'); expect(profileFor('290-axis-track-race').id).toBe('drive')
    expect(resolveAction('attack', profileFor('101-dragon-raid')).clips[0]).toMatch(/^sword-/)
    expect(resolveAction('block', profileFor('101-dragon-raid')).clips).toContain('sword-block')
    expect(resolveAction('swing', profileFor('005-hammer-nails')).clips).toEqual(['hammer-nail', 'chop'])
    expect(resolveAction('attack', profileFor('029-dart-throw')).clips).toEqual(['knife-ready'])
    expect(resolveAction('idle', profileFor('071-bumper-cars')).clips).toEqual(['drive'])
    expect(resolveAction('run', profileFor('001-mash-sprint')).gait).toBeTruthy()
    expect(resolveAction('swing', profileFor('015-rowing-race')).clips).toEqual(['row-stroke'])
    expect(profileFor(null).id).toBe('lobby')
    expect(profileFor('awards').id).toBe('awards')
  })
  it('crowd variety: different seeds pick different victory clips, same seed is stable', () => {
    const spec = resolveAction('victory', profileFor(null))
    // The owner picked one winning motion per body type (#1 men, #10 women); neutral characters alternate between both.
    const picks = new Set([1, 2, 3, 4, 5, 6, 7, 8].map(s => pickClip(spec, s)))
    expect(picks.size).toBe(2)
    expect(pickClip(spec, 5)).toBe(pickClip(spec, 5))
  })
})

describe('skirt follow (no cloth physics in game)', () => {
  it('keeps thigh-parented skirt bones hanging from the pelvis when the thigh lifts', async () => {
    const { SkirtFollow } = await import('./core/skirt')
    const { root, bones } = makeRig(VROID)
    const thigh = bones.get('leftUpperLeg')!
    const skirt = new THREE.Bone(); skirt.name = 'J_Sec_L_SkirtFront0'; skirt.position.set(0, -0.05, 0.08); thigh.add(skirt)
    const tip = new THREE.Bone(); tip.name = 'J_Sec_L_SkirtFront1'; tip.position.set(0, -0.3, 0); skirt.add(tip)
    root.updateMatrixWorld(true)
    const restDir = tip.getWorldPosition(new THREE.Vector3()).sub(skirt.getWorldPosition(new THREE.Vector3())).normalize()
    const follow = new SkirtFollow(root, detectBoneMap(root), 0)
    expect(follow.count).toBe(1)
    thigh.rotation.x = -Math.PI / 2 // sit: thigh forward
    root.updateMatrixWorld(true)
    const flipped = tip.getWorldPosition(new THREE.Vector3()).sub(skirt.getWorldPosition(new THREE.Vector3())).normalize()
    expect(flipped.angleTo(restDir)).toBeGreaterThan(1.4) // without the fix the skirt points forward
    follow.apply()
    const fixedDir = tip.getWorldPosition(new THREE.Vector3()).sub(skirt.getWorldPosition(new THREE.Vector3())).normalize()
    expect(fixedDir.angleTo(restDir)).toBeLessThan(1e-3) // hangs down again
  })
  it('ignores rigs without thigh-parented secondary bones', async () => {
    const { SkirtFollow } = await import('./core/skirt')
    const { root } = makeRig(MIXAMO)
    expect(new SkirtFollow(root, detectBoneMap(root)).count).toBe(0)
  })
})
