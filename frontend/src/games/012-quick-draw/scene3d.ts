import * as THREE from 'three'
import type { PartyCharacter } from '@/sdk/three/characters'

function toonMat(color: number, roughness = 0.65, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: true,
  })
}

export interface PlayerRig {
  x: number
  z: number
  hat: THREE.Group
  gun: THREE.Group
  muzzleFlash: THREE.Mesh
  spotRing: THREE.MeshStandardMaterial
  winBeam: THREE.Mesh
  winBeamMat: THREE.MeshBasicMaterial
  gunRecoil: number
  flashTimer: number
  beamAlpha: number
}

export interface TumbleweedItem {
  mesh: THREE.Group
  speed: number
  dir: number
  z: number
  bouncePhase: number
  radius: number
}

export interface WesternSceneRefs {
  root: THREE.Group
  playerPositions: THREE.Vector3[]
  span: number
  streetHalfW: number
  sunHalo: THREE.Mesh
  drawSignalGroup: THREE.Group
  drawRing: THREE.Mesh
  drawFlare: THREE.Group
  bellMesh: THREE.Group
  clouds: { mesh: THREE.Group; speed: number }[]
  tumbleweeds: TumbleweedItem[]
  dustMotes: { mesh: THREE.Mesh; speed: number; baseY: number; phase: number }[]
  updateAmbient(dt: number, t: number, tension: number, drawAge: number | null): void
}

/**
 * 建立 Low Poly 3D 夕陽西部荒野小鎮街頭場景（動態適配 1～8 人決鬥陣型）。
 */
