import { sceneCleanup } from './scene-cleanup'
import * as THREE from 'three'
import { audienceYaw } from './audience'
import type { RosterPlayer } from '../types'
import { ANIME_BY_ID } from '@/anime-characters'
import { buildAnimeRig } from './anime-rig'
import { hasPlayableModel, loadCharacterModel, type AnimatedCharacterModel, type ModelQuality } from './character-model'
import { Helm } from './helm'
import { CharacterMotion } from '@/animations/character-motion'
import type { Pins } from '@/animations/core/limb-pin'
import type { Loadout } from '@/animations/loadout'
import { legacyOf, type MotionAction } from '@/animations/actions'
import { detectBoneMap } from '@/animations/core/humanoid'

export type CharacterAnim =
  | 'idle'
  | 'run'
  | 'jump'
  | 'attack'
  | 'swing'
  | 'hit'
  | 'fall'
  | 'wave'
  | 'victory'
  | 'lose'

export const CHARACTER_ANIMS: readonly CharacterAnim[] = [
  'idle',
  'run',
  'jump',
  'attack',
  'swing',
  'hit',
  'fall',
  'victory',
  'lose',
] as const

interface SpeciesStyle {
  fur: number
  accent: number
  belly: number
  snout: number
  kind:
    | 'bunny'
    | 'bear'
    | 'cat'
    | 'frog'
    | 'fox'
    | 'penguin'
    | 'panda'
    | 'chick'
    | 'otter'
    | 'dino'
    | 'owl'
    | 'pig'
}

const SPECIES_MAP: Record<string, SpeciesStyle> = {
  bunny: { fur: 0xf8fafc, accent: 0xf9a8d4, belly: 0xffffff, snout: 0xfecdd3, kind: 'bunny' },
  bear: { fur: 0xa4663b, accent: 0x784421, belly: 0xfde68a, snout: 0xfef3c7, kind: 'bear' },
  cat: { fur: 0xfdba74, accent: 0xfb923c, belly: 0xfff7ed, snout: 0xffedd5, kind: 'cat' },
  frog: { fur: 0x4ade80, accent: 0x16a34a, belly: 0xdcfce7, snout: 0x86efac, kind: 'frog' },
  fox: { fur: 0xf97316, accent: 0xffffff, belly: 0xfff7ed, snout: 0xffffff, kind: 'fox' },
  penguin: { fur: 0x1e293b, accent: 0xf59e0b, belly: 0xf8fafc, snout: 0xf59e0b, kind: 'penguin' },
  panda: { fur: 0xf8fafc, accent: 0x1e293b, belly: 0xffffff, snout: 0xf1f5f9, kind: 'panda' },
  chick: { fur: 0xfacc15, accent: 0xf97316, belly: 0xfef9c3, snout: 0xf97316, kind: 'chick' },
  otter: { fur: 0xb07d56, accent: 0x6b4423, belly: 0xfef3c7, snout: 0xfde68a, kind: 'otter' },
  dino: { fur: 0x22c55e, accent: 0xfacc15, belly: 0xbef264, snout: 0x4ade80, kind: 'dino' },
  owl: { fur: 0x8b6b5c, accent: 0xfbbf24, belly: 0xf5ebe0, snout: 0xf59e0b, kind: 'owl' },
  pig: { fur: 0xf9a8d4, accent: 0xf472b6, belly: 0xfce7f3, snout: 0xf472b6, kind: 'pig' },
}

const FALLBACK_KEYS = Object.keys(SPECIES_MAP)

function toonMat(color: number, roughness = 0.55) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness: 0.05,
    flatShading: true,
  })
}

function addCastShadow(obj: THREE.Object3D) {
  obj.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      c.castShadow = true
      c.receiveShadow = true
    }
  })
}

/** How a prop sits in the fist. The hand frame has +Z out of the thumb side and +Y away from the knuckles. */
export interface HoldSpec {
  /** The point of the prop, in its own space, that sits in the fist. */
  grip?: THREE.Vector3
  /** Turns the prop's own axes into the hand frame; see HOLD_UPRIGHT. */
  turn?: THREE.Quaternion
  /** The game points the prop itself; only its position follows the hand. */
  aimed?: boolean
  /** Radians the prop tips toward the knuckles. */
  lean?: number
  /** How far the hand closes (1 = fist). */
  fist?: number
  hand?: 'right' | 'left'
  /** A two-handed tool: closes the other hand too. */
  both?: boolean
}
const NO_TURN = new THREE.Quaternion()
const _v = new THREE.Vector3()
/** For props modelled standing up: shaft along +Y, working edge toward +Z. */
export const HOLD_UPRIGHT = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, Math.PI, 'ZXY'))

/** Height of the name plate over the character's feet. */
const LABEL_Y = 2.75

/**
 * 共用 Low Poly 3D 動物角色（原創幾何骨架 + 9 種完整動畫）。
 * 剛建立時面向 +X；setFacing(0) 面向 +Z（鏡頭）、setFacing(Math.PI / 2) 面向 +X。
 * 車頭朝 +Z 的載具要自己呼叫 setFacing(0)，否則會側坐。
 */
export class PartyCharacter {
  readonly root = new THREE.Group()
  private bodyPivot = new THREE.Group()
  private headPivot = new THREE.Group()
  private leftArmPivot = new THREE.Group()
  private rightArmPivot = new THREE.Group()
  private leftLegPivot = new THREE.Group()
  private rightLegPivot = new THREE.Group()
  private tailPivot = new THREE.Group()
  private jerseyMat: THREE.MeshStandardMaterial
  private anim: CharacterAnim = 'idle'
  /** Semantic intent (may be richer than the legacy 10, e.g. 'kick', 'drive'). */
  private action: MotionAction = 'idle'
  private motion: CharacterMotion | null = null
  private lastWorld = new THREE.Vector3(NaN, 0, 0)
  private groundSpeed = 0
  private animTime = 0
  private animSpeed = 1
  private labelRequested = true
  private labelSprite: THREE.Sprite | null = null
  private labelZoom = 1
  private model: AnimatedCharacterModel | null = null
  private attemptedModel = false
  private retries = 0
  private retryIn: number | null = null
  private marker?: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>
  private modelLoadDeferred = false
  private modelGeneration = 0
  modelQuality: ModelQuality = 'fallback'

  /** 延後觸發非同步 GLB 模型載入（如 8 人總頒獎分幀掛載，避免同幀並發解壓）。 */
  deferModelLoad() {
    if (!this.attemptedModel) this.modelLoadDeferred = true
  }

  /** 解除延後限制並於已掛入場景時立即啟動模型載入。 */
  beginModelLoad() {
    this.modelLoadDeferred = false
    this.tryApprovedModel()
  }

