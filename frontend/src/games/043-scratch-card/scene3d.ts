import * as THREE from 'three'

const CARNIVAL_COLORS = [0xff4d6d, 0xffd23f, 0x38bdf8, 0x4ade80, 0xc084fc, 0xff8c1a]

function toonMat(color: number, roughness = 0.45, metalness = 0.08) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

export interface CarnivalDecor {
  group: THREE.Group
  update(t: number): void
}

/**
 * 為 043 刮刮樂建立專屬 3D 嘉年華舞台裝飾：
 * - 左右兩側旋轉巨型 3D 金幣（含光環與星徽）
 * - 弧形嘉年華發光彩燈串
 * - 螢幕頂部紅金條紋嘉年華雨棚與三角彩旗
 * - 背景漂浮迷你星星與金幣
 */
export function buildCarnivalDecor(screenW: number, screenH: number): CarnivalDecor {
  const group = new THREE.Group()
  const coins: { mesh: THREE.Group; baseY: number; phase: number; speed: number }[] = []
  const bulbs: { mat: THREE.MeshStandardMaterial; phase: number }[] = []
  const floaters: { mesh: THREE.Object3D; baseY: number; phase: number; speed: number }[] = []

  const screenTopY = 5.6 + screenH / 2

  // 1. 螢幕上方紅白嘉年華條紋雨棚（Low Poly 稜柱）
  const awningCount = 12
  const awningW = (screenW + 1.2) / awningCount
  for (let i = 0; i < awningCount; i++) {
    const color = i % 2 === 0 ? 0xe11d48 : 0xfef3c7
    const strip = new THREE.Mesh(new THREE.BoxGeometry(awningW - 0.03, 0.34, 1.05), toonMat(color, 0.5))
    const x = -(screenW + 1.2) / 2 + awningW * (i + 0.5)
    strip.position.set(x, screenTopY + 0.72, -4.45)
    strip.rotation.x = 0.28
    strip.castShadow = true
    group.add(strip)
  }

  // 2. 左右巨型旋轉 3D 金幣雕塑（置於兩側柱台上方）
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xb45309,
    emissiveIntensity: 0.25,
    roughness: 0.25,
    metalness: 0.55,
    flatShading: true,
  })
  const goldRimMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xd97706,
    emissiveIntensity: 0.3,
    roughness: 0.2,
    metalness: 0.65,
    flatShading: true,
  })
  const starMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: 0xfde047,
    emissiveIntensity: 0.45,
    roughness: 0.25,
    metalness: 0.3,
    flatShading: true,
  })

  for (const side of [-1, 1]) {
    const pedX = side * (screenW / 2 + 2.65)
    const pedZ = -2.1

    // 嘉年華紅金底座柱
    const pedBase = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, 1.8, 10), toonMat(0xbe123c, 0.5))
    pedBase.position.set(pedX, 0.9, pedZ)
    pedBase.castShadow = true
    pedBase.receiveShadow = true
    group.add(pedBase)

    const pedRing = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.1, 6, 16), goldRimMat)
    pedRing.rotation.x = Math.PI / 2
    pedRing.position.set(pedX, 1.82, pedZ)
    group.add(pedRing)

    // 巨型旋轉金幣
    const coinGroup = new THREE.Group()
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.18, 0.28, 16), goldMat)
    disc.rotation.x = Math.PI / 2
    disc.castShadow = true
    coinGroup.add(disc)

    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.16, 0.12, 8, 20), goldRimMat)
    coinGroup.add(rim)

    // 雙面中央立體八面體星徽
    for (const face of [-1, 1]) {
      const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), starMat)
      emblem.scale.set(1, 1, 0.35)
      emblem.position.z = face * 0.16
      coinGroup.add(emblem)
    }

    const baseY = 3.55
    coinGroup.position.set(pedX, baseY, pedZ)
    group.add(coinGroup)
    coins.push({ mesh: coinGroup, baseY, phase: side > 0 ? 0 : Math.PI * 0.7, speed: side > 0 ? 1.5 : -1.5 })
  }

  // 3. 左右上方弧形嘉年華彩燈串 + 三角旗
  for (const side of [-1, 1]) {
    const startX = side * (screenW / 2 + 0.5)
    const endX = side * (screenW / 2 + 4.8)
    const count = 7
    for (let i = 0; i < count; i++) {
      const u = i / (count - 1)
      const x = THREE.MathUtils.lerp(startX, endX, u)
      const sag = Math.sin(u * Math.PI) * 0.85
      const y = screenTopY + 0.35 - u * 0.65 - sag
      const z = -4.2 + u * 2.4

      const color = CARNIVAL_COLORS[(i + (side > 0 ? 3 : 0)) % CARNIVAL_COLORS.length]
      const mat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.8,
        roughness: 0.25,
      })
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.19, 8, 6), mat)
      bulb.position.set(x, y, z)
      group.add(bulb)
      bulbs.push({ mat, phase: i * 0.75 + (side > 0 ? 1.5 : 0) })

      // 交錯掛上 Low Poly 三角彩旗
      if (i > 0 && i < count - 1) {
        const flag = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.48, 3), toonMat(color, 0.55))
        flag.rotation.z = Math.PI
        flag.position.set(x, y - 0.34, z)
        group.add(flag)
      }
    }
  }

  // 4. 背景兩側漂浮小星星與小金幣（增加空間深度感）
  const floaterPositions: [number, number, number, boolean][] = [
    [-screenW / 2 - 1.4, 7.6, -3.6, true],
    [screenW / 2 + 1.4, 7.8, -3.6, true],
    [-screenW / 2 - 3.6, 5.8, -3.2, false],
    [screenW / 2 + 3.6, 6.1, -3.2, false],
    [-screenW / 2 - 0.8, 9.8, -4.1, false],
    [screenW / 2 + 0.8, 9.7, -4.1, false],
  ]
  floaterPositions.forEach(([x, y, z, isStar], idx) => {
    const mesh = isStar
      ? new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), starMat)
      : new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.1, 10), goldMat)
    if (!isStar) mesh.rotation.x = Math.PI / 2
    mesh.position.set(x, y, z)
    group.add(mesh)
    floaters.push({ mesh, baseY: y, phase: idx * 1.1, speed: 1.6 + (idx % 3) * 0.4 })
  })

  // 5. 嘉年華暖色聚光燈（讓金幣與前排動物更有節慶光澤）
  const leftSpot = new THREE.PointLight(0xfde047, 1.6, 22)
  leftSpot.position.set(-screenW / 2 - 1.2, 6.5, 2.5)
  const rightSpot = new THREE.PointLight(0xf472b6, 1.5, 22)
  rightSpot.position.set(screenW / 2 + 1.2, 6.5, 2.5)
  group.add(leftSpot, rightSpot)

  return {
    group,
    update(t: number) {
      for (const c of coins) {
        c.mesh.rotation.y = t * c.speed
        c.mesh.position.y = c.baseY + Math.sin(t * 2.4 + c.phase) * 0.22
      }
      for (const b of bulbs) {
        b.mat.emissiveIntensity = 0.4 + 0.65 * (0.5 + 0.5 * Math.sin(t * 5.2 + b.phase))
      }
      for (const f of floaters) {
        f.mesh.rotation.y = t * f.speed
        f.mesh.rotation.z = Math.sin(t * 1.8 + f.phase) * 0.25
        f.mesh.position.y = f.baseY + Math.sin(t * 2.1 + f.phase) * 0.28
      }
    },
  }
}