export function buildWesternScene(playerCount: number, random: () => number): WesternSceneRefs {
  const root = new THREE.Group()
  const n = Math.max(1, playerCount)
  const spacing = n <= 4 ? 2.55 : n <= 6 ? 2.15 : 1.9
  const span = (n - 1) * spacing
  const streetHalfW = Math.max(9.5, span * 0.5 + 4.4)
  const duelZ = 2.0

  // 1. 廣袤沙漠黃土地面
  const desert = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), toonMat(0xd98a4a, 0.92, 0.02))
  desert.rotation.x = -Math.PI / 2
  desert.position.y = -0.02
  desert.receiveShadow = true
  root.add(desert)

  // 中央壓實黃土主街道
  const road = new THREE.Mesh(new THREE.BoxGeometry(streetHalfW * 2 - 1.2, 0.08, 72), toonMat(0xc87438, 0.9, 0.02))
  road.position.set(0, -0.02, -16)
  road.receiveShadow = true
  root.add(road)

  // 街道車輪痕跡裝飾
  for (const rx of [-streetHalfW * 0.32, streetHalfW * 0.32]) {
    const rut = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.02, 56), toonMat(0xb3622b, 0.95))
    rut.position.set(rx, 0.025, -14)
    rut.receiveShadow = true
    root.add(rut)
  }

  // 決鬥白粉線
  const duelLine = new THREE.Mesh(new THREE.BoxGeometry(span + 3.4, 0.03, 0.18), toonMat(0xfef3c7, 0.8))
  duelLine.position.set(0, 0.025, duelZ + 0.9)
  duelLine.receiveShadow = true
  root.add(duelLine)

  // 兩旁木造人行棧道（Boardwalk）
  for (const side of [-1, 1]) {
    const walk = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.24, 52), toonMat(0x8c5327, 0.85))
    walk.position.set(side * (streetHalfW + 0.6), 0.1, -12)
    walk.receiveShadow = true
    walk.castShadow = true
    root.add(walk)
  }

  // 2. 遠方巨型落日與暖光暈（-Z 地平線）
  const sunGroup = new THREE.Group()
  sunGroup.position.set(0, 12.5, -78)
  const sunCore = new THREE.Mesh(
    new THREE.IcosahedronGeometry(11.5, 2),
    new THREE.MeshBasicMaterial({ color: 0xffe49e }),
  )
  sunGroup.add(sunCore)

  const sunHalo = new THREE.Mesh(
    new THREE.RingGeometry(11.8, 17.5, 28),
    new THREE.MeshBasicMaterial({
      color: 0xff9f43,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  )
  sunGroup.add(sunHalo)
  root.add(sunGroup)

  // 遠方紅土平頂山（Mesa / Butte）剪影
  const mesas: [number, number, number, number, number][] = [
    [-46, -64, 16, 13, 12],
    [-22, -70, 12, 8.5, 10],
    [26, -68, 14, 10, 11],
    [52, -62, 18, 15, 13],
    [0, -76, 11, 6.2, 8],
  ]
  for (const [mx, mz, mw, mh, md] of mesas) {
    const mesa = new THREE.Mesh(
      new THREE.CylinderGeometry(mw * 0.55, mw * 0.92, mh, 7),
      toonMat(0x9a4326, 0.92),
    )
    mesa.position.set(mx, mh * 0.5 - 0.5, mz)
    mesa.scale.z = md / mw
    root.add(mesa)
  }

  // 3. 兩側 Low Poly 西部木造建築群
  const bldgX = streetHalfW + 4.4
  // 左側：SALOON 酒館 + 一般商店 + 水塔
  root.add(createSaloon(-bldgX, -7.5, 1))
  root.add(createWesternBuilding(-bldgX - 0.6, -22, 1, 0x9c6639, 0x6b3e1e, 'BANK', 0xfacc15))
  root.add(createWesternBuilding(-bldgX + 0.2, 4.5, 1, 0x8b5a2b, 0x5c3416, 'HOTEL', 0xfde68a))
  root.add(createWaterTower(-bldgX - 3.5, -34))

  // 右側：SHERIFF 警長辦公室（附銅鐘塔） + 雜貨店
  const { group: sheriff, bellMesh } = createSheriffOffice(bldgX, -7.5, -1)
  root.add(sheriff)
  root.add(createWesternBuilding(bldgX + 0.5, -22, -1, 0xa86434, 0x6b3b1a, 'STORE', 0xfed7aa))
  root.add(createWesternBuilding(bldgX - 0.2, 4.5, -1, 0x8f5529, 0x593014, 'BARBER', 0xfef3c7))

  // 4. 仙人掌、木桶、圍欄與馬車輪點綴
  const cactusSpots: [number, number, number][] = [
    [-streetHalfW + 1.2, -29, 1.15],
    [streetHalfW - 1.1, -30, 1.05],
    [-streetHalfW - 1.5, -15, 0.9],
    [streetHalfW + 1.6, -15.5, 1.0],
    [-streetHalfW + 0.8, 9.5, 0.85],
    [streetHalfW - 0.9, 9.8, 0.95],
    [-26, -42, 1.4],
    [24, -44, 1.3],
    [-11, -46, 1.1],
    [13, -48, 1.2],
  ]
  for (const [cx, cz, sc] of cactusSpots) {
    root.add(createCactus(cx, cz, sc, random() * Math.PI * 2))
  }

  // 木桶與圍欄
  for (const side of [-1, 1]) {
    const fx = side * (streetHalfW - 0.8)
    root.add(createBarrel(fx, -2.5))
    root.add(createBarrel(fx - side * 0.7, -3.2, 0.88))
    root.add(createBarrel(fx, -14.2))
    root.add(createFence(side * (streetHalfW + 0.4), -31, 6.2))
    root.add(createHitchingPost(side * (streetHalfW - 0.9), -7.5))
    root.add(createWagonWheel(side * (streetHalfW - 0.6), 0.75, 1.2, side))
  }

  // 5. 夕陽雲朵
  const clouds: { mesh: THREE.Group; speed: number }[] = []
  for (let i = 0; i < 6; i++) {
    const cl = createSunsetCloud()
    cl.position.set(-48 + i * 20 + (random() - 0.5) * 6, 18 + (i % 3) * 3.5, -42 - (i % 2) * 18)
    root.add(cl)
    clouds.push({ mesh: cl, speed: 0.7 + random() * 0.6 })
  }

  // 6. 滾動的風滾草（Tumbleweeds）
  const tumbleweeds: TumbleweedItem[] = []
  for (let i = 0; i < 3; i++) {
    const radius = 0.55 + random() * 0.25
    const tw = createTumbleweed(radius)
    const dir = i % 2 === 0 ? 1 : -1
    const z = -6 - i * 8.5
    tw.position.set((random() - 0.5) * 28, radius, z)
    root.add(tw)
    tumbleweeds.push({
      mesh: tw,
      speed: 2.6 + random() * 1.8,
      dir,
      z,
      bouncePhase: random() * Math.PI * 2,
      radius,
    })
  }

  // 7. 飄動沙塵微粒
  const dustMotes: { mesh: THREE.Mesh; speed: number; baseY: number; phase: number }[] = []
  const moteGeo = new THREE.DodecahedronGeometry(0.08, 0)
  const moteMat = new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.45 })
  for (let i = 0; i < 24; i++) {
    const m = new THREE.Mesh(moteGeo, moteMat)
    const baseY = 0.4 + random() * 3.8
    m.position.set((random() - 0.5) * (streetHalfW * 2), baseY, -14 + random() * 20)
    root.add(m)
    dustMotes.push({
      mesh: m,
      speed: 1.5 + random() * 2.2,
      baseY,
      phase: random() * Math.PI * 2,
    })
  }

  // 8. 「拔槍！」天際金色巨型 3D 光環與太陽耀斑
  const drawSignalGroup = new THREE.Group()
  drawSignalGroup.position.set(0, 6.2, -16)
  drawSignalGroup.visible = false

  const drawRing = new THREE.Mesh(
    new THREE.TorusGeometry(4.6, 0.34, 10, 36),
    new THREE.MeshBasicMaterial({
      color: 0xffe066,
      transparent: true,
      opacity: 0.95,
    }),
  )
  drawSignalGroup.add(drawRing)

  const drawFlare = new THREE.Group()
  const rayGeo = new THREE.ConeGeometry(0.45, 7.2, 4)
  const rayMat = new THREE.MeshBasicMaterial({
    color: 0xfff3b0,
    transparent: true,
    opacity: 0.85,
  })
  for (let i = 0; i < 8; i++) {
    const ray = new THREE.Mesh(rayGeo, rayMat)
    const a = (i / 8) * Math.PI * 2
    ray.position.set(Math.cos(a) * 3.8, Math.sin(a) * 3.8, 0)
    ray.rotation.z = a - Math.PI / 2
    drawFlare.add(ray)
  }
  drawSignalGroup.add(drawFlare)
  root.add(drawSignalGroup)

  // 9. 1～8 位玩家決鬥站位座標
  const playerPositions: THREE.Vector3[] = []
  for (let i = 0; i < n; i++) {
    const x = n === 1 ? 0 : -span / 2 + i * spacing
    playerPositions.push(new THREE.Vector3(x, 0, duelZ))
  }

  return {
    root,
    playerPositions,
    span,
    streetHalfW,
    sunHalo,
    drawSignalGroup,
    drawRing,
    drawFlare,
    bellMesh,
    clouds,
    tumbleweeds,
    dustMotes,
    updateAmbient(dt, t, tension, drawAge) {
      // 落日光暈呼吸
      const haloScale = 1 + Math.sin(t * 2.2) * 0.04 + (drawAge !== null && drawAge < 0.4 ? (0.4 - drawAge) * 0.8 : 0)
      sunHalo.scale.setScalar(haloScale)

      // 雲朵緩慢飄動
      for (const c of clouds) {
        c.mesh.position.x += c.speed * dt
        if (c.mesh.position.x > 64) c.mesh.position.x = -64
      }

      // 風滾草滾動與微彈
      const windMult = 1 + tension * 0.45
      for (const tw of tumbleweeds) {
        tw.mesh.position.x += tw.dir * tw.speed * windMult * dt
        tw.mesh.rotation.z -= tw.dir * tw.speed * 1.4 * dt
        tw.mesh.rotation.x += 0.6 * dt
        tw.mesh.position.y = tw.radius + Math.abs(Math.sin(t * 4.2 + tw.bouncePhase)) * 0.28
        const limit = streetHalfW + 12
        if (tw.dir > 0 && tw.mesh.position.x > limit) tw.mesh.position.x = -limit
        if (tw.dir < 0 && tw.mesh.position.x < -limit) tw.mesh.position.x = limit
      }

      // 沙塵微粒橫飄
      for (const m of dustMotes) {
        m.mesh.position.x += m.speed * (1 + tension * 0.8) * dt
        m.mesh.position.y = m.baseY + Math.sin(t * 2.4 + m.phase) * 0.22
        if (m.mesh.position.x > streetHalfW + 4) m.mesh.position.x = -streetHalfW - 4
      }

      // 警長鐘塔銅鐘微擺（拔槍瞬間劇烈搖響！）
      if (drawAge !== null && drawAge < 1.2) {
        bellMesh.rotation.z = Math.sin(drawAge * 24) * 0.42 * (1 - drawAge / 1.2)
      } else {
        bellMesh.rotation.z = Math.sin(t * 1.6) * 0.04
      }

      // 拔槍金色 3D 光環與太陽耀斑爆發
      if (drawAge !== null && drawAge < 1.1) {
        drawSignalGroup.visible = true
        const p = Math.min(1, drawAge / 0.22)
        const ease = 1 - Math.pow(1 - p, 3)
        const fade = drawAge > 0.65 ? Math.max(0, (1.1 - drawAge) / 0.45) : 1
        drawRing.scale.setScalar(0.35 + ease * 1.45 + drawAge * 0.35)
        ;(drawRing.material as THREE.MeshBasicMaterial).opacity = 0.92 * fade
        drawFlare.rotation.z = drawAge * 2.2
        drawFlare.scale.setScalar(0.4 + ease * 1.15)
        drawFlare.children.forEach((c) => {
          ;((c as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.82 * fade
        })
      } else {
        drawSignalGroup.visible = false
      }
    },
  }
}

/**
 * 為每位動物選手裝配：3D 小牛仔帽、可愛 3D 玩具軟木塞槍、腳下彩色決鬥光圈與金色勝利光柱。
 */
export function attachWesternGear(
  scene: THREE.Scene,
  ch: PartyCharacter,
  pos: THREE.Vector3,
  hexColor: string,
): PlayerRig {
  const colorInt = new THREE.Color(hexColor).getHex()

  // 1. 尋找 PartyCharacter 內部的 headPivot 與 rightArmPivot，讓帽子跟頭動、玩具槍跟右手動
  let headPivot: THREE.Object3D | null = null
  let rightArmPivot: THREE.Object3D | null = null
  const bodyPivot = ch.root.children[0]
  if (bodyPivot) {
    for (const child of bodyPivot.children) {
      if (child.type === 'Group') {
        if (Math.abs(child.position.x) < 0.05 && child.position.y > 1.35) {
          headPivot = child
        } else if (child.position.x > 0.35 && child.position.y > 1.1) {
          rightArmPivot = child
        }
      }
    }
  }

  // 2. 可愛 3D 小牛仔帽
  const hat = createCowboyHat(colorInt)
  if (headPivot) {
    hat.position.set(0, 0.66, 0.02)
    hat.rotation.x = -0.08
    headPivot.add(hat)
  } else {
    hat.position.set(0, 2.14, 0)
    ch.root.add(hat)
  }

  // 3. 可愛 3D 玩具軟木塞槍（掛在右手前伸位置）
  const { gun, muzzleFlash } = createToyCorkGun(colorInt)
  if (rightArmPivot) {
    gun.position.set(0.06, -0.44, 0.16)
    gun.rotation.x = Math.PI / 2
    rightArmPivot.add(gun)
  } else {
    gun.position.set(0.54, 1.1, 0.4)
    ch.root.add(gun)
  }
  gun.visible = false

  // 4. 腳下決鬥發光站位圈
  const spotRingMat = new THREE.MeshStandardMaterial({
    color: colorInt,
    emissive: colorInt,
    emissiveIntensity: 0.35,
    roughness: 0.35,
  })
  const spotRing = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.07, 8, 20), spotRingMat)
  spotRing.rotation.x = Math.PI / 2
  spotRing.position.set(pos.x, 0.05, pos.z)
  scene.add(spotRing)

  // 5. 金色勝利光柱（該輪冠軍亮起）
  const winBeamMat = new THREE.MeshBasicMaterial({
    color: 0xffe066,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const winBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 1.05, 11, 14, 1, true), winBeamMat)
  winBeam.position.set(pos.x, 5.5, pos.z)
  winBeam.visible = false
  scene.add(winBeam)

  return {
    x: pos.x,
    z: pos.z,
    hat,
    gun,
    muzzleFlash,
    spotRing: spotRingMat,
    winBeam,
    winBeamMat,
    gunRecoil: 0,
    flashTimer: 0,
    beamAlpha: 0,
  }
}

