import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'

function toonMat(color: number, roughness = 0.55, metalness = 0.06) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

export interface ChefStation {
  playerId: string
  x: number
  z: number
  boardPos: THREE.Vector3
  ingredientGroup: THREE.Group
  chefHat: THREE.Group
  bounce: number
  lightHold: number
}

interface FxPiece {
  mesh: THREE.Mesh
  vx: number
  vy: number
  vz: number
  rx: number
  ry: number
  rz: number
  life: number
  maxLife: number
  gravity: number
  kind: 'slice' | 'smoke'
  baseScale: number
}

interface SteamPuff {
  mesh: THREE.Mesh
  baseX: number
  baseY: number
  baseZ: number
  phase: number
  speed: number
}

export interface KitchenStageRefs {
  stage: three.ShowStageRefs
  stations: Map<string, ChefStation>
  span: number
  triggerHit(playerId: string, lane: number, isPerfect: boolean): void
  triggerMiss(playerId: string): void
  update(dt: number, elapsed: number, beatPulse: number): void
  dispose(): void
}

const SLICE_COLORS = [
  [0xf97316, 0xef4444, 0x4ade80], // lane 0 切：胡蘿蔔、番茄、青椒片
  [0xfde047, 0xfb923c, 0x86efac], // lane 1 攪：濃湯金光與蔬果丁
  [0xfacc15, 0xfffbeb, 0xf87171], // lane 2 翻：煎蛋與香料
]

/** 建立可愛 3D 白色廚師帽 */
function createChefHat(accentHex: string): THREE.Group {
  const hat = new THREE.Group()
  const whiteMat = toonMat(0xffffff, 0.45)
  const ribbonMat = toonMat(new THREE.Color(accentHex).getHex(), 0.4)

  // 帽帶底座
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.2, 10), whiteMat)
  band.position.y = 0.1
  band.castShadow = true
  hat.add(band)

  // 玩家專屬色緞帶
  const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.335, 0.345, 0.06, 10), ribbonMat)
  ribbon.position.y = 0.05
  hat.add(ribbon)

  // 蓬鬆雲朵帽頂（中央主球 + 周圍 4 顆小蓬球）
  const centerPuff = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 1), whiteMat)
  centerPuff.position.set(0, 0.36, 0)
  centerPuff.scale.set(1.05, 0.88, 1.05)
  centerPuff.castShadow = true
  hat.add(centerPuff)

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4
    const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(0.19, 0), whiteMat)
    puff.position.set(Math.cos(a) * 0.2, 0.31, Math.sin(a) * 0.2)
    puff.castShadow = true
    hat.add(puff)
  }

  return hat
}

/** 建立砧板上的立體 3D 食材組（胡蘿蔔 + 番茄 + 小平底鍋） */
function createStationIngredients(): THREE.Group {
  const g = new THREE.Group()

  // 胡蘿蔔
  const carrot = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.34, 6), toonMat(0xf97316, 0.5))
  carrot.rotation.z = Math.PI / 2 - 0.15
  carrot.position.set(-0.22, 0.09, 0.04)
  carrot.castShadow = true
  g.add(carrot)

  const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 5), toonMat(0x22c55e, 0.6))
  leaf.rotation.z = -Math.PI / 2
  leaf.position.set(-0.42, 0.11, 0.04)
  g.add(leaf)

  // 紅番茄
  const tomato = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 1), toonMat(0xef4444, 0.35))
  tomato.position.set(0.06, 0.11, -0.05)
  tomato.castShadow = true
  g.add(tomato)

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.06, 5), toonMat(0x16a34a, 0.6))
  stem.position.set(0.06, 0.22, -0.05)
  g.add(stem)

  // 迷你煎鍋
  const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.07, 10), toonMat(0x334155, 0.35, 0.35))
  pan.position.set(0.32, 0.06, 0.03)
  pan.castShadow = true
  g.add(pan)

  const eggWhite = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.02, 8), toonMat(0xffffff, 0.3))
  eggWhite.position.set(0.32, 0.1, 0.03)
  g.add(eggWhite)

  const yolk = new THREE.Mesh(new THREE.SphereGeometry(0.055, 7, 5), toonMat(0xfacc15, 0.25))
  yolk.scale.set(1, 0.6, 1)
  yolk.position.set(0.32, 0.12, 0.03)
  g.add(yolk)

  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.05), toonMat(0x78350f, 0.7))
  handle.position.set(0.52, 0.08, 0.03)
  g.add(handle)

  return g
}

