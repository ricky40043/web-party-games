import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import type { Light } from './logic'

export const TRACK_LEN = 36
export const LANE_W = 2.4
export const ROBOT_X = TRACK_LEN + 5.8

const FLAG_COLORS = [0xff4d6d, 0xffd23f, 0x38bdf8, 0x4ade80, 0xff8c1a, 0xc084fc]
const CROWD_COLORS = [0xff595e, 0xffca3a, 0x8ac926, 0x1982c4, 0x6a4c93, 0xff924c, 0xf72585, 0x4cc9f0]
const LANE_TINTS = [0xfef2f2, 0xfefce8, 0xf0fdf4, 0xeff6ff, 0xfaf5ff, 0xfff7ed, 0xecfeff, 0xfdf2f8]

function mat(color: number, roughness = 0.7, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

export interface RobotRefs {
  root: THREE.Group
  headPivot: THREE.Group
  leftArmPivot: THREE.Group
  rightArmPivot: THREE.Group
  redMat: THREE.MeshStandardMaterial
  yellowMat: THREE.MeshStandardMaterial
  greenMat: THREE.MeshStandardMaterial
  eyeMat: THREE.MeshStandardMaterial
  antennaMat: THREE.MeshStandardMaterial
  baseRingMat: THREE.MeshStandardMaterial
  laserGroup: THREE.Group
  laserMat: THREE.MeshBasicMaterial
  spotLight: THREE.PointLight
  headYaw: number
}

export interface ParkSceneRefs {
  root: THREE.Group
  laneZ: number[]
  trackWidth: number
  robot: RobotRefs
  spectators: { mesh: THREE.Object3D; baseY: number; phase: number }[]
  flags: { mesh: THREE.Object3D; phase: number }[]
  clouds: { mesh: THREE.Object3D; speed: number }[]
  alertIcons: Map<string, THREE.Group>
  updateLight(light: Light, dt: number, t: number): void
  updateAmbient(dt: number, t: number, excited: boolean): void
}

/**
 * 建立 017 紅綠燈專屬 Low Poly 3D 陽光公園木頭人賽道與巨型紅綠燈號誌機器人。
 * 依玩家人數（1～8）動態調整跑道寬度與周圍設施，保持畫面緊湊飽滿。
 */
export function buildParkScene(players: RosterPlayer[], random: () => number): ParkSceneRefs {
  const root = new THREE.Group()
  const lanes = Math.max(1, Math.min(8, players.length))
  const trackWidth = lanes * LANE_W
  const halfW = trackWidth / 2
  const laneZ: number[] = []
  for (let i = 0; i < lanes; i++) {
    laneZ.push(-halfW + LANE_W * (i + 0.5))
  }

  // ── 1. 陽光公園雙色草地 ──
  const grassBase = new THREE.Mesh(new THREE.PlaneGeometry(220, 180), mat(0x4ade80, 0.92))
  grassBase.rotation.x = -Math.PI / 2
  grassBase.position.set(TRACK_LEN * 0.5, -0.08, 0)
  grassBase.receiveShadow = true
  root.add(grassBase)

  const stripeMat = mat(0x22c55e, 0.92)
  for (let x = -30; x <= TRACK_LEN + 42; x += 6) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(3, 150), stripeMat)
    strip.rotation.x = -Math.PI / 2
    strip.position.set(x, -0.07, 0)
    strip.receiveShadow = true
    root.add(strip)
  }

  // ── 2. 1～8 條彩色木頭人賽道 ──
  const trackLenFull = TRACK_LEN + 10
  const trackBase = new THREE.Mesh(new THREE.BoxGeometry(trackLenFull, 0.14, trackWidth + 1.0), mat(0xf8fafc, 0.65))
  trackBase.position.set(TRACK_LEN * 0.5 + 1, -0.02, 0)
  trackBase.receiveShadow = true
  root.add(trackBase)

  for (let i = 0; i < lanes; i++) {
    const p = players[i]
    const tintColor = p
      ? new THREE.Color(p.hex).lerp(new THREE.Color(0xffffff), 0.62)
      : new THREE.Color(LANE_TINTS[i % LANE_TINTS.length])
    const laneMesh = new THREE.Mesh(
      new THREE.BoxGeometry(trackLenFull - 0.6, 0.03, LANE_W - 0.14),
      new THREE.MeshStandardMaterial({ color: tintColor, roughness: 0.78, flatShading: true }),
    )
    laneMesh.position.set(TRACK_LEN * 0.5 + 1, 0.055, laneZ[i])
    laneMesh.receiveShadow = true
    root.add(laneMesh)

    // 跑道號碼貼片
    const numMesh = createLaneNumberMesh(i + 1)
    numMesh.position.set(1.8, 0.08, laneZ[i])
    root.add(numMesh)
  }

  // 白色分道線與緣石
  const lineMat = mat(0xffffff, 0.45)
  for (let i = 0; i <= lanes; i++) {
    const z = -halfW + i * LANE_W
    const line = new THREE.Mesh(new THREE.BoxGeometry(trackLenFull - 0.8, 0.03, 0.1), lineMat)
    line.position.set(TRACK_LEN * 0.5 + 1, 0.062, z)
    line.receiveShadow = true
    root.add(line)
  }

  const curbMat = mat(0xfef08a, 0.5)
  for (const side of [-1, 1]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(trackLenFull + 0.4, 0.22, 0.34), curbMat)
    curb.position.set(TRACK_LEN * 0.5 + 1, 0.08, side * (halfW + 0.62))
    curb.castShadow = true
    curb.receiveShadow = true
    root.add(curb)
  }

  // 起跑白線
  const startLine = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.035, trackWidth), lineMat)
  startLine.position.set(0.45, 0.066, 0)
  root.add(startLine)

  // 中段距離刻度線（1/4、1/2、3/4）
  const dashMat = mat(0xfacc15, 0.5)
  for (const frac of [0.25, 0.5, 0.75]) {
    const dash = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, trackWidth), dashMat)
    dash.position.set(TRACK_LEN * frac, 0.064, 0)
    root.add(dash)
  }

  // 黑白棋盤格終點線
  const finishLine = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, trackWidth),
    new THREE.MeshStandardMaterial({ map: createCheckerTexture(), roughness: 0.5 }),
  )
  finishLine.rotation.x = -Math.PI / 2
  finishLine.position.set(TRACK_LEN, 0.082, 0)
  finishLine.receiveShadow = true
  root.add(finishLine)

  // 終點雙側派對彩球門柱（無橫樑，避免擋住後方巨型紅綠燈機器人）
  for (const side of [-1, 1]) {
    const z = side * (halfW + 1.15)
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 4.4, 8), mat(0xef4444, 0.45))
    pillar.position.set(TRACK_LEN, 2.2, z)
    pillar.castShadow = true
    root.add(pillar)

    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.6, 8), mat(0xffffff, 0.4))
    stripe.position.set(TRACK_LEN, 2.2, z)
    root.add(stripe)

    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.46, 8, 6), mat(0xfacc15, 0.35, 0.2))
    cap.position.set(TRACK_LEN, 4.55, z)
    cap.castShadow = true
    root.add(cap)
  }

  // ── 3. 公園觀眾圍欄、歡呼觀眾與派對彩旗（遠側 -Z，近側保持暢通不擋鏡頭）──
  const fenceZ = -(halfW + 2.1)
  const postMat = mat(0xf8fafc, 0.5)
  const railMat = mat(0xe2e8f0, 0.55)
  for (let x = -4; x <= TRACK_LEN + 8; x += 3.2) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.35, 0.22), postMat)
    post.position.set(x, 0.68, fenceZ)
    post.castShadow = true
    root.add(post)
  }
  for (const ry of [0.45, 1.05]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(TRACK_LEN + 13, 0.14, 0.12), railMat)
    rail.position.set(TRACK_LEN * 0.5 + 2, ry, fenceZ)
    rail.castShadow = true
    root.add(rail)
  }

  // 遠側派對彩旗串
  const flags: { mesh: THREE.Object3D; phase: number }[] = []
  const flagGeo = new THREE.ConeGeometry(0.42, 0.85, 3)
  const flagZ = -(halfW + 3.1)
  for (let x = -4; x <= TRACK_LEN + 8; x += 8) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.2, 6), postMat)
    pole.position.set(x, 2.1, flagZ)
    pole.castShadow = true
    root.add(pole)
  }
  for (let x = -3; x <= TRACK_LEN + 7; x += 1.5) {
    const c = FLAG_COLORS[Math.abs(Math.floor(x)) % FLAG_COLORS.length]
    const pennant = new THREE.Mesh(flagGeo, mat(c, 0.5))
    pennant.rotation.x = Math.PI
    pennant.position.set(x, 3.8 - Math.sin(((x + 4) / 8) * Math.PI) * 0.28, flagZ)
    root.add(pennant)
    flags.push({ mesh: pennant, phase: x * 0.45 })
  }

  // 圍欄後方可愛公園觀眾
  const spectators: { mesh: THREE.Object3D; baseY: number; phase: number }[] = []
  const headGeo = new THREE.DodecahedronGeometry(0.32, 0)
  const bodyGeo = new THREE.CylinderGeometry(0.24, 0.32, 0.72, 6)
  for (let x = -2; x <= TRACK_LEN + 4; x += 2.6) {
    if (random() < 0.2) continue
    const fan = new THREE.Group()
    const shirt = CROWD_COLORS[Math.floor(random() * CROWD_COLORS.length)]
    const body = new THREE.Mesh(bodyGeo, mat(shirt, 0.6))
    body.position.y = 0.36
    const head = new THREE.Mesh(headGeo, mat(0xfde68a, 0.65))
    head.position.y = 0.94
    fan.add(body, head)
    const baseY = 0
    fan.position.set(x + (random() - 0.5) * 0.5, baseY, -(halfW + 3.4 + random() * 1.4))
    fan.castShadow = true
    root.add(fan)
    spectators.push({ mesh: fan, baseY, phase: random() * Math.PI * 2 })
  }

  // ── 4. Low Poly 公園樹木與派對氣球柱（使用共用 createTree / createBalloonPost）──
  for (let x = -10; x <= TRACK_LEN + 18; x += 6.5) {
    root.add(three.createTree(x + (random() - 0.5) * 2, -(halfW + 7.2 + random() * 5.5), 1.0 + random() * 0.55))
  }
  // 終點後方左右兩側樹木與氣球柱（襯托巨型號誌機器人）
  root.add(three.createBalloonPost(ROBOT_X - 0.5, -(halfW + 2.8), 0))
  root.add(three.createBalloonPost(ROBOT_X - 0.5, halfW + 2.8, 3))
  root.add(three.createTree(ROBOT_X + 6.5, -(halfW + 5.0), 1.35))
  root.add(three.createTree(ROBOT_X + 7.5, halfW + 5.2, 1.25))
  root.add(three.createTree(ROBOT_X + 9.0, 0, 1.45))

  // 近側外圍花叢（矮小不擋視線）
  for (let x = -2; x <= TRACK_LEN + 4; x += 5.5) {
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.6, 0), mat(0x16a34a, 0.78))
    bush.position.set(x, 0.36, halfW + 3.2)
    bush.scale.set(1.3, 0.7, 0.9)
    bush.castShadow = true
    root.add(bush)
    const flower = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 6, 5),
      mat(FLAG_COLORS[Math.floor(random() * FLAG_COLORS.length)], 0.45),
    )
    flower.position.set(x + 0.15, 0.78, halfW + 3.2)
    root.add(flower)
  }

  // ── 5. 飄浮 Low Poly 白雲 ──
  const clouds: { mesh: THREE.Object3D; speed: number }[] = []
  for (let i = 0; i < 8; i++) {
    const cloud = createCloud()
    cloud.position.set(-22 + i * 14 + random() * 4, 20 + random() * 7, -24 - random() * 20)
    root.add(cloud)
    clouds.push({ mesh: cloud, speed: 0.35 + random() * 0.45 })
  }

  // ── 6. 巨型 3D 紅綠燈號誌機器人（矗立於終點線後方）──
  const robot = buildTrafficRobot(trackWidth)
  robot.root.position.set(ROBOT_X, 0, 0)
  root.add(robot.root)

  // ── 7. 每個選手的抓包 3D 紅色驚嘆號 ──
  const alertIcons = new Map<string, THREE.Group>()
  for (const p of players) {
    const icon = createAlertIcon()
    icon.visible = false
    root.add(icon)
    alertIcons.set(p.id, icon)
  }

  return {
    root,
    laneZ,
    trackWidth,
    robot,
    spectators,
    flags,
    clouds,
    alertIcons,
    updateLight(light: Light, dt: number, t: number) {
      updateRobotLight(robot, light, dt, t)
    },
    updateAmbient(dt: number, t: number, excited: boolean) {
      const amp = excited ? 0.34 : 0.12
      const freq = excited ? 9.2 : 4.0
      for (const sp of spectators) {
        sp.mesh.position.y = sp.baseY + Math.abs(Math.sin(t * freq + sp.phase)) * amp
      }
      for (const f of flags) {
        f.mesh.rotation.z = Math.sin(t * 4.5 + f.phase) * 0.22
      }
      for (const cl of clouds) {
        cl.mesh.position.x += cl.speed * dt
        if (cl.mesh.position.x > TRACK_LEN + 45) cl.mesh.position.x = -38
      }
    },
  }
}