function createCowboyHat(bandColor: number): THREE.Group {
  const g = new THREE.Group()
  const hatMat = toonMat(0x8c4a1c, 0.72)
  const darkMat = toonMat(0x6b3510, 0.75)
  const bandMat = toonMat(bandColor, 0.4)

  // 帽簷（微微上翹的橢圓盤）
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.72, 0.07, 10), hatMat)
  brim.scale.set(1.06, 1, 1.18)
  brim.castShadow = true
  g.add(brim)

  // 兩側翹邊造型
  for (const side of [-1, 1]) {
    const curl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.78), darkMat)
    curl.position.set(side * 0.58, 0.07, 0)
    curl.rotation.z = side * 0.42
    g.add(curl)
  }

  // 帽冠
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 0.36, 8), hatMat)
  crown.position.y = 0.2
  crown.castShadow = true
  g.add(crown)

  // 玩家專屬色帽帶 + 小金扣
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.43, 0.09, 8), bandMat)
  band.position.y = 0.08
  g.add(band)

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.06), toonMat(0xfacc15, 0.3, 0.4))
  buckle.position.set(0, 0.08, 0.41)
  g.add(buckle)

  return g
}

function createToyCorkGun(accentColor: number): { gun: THREE.Group; muzzleFlash: THREE.Mesh } {
  const gun = new THREE.Group()
  const woodMat = toonMat(0x9a5320, 0.7)
  const metalMat = toonMat(0xe2e8f0, 0.3, 0.45)
  const corkMat = toonMat(0xf59e0b, 0.75)
  const stripeMat = toonMat(accentColor, 0.45)

  // 木頭握把
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.24, 0.14), woodMat)
  grip.position.set(0, -0.1, -0.05)
  grip.rotation.x = 0.25
  gun.add(grip)

  // 玩具左輪轉輪
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.16, 7), stripeMat)
  drum.rotation.x = Math.PI / 2
  drum.position.set(0, 0.05, 0.06)
  gun.add(drum)

  // 亮銀色槍管
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 0.46, 7), metalMat)
  barrel.rotation.x = Math.PI / 2
  barrel.position.set(0, 0.09, 0.28)
  gun.add(barrel)

  // 可愛軟木塞槍口
  const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.06, 0.13, 7), corkMat)
  cork.rotation.x = Math.PI / 2
  cork.position.set(0, 0.09, 0.54)
  gun.add(cork)

  // 槍口星光閃焰
  const muzzleFlash = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.28, 0),
    new THREE.MeshBasicMaterial({ color: 0xfff3a1, transparent: true, opacity: 0.95 }),
  )
  muzzleFlash.position.set(0, 0.09, 0.72)
  muzzleFlash.visible = false
  gun.add(muzzleFlash)

  return { gun, muzzleFlash }
}

