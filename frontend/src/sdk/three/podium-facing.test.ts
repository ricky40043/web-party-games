import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { PartyCharacter } from './characters'
import { PodiumRig, type RankItem } from './stage'

const player = (i: number) => ({ id: `p${i}`, name: `P${i}`, avatar: '', color: 'red', hex: '#ff0000', character: 'fox', emoji: '🦊' })
const rank = (id: string, r: number, score: number): RankItem => ({ id, rank: r, score, stat: '' })

/** 角色身體（bodyPivot）在世界座標的正面與「朝鏡頭」方向的夾角（度） */
function offFromCamera(ch: PartyCharacter, camera: THREE.Camera) {
  const pivot = ch.root.children[0]
  const f = new THREE.Vector3(0, 0, 1).applyQuaternion(pivot.getWorldQuaternion(new THREE.Quaternion()))
  const p = ch.root.getWorldPosition(new THREE.Vector3())
  const c = camera.getWorldPosition(new THREE.Vector3())
  let d = Math.atan2(f.x, f.z) - Math.atan2(c.x - p.x, c.z - p.z)
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return Math.abs(d) * (180 / Math.PI)
}

describe('頒獎台：所有人正對鏡頭', () => {
  it('遊戲頒獎時繼續把角色轉向背面、轉動 root，台上的人（含兩側落敗者）仍正對鏡頭', () => {
    const scene = new THREE.Scene()
    const rig = new PodiumRig(new THREE.Vector3(0, 0, 80))
    scene.add(rig.group)
    const camera = new THREE.PerspectiveCamera()
    scene.add(camera)
    const chars = new Map<string, PartyCharacter>()
    for (let i = 0; i < 6; i++) {
      const ch = new PartyCharacter(player(i), i)
      scene.add(ch.root)
      chars.set(`p${i}`, ch)
    }
    rig.placeCharacters([6, 5, 4, 3, 2, 1].map((s, i) => rank(`p${i}`, i + 1, s)), chars)
    for (let k = 0; k < 30; k++) {
      // 模擬遊戲的 update 還在跑：設定遊戲中的面向（背對鏡頭）並轉動 root
      chars.forEach((ch, id) => {
        ch.setFacing(Math.PI)
        ch.root.rotation.set(0.2, k * 0.4 + Number(id.slice(1)), 0)
      })
      rig.updateCamera(camera, 1 / 30, k / 30)
      chars.forEach((ch) => ch.update(1 / 30))
      scene.updateMatrixWorld(true)
      chars.forEach((ch) => expect(offFromCamera(ch, camera)).toBeLessThan(1))
    }
    rig.releaseCharacters()
    const ch = chars.get('p0')!
    ch.root.rotation.set(0, 0, 0)
    ch.setFacing(Math.PI)
    scene.updateMatrixWorld(true)
    expect(offFromCamera(ch, camera)).toBeGreaterThan(150)
  })

  it('笑 0 分玩家的人轉向那個 0 分的人，不轉向鏡頭', () => {
    const scene = new THREE.Scene()
    const rig = new PodiumRig(new THREE.Vector3(0, 0, 80))
    scene.add(rig.group)
    const camera = new THREE.PerspectiveCamera()
    scene.add(camera)
    const chars = new Map<string, PartyCharacter>()
    for (let i = 0; i < 4; i++) {
      const ch = new PartyCharacter(player(i), i)
      scene.add(ch.root)
      chars.set(`p${i}`, ch)
    }
    rig.placeCharacters([rank('p0', 1, 9), rank('p1', 2, 5), rank('p2', 3, 2), rank('p3', 4, 0)], chars)
    rig.updateCamera(camera, 1 / 30, 0)
    chars.forEach((ch) => ch.update(1 / 30))
    scene.updateMatrixWorld(true)
    const zero = chars.get('p3')!.root.getWorldPosition(new THREE.Vector3())
    const laugher = chars.get('p1')!
    const p = laugher.root.getWorldPosition(new THREE.Vector3())
    const f = new THREE.Vector3(0, 0, 1).applyQuaternion(laugher.root.children[0].getWorldQuaternion(new THREE.Quaternion()))
    expect(Math.cos(Math.atan2(f.x, f.z) - Math.atan2(zero.x - p.x, zero.z - p.z))).toBeGreaterThan(0.999)
    expect(offFromCamera(chars.get('p0')!, camera)).toBeLessThan(1)
  })
})
