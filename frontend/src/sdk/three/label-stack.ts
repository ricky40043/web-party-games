import * as THREE from 'three'
import type { PartyCharacter } from './characters'

/** Smallest plate height, as a share of the whole picture (27 px on a 1080p screen), and how far it may grow for it. */
const READABLE = 0.025, MAX_ZOOM = 2.4
/** 6 人以上密集靠近時縮小並左右錯開，減少垂直疊塔且不壓他人臉部 */
const CROWD_MIN_COUNT = 6, CROWD_READABLE = 0.019, CROWD_MIN_ZOOM = 0.68
const OVERLAP_X = 0.51, OVERLAP_Y = 0.53

interface PlateItem {
  id: string
  ch: PartyCharacter
  x: number
  y: number
  baseW: number
  baseH: number
  w0: number
  h0: number
  w: number
  h: number
  baseZoom: number
  zoom: number
  grown: number
  perUnitY: number
  perUnitX: number
  headX: number
  headY: number
  headHalfW: number
  headHalfH: number
  clusterSize: number
  clusterCenterX: number
}

/**
 * Keeps the name plates of characters that stand together (a shared sled, boat or car) from covering each other:
 * the one lower on screen stays, the others slide up (and fan out horizontally when 6+ players crowd together)
 * until they clear other plates and faces. On a board seen from far away the plates are drawn larger than their
 * world size, so the names can still be read.
 */
export class LabelStack {
  private readonly lift = new Map<string, number>()
  private readonly shift = new Map<string, number>()
  private readonly zoomMap = new Map<string, number>()

  /** size 是名牌的基本倍率；格子小的地圖可以縮小一點，太遠時仍會放大到看得清楚 */
  constructor(private readonly size = 1) {}