function createSignCanvas(title: string, bgColor: string, textColor: string): THREE.Mesh {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 80
  const g = c.getContext('2d')
  if (g) {
    g.fillStyle = bgColor
    g.fillRect(0, 0, 256, 80)
    g.strokeStyle = '#3b1d0a'
    g.lineWidth = 8
    g.strokeRect(4, 4, 248, 72)
    g.fillStyle = textColor
    g.font = '900 42px system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(title, 128, 42)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.35), new THREE.MeshBasicMaterial({ map: tex }))
}

function createSaloon(x: number, z: number, faceDir: number): THREE.Group {
  const g = createWesternBuilding(x, z, faceDir, 0xb5652e, 0x6e3716, 'SALOON', '#ffe066')
  // 經典西部雙開搖擺木門
  const doorMat = toonMat(0x7c3e16, 0.8)
  for (const dz of [-0.52, 0.52]) {
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.55, 0.85), doorMat)
    leaf.position.set(faceDir * 3.15, 1.35, dz)
    leaf.rotation.y = dz > 0 ? 0.22 : -0.22
    g.add(leaf)
  }
  return g
}

function createSheriffOffice(x: number, z: number, faceDir: number): { group: THREE.Group; bellMesh: THREE.Group } {
  const g = createWesternBuilding(x, z, faceDir, 0x9e5c31, 0x5c3014, 'SHERIFF', '#fef08a')

  // 屋頂小鐘塔
  const tower = new THREE.Group()
  tower.position.set(faceDir * 1.4, 7.6, 0)
  const postMat = toonMat(0x5c3014, 0.85)
  for (const px of [-0.75, 0.75]) {
    for (const pz of [-0.75, 0.75]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.1, 0.18), postMat)
      post.position.set(px, 1.05, pz)
      tower.add(post)
    }
  }
  const cap = new THREE.Mesh(new THREE.ConeGeometry(1.45, 1.1, 4), toonMat(0x4a2511, 0.85))
  cap.rotation.y = Math.PI / 4
  cap.position.y = 2.55
  tower.add(cap)

  // 金色銅鐘
  const bellMesh = new THREE.Group()
  bellMesh.position.set(0, 1.85, 0)
  const bellBody = new THREE.Mesh(
    new THREE.ConeGeometry(0.45, 0.75, 8),
    toonMat(0xfacc15, 0.28, 0.55),
  )
  bellBody.position.y = -0.35
  bellMesh.add(bellBody)
  const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 5), toonMat(0xb45309, 0.4, 0.4))
  clapper.position.y = -0.78
  bellMesh.add(clapper)
  tower.add(bellMesh)

  g.add(tower)
  return { group: g, bellMesh }
}

