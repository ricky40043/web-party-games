import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import {
  ANIMAL_CHARACTER_IDS,
  buildEnvelopePoints,
  estimateCharacterEnvelope,
  fitAwardCamera,
  GRAND_AWARD_SAFE_NDC,
  layoutAwardPlacements,
  PODIUM_RIG_SAFE_NDC,
  projectPointsToNdc,
  type AwardEntrySpec,
  type PodiumSpotSpec,
  type SafeNdcRect,
} from './award-framing'
import { PodiumRig, type RankItem } from './stage'
import { PartyCharacter } from './characters'

const GRAND_SPOTS: PodiumSpotSpec[] = [
  { x: 0, y: 2.35, z: 0.2 },
  { x: -2.9, y: 1.6, z: 0.55 },
  { x: 2.9, y: 1.1, z: 0.55 },
]

const RIG_ORIGIN = new THREE.Vector3(0, 0, 80)
const RIG_SPOTS: PodiumSpotSpec[] = [
  { x: 0, y: 2.3, z: 0 },
  { x: -2.7, y: 1.55, z: 0.25 },
  { x: 2.7, y: 1.05, z: 0.25 },
]

function expectAllInsideSafeRect(
  label: string,
  points: readonly THREE.Vector3[],
  fovDeg: number,
  aspect: number,
  safeNdc: SafeNdcRect,
  framing: ReturnType<typeof fitAwardCamera>,
  origin = new THREE.Vector3(0, 0, 0),
  camBreathY = 0,
) {
  const camera = new THREE.PerspectiveCamera(fovDeg, aspect, 0.2, 200)
  const orbits = [-framing.orbitMax, 0, framing.orbitMax]
  const distOffsets = framing.distBreath > 0 ? [-framing.distBreath, 0, framing.distBreath] : [0]
  const yOffsets = camBreathY > 0 ? [-camBreathY, 0, camBreathY] : [0]

  for (const orbit of orbits) {
    for (const dOff of distOffsets) {
      const d = framing.baseDist + dOff
      for (const yOff of yOffsets) {
        camera.position.set(
          origin.x + Math.sin(orbit) * d,
          origin.y + framing.elevationY + yOff,
          origin.z + Math.cos(orbit) * d,
        )
        camera.lookAt(framing.lookAt)
        const projected = projectPointsToNdc(camera, points)
        for (let i = 0; i < projected.length; i++) {
          const p = projected[i]
          expect(p.z, `${label} pt#${i} orbit=${orbit.toFixed(2)} d=${d.toFixed(2)} z`).toBeGreaterThan(-1)
          expect(p.z, `${label} pt#${i} orbit=${orbit.toFixed(2)} d=${d.toFixed(2)} z`).toBeLessThan(1)
          expect(p.x, `${label} pt#${i} orbit=${orbit.toFixed(2)} d=${d.toFixed(2)} x`).toBeGreaterThanOrEqual(safeNdc.left - 1e-3)
          expect(p.x, `${label} pt#${i} orbit=${orbit.toFixed(2)} d=${d.toFixed(2)} x`).toBeLessThanOrEqual(safeNdc.right + 1e-3)
          expect(p.y, `${label} pt#${i} orbit=${orbit.toFixed(2)} d=${d.toFixed(2)} y`).toBeGreaterThanOrEqual(safeNdc.bottom - 1e-3)
          expect(p.y, `${label} pt#${i} orbit=${orbit.toFixed(2)} d=${d.toFixed(2)} y`).toBeLessThanOrEqual(safeNdc.top + 1e-3)
        }
      }
    }
  }
}

function expectNoHorizontalOverlap(placements: ReturnType<typeof layoutAwardPlacements>, minGap = 1.7) {
  for (let i = 0; i < placements.length; i++) {
    for (let j = i + 1; j < placements.length; j++) {
      const a = placements[i].position
      const b = placements[j].position
      const distXZ = Math.hypot(a.x - b.x, a.z - b.z)
      expect(distXZ, `站位 #${i} 與 #${j} 水平距離過近`).toBeGreaterThanOrEqual(minGap)
    }
  }
}

