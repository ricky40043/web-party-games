import type { HumanoidBone } from './humanoid'

type Names = Partial<Record<HumanoidBone, string>>

/** Both sides from one template: `{l}` / `{L}` becomes l / L and r / R. */
function sides(centre: Names, limb: Partial<Record<string, string>>): Names {
  const out: Names = { ...centre }
  for (const [part, name] of Object.entries(limb)) for (const s of ['left', 'right'] as const) {
    out[`${s}${part}` as HumanoidBone] = name!.replace('{l}', s[0]).replace('{L}', s[0].toUpperCase())
  }
  return out
}

/** Game rips number every joint ("33joint_b_R_Arm1"), so each file has its own numbers. `at` = [right, left] numbers per part. */
function numbered(centre: Names, at: Record<string, [number, number]>, names: Record<string, string>): Names {
  const out: Names = { ...centre }
  for (const [part, [r, l]] of Object.entries(at)) {
    out[`right${part}` as HumanoidBone] = `${r}joint_b_R_${names[part]}`
    out[`left${part}` as HumanoidBone] = `${l}joint_b_L_${names[part]}`
  }
  return out
}
const FR4 = { Shoulder: 'Shoulder', UpperArm: 'Arm1', LowerArm: 'Arm2', Hand: 'Hand', UpperLeg: 'Leg1', LowerLeg: 'Leg2', Foot: 'Foot' }

/**
 * Skeletons whose bone names say nothing the patterns in humanoid.ts understand. Taken from the
 * original VRM humanoid table where there is one, otherwise read off the joint hierarchy. Without an
 * entry here such a character silently falls back to the old generic clips in every game.
 */
export const BONE_OVERRIDES: Readonly<Record<string, Names>> = {
  // 程肖宇 (Auto-Rig Pro)
  'drive-vrm-3815958207988631437': sides(
    { hips: 'rootx', spine: 'spine_01x', chest: 'spine_02x', upperChest: 'spine_03x', neck: 'c_subneck_1x', head: 'headx' },
    { Shoulder: 'shoulder{l}', UpperArm: 'arm_stretch{l}', LowerArm: 'forearm_stretch{l}', Hand: 'hand{l}', UpperLeg: 'thigh_stretch{l}', LowerLeg: 'leg_stretch{l}', Foot: 'foot{l}', Toes: 'toes_01{l}' },
  ),
  // 路克：bone1 是腳底的根節點，真正帶著雙腿與脊椎的骨盆是 bone24
  'drive-vrm-6932322303204853225': {
    hips: 'bone24', spine: 'bone53', chest: 'bone54', upperChest: 'bone55', neck: 'bone56', head: 'bone57',
    leftShoulder: 'bone166', leftUpperArm: 'bone169', leftLowerArm: 'bone170', leftHand: 'bone173',
    rightShoulder: 'bone128', rightUpperArm: 'bone131', rightLowerArm: 'bone132', rightHand: 'bone135',
    leftUpperLeg: 'bone46', leftLowerLeg: 'bone47', leftFoot: 'bone48', leftToes: 'bone49',
    rightUpperLeg: 'bone39', rightLowerLeg: 'bone40', rightFoot: 'bone41', rightToes: 'bone42',
  },
  // 弗利沙
  'drive-vrm-1881038370999093848': numbered(
    { hips: '1!joint_Root', spine: '29joint_b_C_Spine1', chest: '30!joint_b_C_Spine2', upperChest: '31joint_b_C_Chest', neck: '70joint_b_C_Neck1', head: '71joint_b_C_Head', rightToes: '6!joint_b_R_Toe', leftToes: '19!joint_b_L_Toe' },
    { Shoulder: [32, 51], UpperArm: [33, 52], LowerArm: [34, 53], Hand: [35, 54], UpperLeg: [3, 16], LowerLeg: [4, 17], Foot: [5, 18] }, FR4,
  ),
  // 孫悟空
  'drive-vrm-1714716549723617137': numbered(
    { hips: '1joint_Root', spine: '10joint_b_C_Spine1', chest: '11!joint_b_C_Spine2', upperChest: '12joint_b_C_Chest', neck: '53joint_b_C_Neck1', head: '54joint_b_C_Head', rightToes: '5joint_b_R_Toe', leftToes: '9joint_b_L_Toe' },
    { Shoulder: [13, 33], UpperArm: [14, 34], LowerArm: [15, 35], Hand: [16, 36], UpperLeg: [2, 6], LowerLeg: [3, 7], Foot: [4, 8] }, FR4,
  ),
  // 人造人 17 號
  'drive-vrm-5583293456854137352': numbered(
    { hips: '1!joint_Root', spine: '11joint_b_C_Spine1', chest: '12!joint_b_C_Spine2', upperChest: '13joint_b_C_Chest', neck: '52joint_b_C_Neck1', head: '53joint_b_C_Head', rightToes: '6joint_b_R_Toe', leftToes: '10joint_b_L_Toe' },
    { Shoulder: [14, 33], UpperArm: [15, 34], LowerArm: [16, 35], Hand: [17, 36], UpperLeg: [3, 7], LowerLeg: [4, 8], Foot: [5, 9] }, FR4,
  ),
  // 「1」（L ForeArm 命名）
  'drive-vrm-381924456204499850': sides({}, { LowerArm: '{L}_ForeArm' }),
  // 松本亂菊 (3ds Max Biped)
  'drive-vrm-6633345318536563986': sides(
    { hips: 'Bip001_Pelvis', spine: 'Bip001_Spine', chest: 'Bip001_Spine1', neck: 'Bip001_Neck', head: 'Bip001_Head' },
    { Shoulder: 'Bip001_{L}_Clavicle', UpperArm: 'Bip001_{L}_UpperArm', LowerArm: 'Bip001_{L}_Forearm', Hand: 'Bip001_{L}_Hand', UpperLeg: 'Bip001_{L}_Thigh', LowerLeg: 'Bip001_{L}_Calf', Foot: 'Bip001_{L}_Foot', Toes: 'Bip001_{L}_Toe0' },
  ),
  // 悟空（Q 版）
  goku: sides({ hips: 'G_pelvis', spine: 'G_waist', chest: 'G_chest', neck: 'G_neck', head: 'G_head' }, { Shoulder: 'G_clavicle_{L}', UpperArm: 'G_uparm_{L}', LowerArm: 'G_lowarm_{L}', Hand: 'G_hand_{L}' }),
  // 傑諾斯：小腿關節叫 CLANK
  genos: sides({ leftUpperLeg: 'Left_leg', rightUpperLeg: 'Right_leg' }, { LowerLeg: 'CLANK_{L}', Foot: 'TOE1_{L}', Toes: 'TOE2_{L}' }),
  'vrm-seed-san': { head: 'head_1' },
}
