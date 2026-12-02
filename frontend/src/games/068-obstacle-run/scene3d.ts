import * as THREE from 'three'
import { three, type RosterPlayer } from '@/sdk'
import type { Obstacle } from './logic'

export const LANE_W = 2.6
/** 每條跑道在畫面上顯示的範圍（相對該跑道選手的公尺數） */
export const VIEW_BEHIND = 16
export const VIEW_AHEAD = 46
const LANE_LEN = 90
const LANE_CENTER_X = 14
const DASH_PERIOD = 5
const OBS_POOL = 7
const MARK_POOL = 2
const DECOR_PERIOD = 120

/** 高障礙下緣高度（站立角色撞得到、滑行時鑽得過） */
export const BEAM_BOTTOM = 1.3

function toonMat(color: number, roughness = 0.6, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
}

export interface TextSprite {
  sprite: THREE.Sprite
  canvas: HTMLCanvasElement
  tex: THREE.CanvasTexture
  text: string
}

export function makeTextSprite(scale: number, w = 256, h = 96): TextSprite {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }))
  sprite.scale.set(scale, (scale * h) / w, 1)
  return { sprite, canvas, tex, text: '' }
}

export function paintText(ts: TextSprite, text: string, fg: string, bg: string | null, font = 56) {
  if (ts.text === text) return
  ts.text = text
  const g = ts.canvas.getContext('2d')
  if (!g) return
  const w = ts.canvas.width
  const h = ts.canvas.height
  g.clearRect(0, 0, w, h)
  if (bg) {
    g.fillStyle = bg
    g.beginPath()
    g.roundRect(4, 4, w - 8, h - 8, Math.min(30, h / 2 - 4))
    g.fill()
  }
  g.fillStyle = fg
  g.font = `900 ${font}px "PingFang TC", "Noto Sans TC", system-ui, sans-serif`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, w / 2, h / 2 + 3)
  ts.tex.needsUpdate = true
}

export interface ObstacleRig {
  group: THREE.Group
  fence: THREE.Group
  spikes: THREE.Group
  beam: THREE.Group
  bird: THREE.Group
  birdWings: THREE.Mesh[]
  hintUp: THREE.Sprite
  hintDown: THREE.Sprite
  obstacleId: number
}

export interface MarkRig {
  line: THREE.Mesh
  label: TextSprite
}

export interface LaneRig {
  z: number
  laneTex: THREE.CanvasTexture
  obstacles: ObstacleRig[]
  marks: MarkRig[]
  /** 角色外層（位置、滑行姿勢） */
  holder: THREE.Group
  pose: THREE.Group
  shadow: THREE.Mesh
  crown: THREE.Sprite
  dizzy: THREE.Sprite
  stumbleGlow: THREE.Mesh
}

export interface RunSceneRefs {
  root: THREE.Group
  lanes: Map<string, LaneRig>
  laneZ: number[]
  trackWidth: number
  podium: three.PodiumRig
  /** offset：每條跑道「公尺 → 世界 X」的位移（世界 X = 公尺 - offset） */
  syncLane(rig: LaneRig, offset: number, meters: number, obstacles: Obstacle[], t: number): void
  updateDecor(meanOffset: number, t: number): void
}

function emojiSprite(emoji: string, scale: number): THREE.Sprite {
  const ts = makeTextSprite(scale, 128, 128)
  paintText(ts, emoji, '#ffffff', null, 96)
  return ts.sprite
}