function createWesternBuilding(
  x: number,
  z: number,
  faceDir: number,
  wallHex: number,
  trimHex: number,
  signText: string,
  signColor: string | number,
): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0, z)

  const wallMat = toonMat(wallHex, 0.85)
  const trimMat = toonMat(trimHex, 0.85)
  const winMat = new THREE.MeshStandardMaterial({
    color: 0xffd166,
    emissive: 0xffa62b,
    emissiveIntensity: 0.55,
    roughness: 0.3,
  })

  // 主體木屋
  const body = new THREE.Mesh(new THREE.BoxGeometry(6.0, 6.2, 8.8), wallMat)
  body.position.y = 3.1
  body.castShadow = true
  body.receiveShadow = true
  g.add(body)

  // 西部特色加高假山牆立面（False Front）
  const facade = new THREE.Mesh(new THREE.BoxGeometry(0.45, 7.6, 9.0), wallMat)
  facade.position.set(faceDir * 2.95, 3.8, 0)
  facade.castShadow = true
  g.add(facade)

  // 山牆頂部橫樑
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 9.4), trimMat)
  cornice.position.set(faceDir * 3.05, 7.6, 0)
  g.add(cornice)

  // 門廊遮陽棚與木柱
  const awning = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 8.8), trimMat)
  awning.position.set(faceDir * 4.2, 3.45, 0)
  awning.rotation.z = -faceDir * 0.14
  awning.castShadow = true
  g.add(awning)

  for (const pz of [-3.8, -1.3, 1.3, 3.8]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.3, 0.22), trimMat)
    col.position.set(faceDir * 5.2, 1.65, pz)
    col.castShadow = true
    g.add(col)
  }

  // 發光窗戶（上下兩排）
  for (const wy of [2.0, 4.9]) {
    for (const wz of [-2.6, 2.6]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.25, 1.35), winMat)
      win.position.set(faceDir * 3.16, wy, wz)
      g.add(win)
    }
  }

  // 木門框
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.5, 1.9), trimMat)
  door.position.set(faceDir * 3.12, 1.25, 0)
  g.add(door)

  // 招牌
  const signHex = typeof signColor === 'number' ? `#${signColor.toString(16).padStart(6, '0')}` : signColor
  const sign = createSignCanvas(signText, '#59290d', signHex)
  sign.position.set(faceDir * 3.24, 6.45, 0)
  sign.rotation.y = faceDir > 0 ? Math.PI / 2 : -Math.PI / 2
  g.add(sign)

  return g
}