  // Scene-local audit marker. Read only by opt-in QA on the actual rendered game canvas.
  private auditModel() {
    this.root.userData.partyCharacterAudit = { character: this.player.character, quality: this.modelQuality, animation: this.anim, action: this.action, motion: this.motion?.state ?? null, motionFallback: this.motion && !this.motion.usable ? this.motion.reason : null }
  }

  private clearMarker() {
    if (!this.marker) return
    sceneCleanup.delete(this.marker)
    if (this.labelSprite) this.labelSprite.visible = this.labelRequested
    this.marker.removeFromParent()
    this.marker.geometry.dispose()
    this.marker.material.dispose()
    this.marker = undefined
  }

  private modelFailed() {
    this.bodyPivot.visible = false
    if (!this.marker) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(.4,.57,32), new THREE.MeshBasicMaterial({
        color: this.player.hex, side: THREE.DoubleSide, transparent: true, depthWrite: false, depthTest: false,
      }))
      ring.name = 'model-fallback-ring'
      ring.rotation.x = -Math.PI / 2
      ring.position.y = .05
      ring.renderOrder = 100
      this.root.add(ring)
      this.marker = ring
      if (this.labelSprite) this.labelSprite.visible = true
      sceneCleanup.set(ring, () => this.disposeModel())
    }
    if (this.retries < 2) this.retryIn = .5 * ++this.retries
    else this.modelQuality = 'fallback'
    this.auditModel()
  }

  private tryApprovedModel() {
    if (this.modelLoadDeferred || this.attemptedModel || !this.root.parent || !hasPlayableModel(this.player.character)) return
    this.attemptedModel = true
    this.modelQuality = 'loading'
    this.auditModel()
    const generation = this.modelGeneration
    const attached = () => { let node: THREE.Object3D | null = this.root; while (node) { if (node instanceof THREE.Scene) return !node.userData.partyEngineDisposed; node = node.parent } return false }
    void loadCharacterModel(this.player.character).then(model => {
      if (generation !== this.modelGeneration || !attached()) { model?.dispose(); return }
      if (!model) { this.modelFailed(); return }
      this.model = model
      this.handBone = undefined
      this.modelQuality = 'glb'
      let seed = 0; for (const ch of this.player.id + this.player.character) seed = (seed * 31 + ch.charCodeAt(0)) | 0
      this.motion = new CharacterMotion(model.mixer, this.player.character, model.mixer.getRoot() as THREE.Object3D, seed)
      this.motion.setLoadout(this.loadout)
      this.motion.setRole(this.role)
      // Keep the existing body pivot and heading; hide only the procedural meshes.
      for (const child of this.bodyPivot.children) child.visible = false
      this.bodyPivot.add(model.root)
      this.bodyPivot.position.y = 0
      this.bodyPivot.rotation.x = 0
      this.bodyPivot.rotation.z = 0
      // Reveal only after the selected model is attached and its animation initialized.
      model.update(this.anim, this.animSpeed, 0.016)
      this.clearMarker()
      this.bodyPivot.visible = true
      this.auditModel()
    }).catch(() => {
      if (generation !== this.modelGeneration || !attached()) return
      this.motion?.dispose()
      this.motion = null
      this.model?.root.removeFromParent()
      this.model?.dispose()
      this.model = null
      this.modelQuality = 'loading'
      this.modelFailed()
    })
  }

  /** Called by scene owners when removing a character, including pending loads. */
  disposeModel() {
    this.modelGeneration++
    this.retryIn = null
    this.attemptedModel = true
    this.clearMarker()
    if (hasPlayableModel(this.player.character)) this.bodyPivot.visible = false
    this.motion?.dispose()
    this.motion = null
    this.model?.dispose()
    this.model = null
    this.modelQuality = 'fallback'
    this.auditModel()
  }

  constructor(
    readonly player: RosterPlayer,
    index = 0,
  ) {
    // 使用 YXZ 旋轉順序，確保先套用朝向 (Y)，再沿角色自身軸線前傾/後靠 (X) 與側擺 (Z)
    this.bodyPivot.rotation.order = 'YXZ'
    // Registered models must never flash their procedural stand-in, even on
    // the very first render before update() starts the asynchronous request.
    if (hasPlayableModel(player.character)) {
      this.bodyPivot.visible = false
      this.modelQuality = 'loading'
    }
    this.auditModel()
    const anime = ANIME_BY_ID.get(player.character)
    if (anime) {
      this.jerseyMat = toonMat(new THREE.Color(anime.outfit).getHex())
      buildAnimeRig(anime, {
        body: this.bodyPivot, head: this.headPivot, leftArm: this.leftArmPivot, rightArm: this.rightArmPivot,
        leftLeg: this.leftLegPivot, rightLeg: this.rightLegPivot, tail: this.tailPivot,
      }, this.jerseyMat, player.hex)
      this.root.add(this.bodyPivot)
      this.bodyPivot.rotation.y = Math.PI / 2
      addCastShadow(this.bodyPivot)
      this.labelSprite = createNameplate(player.name, player.hex, index + 1)
      this.labelSprite.position.set(0, LABEL_Y, 0)
      this.root.add(this.labelSprite)
      return
    }
    const species = SPECIES_MAP[player.character] ?? SPECIES_MAP[FALLBACK_KEYS[index % FALLBACK_KEYS.length]]
    const furMat = toonMat(species.fur, 0.62)
    const accentMat = toonMat(species.accent, 0.55)
    const bellyMat = toonMat(species.belly, 0.65)
    const snoutMat = toonMat(species.snout, 0.55)
    const jerseyColor = new THREE.Color(player.hex)
    this.jerseyMat = new THREE.MeshStandardMaterial({
      color: jerseyColor,
      roughness: 0.48,
      metalness: 0.06,
      flatShading: true,
    })
    const shoeMat = toonMat(0xffffff, 0.4)
    const eyeMat = toonMat(0x111827, 0.2)
    const eyeShineMat = toonMat(0xffffff, 0.1)
    const cheekMat = toonMat(0xff8fab, 0.6)

    this.root.add(this.bodyPivot)

    // ── 軀幹（圓潤 Low Poly 運動背心）──
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 0.84, 8), this.jerseyMat)
    torso.position.y = 0.96
    this.bodyPivot.add(torso)

    // 白色背心號碼胸帶
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.42, 0.16, 8), bellyMat)
    stripe.position.y = 0.98
    this.bodyPivot.add(stripe)

    // 褲腰
    const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 0.24, 8), furMat)
    pelvis.position.y = 0.54
    this.bodyPivot.add(pelvis)

    // ── 頭部（大頭可愛比例，面向 +Z 內建後再整體轉向 +X）──
    this.headPivot.position.set(0, 1.48, 0)
    this.bodyPivot.add(this.headPivot)

    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.46, 1), furMat)
    head.position.y = 0.26
    head.scale.set(1.04, 0.98, 1.02)
    this.headPivot.add(head)

    // 眼睛（位於 +Z 臉部正面）
    const eyeY = species.kind === 'frog' ? 0.56 : 0.32
    const eyeZ = species.kind === 'frog' ? 0.3 : 0.41
    for (const side of [-1, 1]) {
      if (species.kind === 'panda') {
        const patch = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), accentMat)
        patch.position.set(side * 0.18, 0.31, 0.37)
        patch.scale.set(1.1, 1.25, 0.5)
        this.headPivot.add(patch)
      }
      if (species.kind === 'frog') {
        const bulge = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), furMat)
        bulge.position.set(side * 0.22, 0.56, 0.22)
        this.headPivot.add(bulge)
      }
      if (species.kind === 'owl') {
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.06, 10), accentMat)
        ring.rotation.x = Math.PI / 2
        ring.position.set(side * 0.17, 0.32, 0.4)
        this.headPivot.add(ring)
      }
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), eyeMat)
      eye.position.set(side * 0.17, eyeY, eyeZ)
      this.headPivot.add(eye)

      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 4), eyeShineMat)
      shine.position.set(side * 0.17 + 0.025, eyeY + 0.03, eyeZ + 0.055)
      this.headPivot.add(shine)

      // 腮紅
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.065, 6, 5), cheekMat)
      cheek.position.set(side * 0.29, 0.2, 0.35)
      cheek.scale.set(1.1, 0.7, 0.4)
      this.headPivot.add(cheek)
    }

    // 口鼻 / 鳥喙
    if (species.kind === 'chick' || species.kind === 'penguin' || species.kind === 'owl') {
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.24, 5), snoutMat)
      beak.rotation.x = Math.PI / 2
      beak.position.set(0, 0.21, 0.52)
      this.headPivot.add(beak)
    } else if (species.kind === 'pig') {
      const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.14, 0.14, 8), snoutMat)
      nose.rotation.x = Math.PI / 2
      nose.position.set(0, 0.2, 0.47)
      this.headPivot.add(nose)
    } else {
      const snout = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), snoutMat)
      snout.scale.set(1.25, 0.85, 0.9)
      snout.position.set(0, 0.18, 0.42)
      this.headPivot.add(snout)
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 5), eyeMat)
      nose.position.set(0, 0.23, 0.53)
      this.headPivot.add(nose)
    }

    // 動物特徵耳朵 / 頭飾
    this.buildHeadFeatures(species, furMat, accentMat)

    // ── 四肢與尾巴 ──
    this.leftArmPivot.position.set(-0.48, 1.24, 0)
    this.rightArmPivot.position.set(0.48, 1.24, 0)
    this.bodyPivot.add(this.leftArmPivot, this.rightArmPivot)

    const buildArm = (pivot: THREE.Group, side: number) => {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.36, 4, 6), furMat)
      arm.position.set(side * 0.04, -0.22, 0)
      pivot.add(arm)
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.13, 0.16, 7), this.jerseyMat)
      sleeve.position.set(side * 0.02, -0.06, 0)
      pivot.add(sleeve)
    }
    buildArm(this.leftArmPivot, -1)
    buildArm(this.rightArmPivot, 1)

    this.leftLegPivot.position.set(-0.2, 0.5, 0)
    this.rightLegPivot.position.set(0.2, 0.5, 0)
    this.bodyPivot.add(this.leftLegPivot, this.rightLegPivot)

    const buildLeg = (pivot: THREE.Group) => {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.28, 4, 6), furMat)
      leg.position.y = -0.22
      pivot.add(leg)
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.38), shoeMat)
      shoe.position.set(0, -0.42, 0.08)
      pivot.add(shoe)
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.06, 0.39), this.jerseyMat)
      trim.position.set(0, -0.46, 0.08)
      pivot.add(trim)
    }
    buildLeg(this.leftLegPivot)
    buildLeg(this.rightLegPivot)

    // 尾巴
    this.tailPivot.position.set(0, 0.65, -0.42)
    this.bodyPivot.add(this.tailPivot)
    this.buildTail(species, furMat, accentMat)

    // 角色預設面向 +X（田徑場往右跑）
    this.bodyPivot.rotation.y = Math.PI / 2

    addCastShadow(this.bodyPivot)

    // 頭頂玩家名稱標籤
    this.labelSprite = createNameplate(player.name, player.hex, index + 1)
    this.labelSprite.position.set(0, LABEL_Y, 0)
    this.root.add(this.labelSprite)
  }

  private buildHeadFeatures(species: SpeciesStyle, furMat: THREE.Material, accentMat: THREE.Material) {
    if (species.kind === 'bunny') {
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.44, 4, 6), furMat)
        ear.position.set(side * 0.2, 0.88, -0.02)
        ear.rotation.z = side * -0.14
        this.headPivot.add(ear)
        const inner = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.34, 4, 5), accentMat)
        inner.position.set(side * 0.2, 0.86, 0.05)
        inner.rotation.z = side * -0.14
        this.headPivot.add(inner)
      }
    } else if (species.kind === 'bear' || species.kind === 'panda' || species.kind === 'otter') {
      const earMat = species.kind === 'panda' ? accentMat : furMat
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.15, 7, 6), earMat)
        ear.position.set(side * 0.34, 0.62, 0)
        this.headPivot.add(ear)
      }
    } else if (species.kind === 'cat' || species.kind === 'fox' || species.kind === 'pig') {
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.36, 4), furMat)
        ear.position.set(side * 0.28, 0.72, 0)
        ear.rotation.z = side * -0.25
        this.headPivot.add(ear)
        if (species.kind === 'fox') {
          const tip = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.16, 4), accentMat)
          tip.position.set(side * 0.31, 0.82, 0)
          tip.rotation.z = side * -0.25
          this.headPivot.add(tip)
        }
      }
    } else if (species.kind === 'chick') {
      for (let i = 0; i < 3; i++) {
        const crest = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.22, 5), accentMat)
        crest.position.set((i - 1) * 0.09, 0.74 + (i === 1 ? 0.06 : 0), 0.04)
        crest.rotation.z = (1 - i) * 0.22
        this.headPivot.add(crest)
      }
    } else if (species.kind === 'dino') {
      for (let i = 0; i < 3; i++) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.24, 4), accentMat)
        spike.position.set(0, 0.68 - i * 0.16, -0.2 - i * 0.16)
        spike.rotation.x = -0.6 - i * 0.35
        this.headPivot.add(spike)
      }
    } else if (species.kind === 'owl') {
      for (const side of [-1, 1]) {
        const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.24, 4), accentMat)
        tuft.position.set(side * 0.28, 0.68, 0.05)
        tuft.rotation.z = side * -0.45
        this.headPivot.add(tuft)
      }
    }
  }

  private buildTail(species: SpeciesStyle, furMat: THREE.Material, accentMat: THREE.Material) {
    if (species.kind === 'fox') {
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.72, 6), furMat)
      tail.rotation.x = -1.1
      tail.position.set(0, 0.14, -0.28)
      this.tailPivot.add(tail)
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 5), accentMat)
      tip.position.set(0, 0.28, -0.56)
      this.tailPivot.add(tip)
    } else if (species.kind === 'cat' || species.kind === 'dino' || species.kind === 'otter') {
      const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.45, 4, 5), furMat)
      tail.rotation.x = -0.9
      tail.position.set(0, 0.1, -0.24)
      this.tailPivot.add(tail)
    } else {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.15, 7, 5), furMat)
      puff.position.set(0, 0.04, -0.06)
      this.tailPivot.add(puff)
    }
  }

  /**
   * Accepts the legacy ten states and richer semantic actions ('kick', 'drive', 'cheer'…).
   * Mocap-capable characters play the action through the per-game motion profile; others
   * use the legacy state the action degrades to.
   */
  /** The mocap clip playing now (null when the character uses its own / procedural animation). */
  get motionClip() { return this.motion?.active ? this.motion.state.clip : null }
  /** Plays the current action again from the start; shuffle actions (dance) pick another clip. */
  restartAction() { this.motion?.restart() }
  /** Seconds the mocap clip for `action` lasts on this character (null without mocap). */
  actionSeconds(action: MotionAction): number | null { return this.motion?.usable ? this.motion.clipSeconds(action) : null }

  setAnimation(action: CharacterAnim | MotionAction, speed = 1) {
    if(this.player.character==='vroid-sunshine'&&['attack','hit','swing','punch','kick','sword','shoot','throw','chop'].includes(action))action='idle'
    const anim = legacyOf(action as MotionAction) as CharacterAnim
    this.action = action as MotionAction
    if (this.anim !== anim || this.root.userData.partyCharacterAudit?.action !== action) {
      this.anim = anim
      this.animTime = 0
      this.auditModel()
    }
    this.animSpeed = Math.max(0.4, Math.min(4.0, speed))
  }

  private handBone: THREE.Object3D | null | undefined
  /**
   * World position of the right hand: the GLB's hand bone when the model has one, otherwise the
   * procedural arm's end. Props (weapons) follow it every frame.
   */
  handWorld(out: THREE.Vector3): THREE.Vector3 {
    if (this.model && this.handBone === undefined) this.handBone = detectBoneMap(this.model.root).rightHand ?? null
    if (this.model && this.handBone) return this.handBone.getWorldPosition(out)
    this.rightArmPivot.updateWorldMatrix(true, false)
    return out.set(0, -0.55, 0.05).applyMatrix4(this.rightArmPivot.matrixWorld)
  }
  /** World quaternion of the right hand bone so weapons rotate identically with real mocap swings. */
  handWorldQuaternion(out: THREE.Quaternion): THREE.Quaternion {
    if (this.model && this.handBone === undefined) this.handBone = detectBoneMap(this.model.root).rightHand ?? null
    if (this.model && this.handBone) return this.handBone.getWorldQuaternion(out)
    this.rightArmPivot.updateWorldMatrix(true, false)
    return this.rightArmPivot.getWorldQuaternion(out)
  }
  private loadout: Loadout | null = null
  /** What the character carries: replaces idle / run / attack motions with ones that fit (null = the game's own). */
  /** Gives this character a motion profile of its own instead of the game's (e.g. 'drive' for the one player in a vehicle). */
  setRole(profile: string | null) { this.role = profile; this.motion?.setRole(profile) }
  private role: string | null = null
  setLoadout(loadout: Loadout | null) { this.loadout = loadout; this.motion?.setLoadout(loadout) }
  /** Closes the fingers round a held prop (0 open – 1 fist); null leaves the hands alone. */
  setFists(fists: { right: number; left: number } | null) { if (this.motion) this.motion.fists = fists }
  /** Call after moving the character somewhere else (podium): its next motion starts at once instead of getting up first. */
  cutMotion() { this.motion?.cutNext() }
  private readonly held = new Map<'right' | 'left', { prop: THREE.Object3D; how: HoldSpec }>()
  /**
   * Puts a prop in the fist (right unless `how.hand` says left); it follows the hand through every motion until
   * replaced (null = empty hands). The prop may live anywhere in the scene. Characters without a mocap skeleton
   * keep the game's own placement.
   */
  hold(prop: THREE.Object3D | null, how: HoldSpec = {}) {
    if (prop) { this.held.set(how.hand ?? 'right', { prop, how }); return }
    if (this.held.size) this.setFists(null)
    this.held.clear()
  }
  /** Puts away whatever is held (end of the round): hands empty and the props hidden. */
  stow() { for (const { prop } of this.held.values()) prop.visible = false; this.hold(null) }
  /** For things the game mounts on this character that must turn with it (a board, a tank); lives under `root`. */
  get gear(): THREE.Group {
    if (!this.gearGroup) { this.gearGroup = new THREE.Group(); this.gearGroup.rotation.y = this.bodyPivot.rotation.y; this.root.add(this.gearGroup) }
    return this.gearGroup
  }
  private gearGroup: THREE.Group | null = null
  /** 只藏身體、留著名牌：無敵閃爍時仍認得出是誰。不動 visible，那個由模型載入流程管理。 */
  setBodyHidden(hidden: boolean) { this.bodyPivot.scale.setScalar(hidden ? 1e-4 : 1) }
  /** Hides everything the game mounted on this character (board, tube, pack), leaving the body and the name tag. */
  undress() { for (const o of this.root.children) if (o !== this.bodyPivot && o !== this.labelSprite && o !== this.marker) o.visible = false }
  private readonly straps: { prop: THREE.Object3D; at: 'back' | 'face'; offset: THREE.Vector3 }[] = []
  /**
   * Ties a prop to the back or the face, so that it leans and lies down with the body. `offset` and the prop's own
   * axes are x = left, y = up the spine, z = forward, in the character's own size. Without mocap the prop stays put.
   */
  strap(prop: THREE.Object3D, at: 'back' | 'face', offset = new THREE.Vector3()) { this.straps.push({ prop, at, offset }) }
  private placeStraps() {
    const b = this.motion?.active ? this.motion.bones : null
    if (!this.straps.length || !b?.hips || !b.neck || !b.head || !b.leftUpperArm || !b.rightUpperArm) return
    this.root.updateWorldMatrix(true, true)
    const at = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3())
    const neck = at(b.neck), head = at(b.head), side = at(b.leftUpperArm).sub(at(b.rightUpperArm)), size = this.root.getWorldScale(new THREE.Vector3()).y
    for (const s of this.straps) {
      if (!s.prop.parent) continue
      const up = (s.at === 'back' ? neck.clone().sub(at(b.hips)) : head.clone().sub(neck)).normalize()
      const fwd = side.clone().cross(up).normalize(), left = up.clone().cross(fwd)
      const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(left, up, fwd))
      const p = s.offset.clone().multiplyScalar(size).applyQuaternion(q).add(s.at === 'back' ? neck : head)
      s.prop.parent.updateWorldMatrix(true, false)
      s.prop.position.copy(s.prop.parent.worldToLocal(p))
      s.prop.quaternion.copy(q).premultiply(s.prop.parent.getWorldQuaternion(new THREE.Quaternion()).invert())
    }
  }
  private placeHeld() {
    const g = this.grips
    if (!this.held.size || !g) return
    const fists = { right: 0, left: 0 }
    this.root.updateWorldMatrix(true, true)
    for (const [hand, { prop, how }] of this.held) {
      if (!prop.visible || !prop.parent) continue
      fists[hand] = how.fist ?? 1
      if (how.both) fists.right = fists.left = 1
      prop.parent.updateWorldMatrix(true, false)
      if (!how.aimed) {
        prop.quaternion.copy(g[hand].orientation(new THREE.Quaternion(), how.lean)).multiply(how.turn ?? NO_TURN)
          .premultiply(prop.parent.getWorldQuaternion(new THREE.Quaternion()).invert())
      }
      prop.parent.worldToLocal(g[hand].position(prop.position))
      if (how.grip) prop.position.sub(_v.copy(how.grip).multiply(prop.scale).applyQuaternion(prop.quaternion))
    }
    this.setFists(fists.right || fists.left ? fists : null)
  }
  /**
   * Keeps hands, feet or pelvis on world positions while the motion plays: both hands on a handlebar, feet on turning
   * pedals, palms on a crate. Call it every frame (before the characters update); null lets go. Characters without a
   * mocap skeleton ignore it.
   */
  pin(pins: Pins | null) { if (this.motion?.limbs) this.motion.limbs.pins = this.podiumYaw === null ? pins : null }
  /** How high the shoulders are above the ground at the moment (null until a humanoid model is there): fits desks and handles to the body. */
  get shoulderHeight(): number | null {
    const arm = this.motion?.bones.leftUpperArm
    return arm ? arm.getWorldPosition(new THREE.Vector3()).y - this.root.getWorldPosition(new THREE.Vector3()).y : null
  }
  private helm: Helm | null = null
  private crate: THREE.Mesh | null = null
  /** Puts a crate under anyone too short for a bench or tray, so that the shoulders reach `shoulders` above `floor`. Call every frame. */
  stepUp(shoulders: number, floor = 0) {
    const have = this.shoulderHeight, lift = this.podiumYaw === null && have ? Math.max(0, shoulders - have) : 0
    if (this.podiumYaw === null) this.root.position.y = floor + lift
    if (lift > 0.08 && !this.crate) {
      this.crate = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1, 0.65), new THREE.MeshStandardMaterial({ color: 0x9a6b3e, roughness: 0.8 }))
      this.crate.castShadow = this.crate.receiveShadow = true
      this.root.add(this.crate)
    }
    if (this.crate) { this.crate.visible = lift > 0.08; this.crate.scale.y = Math.max(0.01, lift); this.crate.position.y = -lift / 2 }
  }
  /** Points a two-handed gun at a world position by turning the upper body (null = as the motion has it). */
  setAim(target: THREE.Vector3 | null) { if (this.motion) this.motion.aim = target }
  /** The hands of a humanoid model once it has loaded and is playing mocap, else null. */
  get grips() { return this.motion?.active ? this.motion.grips : null }
  /** World rotation of the body (its +Z is the direction the character faces). */
  bodyWorldQuaternion(out: THREE.Quaternion): THREE.Quaternion {
    return this.bodyPivot.getWorldQuaternion(out)
  }

  setFacing(rad: number) {
    this.facing = rad
    if (this.podiumYaw === null) this.bodyPivot.rotation.y = rad
  }
  /**
   * 頒獎台期間鎖住面向（世界座標的 yaw，+Z＝0）：遊戲之後再呼叫 setFacing、或把 root 轉掉，
   * 角色仍然正對觀眾。傳 null 解除。
   */
  facePodium(worldYaw: number | null) {
    this.podiumYaw = worldYaw
    if (worldYaw !== null) { this.motion?.limbs?.drop(); if (this.crate) this.crate.visible = false }
    if (worldYaw === null) this.bodyPivot.rotation.y = this.facing
    else this.applyPodiumYaw()
  }
  private podiumYaw: number | null = null
  private applyPodiumYaw() {
    if (this.podiumYaw === null) return
    const parent = this.bodyPivot.parent
    let base = 0
    if (parent) {
      parent.getWorldQuaternion(_podiumQ)
      _podiumF.set(0, 0, 1).applyQuaternion(_podiumQ)
      base = Math.atan2(_podiumF.x, _podiumF.z)
    }
    this.bodyPivot.rotation.y = this.podiumYaw - base
  }
  private facing = Math.PI / 2
  private cheerTurn = 0

  /** Winners cheer towards the screen even when the game still sets its gameplay heading (#139). */
  private faceAudienceWhileCheering(dt: number) {
    const cheering = CHEER_ACTIONS.has(this.action)
    this.cheerTurn = THREE.MathUtils.clamp(this.cheerTurn + (cheering ? dt : -dt) * 3, 0, 1)
    if (this.cheerTurn <= 0) return
    const want = audienceYaw(this.bodyPivot)
    if (want === null) return
    // shortest way round from the game's heading to the camera
    const d = Math.atan2(Math.sin(want - this.facing), Math.cos(want - this.facing))
    this.bodyPivot.rotation.y = this.facing + d * THREE.MathUtils.smoothstep(this.cheerTurn, 0, 1)
  }

  /** World position, width and height of the name plate at its normal place, or null when it is hidden. */
  labelBox(): { at: THREE.Vector3; w: number; h: number } | null {
    if (!this.labelSprite?.visible || !this.root.visible) return null
    const scale = this.root.getWorldScale(new THREE.Vector3())
    const at = this.root.localToWorld(new THREE.Vector3(0, LABEL_Y, 0))
    return { at, w: (this.labelSprite.scale.x / this.labelZoom) * scale.x, h: (this.labelSprite.scale.y / this.labelZoom) * scale.y }
  }

  /** Draws the name plate `zoom` times its normal size; `labelBox` keeps reporting the normal one. */
  zoomLabel(zoom: number) {
    if (!this.labelSprite) return
    this.labelSprite.scale.multiplyScalar(zoom / this.labelZoom)
    this.labelZoom = zoom
  }

  /** Lifts the name plate above its normal place, in world units. */
  liftLabel(by: number) {
    if (this.labelSprite) this.labelSprite.position.y = LABEL_Y + by / Math.max(0.01, this.root.getWorldScale(new THREE.Vector3()).y)
  }

  /** Shifts the name plate horizontally in world units (x, z) so dense crowds fan out cleanly. */
  shiftLabel(dx: number, dz = 0) {
    if (!this.labelSprite) return
    const scale = this.root.getWorldScale(new THREE.Vector3())
    const invQuat = new THREE.Quaternion().copy(this.root.getWorldQuaternion(new THREE.Quaternion())).invert()
    const local = new THREE.Vector3(dx, 0, dz).applyQuaternion(invQuat)
    this.labelSprite.position.x = local.x / Math.max(0.01, scale.x)
    this.labelSprite.position.z = local.z / Math.max(0.01, scale.z)
  }

  /** Number on the name plate: the seat number while playing, the rank (ties share one) on a podium. */
  setLabelNumber(n: number) {
    if (!this.labelSprite) return
    const next = createNameplate(this.player.name, this.player.hex, n)
    const old = this.labelSprite.material
    this.labelSprite.material = next.material
    this.labelSprite.scale.set(next.scale.x * this.labelZoom, next.scale.y * this.labelZoom, 1)
    old.map?.dispose(); old.dispose()
  }

  setLabelVisible(visible: boolean) {
    this.labelRequested = visible
    if (this.labelSprite) this.labelSprite.visible = visible || !!this.marker
  }

  get currentAnim() {
    return this.anim
  }
  /** The semantic action last requested (e.g. 'aim', 'drive'); currentAnim is its legacy fallback. */
  get currentAction(): MotionAction {
    return this.action
  }

  update(dt: number) {
    if (this.gearGroup) this.gearGroup.rotation.y = this.bodyPivot.rotation.y
    // 只隨場景更新倒數，暫停或銷毀後沒有獨立計時器。
    if (this.retryIn !== null && (this.retryIn -= Math.max(0, dt)) <= 0) {
      this.retryIn = null
      this.attemptedModel = false
    }
    this.tryApprovedModel()
    this.animTime += dt * this.animSpeed
    const t = this.animTime
    const lerp = Math.min(1, Math.max(0.05, dt * 14))

    // Ground speed from actual root displacement (games own movement; animation follows it).
    this.root.getWorldPosition(_wp)
    if (Number.isFinite(this.lastWorld.x) && dt > 0) {
      const v = Math.hypot(_wp.x - this.lastWorld.x, _wp.z - this.lastWorld.z) / dt
      // Ignore teleports / respawns.
      if (v < 25) this.groundSpeed += (v - this.groundSpeed) * Math.min(1, dt * 8)
    }
    this.lastWorld.copy(_wp)
    if (this.podiumYaw === null) this.faceAudienceWhileCheering(dt)
    else this.applyPodiumYaw()

    // Drivers whose vehicle has no controls to hold get a steering wheel of their own.
    if (this.motion?.limbs) {
      const seated = this.motionClip === 'drive' && this.podiumYaw === null
      if (seated && !this.motion.limbs.pins && !this.helm) this.helm = new Helm(this.bodyPivot, this.player.color)
      this.helm?.update(seated, this.motion.limbs, this.motion.bones, dt)
    }
    const driven = !!this.model && !!this.motion?.update(this.action, this.animSpeed, dt, this.groundSpeed)
    if (this.motion && this.root.userData.partyCharacterAudit?.motion?.clip !== this.motion.state.clip) this.auditModel()
    if (driven && this.model) {
      // Mocap carries its own weight shift / lean; relax the procedural overlay.
      this.model.releaseLegacy()
      this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, 0, lerp)
      this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, 0, lerp)
      this.bodyPivot.rotation.z = THREE.MathUtils.lerp(this.bodyPivot.rotation.z, 0, lerp)
      this.placeStraps(); this.placeHeld()
      return
    }
    if (this.model) {
      this.model.update(this.anim, this.animSpeed, dt)
      // 在 GLB 骨架動畫上疊加全身重心與軀幹傾角（跑步前傾、划船後靠、揮手搖擺、勝利跳躍）
      let bodyY = 0
      let bodyPitch = 0
      let bodyRoll = 0
      switch (this.anim) {
        case 'idle': {
          bodyY = Math.sin(t * 2.8) * 0.025
          bodyRoll = Math.sin(t * 1.4) * 0.02
          break
        }
        case 'run': {
          const w = t * 11.0
          bodyY = Math.abs(Math.sin(w)) * 0.14
          // 跑步明顯往前傾，速度越快前傾越明顯
          bodyPitch = 0.2 + Math.min(0.16, Math.max(0, this.animSpeed - 1) * 0.08)
          bodyRoll = Math.sin(w) * 0.065
          break
        }
        case 'swing': {
          // 划船 / 揮拉：前半前探抓水、後半大幅往後靠拉槳
          const cycle = Math.sin(t * 7.5)
          bodyPitch = -0.14 - cycle * 0.24
          bodyY = Math.max(0, -cycle) * 0.05
          bodyRoll = Math.cos(t * 7.5) * 0.04
          break
        }
        case 'wave': {
          // 打招呼揮手：親切微傾 + 輕快左右搖擺
          bodyY = Math.abs(Math.sin(t * 4.2)) * 0.045
          bodyPitch = 0.05
          bodyRoll = Math.sin(t * 4.2) * 0.09
          break
        }
        case 'jump': {
          bodyY = 0.22 + Math.sin(t * 6.5) * 0.12
          bodyPitch = -0.1
          break
        }
        case 'attack': {
          const s = Math.sin(t * 10)
          bodyPitch = 0.12 + Math.max(0, s) * 0.2
          bodyRoll = -s * 0.08
          break
        }
        case 'hit': {
          bodyPitch = -0.32
          bodyY = 0.06
          bodyRoll = Math.sin(t * 26) * 0.12
          break
        }
        case 'fall': {
          bodyPitch = 0.42 + Math.sin(t * 8) * 0.18
          bodyRoll = Math.sin(t * 12) * 0.22
          break
        }
        case 'victory': {
          const w = t * 6.8
          bodyY = Math.abs(Math.sin(w)) * 0.28
          bodyPitch = -0.06
          bodyRoll = Math.sin(w * 0.5) * 0.09
          break
        }
        case 'lose': {
          bodyY = -0.06
          bodyPitch = 0.18
          bodyRoll = Math.sin(t * 2.2) * 0.05
          break
        }
      }
      this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, bodyY, lerp)
      this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, bodyPitch, lerp)
      this.bodyPivot.rotation.z = THREE.MathUtils.lerp(this.bodyPivot.rotation.z, bodyRoll, lerp)
      return
    }

    let bodyY = 0
    let bodyPitch = 0
    let bodyRoll = 0
    let headPitch = 0
    let headYaw = 0
    let lArmX = 0
    let rArmX = 0
    let lArmZ = 0.15
    let rArmZ = -0.15
    let lLegX = 0
    let rLegX = 0
    let tailY = 0
    let emissive = 0

    switch (this.anim) {
      case 'idle': {
        bodyY = Math.sin(t * 3.2) * 0.05
        headYaw = Math.sin(t * 1.4) * 0.16
        lArmX = Math.sin(t * 3.2) * 0.12
        rArmX = -Math.sin(t * 3.2) * 0.12
        tailY = Math.sin(t * 4.5) * 0.25
        break
      }
      case 'run': {
        const w = t * 11.5
        bodyY = Math.abs(Math.sin(w)) * 0.28
        bodyPitch = 0.24 + Math.min(0.18, (this.animSpeed - 1) * 0.07)
        bodyRoll = Math.sin(w) * 0.1
        headPitch = -0.14
        lArmX = Math.sin(w) * 1.15
        rArmX = -Math.sin(w) * 1.15
        lArmZ = 0.28
        rArmZ = -0.28
        lLegX = -Math.sin(w) * 1.25
        rLegX = Math.sin(w) * 1.25
        tailY = Math.sin(w * 1.2) * 0.4
        break
      }
      case 'jump': {
        bodyY = 0.55 + Math.sin(t * 6) * 0.15
        bodyPitch = -0.12
        lArmX = -2.4
        rArmX = -2.4
        lArmZ = 0.35
        rArmZ = -0.35
        lLegX = 0.65
        rLegX = -0.35
        break
      }
      case 'attack': {
        const s = Math.sin(t * 10)
        bodyPitch = 0.35
        rArmX = -1.6 - Math.max(0, s) * 0.7
        lArmX = 0.5
        lLegX = -0.4
        rLegX = 0.5
        break
      }
      case 'swing': {
        const s = Math.sin(t * 9)
        bodyPitch = -0.16 - s * 0.24
        bodyRoll = s * 0.14
        lArmX = -1.4 + s * 1.2
        rArmX = -1.4 + s * 1.2
        lArmZ = 0.2
        rArmZ = -0.2
        break
      }
      case 'hit': {
        bodyPitch = -0.45
        bodyY = 0.12
        headPitch = -0.3
        lArmX = -0.9
        rArmX = -0.9
        lArmZ = 0.6
        rArmZ = -0.6
        emissive = 0.55 * (0.5 + 0.5 * Math.sin(t * 28))
        break
      }
      case 'fall': {
        bodyPitch = 0.8 + t * 1.6
        bodyRoll = Math.sin(t * 14) * 0.35
        lArmX = Math.sin(t * 16) * 1.4
        rArmX = -Math.sin(t * 16) * 1.4
        lLegX = Math.cos(t * 16) * 1.1
        rLegX = -Math.cos(t * 16) * 1.1
        break
      }
      case 'wave': {
        rArmX = -2.35
        rArmZ = -0.45 + Math.sin(t * 18) * 0.45
        headYaw = Math.sin(t * 5) * 0.15
        break
      }
      case 'victory': {
        const w = t * 7.2
        bodyY = Math.abs(Math.sin(w)) * 0.45
        headPitch = -0.15
        lArmX = -2.75 + Math.sin(w * 2) * 0.28
        rArmX = -2.75 - Math.sin(w * 2) * 0.28
        lArmZ = 0.45
        rArmZ = -0.45
        lLegX = Math.sin(w) * 0.35
        rLegX = -Math.sin(w) * 0.35
        tailY = Math.sin(w * 2) * 0.5
        break
      }
      case 'lose': {
        bodyY = -0.12
        bodyPitch = 0.28
        headPitch = 0.35
        headYaw = Math.sin(t * 2.4) * 0.28
        lArmX = 0.25
        rArmX = 0.25
        lArmZ = 0.06
        rArmZ = -0.06
        break
      }
    }

    this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, bodyY, lerp)
    this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, bodyPitch, lerp)
    this.bodyPivot.rotation.z = THREE.MathUtils.lerp(this.bodyPivot.rotation.z, bodyRoll, lerp)
    this.headPivot.rotation.x = THREE.MathUtils.lerp(this.headPivot.rotation.x, headPitch, lerp)
    this.headPivot.rotation.y = THREE.MathUtils.lerp(this.headPivot.rotation.y, headYaw, lerp)
    this.leftArmPivot.rotation.x = THREE.MathUtils.lerp(this.leftArmPivot.rotation.x, lArmX, lerp)
    this.rightArmPivot.rotation.x = THREE.MathUtils.lerp(this.rightArmPivot.rotation.x, rArmX, lerp)
    this.leftArmPivot.rotation.z = THREE.MathUtils.lerp(this.leftArmPivot.rotation.z, lArmZ, lerp)
    this.rightArmPivot.rotation.z = THREE.MathUtils.lerp(this.rightArmPivot.rotation.z, rArmZ, lerp)
    this.leftLegPivot.rotation.x = THREE.MathUtils.lerp(this.leftLegPivot.rotation.x, lLegX, lerp)
    this.rightLegPivot.rotation.x = THREE.MathUtils.lerp(this.rightLegPivot.rotation.x, rLegX, lerp)
    this.tailPivot.rotation.y = THREE.MathUtils.lerp(this.tailPivot.rotation.y, tailY, lerp)

    this.jerseyMat.emissive.setRGB(emissive, emissive * 0.2, emissive * 0.2)
  }
}