/**
 * 巨型 3D 紅綠燈號誌機器人：
 * - 軀幹固定面向跑道 (-X)，嵌有三顆巨大發光紅/黃/綠燈與遮陽罩，確保 100% 清晰辨識。
 * - 頭部（含可動偵測雙眼、天線與雷射扇形掃描光束）會依燈號轉動：
 *   - 綠燈：背對跑道（yaw = PI），收起雷射
 *   - 黃燈：微微轉頭側看（yaw = PI * 0.56），黃燈急促閃爍預告
 *   - 紅燈：瞬間轉身面向跑道（yaw = 0），紅眼發光並掃射半透明 3D 紅色雷射扇形光束
 */
function buildTrafficRobot(trackWidth: number): RobotRefs {
  const root = new THREE.Group()

  const darkMetal = mat(0x1e293b, 0.38, 0.35)
  const trimMetal = mat(0x475569, 0.42, 0.28)
  const yellowPaint = mat(0xfacc15, 0.4, 0.15)

  // 圓形派對舞台基座 + 發光燈環
  const base = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.0, 0.7, 12), trimMetal)
  base.position.y = 0.35
  base.castShadow = true
  base.receiveShadow = true
  root.add(base)

  const baseRingMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x22c55e,
    emissiveIntensity: 1.2,
    roughness: 0.25,
  })
  const baseRing = new THREE.Mesh(new THREE.TorusGeometry(2.75, 0.16, 8, 24), baseRingMat)
  baseRing.rotation.x = Math.PI / 2
  baseRing.position.y = 0.72
  root.add(baseRing)

  // 機器人雙腳支柱
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 1.5, 8), trimMetal)
    leg.position.set(0, 1.4, side * 0.95)
    leg.castShadow = true
    root.add(leg)
  }

  // 巨型紅綠燈箱軀幹（正面朝 -X）
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 6.4, 3.0), darkMetal)
  body.position.set(0, 5.2, 0)
  body.castShadow = true
  body.receiveShadow = true
  root.add(body)

  // 黃黑派對警戒邊條（上下框）
  const topTrim = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.36, 3.18), yellowPaint)
  topTrim.position.set(0, 8.35, 0)
  root.add(topTrim)
  const botTrim = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.36, 3.18), yellowPaint)
  botTrim.position.set(0, 2.05, 0)
  root.add(botTrim)

  // 三顆巨大發光紅/黃/綠燈（嵌在 -X 正面）
  const makeLampMat = (hex: number) =>
    new THREE.MeshStandardMaterial({
      color: hex,
      emissive: hex,
      emissiveIntensity: 0.08,
      roughness: 0.2,
      metalness: 0.1,
    })

  const redMat = makeLampMat(0xff2e2e)
  const yellowMat = makeLampMat(0xffd21f)
  const greenMat = makeLampMat(0x22e66b)

  const lampConfigs: [number, THREE.MeshStandardMaterial][] = [
    [7.0, redMat],
    [5.2, yellowMat],
    [3.4, greenMat],
  ]

  for (const [ly, lmat] of lampConfigs) {
    // 燈泡本體（半嵌球體，從斜側方也超亮超立體）
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.82, 16, 12), lmat)
    bulb.scale.set(0.55, 1, 1)
    bulb.position.set(-1.12, ly, 0)
    root.add(bulb)

    // 遮陽罩環
    const hood = new THREE.Mesh(
      new THREE.CylinderGeometry(0.92, 0.92, 0.55, 14, 1, true, -Math.PI * 0.55, Math.PI * 1.1),
      trimMetal,
    )
    hood.rotation.z = Math.PI / 2
    hood.rotation.x = Math.PI
    hood.position.set(-1.42, ly + 0.05, 0)
    root.add(hood)
  }

  // 兩側可動機械手臂
  const leftArmPivot = new THREE.Group()
  leftArmPivot.position.set(0, 7.1, 1.75)
  const rightArmPivot = new THREE.Group()
  rightArmPivot.position.set(0, 7.1, -1.75)
  root.add(leftArmPivot, rightArmPivot)

  const buildArm = (pivot: THREE.Group, side: number) => {
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), yellowPaint)
    pivot.add(shoulder)
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 2.3, 8), trimMetal)
    arm.position.set(0, -1.15, side * 0.2)
    arm.castShadow = true
    pivot.add(arm)
    const hand = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 0), yellowPaint)
    hand.position.set(0, -2.35, side * 0.25)
    hand.castShadow = true
    pivot.add(hand)
  }
  buildArm(leftArmPivot, 1)
  buildArm(rightArmPivot, -1)

  // 頸部與可動頭部（headPivot 預設正面朝 -X；yaw = PI 時背對跑道）
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 0.6, 8), trimMetal)
  neck.position.set(0, 8.75, 0)
  root.add(neck)

  const headPivot = new THREE.Group()
  headPivot.position.set(0, 9.6, 0)
  headPivot.rotation.y = Math.PI // 初始綠燈背對跑道
  root.add(headPivot)

  const headBox = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.85, 2.4), darkMetal)
  headBox.castShadow = true
  headPivot.add(headBox)

  // 臉部護目鏡框（-X 正面）
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.92, 2.05), mat(0x0f172a, 0.25, 0.4))
  visor.position.set(-1.02, 0.08, 0)
  headPivot.add(visor)

  // 可動偵測雙眼（-X 正面）
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.5,
    roughness: 0.15,
  })
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 8), eyeMat)
    eye.scale.set(0.6, 1, 1)
    eye.position.set(-1.12, 0.1, side * 0.52)
    headPivot.add(eye)
  }

  // 後腦勺可愛發條圓徽（+X 背面，綠燈背對時看得到）
  const backDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.18, 10), yellowPaint)
  backDisc.rotation.z = Math.PI / 2
  backDisc.position.set(1.08, 0, 0)
  headPivot.add(backDisc)

  // 頭頂訊號天線 + 發光球
  const antennaRod = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 1.1, 6), trimMetal)
  antennaRod.position.set(0, 1.45, 0)
  headPivot.add(antennaRod)

  const antennaMat = new THREE.MeshStandardMaterial({
    color: 0x22e66b,
    emissive: 0x22e66b,
    emissiveIntensity: 1.1,
    roughness: 0.2,
  })
  const antennaOrb = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), antennaMat)
  antennaOrb.position.set(0, 2.1, 0)
  headPivot.add(antennaOrb)

  // 紅燈時從偵測眼射出的半透明 3D 紅色雷射扇形掃描光束（掛在 headPivot 上，朝 -X 延伸覆蓋整條跑道）
  const laserGroup = new THREE.Group()
  laserGroup.position.set(-1.15, 0.05, 0)
  const laserLen = TRACK_LEN + 6
  const laserWidth = Math.max(10, trackWidth + 4.5)
  const laserGeo = new THREE.ConeGeometry(laserWidth * 0.52, laserLen, 4, 1, true)
  // 讓圓錐頂點在 (0,0,0) 並朝 -X 方向展開
  laserGeo.translate(0, -laserLen / 2, 0)
  laserGeo.rotateZ(-Math.PI / 2)

  const laserMat = new THREE.MeshBasicMaterial({
    color: 0xff2233,
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const laserCone = new THREE.Mesh(laserGeo, laserMat)
  laserCone.scale.set(1, 0.28, 1) // 壓扁成扇形光幕
  laserCone.rotation.z = 0.22 // 微微向下傾角照向跑道地面
  laserGroup.add(laserCone)

  // 中心雷射掃描線（增加聚焦偵測感）
  const coreGeo = new THREE.CylinderGeometry(0.06, 0.35, laserLen, 6)
  coreGeo.translate(0, -laserLen / 2, 0)
  coreGeo.rotateZ(-Math.PI / 2)
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xff6b6b,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const coreBeam = new THREE.Mesh(coreGeo, coreMat)
  coreBeam.rotation.z = 0.22
  laserGroup.add(coreBeam)

  laserGroup.visible = false
  headPivot.add(laserGroup)

  // 號誌主點光源（把紅/黃/綠光灑在終點區域）
  const spotLight = new THREE.PointLight(0x22e66b, 3.2, 26, 1.4)
  spotLight.position.set(-3.0, 5.8, 0)
  root.add(spotLight)

  return {
    root,
    headPivot,
    leftArmPivot,
    rightArmPivot,
    redMat,
    yellowMat,
    greenMat,
    eyeMat,
    antennaMat,
    baseRingMat,
    laserGroup,
    laserMat,
    spotLight,
    headYaw: Math.PI,
  }
}

function updateRobotLight(r: RobotRefs, light: Light, dt: number, t: number) {
  const pulse = 0.5 + 0.5 * Math.sin(t * 16)
  const fastFlash = 0.5 + 0.5 * Math.sin(t * 28)

  if (light === 'green') {
    r.greenMat.emissiveIntensity = 1.9 + Math.sin(t * 4) * 0.25
    r.yellowMat.emissiveIntensity = 0.04
    r.redMat.emissiveIntensity = 0.04

    r.eyeMat.color.setHex(0x38bdf8)
    r.eyeMat.emissive.setHex(0x38bdf8)
    r.eyeMat.emissiveIntensity = 0.35

    r.antennaMat.color.setHex(0x22e66b)
    r.antennaMat.emissive.setHex(0x22e66b)
    r.baseRingMat.color.setHex(0x22e66b)
    r.baseRingMat.emissive.setHex(0x22e66b)
    r.spotLight.color.setHex(0x22e66b)
    r.spotLight.intensity = 2.8

    // 頭部背對跑道，雙臂輕鬆擺動
    r.headYaw = THREE.MathUtils.lerp(r.headYaw, Math.PI, Math.min(1, dt * 8))
    r.headPivot.rotation.y = r.headYaw
    r.laserGroup.visible = false
    r.leftArmPivot.rotation.z = Math.sin(t * 3.5) * 0.22
    r.rightArmPivot.rotation.z = -Math.sin(t * 3.5) * 0.22
  } else if (light === 'yellow') {
    r.greenMat.emissiveIntensity = 0.05
    r.yellowMat.emissiveIntensity = 1.1 + fastFlash * 1.6
    r.redMat.emissiveIntensity = 0.05

    r.eyeMat.color.setHex(0xffd21f)
    r.eyeMat.emissive.setHex(0xffd21f)
    r.eyeMat.emissiveIntensity = 1.2 + fastFlash * 0.8

    r.antennaMat.color.setHex(0xffd21f)
    r.antennaMat.emissive.setHex(0xffd21f)
    r.baseRingMat.color.setHex(0xffd21f)
    r.baseRingMat.emissive.setHex(0xffd21f)
    r.spotLight.color.setHex(0xffd21f)
    r.spotLight.intensity = 2.4 + fastFlash * 1.4

    // 微微轉頭斜瞄跑道預告！
    r.headYaw = THREE.MathUtils.lerp(r.headYaw, Math.PI * 0.45, Math.min(1, dt * 10))
    r.headPivot.rotation.y = r.headYaw
    r.laserGroup.visible = false
    r.leftArmPivot.rotation.z = THREE.MathUtils.lerp(r.leftArmPivot.rotation.z, 0.75, Math.min(1, dt * 10))
    r.rightArmPivot.rotation.z = THREE.MathUtils.lerp(r.rightArmPivot.rotation.z, 0.75, Math.min(1, dt * 10))
  } else {
    // 紅燈！
    r.greenMat.emissiveIntensity = 0.04
    r.yellowMat.emissiveIntensity = 0.04
    r.redMat.emissiveIntensity = 2.2 + pulse * 0.8

    r.eyeMat.color.setHex(0xff2233)
    r.eyeMat.emissive.setHex(0xff2233)
    r.eyeMat.emissiveIntensity = 2.4

    r.antennaMat.color.setHex(0xff2233)
    r.antennaMat.emissive.setHex(0xff2233)
    r.baseRingMat.color.setHex(0xff2233)
    r.baseRingMat.emissive.setHex(0xff2233)
    r.spotLight.color.setHex(0xff2233)
    r.spotLight.intensity = 4.2 + pulse * 1.2

    // 瞬間轉身面向跑道並左右掃描雷射！
    r.headYaw = THREE.MathUtils.lerp(r.headYaw, 0, Math.min(1, dt * 22))
    const scanSwing = Math.abs(r.headYaw) < 0.2 ? Math.sin(t * 5.2) * 0.24 : 0
    r.headPivot.rotation.y = r.headYaw + scanSwing

    r.laserGroup.visible = Math.abs(r.headYaw) < 0.55
    r.laserMat.opacity = 0.18 + pulse * 0.12

    // 雙臂高舉喊停姿勢
    r.leftArmPivot.rotation.z = THREE.MathUtils.lerp(r.leftArmPivot.rotation.z, 1.4, Math.min(1, dt * 14))
    r.rightArmPivot.rotation.z = THREE.MathUtils.lerp(r.rightArmPivot.rotation.z, 1.4, Math.min(1, dt * 14))
  }
}

function createAlertIcon(): THREE.Group {
  const g = new THREE.Group()
  const redGlow = new THREE.MeshStandardMaterial({
    color: 0xff2233,
    emissive: 0xff2233,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  })
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.11, 0.95, 8), redGlow)
  bar.position.y = 0.72
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), redGlow)
  dot.position.y = 0.08
  g.add(bar, dot)
  return g
}