function createWaterTower(x: number, z: number): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  const wood = toonMat(0x7c451d, 0.85)
  for (const lx of [-1.2, 1.2]) {
    for (const lz of [-1.2, 1.2]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.28, 6.5, 0.28), wood)
      leg.position.set(lx, 3.25, lz)
      leg.castShadow = true
      g.add(leg)
    }
  }
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 3.2, 10), toonMat(0x9a5a2a, 0.82))
  tank.position.y = 7.8
  tank.castShadow = true
  g.add(tank)
  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.4, 1.5, 10), toonMat(0x5c3014, 0.85))
  roof.position.y = 10.1
  g.add(roof)
  return g
}

function createCactus(x: number, z: number, scale = 1, rotY = 0): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  g.scale.setScalar(scale)
  g.rotation.y = rotY
  const mat = toonMat(0x2f855a, 0.78)

  const trunk = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 2.2, 4, 7), mat)
  trunk.position.y = 1.35
  trunk.castShadow = true
  g.add(trunk)

  // 左側彎臂
  const armL1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.55, 4, 6), mat)
  armL1.rotation.z = Math.PI / 2
  armL1.position.set(-0.48, 1.35, 0)
  const armL2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.85, 4, 6), mat)
  armL2.position.set(-0.76, 1.82, 0)
  armL2.castShadow = true
  g.add(armL1, armL2)

  // 右側彎臂
  const armR1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.48, 4, 6), mat)
  armR1.rotation.z = Math.PI / 2
  armR1.position.set(0.45, 1.65, 0)
  const armR2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.65, 4, 6), mat)
  armR2.position.set(0.7, 2.02, 0)
  armR2.castShadow = true
  g.add(armR1, armR2)

  return g
}