/** 建立舞台兩側 3D 料理鍋爐 */
function createCookingPot(x: number, z: number, soupColor: number, steams: SteamPuff[], phaseOffset: number): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0, z)

  // 磚造爐台底座
  const stove = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.32, 1.1, 10), toonMat(0x78350f, 0.8))
  stove.position.y = 0.55
  stove.castShadow = true
  stove.receiveShadow = true
  g.add(stove)

  // 爐火橘紅發光口
  const fireMat = new THREE.MeshStandardMaterial({
    color: 0xff6b00,
    emissive: 0xff5500,
    emissiveIntensity: 0.9,
    roughness: 0.3,
  })
  const fire = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.42, 0.2), fireMat)
  fire.position.set(0, 0.45, 1.16)
  g.add(fire)

  // 大鐵鍋
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.92, 1.05, 12), toonMat(0x1e293b, 0.4, 0.35))
  pot.position.y = 1.6
  pot.castShadow = true
  g.add(pot)

  // 金色鍋緣與雙耳
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.07, 6, 18), toonMat(0xfacc15, 0.35, 0.3))
  rim.rotation.x = Math.PI / 2
  rim.position.y = 2.12
  g.add(rim)

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.05, 6, 10), toonMat(0xfacc15, 0.35, 0.3))
    ear.position.set(side * 1.12, 1.85, 0)
    g.add(ear)
  }

  // 滾燙濃湯表面
  const soup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.98, 0.98, 0.06, 12),
    new THREE.MeshStandardMaterial({ color: soupColor, emissive: soupColor, emissiveIntensity: 0.22, roughness: 0.25 }),
  )
  soup.position.y = 2.08
  g.add(soup)

  // 飄升白色熱氣球
  const steamGeo = new THREE.DodecahedronGeometry(0.24, 0)
  for (let i = 0; i < 4; i++) {
    const sm = new THREE.Mesh(
      steamGeo,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, transparent: true, opacity: 0.55 }),
    )
    const bx = x + (i - 1.5) * 0.28
    const bz = z + ((i % 2) - 0.5) * 0.24
    sm.position.set(bx, 2.5 + i * 0.45, bz)
    steams.push({ mesh: sm, baseX: bx, baseY: 2.35, baseZ: bz, phase: phaseOffset + i * 1.4, speed: 0.75 + i * 0.12 })
  }

  return g
}

/** 建立新鮮蔬菜籃（胡蘿蔔 / 番茄 / 高麗菜） */
function createVeggieBasket(x: number, z: number): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0, z)

  const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.72, 0.78, 10), toonMat(0xb45309, 0.85))
  basket.position.y = 0.39
  basket.castShadow = true
  basket.receiveShadow = true
  g.add(basket)

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.08, 6, 14), toonMat(0xd97706, 0.75))
  rim.rotation.x = Math.PI / 2
  rim.position.y = 0.78
  g.add(rim)

  // 翠綠高麗菜
  for (const [cx, cz, r] of [
    [-0.28, -0.15, 0.34],
    [0.25, -0.2, 0.3],
  ]) {
    const cab = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), toonMat(0x22c55e, 0.65))
    cab.position.set(cx, 0.86, cz)
    cab.castShadow = true
    g.add(cab)
  }

  // 鮮紅番茄
  for (const [tx, tz] of [
    [-0.1, 0.32],
    [0.34, 0.2],
    [-0.4, 0.22],
  ]) {
    const tom = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2, 1), toonMat(0xef4444, 0.35))
    tom.position.set(tx, 0.85, tz)
    tom.castShadow = true
    g.add(tom)
  }

  // 橘色胡蘿蔔斜插出來
  for (let i = 0; i < 3; i++) {
    const car = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.68, 6), toonMat(0xf97316, 0.5))
    car.position.set(-0.05 + i * 0.2, 1.02, -0.05 + (i % 2) * 0.14)
    car.rotation.z = -0.35 + i * 0.32
    car.rotation.x = 0.2
    car.castShadow = true
    g.add(car)
  }

  return g
}