function makeFakeChar(character: string) {
  const c = {
    root: new THREE.Group(),
    player: { character },
    facing: 0,
    anim: '',
    label: 0,
    labelVisible: false,
    setFacing(r: number) {
      c.facing = r
    },
    setAnimation(a: string) {
      c.anim = a
    },
    setLabelNumber(n: number) {
      c.label = n
    },
    setLabelVisible(v: boolean) {
      c.labelVisible = v
    },
    stow() {},
    cutMotion() {},
    setRole() {},
  }
  return c
}

describe('award-framing: 2–8 人頒獎站位與動態包絡鏡頭', () => {
  it('GrandAwardStage 在 2–8 人與多種視窗比例下，所有人頭腳與名牌皆在安全可視區內', () => {
    const aspects = [
      { name: '1920x1080-col8', value: 832 / 760 },
      { name: '1280x720-col8', value: 800 / 450 },
      { name: '16:9', value: 16 / 9 },
    ]
    for (let count = 2; count <= 8; count++) {
      const entries: AwardEntrySpec[] = Array.from({ length: count }, (_, i) => ({
        rank: i + 1,
        character: i % 2 === 0 ? 'naruto' : 'cat',
        labelVisible: true,
      }))
      const placements = layoutAwardPlacements(entries, GRAND_SPOTS)
      expectNoHorizontalOverlap(placements, 1.7)
      const points = buildEnvelopePoints(placements, entries)

      for (const asp of aspects) {
        const framing = fitAwardCamera({
          points,
          count,
          aspect: asp.value,
          fovDeg: 40,
          safeNdc: GRAND_AWARD_SAFE_NDC,
          defaultDist: 11.4,
          defaultDistBreath: 0.7,
          defaultOrbitMax: 0.32,
          defaultLookAt: new THREE.Vector3(0, 2.55, 0),
          defaultCamY: 4.35,
          camBreathY: 0.3,
        })
        expectAllInsideSafeRect(
          `GrandAward ${count}p ${asp.name}`,
          points,
          40,
          asp.value,
          GRAND_AWARD_SAFE_NDC,
          framing,
          new THREE.Vector3(0, 0, 0),
          0.3,
        )
      }
    }
  })

  it('PodiumRig 在 2–8 人 16:9（43° / 45° FOV）下全員位於右側積分榜左側與標題下方', () => {
    for (let count = 2; count <= 8; count++) {
      const entries: AwardEntrySpec[] = Array.from({ length: count }, (_, i) => ({
        rank: i + 1,
        character: i % 2 === 0 ? 'conan' : 'bear',
        labelVisible: i < 3,
      }))
      const placements = layoutAwardPlacements(entries, RIG_SPOTS, RIG_ORIGIN)
      const points = buildEnvelopePoints(placements, entries)

      for (const fov of [43, 45]) {
        const framing = fitAwardCamera({
          points,
          count,
          aspect: 16 / 9,
          fovDeg: fov,
          safeNdc: PODIUM_RIG_SAFE_NDC,
          origin: RIG_ORIGIN,
          defaultDist: 10.6,
          defaultDistBreath: 0,
          defaultOrbitMax: 0.28,
          defaultLookAt: new THREE.Vector3(RIG_ORIGIN.x, RIG_ORIGIN.y + 2.4, RIG_ORIGIN.z),
          defaultCamY: 4.35,
          camBreathY: 0,
        })
        expectAllInsideSafeRect(
          `PodiumRig ${count}p fov=${fov}`,
          points,
          fov,
          16 / 9,
          PODIUM_RIG_SAFE_NDC,
          framing,
          RIG_ORIGIN,
          0,
        )
      }
    }
  })

  it('8 人局前三名維持主角視覺高度，冠軍投影高於全部台下角色', () => {
    const entries: AwardEntrySpec[] = Array.from({ length: 8 }, (_, i) => ({
      rank: i + 1,
      character: 'cat',
      labelVisible: true,
    }))
    const placements = layoutAwardPlacements(entries, GRAND_SPOTS)
    const points = buildEnvelopePoints(placements, entries)
    const aspect = 832 / 760
    const framing = fitAwardCamera({
      points,
      count: 8,
      aspect,
      fovDeg: 40,
      safeNdc: GRAND_AWARD_SAFE_NDC,
      defaultDist: 11.4,
      defaultDistBreath: 0.7,
      defaultOrbitMax: 0.32,
      defaultLookAt: new THREE.Vector3(0, 2.55, 0),
      defaultCamY: 4.35,
      camBreathY: 0.3,
    })

    const camera = new THREE.PerspectiveCamera(40, aspect, 0.2, 200)
    camera.position.set(0, framing.elevationY, framing.baseDist)
    camera.lookAt(framing.lookAt)
    camera.updateMatrixWorld(true)

    const env = estimateCharacterEnvelope('cat', { labelVisible: true })
    const headNdc = (idx: number) =>
      new THREE.Vector3(
        placements[idx].position.x,
        placements[idx].position.y + env.headY,
        placements[idx].position.z,
      ).project(camera)
    const footNdc = (idx: number) =>
      new THREE.Vector3(
        placements[idx].position.x,
        placements[idx].position.y + env.footY,
        placements[idx].position.z,
      ).project(camera)

    const champHead = headNdc(0)
    const champHeight = champHead.y - footNdc(0).y
    for (let i = 3; i < 8; i++) {
      expect(champHead.y).toBeGreaterThan(headNdc(i).y)
      expect(champHeight).toBeGreaterThanOrEqual(headNdc(i).y - footNdc(i).y - 1e-3)
    }
  })

  it('同分並列情境（2 人並列、4 人並列、8 人全同分）全員在安全框內且互不碰撞', () => {
    const cases: { name: string; ranks: number[] }[] = [
      { name: '4p-two-way-tie', ranks: [1, 1, 3, 4] },
      { name: '8p-four-way-tie', ranks: [1, 1, 1, 1, 5, 6, 7, 8] },
      { name: '8p-all-tie', ranks: [1, 1, 1, 1, 1, 1, 1, 1] },
    ]
    for (const c of cases) {
      const entries: AwardEntrySpec[] = c.ranks.map((rank) => ({
        rank,
        character: 'anya',
        labelVisible: true,
      }))
      const placements = layoutAwardPlacements(entries, GRAND_SPOTS)
      expectNoHorizontalOverlap(placements, 1.7)
      const points = buildEnvelopePoints(placements, entries)
      const framing = fitAwardCamera({
        points,
        count: entries.length,
        aspect: 832 / 760,
        fovDeg: 40,
        safeNdc: GRAND_AWARD_SAFE_NDC,
        defaultDist: 11.4,
        defaultDistBreath: 0.7,
        defaultOrbitMax: 0.32,
        defaultLookAt: new THREE.Vector3(0, 2.55, 0),
        defaultCamY: 4.35,
        camBreathY: 0.3,
      })
      expectAllInsideSafeRect(c.name, points, 40, 832 / 760, GRAND_AWARD_SAFE_NDC, framing, undefined, 0.3)
    }
  })

  it('高矮差極端角色組合（高 scale 1.9 / lift 0.33 / back 1.02 + 矮 0.95m）全員頭腳仍在安全框內', () => {
    const entries: AwardEntrySpec[] = [
      { rank: 1, character: 'drive-vrm-7518183779043534036', labelVisible: true }, // scale 1.9
      { rank: 2, character: 'vrm-seed-san', labelVisible: true }, // scale 1.55
      { rank: 3, character: 'drive-vrm-6932322303204853225', labelVisible: true }, // scale 1.4
      { rank: 4, character: 'drive-vrm-179792471686646844', labelVisible: true }, // lift 0.33
      { rank: 5, character: 'drive-vrm-1881038370999093848', labelVisible: true }, // scale 1.2, back 1.02
      { rank: 6, character: 'anya', heightOverride: 0.95, labelVisible: true },
      { rank: 7, character: 'conan', heightOverride: 0.95, labelVisible: true },
      { rank: 8, character: 'rimuru', heightOverride: 0.95, labelVisible: true },
    ]
    const placements = layoutAwardPlacements(entries, GRAND_SPOTS)
    const points = buildEnvelopePoints(placements, entries)
    const framing = fitAwardCamera({
      points,
      count: 8,
      aspect: 832 / 760,
      fovDeg: 40,
      safeNdc: GRAND_AWARD_SAFE_NDC,
      defaultDist: 11.4,
      defaultDistBreath: 0.7,
      defaultOrbitMax: 0.32,
      defaultLookAt: new THREE.Vector3(0, 2.55, 0),
      defaultCamY: 4.35,
      camBreathY: 0.3,
    })
    expectAllInsideSafeRect('GrandAward extreme heights', points, 40, 832 / 760, GRAND_AWARD_SAFE_NDC, framing, undefined, 0.3)

    const rigPlacements = layoutAwardPlacements(entries, RIG_SPOTS, RIG_ORIGIN)
    const rigPoints = buildEnvelopePoints(rigPlacements, entries)
    const rigFraming = fitAwardCamera({
      points: rigPoints,
      count: 8,
      aspect: 16 / 9,
      fovDeg: 45,
      safeNdc: PODIUM_RIG_SAFE_NDC,
      origin: RIG_ORIGIN,
      defaultDist: 10.6,
      defaultDistBreath: 0,
      defaultOrbitMax: 0.28,
      defaultLookAt: new THREE.Vector3(RIG_ORIGIN.x, RIG_ORIGIN.y + 2.4, RIG_ORIGIN.z),
      defaultCamY: 4.35,
      camBreathY: 0,
    })
    expectAllInsideSafeRect('PodiumRig extreme heights', rigPoints, 45, 16 / 9, PODIUM_RIG_SAFE_NDC, rigFraming, RIG_ORIGIN, 0)
  })

  it('12 隻原創動物分兩組 8 人全覆蓋，全員頭腳在安全框內且無彼此穿插', () => {
    const groups = [ANIMAL_CHARACTER_IDS.slice(0, 8), ANIMAL_CHARACTER_IDS.slice(4, 12)]
    for (let g = 0; g < groups.length; g++) {
      const entries: AwardEntrySpec[] = groups[g].map((character, idx) => ({
        rank: idx + 1,
        character,
        labelVisible: true,
      }))
      const placements = layoutAwardPlacements(entries, GRAND_SPOTS)
      expectNoHorizontalOverlap(placements, 1.75)
      const points = buildEnvelopePoints(placements, entries)
      const framing = fitAwardCamera({
        points,
        count: 8,
        aspect: 832 / 760,
        fovDeg: 40,
        safeNdc: GRAND_AWARD_SAFE_NDC,
        defaultDist: 11.4,
        defaultDistBreath: 0.7,
        defaultOrbitMax: 0.32,
        defaultLookAt: new THREE.Vector3(0, 2.55, 0),
        defaultCamY: 4.35,
        camBreathY: 0.3,
      })
      expectAllInsideSafeRect(`animals-group-${g}`, points, 40, 832 / 760, GRAND_AWARD_SAFE_NDC, framing, undefined, 0.3)
    }
  })

  it('只有第 8 名有場上角色時（247），三座頒獎台仍完整留在安全框內', () => {
    const rig = new PodiumRig(new THREE.Vector3(0, 0, 80))
    const player = { id: 'p7', name: 'P7', avatar: '', color: 'red', hex: '#ff0000', character: 'fox', emoji: '🦊' }
    const solo = new PartyCharacter(player, 7)
    const ranks = Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, rank: i < 7 ? 1 : 8, score: i < 7 ? 1 : 0, stat: '' }))
    rig.placeCharacters(ranks, new Map([['p7', solo]]))
    const camera = new THREE.PerspectiveCamera(43, 16 / 9, 0.2, 200)
    const steps = RIG_SPOTS.map(s => new THREE.Vector3(s.x, s.y, 80 + s.z))
    for (let t = 0; t <= 9; t += 0.25) {
      rig.updateCamera(camera, 1, t)
      const feet = solo.root.position.clone()
      for (const p of projectPointsToNdc(camera, [...steps, feet])) {
        expect(p.x).toBeGreaterThanOrEqual(PODIUM_RIG_SAFE_NDC.left - 0.02)
        expect(p.x).toBeLessThanOrEqual(PODIUM_RIG_SAFE_NDC.right + 0.02)
      }
    }
  })

  it('PodiumRig 端對端：8 人上台並 updateCamera 後實際角色頭腳投影全部在 PODIUM_RIG_SAFE_NDC 內且同分維持慶祝', () => {
    const rig = new PodiumRig(RIG_ORIGIN)
    const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8']
    const animals = ANIMAL_CHARACTER_IDS.slice(0, 8)
    const chars = new Map(ids.map((id, i) => [id, makeFakeChar(animals[i])]))
    // 模擬 4 人並列第 1（score = 100），驗證第 4 名在台下也播 victory 且名牌顯示 1
    const ranks: RankItem[] = ids.map((id, i) => ({
      id,
      rank: i < 4 ? 1 : i + 1,
      score: i < 4 ? 100 : 80 - i * 10,
      stat: '',
    }))
    rig.placeCharacters(ranks, chars as unknown as Map<string, PartyCharacter>)
    expect(chars.get('p4')!.label).toBe(1)
    expect(chars.get('p4')!.anim).toBe('victory')
    expect(chars.get('p5')!.anim).toBe('lose')

    const camera = new THREE.PerspectiveCamera(43, 16 / 9, 0.2, 200)
    // 掃過多個環繞時間點確認全員在整個擺動週期內都不出安全框
    for (const elapsed of [0, 1.0, 2.1, 4.2, 6.3]) {
      rig.updateCamera(camera, 1, elapsed)
      camera.updateMatrixWorld(true)
      for (let i = 0; i < ids.length; i++) {
        const ch = chars.get(ids[i])!
        const env = estimateCharacterEnvelope(animals[i], { labelVisible: i < 3 })
        const foot = ch.root.position.clone().add(new THREE.Vector3(0, env.footY, 0)).project(camera)
        const head = ch.root.position.clone().add(new THREE.Vector3(0, env.labelTopY, 0)).project(camera)
        for (const [kind, p] of [['foot', foot], ['head', head]] as const) {
          expect(p.x, `${ids[i]} ${kind} t=${elapsed} x`).toBeGreaterThanOrEqual(PODIUM_RIG_SAFE_NDC.left - 1e-3)
          expect(p.x, `${ids[i]} ${kind} t=${elapsed} x`).toBeLessThanOrEqual(PODIUM_RIG_SAFE_NDC.right + 1e-3)
          expect(p.y, `${ids[i]} ${kind} t=${elapsed} y`).toBeGreaterThanOrEqual(PODIUM_RIG_SAFE_NDC.bottom - 1e-3)
          expect(p.y, `${ids[i]} ${kind} t=${elapsed} y`).toBeLessThanOrEqual(PODIUM_RIG_SAFE_NDC.top + 1e-3)
        }
      }
    }
  })
})