function createBarrel(x: number, z: number, scale = 1): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  g.scale.setScalar(scale)
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 1.05, 8), toonMat(0x8c4a1c, 0.82))
  body.position.y = 0.52
  body.castShadow = true
  g.add(body)
  const hoopMat = toonMat(0x334155, 0.4, 0.5)
  for (const hy of [0.24, 0.8]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.035, 6, 12), hoopMat)
    hoop.rotation.x = Math.PI / 2
    hoop.position.y = hy
    g.add(hoop)
  }
  return g
}

function createFence(x: number, z: number, len: number): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  const wood = toonMat(0x7c451d, 0.88)
  for (const pz of [-len / 2, 0, len / 2]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.35, 0.2), wood)
    post.position.set(0, 0.68, pz)
    post.castShadow = true
    g.add(post)
  }
  for (const ry of [0.45, 1.02]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, len), wood)
    rail.position.set(0, ry, 0)
    g.add(rail)
  }
  return g
}

function createHitchingPost(x: number, z: number): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  const wood = toonMat(0x6b3a17, 0.85)
  for (const pz of [-1.4, 1.4]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.25, 6), wood)
    p.position.set(0, 0.62, pz)
    p.castShadow = true
    g.add(p)
  }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.1, 6), wood)
  bar.rotation.x = Math.PI / 2
  bar.position.y = 1.12
  g.add(bar)
  return g
}

function createWagonWheel(x: number, y: number, z: number, side: number): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, y, z)
  g.rotation.y = side * 0.28
  g.rotation.z = side * 0.14
  const wood = toonMat(0x783f18, 0.85)
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.07, 6, 14), wood)
  rim.rotation.y = Math.PI / 2
  rim.castShadow = true
  g.add(rim)
  for (let i = 0; i < 4; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.4, 0.07), wood)
    spoke.rotation.x = (i / 4) * Math.PI
    g.add(spoke)
  }
  return g
}

function createSunsetCloud(): THREE.Group {
  const g = new THREE.Group()
  const mat = toonMat(0xffccb0, 0.9)
  const parts: [number, number, number, number][] = [
    [0, 0, 0, 2.3],
    [-2.0, -0.3, 0.2, 1.65],
    [2.1, -0.25, -0.2, 1.75],
    [0.6, 0.75, 0.1, 1.45],
  ]
  for (const [x, y, z, r] of parts) {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), mat)
    m.position.set(x, y, z)
    m.scale.set(1.25, 0.62, 0.9)
    g.add(m)
  }
  return g
}

function createTumbleweed(radius: number): THREE.Group {
  const g = new THREE.Group()
  const mat = toonMat(0x9a6b35, 0.92)
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(radius, 0), mat)
  core.castShadow = true
  g.add(core)
  const twigMat = toonMat(0x784e22, 0.92)
  for (let i = 0; i < 4; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.92, 0.055, 5, 8), twigMat)
    ring.rotation.set(i * 0.8, i * 1.1, i * 0.5)
    g.add(ring)
  }
  return g
}