/** 建立木質廚房置物架（調味罐與餐盤） */
function createKitchenShelf(x: number, z: number, rotY: number): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  g.rotation.y = rotY

  const woodMat = toonMat(0x92400e, 0.8)
  const plankMat = toonMat(0xd97706, 0.72)

  // 四根柱子
  for (const sx of [-0.95, 0.95]) {
    for (const sz of [-0.32, 0.32]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.2, 0.12), woodMat)
      post.position.set(sx, 1.6, sz)
      post.castShadow = true
      g.add(post)
    }
  }

  // 三層層板
  const jarColors = [0xff4d6d, 0xfacc15, 0x38bdf8, 0x4ade80, 0xf97316]
  for (let lvl = 0; lvl < 3; lvl++) {
    const py = 0.75 + lvl * 1.05
    const plank = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.1, 0.78), plankMat)
    plank.position.y = py
    plank.castShadow = true
    plank.receiveShadow = true
    g.add(plank)

    // 擺放調味罐或白瓷盤
    if (lvl === 1) {
      for (let k = 0; k < 4; k++) {
        const jar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.15, 0.34, 8),
          toonMat(jarColors[(k + lvl) % jarColors.length], 0.35),
        )
        jar.position.set(-0.65 + k * 0.44, py + 0.22, 0)
        jar.castShadow = true
        g.add(jar)
      }
    } else {
      for (let k = 0; k < 3; k++) {
        const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.08, 10), toonMat(0xf8fafc, 0.3))
        plate.position.set(-0.6 + k * 0.6, py + 0.09, 0)
        plate.castShadow = true
        g.add(plate)
      }
    }
  }

  return g
}

/**
 * 建立 019 節奏廚房專屬 3D 歡樂綜藝舞台
 */