const _wp = new THREE.Vector3()
const _podiumQ = new THREE.Quaternion()
const _podiumF = new THREE.Vector3()
const CHEER_ACTIONS = new Set<string>(['victory', 'cheer', 'superhero'])

export const NAMEPLATE_BASE_FONT_PX = 26
export const NAMEPLATE_MIN_FONT_PX = 18
export const NAMEPLATE_MIN_WIDTH = 112
export const NAMEPLATE_MAX_WIDTH = 262
export const NAMEPLATE_TEXT_X = 60
export const NAMEPLATE_RIGHT_PAD = 14
export const NAMEPLATE_MAX_TEXT_WIDTH = NAMEPLATE_MAX_WIDTH - NAMEPLATE_TEXT_X - NAMEPLATE_RIGHT_PAD
const NAMEPLATE_FONT_FAMILY = '"PingFang TC", "Noto Sans TC", system-ui, sans-serif'
const NAMEPLATE_CANVAS_SCALE = 2

export interface NameplateLayout {
  text: string
  fontPx: number
  textWidth: number
  width: number
  truncated: boolean
}

export function estimateNameplateTextWidth(text: string, fontPx: number): number {
  let width = 0
  for (const ch of text) {
    width += ch.charCodeAt(0) > 127 ? fontPx : fontPx * 0.58
  }
  return width
}