function createCloud(): THREE.Group {
  const g = new THREE.Group()
  const m = mat(0xffffff, 0.9)
  const parts: [number, number, number, number][] = [
    [0, 0, 0, 2.0],
    [-1.6, -0.25, 0.2, 1.5],
    [1.7, -0.2, -0.1, 1.6],
    [0.45, 0.75, 0.1, 1.3],
  ]
  for (const [x, y, z, r] of parts) {
    const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), m)
    puff.position.set(x, y, z)
    g.add(puff)
  }
  return g
}

function createCheckerTexture() {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 256
  const g = c.getContext('2d')
  if (g) {
    const sz = 16
    for (let y = 0; y < 256; y += sz) {
      for (let x = 0; x < 64; x += sz) {
        g.fillStyle = (x / sz + y / sz) % 2 === 0 ? '#ffffff' : '#111827'
        g.fillRect(x, y, sz, sz)
      }
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function createLaneNumberMesh(num: number) {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 128
  const g = c.getContext('2d')
  if (g) {
    g.clearRect(0, 0, 128, 128)
    g.fillStyle = 'rgba(15,23,42,0.45)'
    g.font = '900 84px system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(`${num}`, 64, 68)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.3, 1.3),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true }),
  )
  mesh.rotation.x = -Math.PI / 2
  mesh.rotation.z = -Math.PI / 2
  return mesh
}