export function buildKitchenStage(players: RosterPlayer[], random: () => number): KitchenStageRefs {
  const stage = three.buildShowStage(players, {
    floorColor: 0x7c3f1d,
    wallColor: 0x9a3412,
    screenW: 15.0,
    screenH: 8.2,
  })
  const root = stage.root

  // ── 1. 每位大廚戴上 3D 白色廚師帽 + 專屬木質砧板台與 3D 食材 ──
  const stations = new Map<string, ChefStation>()
  const n = Math.max(1, players.length)
  const span = Math.min(13.5, Math.max(3.6, (n - 1) * 2.15))

  const boardMat = toonMat(0xeab676, 0.68)
  const boardEdgeMat = toonMat(0xb45309, 0.78)

  players.forEach((p, i) => {
    const t = n === 1 ? 0.5 : i / (n - 1)
    const x = (t - 0.5) * span
    const arcZ = 1.6 + Math.abs(t - 0.5) * 1.4

    const ch = stage.chars.get(p.id)
    const chefHat = createChefHat(p.hex)
    chefHat.position.set(0, 2.08, 0)
    if (ch) {
      ch.root.add(chefHat)
    }

    // 木質料理砧板（覆蓋於搶答台桌面 y = 0.96）
    const boardGroup = new THREE.Group()
    boardGroup.position.set(x, 0.99, arcZ + 0.95)
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.09, 0.58), boardMat)
    board.castShadow = true
    board.receiveShadow = true
    boardGroup.add(board)

    const border = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.04, 0.62), boardEdgeMat)
    border.position.y = -0.04
    boardGroup.add(border)

    const ingredientGroup = createStationIngredients()
    ingredientGroup.position.y = 0.04
    boardGroup.add(ingredientGroup)

    root.add(boardGroup)

    stations.set(p.id, {
      playerId: p.id,
      x,
      z: arcZ,
      boardPos: new THREE.Vector3(x, 1.15, arcZ + 0.95),
      ingredientGroup,
      chefHat,
      bounce: 0,
      lightHold: 0,
    })
  })

  // ── 2. 舞台兩側 3D 廚房道具佈置（料理鍋爐、新鮮蔬菜籃、木架、氣球柱）──
  const steams: SteamPuff[] = []
  const steamGroup = new THREE.Group()
  root.add(steamGroup)

  root.add(createCookingPot(-9.2, -0.8, 0xf59e0b, steams, 0))
  root.add(createCookingPot(9.2, -0.8, 0xef4444, steams, 2.4))
  for (const s of steams) steamGroup.add(s.mesh)

  root.add(createVeggieBasket(-8.6, 2.2))
  root.add(createVeggieBasket(8.6, 2.2))

  root.add(createKitchenShelf(-10.4, -3.4, 0.42))
  root.add(createKitchenShelf(10.4, -3.4, -0.42))

  // 前側左右兩翼額外氣球柱
  root.add(three.createBalloonPost(-10.2, 3.6, 1))
  root.add(three.createBalloonPost(10.2, 3.6, 4))

  // ── 3. 3D 食材切片與焦煙粒子池 ──
  const fxGroup = new THREE.Group()
  root.add(fxGroup)
  const fxPool: FxPiece[] = []
  const sliceGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.045, 7)
  const smokeGeo = new THREE.DodecahedronGeometry(0.2, 0)

  const spawnSlices = (pos: THREE.Vector3, lane: number, isPerfect: boolean) => {
    const palette = SLICE_COLORS[lane % SLICE_COLORS.length]
    const count = isPerfect ? 8 : 5
    for (let i = 0; i < count; i++) {
      const col = palette[Math.floor(random() * palette.length)]
      const mat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: isPerfect ? col : 0x000000,
        emissiveIntensity: isPerfect ? 0.25 : 0,
        roughness: 0.45,
        flatShading: true,
      })
      const mesh = new THREE.Mesh(sliceGeo, mat)
      mesh.position.set(pos.x + (random() - 0.5) * 0.45, pos.y + 0.12, pos.z + (random() - 0.5) * 0.25)
      fxGroup.add(mesh)
      const a = random() * Math.PI * 2
      const sp = 1.4 + random() * 2.4
      fxPool.push({
        mesh,
        vx: Math.cos(a) * sp,
        vy: 3.4 + random() * 2.6,
        vz: Math.sin(a) * sp * 0.8 + 0.6,
        rx: (random() - 0.5) * 14,
        ry: (random() - 0.5) * 14,
        rz: (random() - 0.5) * 14,
        life: 0,
        maxLife: 0.62 + random() * 0.25,
        gravity: -11.5,
        kind: 'slice',
        baseScale: isPerfect ? 1.15 : 0.9,
      })
    }
  }

  const spawnBlackSmoke = (pos: THREE.Vector3) => {
    for (let i = 0; i < 6; i++) {
      const shade = i % 2 === 0 ? 0x1f2937 : 0x374151
      const mat = new THREE.MeshStandardMaterial({
        color: shade,
        roughness: 0.95,
        transparent: true,
        opacity: 0.88,
        flatShading: true,
      })
      const mesh = new THREE.Mesh(smokeGeo, mat)
      mesh.position.set(pos.x + (random() - 0.5) * 0.42, pos.y + 0.1, pos.z + (random() - 0.5) * 0.25)
      fxGroup.add(mesh)
      fxPool.push({
        mesh,
        vx: (random() - 0.5) * 0.9,
        vy: 1.5 + random() * 1.4,
        vz: (random() - 0.5) * 0.7,
        rx: (random() - 0.5) * 3,
        ry: (random() - 0.5) * 3,
        rz: 0,
        life: 0,
        maxLife: 0.75 + random() * 0.3,
        gravity: 0.5,
        kind: 'smoke',
        baseScale: 0.75 + random() * 0.55,
      })
    }
  }

  return {
    stage,
    stations,
    span,
    triggerHit(playerId, lane, isPerfect) {
      const st = stations.get(playerId)
      if (!st) return
      st.bounce = 1
      st.lightHold = 0.42
      const lamp = stage.deskLights.get(playerId)
      if (lamp) {
        const col = isPerfect ? 0xffd23f : 0x3ddc84
        lamp.color.setHex(col)
        lamp.emissive.setHex(col)
        lamp.emissiveIntensity = 1.25
      }
      spawnSlices(st.boardPos, lane, isPerfect)
    },
    triggerMiss(playerId) {
      const st = stations.get(playerId)
      if (!st) return
      st.lightHold = 0.48
      const lamp = stage.deskLights.get(playerId)
      if (lamp) {
        lamp.color.setHex(0xff4d6d)
        lamp.emissive.setHex(0xff4d6d)
        lamp.emissiveIntensity = 1.15
      }
      spawnBlackSmoke(st.boardPos)
    },
    update(dt, elapsed, beatPulse) {
      stage.updateAmbient(dt, elapsed)

      // 鍋爐熱氣緩慢上升循環
      for (const s of steams) {
        const cycle = (elapsed * s.speed + s.phase) % 1
        s.mesh.position.set(
          s.baseX + Math.sin(elapsed * 2.2 + s.phase) * 0.18,
          s.baseY + cycle * 2.1,
          s.baseZ + Math.cos(elapsed * 1.8 + s.phase) * 0.12,
        )
        const sc = 0.55 + cycle * 1.15
        s.mesh.scale.setScalar(sc)
        ;(s.mesh.material as THREE.MeshStandardMaterial).opacity = Math.max(0, 0.55 * (1 - cycle))
      }

      // 各大廚砧板食材彈跳、廚師帽律動與燈號復原
      stations.forEach((st) => {
        if (st.bounce > 0) {
          st.bounce = Math.max(0, st.bounce - dt * 4.2)
        }
        const hop = Math.sin(st.bounce * Math.PI) * 0.24
        st.ingredientGroup.position.y = 0.04 + hop
        st.ingredientGroup.rotation.y = Math.sin(st.bounce * Math.PI) * 0.35

        // 廚師帽隨節拍與動畫微幅彈動
        st.chefHat.position.y = 2.08 + beatPulse * 0.06 + hop * 0.5

        if (st.lightHold > 0) {
          st.lightHold = Math.max(0, st.lightHold - dt)
          if (st.lightHold === 0) {
            const lamp = stage.deskLights.get(st.playerId)
            const ch = stage.chars.get(st.playerId)
            if (lamp && ch) {
              lamp.color.setHex(0xffffff)
              lamp.emissive.set(ch.player.hex)
              lamp.emissiveIntensity = 0.45
            }
          }
        }
      })

      // 更新 3D 食材切片與焦煙
      for (let i = fxPool.length - 1; i >= 0; i--) {
        const p = fxPool[i]
        p.life += dt
        if (p.life >= p.maxLife) {
          fxGroup.remove(p.mesh)
          ;(p.mesh.material as THREE.Material).dispose()
          fxPool.splice(i, 1)
          continue
        }
        p.vy += p.gravity * dt
        p.mesh.position.x += p.vx * dt
        p.mesh.position.y = Math.max(0.2, p.mesh.position.y + p.vy * dt)
        p.mesh.position.z += p.vz * dt
        p.mesh.rotation.x += p.rx * dt
        p.mesh.rotation.y += p.ry * dt
        p.mesh.rotation.z += p.rz * dt

        const ratio = p.life / p.maxLife
        if (p.kind === 'smoke') {
          p.mesh.scale.setScalar(p.baseScale * (0.65 + ratio * 1.45))
          ;(p.mesh.material as THREE.MeshStandardMaterial).opacity = Math.max(0, 0.85 * (1 - ratio))
        } else {
          const s = p.baseScale * (ratio > 0.7 ? (1 - ratio) / 0.3 : 1)
          p.mesh.scale.setScalar(Math.max(0.01, s))
        }
      }
    },
    dispose() {
      for (const p of fxPool) {
        fxGroup.remove(p.mesh)
        ;(p.mesh.material as THREE.Material).dispose()
      }
      fxPool.length = 0
      sliceGeo.dispose()
      smokeGeo.dispose()
    },
  }
}