/**
 * 計算 3D 頭上名牌的文字、字級與膠囊寬度：
 * - 先以預設字級（26px）嘗試完整顯示；
 * - 放不下時逐步縮小字級（最低 18px，確保電視距離清晰可讀）讓系統自動長名字也能完整呈現，且不顯著放寬膠囊；
 * - 降到 18px 仍超出（玩家自訂超長名）才依 code point 從尾端截斷並加上「…」。
 */
export function layoutNameplate(
  name: string,
  measure: (text: string, fontPx: number) => number = estimateNameplateTextWidth,
): NameplateLayout {
  const clean = name.trim()
  const chars = Array.from(clean)
  if (!chars.length) {
    return { text: '', fontPx: NAMEPLATE_BASE_FONT_PX, textWidth: 0, width: NAMEPLATE_MIN_WIDTH, truncated: false }
  }

  const baseW = measure(clean, NAMEPLATE_BASE_FONT_PX)
  if (baseW <= NAMEPLATE_MAX_TEXT_WIDTH) {
    return {
      text: clean,
      fontPx: NAMEPLATE_BASE_FONT_PX,
      textWidth: baseW,
      width: Math.round(Math.min(NAMEPLATE_MAX_WIDTH, Math.max(NAMEPLATE_MIN_WIDTH, NAMEPLATE_TEXT_X + baseW + NAMEPLATE_RIGHT_PAD))),
      truncated: false,
    }
  }

  let fontPx = Math.min(
    NAMEPLATE_BASE_FONT_PX - 1,
    Math.max(NAMEPLATE_MIN_FONT_PX, Math.floor(NAMEPLATE_BASE_FONT_PX * (NAMEPLATE_MAX_TEXT_WIDTH / Math.max(1, baseW)))),
  )
  while (fontPx >= NAMEPLATE_MIN_FONT_PX) {
    const w = measure(clean, fontPx)
    if (w <= NAMEPLATE_MAX_TEXT_WIDTH) {
      return {
        text: clean,
        fontPx,
        textWidth: w,
        width: Math.round(Math.min(NAMEPLATE_MAX_WIDTH, Math.max(NAMEPLATE_MIN_WIDTH, NAMEPLATE_TEXT_X + w + NAMEPLATE_RIGHT_PAD))),
        truncated: false,
      }
    }
    fontPx--
  }

  const ellipsis = '…'
  for (let len = chars.length - 1; len >= 1; len--) {
    const candidate = `${chars.slice(0, len).join('')}${ellipsis}`
    const w = measure(candidate, NAMEPLATE_MIN_FONT_PX)
    if (w <= NAMEPLATE_MAX_TEXT_WIDTH) {
      return {
        text: candidate,
        fontPx: NAMEPLATE_MIN_FONT_PX,
        textWidth: w,
        width: Math.round(Math.min(NAMEPLATE_MAX_WIDTH, Math.max(NAMEPLATE_MIN_WIDTH, NAMEPLATE_TEXT_X + w + NAMEPLATE_RIGHT_PAD))),
        truncated: true,
      }
    }
  }

  const ew = measure(ellipsis, NAMEPLATE_MIN_FONT_PX)
  return {
    text: ellipsis,
    fontPx: NAMEPLATE_MIN_FONT_PX,
    textWidth: ew,
    width: Math.round(Math.min(NAMEPLATE_MAX_WIDTH, Math.max(NAMEPLATE_MIN_WIDTH, NAMEPLATE_TEXT_X + ew + NAMEPLATE_RIGHT_PAD))),
    truncated: true,
  }
}