  update(camera: THREE.Camera, chars: ReadonlyMap<string, PartyCharacter>, dt: number, snap: boolean | "fast" = false) {
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).normalize()
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).normalize()
    const plates: PlateItem[] = []

    for (const [id, ch] of chars) {
      const box = ch.labelBox()
      if (!box) continue
      const at = box.at.clone().project(camera)
      if (at.z > 1) continue
      const baseW = Math.abs(box.at.clone().addScaledVector(right, box.w).project(camera).x - at.x)
      const baseH = Math.abs(box.at.clone().addScaledVector(up, box.h).project(camera).y - at.y)
      const baseZoom = Math.min(MAX_ZOOM, Math.max(this.size, (READABLE * 2) / Math.max(baseH, 1e-4)))
      const perUnitY = box.at.clone().setY(box.at.y + 1).project(camera).y - at.y
      const perUnitX = Math.abs(box.at.clone().addScaledVector(right, 1).project(camera).x - at.x)
      const headAt = box.at.clone().setY(box.at.y - 1.0).project(camera)
      plates.push({
        id,
        ch,
        x: at.x,
        y: at.y,
        baseW,
        baseH,
        w0: baseW * baseZoom,
        h0: baseH * baseZoom,
        w: baseW * baseZoom,
        h: baseH * baseZoom,
        baseZoom,
        zoom: baseZoom,
        grown: 0,
        perUnitY,
        perUnitX,
        headX: headAt.x,
        headY: headAt.y,
        headHalfW: Math.max(baseW * 0.22, perUnitX * 0.48),
        headHalfH: Math.max(baseH * 0.45, Math.max(0.001, perUnitY) * 0.48),
        clusterSize: 1,
        clusterCenterX: at.x,
      })
    }

    // 依基礎螢幕距離建立連通群聚，偵測 6 人以上密集區
    const visited = new Array(plates.length).fill(false)
    for (let i = 0; i < plates.length; i++) {
      if (visited[i]) continue
      const group: number[] = [i]
      visited[i] = true
      for (let q = 0; q < group.length; q++) {
        const a = plates[group[q]]
        for (let j = 0; j < plates.length; j++) {
          if (visited[j]) continue
          const b = plates[j]
          if (Math.abs(a.x - b.x) < (a.w0 + b.w0) * 0.68 && Math.abs(a.y - b.y) < (a.h0 + b.h0) * 1.25) {
            visited[j] = true
            group.push(j)
          }
        }
      }
      const centerX = group.reduce((sum, idx) => sum + plates[idx].x, 0) / group.length
      for (const idx of group) {
        plates[idx].clusterSize = group.length
        plates[idx].clusterCenterX = centerX
      }
    }

    const fast = snap === "fast"
    const alpha = snap === true ? 1 : Math.min(1, dt * (fast ? 42 : 10))
    // 密集移動時快速靠近目標；前後排序互換時限制單幀位移，避免名牌跨列閃爍。
    const ease = (delta: number, perUnit: number) => {
      const limit = fast ? dt * 1.35 / Math.max(.001, perUnit) : Infinity
      return THREE.MathUtils.clamp(delta * alpha, -limit, limit)
    }
    for (const p of plates) {
      let wantZoom = p.baseZoom
      if (p.clusterSize >= CROWD_MIN_COUNT) {
        const crowdFactor = p.clusterSize >= 8 ? 0.72 : p.clusterSize === 7 ? 0.75 : 0.78
        if (p.baseZoom > 1) {
          const crowdFloor = Math.min(p.baseZoom, (CROWD_READABLE * 2) / Math.max(p.baseH, 1e-4))
          wantZoom = Math.max(crowdFloor, p.baseZoom * crowdFactor)
        } else {
          wantZoom = Math.max(CROWD_MIN_ZOOM, p.baseZoom * crowdFactor)
        }
      }
      const curZoom = this.zoomMap.get(p.id) ?? wantZoom
      const nextZoom = curZoom + (wantZoom - curZoom) * alpha
      this.zoomMap.set(p.id, nextZoom)
      p.zoom = nextZoom
      p.ch.zoomLabel(nextZoom)
      p.w = p.baseW * nextZoom
      p.h = p.baseH * nextZoom
      // 絕不取負值，避免名牌往下蓋住自己臉部
      p.grown = Math.max(0, (p.baseH * (nextZoom - 1)) / 2)
    }

    // 互推時依上一幀名牌高度排隊，避免只因角色換了前後順序就交換整列。
    const orderY = (p: PlateItem) => p.y + (fast ? (this.lift.get(p.id) ?? 0) * p.perUnitY : 0)
    plates.sort((a, b) => orderY(a) - orderY(b) || a.x - b.x || a.id.localeCompare(b.id))
    const placed: { x: number; y: number; w: number; h: number }[] = []

    const gapX = fast ? 0.54 : OVERLAP_X
    const resolveY = (candX: number, startY: number, w: number, h: number): number => {
      let y = startY
      for (let iter = 0; iter < placed.length + 2; iter++) {
        let bumped = false
        for (const o of placed) {
          if (Math.abs(o.x - candX) < (o.w + w) * gapX && Math.abs(o.y - y) < (o.h + h) * OVERLAP_Y) {
            // 保留遠小於一個像素的間隙，避免浮點誤差讓剛分開的名牌下一次又被判重疊。
            y = o.y + (o.h + h) * OVERLAP_Y + 1e-6
            bumped = true
          }
        }
        if (!bumped) break
      }
      return y
    }

    const otherFacesHit = (selfId: string, candX: number, candY: number, w: number, h: number) => {
      const hits: PlateItem[] = []
      for (const other of plates) {
        if (other.id === selfId) continue
        if (
          Math.abs(other.headX - candX) < other.headHalfW + w * 0.48 &&
          Math.abs(other.headY - candY) < other.headHalfH + h * 0.48
        ) {
          hits.push(other)
        }
      }
      return hits
    }

    for (const p of plates) {
      const base = p.y
      const startY = base + p.grown
      const canShift = !fast && p.clusterSize >= CROWD_MIN_COUNT && typeof (p.ch as { shiftLabel?: unknown }).shiftLabel === 'function'
      let bestDx = 0
      let bestY = resolveY(p.x, startY, p.w, p.h)

      if (canShift) {
        const step = Math.min(p.w * 0.58, 0.24)
        // 名牌沒有連線指回主人：往旁邊移最多到與鄰居中間，過半就會被認成別人的名字
        let left = Infinity, rightGap = Infinity
        for (const o of plates) {
          if (o.id === p.id) continue
          const d = o.headX - p.headX
          if (d <= 0) left = Math.min(left, -d)
          if (d >= 0) rightGap = Math.min(rightGap, d)
        }
        const offsets = [0, -step, step, -step * 1.65, step * 1.65].map((dx) => Math.max(-left * 0.45, Math.min(rightGap * 0.45, dx)))
        let bestScore = Infinity
        for (const dx of offsets) {
          const candX = p.x + dx
          if (dx !== 0 && (candX - p.w * 0.5 < -0.96 || candX + p.w * 0.5 > 0.96)) continue
          const candYBase = resolveY(candX, startY, p.w, p.h)
          const candYs = [candYBase]
          const directHits = otherFacesHit(p.id, candX, candYBase, p.w, p.h)
          if (directHits.length > 0) {
            const cleared = Math.max(...directHits.map((hItem) => hItem.headY + hItem.headHalfH + p.h * 0.5))
            candYs.push(resolveY(candX, Math.max(candYBase, cleared), p.w, p.h))
          }
          const wrongSide = (p.x < p.clusterCenterX && dx > 0) || (p.x > p.clusterCenterX && dx < 0) ? 0.02 : 0
          for (const cy of candYs) {
            const hits = otherFacesHit(p.id, candX, cy, p.w, p.h).length
            const score = (cy - base) + Math.abs(dx) * 0.42 + hits * (p.h * 2.8) + wrongSide
            if (score < bestScore) {
              bestScore = score
              bestDx = dx
              bestY = cy
            }
          }
        }
      }



      const wantLift = p.perUnitY > 0.001 ? Math.max(0, (bestY - base) / p.perUnitY) : 0
      const curLift = this.lift.get(p.id) ?? wantLift
      let nextLift = curLift + ease(wantLift - curLift, p.perUnitY)
      if (fast && p.perUnitY > .001) {
        bestY = resolveY(p.x, base + nextLift * p.perUnitY, p.w, p.h)
        nextLift = (bestY - base) / p.perUnitY
      }
      placed.push({ x: p.x + bestDx, y: bestY, w: p.w, h: p.h })
      this.lift.set(p.id, nextLift)
      p.ch.liftLabel(nextLift)

      if (typeof (p.ch as { shiftLabel?: unknown }).shiftLabel === 'function') {
        const wantShift = p.perUnitX > 0.001 ? bestDx / p.perUnitX : 0
        const curShift = this.shift.get(p.id) ?? wantShift
        const nextShift = curShift + ease(wantShift - curShift, p.perUnitX * 16/9)
        this.shift.set(p.id, nextShift)
        p.ch.shiftLabel(right.x * nextShift, right.z * nextShift)
      }
    }
  }
}