export function buildRunScene(players: RosterPlayer[], random: () => number): RunSceneRefs {
  const root = new THREE.Group()
  const n = Math.max(1, players.length)
  const trackWidth = n * LANE_W
  const halfW = trackWidth / 2
  const laneZ = players.map((_, i) => -halfW + LANE_W * (i + 0.5))

  // ── 1. 草地與跑道底座 ──
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(400, 260), toonMat(0x5bbf5f, 0.95))
  grass.rotation.x = -Math.PI / 2
  grass.position.set(LANE_CENTER_X, -0.06, 40)
  grass.receiveShadow = true
  root.add(grass)

  const base = new THREE.Mesh(new THREE.BoxGeometry(LANE_LEN + 4, 0.14, trackWidth + 1.2), toonMat(0x2f3a5f, 0.85))
  base.position.set(LANE_CENTER_X, -0.04, 0)
  base.receiveShadow = true
  root.add(base)

  // 跑道貼圖：可捲動的白色虛線（每條跑道各自位移）
  const dashCanvas = document.createElement('canvas')
  dashCanvas.width = 128
  dashCanvas.height = 64
  const dg = dashCanvas.getContext('2d')
  if (dg) {
    dg.fillStyle = '#3e476e'
    dg.fillRect(0, 0, 128, 64)
    dg.fillStyle = 'rgba(255,255,255,0.45)'
    dg.fillRect(8, 28, 60, 8)
  }

  const curbMat = toonMat(0xffffff, 0.5)
  for (const side of [-1, 1]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(LANE_LEN + 4, 0.28, 0.3), curbMat)
    curb.position.set(LANE_CENTER_X, 0.1, side * (halfW + 0.45))
    root.add(curb)
  }

  // ── 2. 共用障礙幾何與材質 ──
  const postGeo = new THREE.CylinderGeometry(0.07, 0.09, 1.0, 6)
  const postMat = toonMat(0x2d3142, 0.5)
  const redMat = toonMat(0xff4d4d, 0.45)
  const whiteMat = toonMat(0xffffff, 0.45)
  const barGeo = new THREE.BoxGeometry(0.16, 0.36, 0.4)
  const spikeGeo = new THREE.ConeGeometry(0.28, 0.85, 4)
  const spikeMat = toonMat(0xff922b, 0.45)
  const spikeBaseGeo = new THREE.BoxGeometry(1.4, 0.14, 2.0)
  const yellowMat = toonMat(0xffc12e, 0.4)
  const blackMat = toonMat(0x1f2438, 0.5)
  const tallPostGeo = new THREE.BoxGeometry(0.18, BEAM_BOTTOM + 1.2, 0.18)
  const beamSegGeo = new THREE.BoxGeometry(0.6, 0.6, 0.45)
  const channelGeo = new THREE.PlaneGeometry(1.8, LANE_W - 0.4)
  const channelMat = new THREE.MeshBasicMaterial({ color: 0x4cc9f0, transparent: true, opacity: 0.28, depthWrite: false })
  const birdBodyGeo = new THREE.DodecahedronGeometry(0.34, 0)
  const birdMat = toonMat(0xff5ca8, 0.45)
  const beakGeo = new THREE.ConeGeometry(0.1, 0.3, 4)
  const beakMat = toonMat(0xffe066, 0.4)
  const wingGeo = new THREE.BoxGeometry(0.4, 0.05, 0.6)
  const markGeo = new THREE.BoxGeometry(0.16, 0.02, LANE_W - 0.2)
  const markMat = toonMat(0xffe066, 0.4)
  const shadowGeo = new THREE.CircleGeometry(0.55, 12)
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false })
  const glowGeo = new THREE.RingGeometry(0.6, 0.85, 16)

  const lanes = new Map<string, LaneRig>()
  players.forEach((p, i) => {
    const z = laneZ[i]
    const laneTex = new THREE.CanvasTexture(dashCanvas)
    laneTex.colorSpace = THREE.SRGBColorSpace
    laneTex.wrapS = THREE.RepeatWrapping
    laneTex.repeat.set(LANE_LEN / DASH_PERIOD, 1)
    const lane = new THREE.Mesh(
      new THREE.PlaneGeometry(LANE_LEN, LANE_W - 0.12),
      new THREE.MeshStandardMaterial({ map: laneTex, roughness: 0.85, color: i % 2 === 0 ? 0xffffff : 0xe6eaff }),
    )
    lane.rotation.x = -Math.PI / 2
    lane.position.set(LANE_CENTER_X, 0.04, z)
    lane.receiveShadow = true
    root.add(lane)

    // 玩家主色邊線
    const edge = new THREE.Mesh(new THREE.BoxGeometry(LANE_LEN, 0.04, 0.12), toonMat(new THREE.Color(p.hex).getHex(), 0.4))
    edge.position.set(LANE_CENTER_X, 0.06, z - LANE_W / 2 + 0.1)
    root.add(edge)

    const obstacles: ObstacleRig[] = []
    for (let k = 0; k < OBS_POOL; k++) {
      const group = new THREE.Group()
      group.position.z = z
      group.visible = false

      // 低障礙：3D 跨欄（紅白相間橫桿）
      const fence = new THREE.Group()
      for (const sz of [-0.95, 0.95]) {
        const post = new THREE.Mesh(postGeo, postMat)
        post.position.set(0, 0.5, sz)
        post.castShadow = true
        fence.add(post)
      }
      for (let s = 0; s < 5; s++) {
        const seg = new THREE.Mesh(barGeo, s % 2 === 0 ? redMat : whiteMat)
        seg.position.set(0, 0.8, -0.8 + s * 0.4)
        seg.castShadow = true
        fence.add(seg)
      }
      group.add(fence)

      // 低障礙：尖刺排
      const spikes = new THREE.Group()
      const sb = new THREE.Mesh(spikeBaseGeo, yellowMat)
      sb.position.y = 0.07
      spikes.add(sb)
      for (let s = 0; s < 3; s++) {
        const sp = new THREE.Mesh(spikeGeo, spikeMat)
        sp.position.set(0, 0.55, -0.62 + s * 0.62)
        sp.castShadow = true
        spikes.add(sp)
      }
      group.add(spikes)

      // 高障礙：低橫桿（黃黑重型橫樑，下方留滑行通道）
      const beam = new THREE.Group()
      for (const sz of [-1.05, 1.05]) {
        const post = new THREE.Mesh(tallPostGeo, postMat)
        post.position.set(0, (BEAM_BOTTOM + 1.2) / 2, sz)
        post.castShadow = true
        beam.add(post)
      }
      for (let s = 0; s < 4; s++) {
        const seg = new THREE.Mesh(beamSegGeo, s % 2 === 0 ? yellowMat : blackMat)
        seg.position.set(0, BEAM_BOTTOM + 0.3, -0.75 + s * 0.5)
        seg.castShadow = true
        beam.add(seg)
      }
      group.add(beam)

      // 高障礙：俯衝飛鳥
      const bird = new THREE.Group()
      const body = new THREE.Mesh(birdBodyGeo, birdMat)
      body.scale.set(1.4, 0.9, 1)
      body.castShadow = true
      bird.add(body)
      const beak = new THREE.Mesh(beakGeo, beakMat)
      beak.rotation.z = Math.PI / 2
      beak.position.set(-0.55, 0, 0)
      bird.add(beak)
      const birdWings: THREE.Mesh[] = []
      for (const sz of [-1, 1]) {
        const wing = new THREE.Mesh(wingGeo, birdMat)
        wing.position.set(0, 0.1, sz * 0.4)
        bird.add(wing)
        birdWings.push(wing)
      }
      bird.position.y = BEAM_BOTTOM + 0.35
      group.add(bird)

      // 高障礙底下的滑行通道光暈
      const channel = new THREE.Mesh(channelGeo, channelMat)
      channel.rotation.x = -Math.PI / 2
      channel.position.y = 0.07
      beam.add(channel)
      const channel2 = new THREE.Mesh(channelGeo, channelMat)
      channel2.rotation.x = -Math.PI / 2
      channel2.position.y = 0.07
      bird.add(channel2)
      channel2.position.y = -(BEAM_BOTTOM + 0.35) + 0.07

      const hintUp = emojiSprite('⬆️', 0.9)
      hintUp.position.y = 1.75
      group.add(hintUp)
      const hintDown = emojiSprite('⬇️', 0.8)
      hintDown.position.y = 0.6
      group.add(hintDown)

      root.add(group)
      obstacles.push({ group, fence, spikes, beam, bird, birdWings, hintUp, hintDown, obstacleId: -1 })
    }

    const marks: MarkRig[] = []
    for (let k = 0; k < MARK_POOL; k++) {
      const line = new THREE.Mesh(markGeo, markMat)
      line.position.set(0, 0.07, z)
      line.visible = false
      root.add(line)
      const label = makeTextSprite(1.3, 160, 64)
      label.sprite.position.set(0, 0.45, z + LANE_W / 2 - 0.45)
      label.sprite.visible = false
      root.add(label.sprite)
      marks.push({ line, label })
    }

    const holder = new THREE.Group()
    holder.position.set(0, 0, z)
    const pose = new THREE.Group()
    holder.add(pose)
    root.add(holder)
    const shadow = new THREE.Mesh(shadowGeo, shadowMat)
    shadow.rotation.x = -Math.PI / 2
    shadow.position.set(0, 0.07, z)
    root.add(shadow)
    const crown = emojiSprite('👑', 0.8)
    crown.position.y = 3.35
    crown.visible = false
    holder.add(crown)
    const dizzy = emojiSprite('💫', 0.8)
    dizzy.visible = false
    holder.add(dizzy)
    const stumbleGlow = new THREE.Mesh(
      glowGeo,
      new THREE.MeshBasicMaterial({ color: 0xff5c5c, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide }),
    )
    stumbleGlow.rotation.x = -Math.PI / 2
    stumbleGlow.position.y = 0.09
    stumbleGlow.visible = false
    holder.add(stumbleGlow)

    lanes.set(p.id, { z, laneTex, obstacles, marks, holder, pose, shadow, crown, dizzy, stumbleGlow })
  })

  // ── 3. 遠側裝飾（看台、樹、旗）依平均距離捲動 ──
  const decor: { obj: THREE.Object3D; baseX: number }[] = []
  const standMat = toonMat(0x94a3b8, 0.7)
  const crowdColors = [0xff595e, 0xffca3a, 0x8ac926, 0x1982c4, 0x6a4c93, 0xff924c, 0xf72585, 0x4cc9f0]
  const crowdGeo = new THREE.DodecahedronGeometry(0.34, 0)
  const crowdMats = crowdColors.map((c) => toonMat(c, 0.6))
  const crowd: { mesh: THREE.Mesh; baseY: number; phase: number }[] = []
  for (let k = 0; k < 4; k++) {
    const stand = new THREE.Group()
    for (let row = 0; row < 3; row++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(16, 0.7, 1.4), standMat)
      step.position.set(0, 0.35 + row * 0.7, -row * 1.4)
      stand.add(step)
      for (let c = 0; c < 9; c++) {
        const sp = new THREE.Mesh(crowdGeo, crowdMats[Math.floor(random() * crowdMats.length)])
        const baseY = 1.05 + row * 0.7
        sp.position.set(-7.2 + c * 1.8, baseY, -row * 1.4)
        stand.add(sp)
        crowd.push({ mesh: sp, baseY, phase: random() * Math.PI * 2 })
      }
    }
    stand.position.z = -halfW - 4.5
    root.add(stand)
    decor.push({ obj: stand, baseX: k * 30 })
  }
  for (let k = 0; k < 8; k++) {
    const tree = three.createTree(0, -halfW - 11 - random() * 6, 1 + random() * 0.4)
    root.add(tree)
    decor.push({ obj: tree, baseX: k * 15 + 7 })
  }
  for (let k = 0; k < 4; k++) {
    const post = three.createBalloonPost(0, -halfW - 2.2, k)
    root.add(post)
    decor.push({ obj: post, baseX: k * 30 + 16 })
  }

  const podium = new three.PodiumRig(new THREE.Vector3(LANE_CENTER_X, 0, 80))
  root.add(podium.group)

  return {
    root,
    lanes,
    laneZ,
    trackWidth,
    podium,
    syncLane(rig, offset, meters, obstacles, t) {
      // 跑道虛線跟著該跑道的公尺數捲動
      rig.laneTex.offset.x = (((offset / DASH_PERIOD) % 1) + 1) % 1

      // 障礙：只擺出這條跑道目前看得到的範圍
      let used = 0
      for (const obs of obstacles) {
        if (obs.dist < meters - VIEW_BEHIND) continue
        if (obs.dist > meters + VIEW_AHEAD || used >= rig.obstacles.length) break
        const o = rig.obstacles[used++]
        o.group.visible = true
        o.group.position.x = obs.dist - offset
        if (o.obstacleId !== obs.id) {
          o.obstacleId = obs.id
          o.fence.visible = obs.variant === 'fence'
          o.spikes.visible = obs.variant === 'spikes'
          o.beam.visible = obs.variant === 'beam'
          o.bird.visible = obs.variant === 'bird'
        }
        const ahead = obs.dist > meters - 0.4
        o.hintUp.visible = ahead && obs.kind === 'low'
        o.hintDown.visible = ahead && obs.kind === 'high'
        if (obs.variant === 'bird') {
          const flap = Math.sin(t * 16 + obs.id) * 0.7
          o.birdWings[0].rotation.x = flap
          o.birdWings[1].rotation.x = -flap
          o.bird.position.y = BEAM_BOTTOM + 0.35 + Math.sin(t * 5 + obs.id) * 0.06
        }
      }
      for (let k = used; k < rig.obstacles.length; k++) rig.obstacles[k].group.visible = false

      // 每 50 公尺距離標記
      let m = Math.max(50, Math.ceil((meters - VIEW_BEHIND) / 50) * 50)
      for (const mk of rig.marks) {
        const visible = m <= meters + VIEW_AHEAD
        mk.line.visible = visible
        mk.label.sprite.visible = visible
        if (visible) {
          mk.line.position.x = m - offset
          mk.label.sprite.position.x = m - offset + 0.75
          paintText(mk.label, `${m}m`, '#ffe066', 'rgba(15,23,42,0.7)', 40)
        }
        m += 50
      }
    },
    updateDecor(meanOffset, t) {
      for (const d of decor) {
        const span = DECOR_PERIOD
        let x = d.baseX - meanOffset
        x = ((((x + 20) % span) + span) % span) - 20
        d.obj.position.x = x
      }
      for (const c of crowd) c.mesh.position.y = c.baseY + Math.abs(Math.sin(t * 6 + c.phase)) * 0.18
    },
  }
}