function createNameplate(name: string, hex: string, num: number): THREE.Sprite {
  const canvas = document.createElement('canvas')
  const measureCtx = canvas.getContext('2d')
  const measure = (text: string, fontPx: number) => {
    if (!measureCtx) return estimateNameplateTextWidth(text, fontPx)
    measureCtx.font = `800 ${fontPx}px ${NAMEPLATE_FONT_FAMILY}`
    const measured = measureCtx.measureText?.(text)?.width
    return typeof measured === 'number' && Number.isFinite(measured) ? measured : estimateNameplateTextWidth(text, fontPx)
  }
  const layout = layoutNameplate(name, measure)
  const width = layout.width
  // 2x 超取樣讓縮小的系統長名字在 1080p 電視上維持銳利
  canvas.width = width * NAMEPLATE_CANVAS_SCALE
  canvas.height = 72 * NAMEPLATE_CANVAS_SCALE
  const g = canvas.getContext('2d')
  if (g) {
    g.scale(NAMEPLATE_CANVAS_SCALE, NAMEPLATE_CANVAS_SCALE)
    g.clearRect(0, 0, width, 72)
    g.fillStyle = 'rgba(15, 23, 42, 0.78)'
    g.strokeStyle = hex
    g.lineWidth = 6
    g.beginPath()
    g.roundRect(8, 8, width - 16, 56, 28)
    g.fill()
    g.stroke()

    // 編號圓點
    g.fillStyle = hex
    g.beginPath()
    g.arc(35, 36, 17, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#0f172a'
    g.font = '900 22px system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(`${num}`, 35, 37)

    // 名字
    g.fillStyle = '#ffffff'
    g.font = `800 ${layout.fontPx}px ${NAMEPLATE_FONT_FAMILY}`
    g.textAlign = 'left'
    g.fillText(layout.text, NAMEPLATE_TEXT_X, 37)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })
  const sprite = new THREE.Sprite(mat)
  sprite.scale.set((2.4 * width) / 256, 0.68, 1)
  return sprite
}
