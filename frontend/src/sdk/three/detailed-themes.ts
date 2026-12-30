export type DetailedThemeId =
  | 'meadow'
  | 'snow'
  | 'dungeon'
  | 'city'
  | 'space'
  | 'beach'
  | 'indoor'
  | 'arena'

export interface ThemeAssetSpec {
  id: string
  height: number
  /** 相對場地半徑的距離倍率 */
  radiusScale: number
  /** 角度偏移（弧度，0 為相機正對面遠景） */
  angles: number[]
  yOffset?: number
  faceCenter?: boolean
  tint?: number
  emissive?: number
  emissiveIntensity?: number
}

export interface DetailedThemeConfig {
  id: DetailedThemeId
  hdri: string
  /** 預設是否將 HDRI 設為 360° 天空背景（夜間／暗房／問答類可於單一遊戲關閉） */
  hdriBackground: boolean
  backgroundBlurriness: number
  /** 預設地面主 PBR 材質 */
  groundPbr: string
  /** 備用建築／牆面 PBR 材質 */
  wallPbr: string
  /** 遠景環繞 3D 模型群 */
  props: ThemeAssetSpec[]
  /** 場邊 3D 觀眾（KayKit 角色），null 表示不放置 */
  crowd?: {
    count: number
    radiusScale: number
    height: number
    spreadArc: number
  } | null
}

export const DETAILED_THEMES: Record<DetailedThemeId, DetailedThemeConfig> = {
  meadow: {
    id: 'meadow',
    hdri: 'hdri.day.01',
    hdriBackground: true,
    backgroundBlurriness: 0.04,
    groundPbr: 'material.grass.01',
    wallPbr: 'material.bricks.01',
    props: [
      { id: 'nature.tree.oak.01', height: 9.5, radiusScale: 1.5, angles: [-0.9, -0.52, 0.52, 0.9] },
      { id: 'nature.rock.volcanic_face.01', height: 15, radiusScale: 2.35, angles: [-0.82, -0.45, 0.45, 0.82], yOffset: -3.5 },
    ],
    crowd: { count: 8, radiusScale: 1.32, height: 1.65, spreadArc: 1.5 },
  },
  snow: {
    id: 'snow',
    hdri: 'hdri.snow.01',
    hdriBackground: true,
    backgroundBlurriness: 0.04,
    groundPbr: 'material.snow.01',
    wallPbr: 'material.ruins_wall.01',
    props: [
      { id: 'nature.rock.volcanic_face.01', height: 16, radiusScale: 2.3, angles: [-0.95, -0.58, 0.58, 0.95], yOffset: -3.5, tint: 0xe6f4ff, emissive: 0x6b92b5, emissiveIntensity: 0.42 },
      { id: 'animal.polar_bear.01', height: 3.2, radiusScale: 1.48, angles: [-0.88, 0.88], faceCenter: true },
    ],
    crowd: { count: 6, radiusScale: 1.38, height: 1.65, spreadArc: 1.45 },
  },
  dungeon: {
    id: 'dungeon',
    hdri: 'hdri.dusk.01',
    hdriBackground: true,
    backgroundBlurriness: 0.06,
    groundPbr: 'material.volcanic_tiles.01',
    wallPbr: 'material.ruins_wall.01',
    props: [
      { id: 'scenery.dungeon.pillar.01', height: 6.2, radiusScale: 1.35, angles: [-0.9, -0.45, 0.45, 0.9] },
      { id: 'scenery.dungeon.torch.01', height: 3.2, radiusScale: 1.24, angles: [-0.68, 0, 0.68] },
      { id: 'scenery.dungeon.banner.01', height: 4.5, radiusScale: 1.32, angles: [-0.22, 0.22], faceCenter: true },
      { id: 'nature.rock.volcanic_face.01', height: 16, radiusScale: 2.2, angles: [-0.55, 0.55], yOffset: -3.5 },
    ],
    crowd: null,
  },
  city: {
    id: 'city',
    hdri: 'hdri.city.01',
    hdriBackground: true,
    backgroundBlurriness: 0.05,
    groundPbr: 'material.asphalt.01',
    wallPbr: 'material.bricks.01',
    props: [
      { id: 'scenery.city.building_a.01', height: 11.5, radiusScale: 1.65, angles: [-0.75, 0.25], faceCenter: true },
      { id: 'scenery.city.building_b.01', height: 12.5, radiusScale: 1.68, angles: [-0.25, 0.75], faceCenter: true },
      { id: 'scenery.city.lamp.01', height: 4.8, radiusScale: 1.28, angles: [-0.92, -0.48, 0.48, 0.92], faceCenter: true },
    ],
    crowd: { count: 8, radiusScale: 1.22, height: 1.6, spreadArc: 1.5 },
  },
  space: {
    id: 'space',
    hdri: 'hdri.dusk.01',
    hdriBackground: false,
    backgroundBlurriness: 0.08,
    groundPbr: 'material.tiles.01',
    wallPbr: 'material.volcanic_tiles.01',
    props: [
      { id: 'scenery.space.module_a.01', height: 7.5, radiusScale: 1.55, angles: [-0.72, 0.72], faceCenter: true },
      { id: 'scenery.space.module_b.01', height: 8.2, radiusScale: 1.65, angles: [-0.24, 0.24], faceCenter: true },
    ],
    crowd: null,
  },
  beach: {
    id: 'beach',
    hdri: 'hdri.valley.01',
    hdriBackground: true,
    backgroundBlurriness: 0.03,
    groundPbr: 'material.sand.01',
    wallPbr: 'material.planks.01',
    props: [
      { id: 'nature.tree.oak.01', height: 8.8, radiusScale: 1.48, angles: [-0.88, -0.45, 0.45, 0.88] },
      { id: 'nature.rock.volcanic_face.01', height: 14.5, radiusScale: 2.1, angles: [-0.6, 0, 0.6], yOffset: -3.5 },
      { id: 'animal.crab.01', height: 1.4, radiusScale: 1.32, angles: [-0.75, 0.75], faceCenter: true },
    ],
    crowd: { count: 6, radiusScale: 1.3, height: 1.6, spreadArc: 1.35 },
  },
  indoor: {
    id: 'indoor',
    hdri: 'hdri.studio.01',
    hdriBackground: false,
    backgroundBlurriness: 0.08,
    groundPbr: 'material.planks.01',
    wallPbr: 'material.tiles.01',
    props: [
      { id: 'scenery.dungeon.banner.01', height: 4.0, radiusScale: 1.35, angles: [-0.65, 0, 0.65], faceCenter: true },
      { id: 'scenery.dungeon.pillar.01', height: 5.5, radiusScale: 1.42, angles: [-0.95, 0.95] },
    ],
    crowd: { count: 6, radiusScale: 1.28, height: 1.55, spreadArc: 1.4 },
  },
  arena: {
    id: 'arena',
    hdri: 'hdri.day.01',
    hdriBackground: true,
    backgroundBlurriness: 0.05,
    groundPbr: 'material.marble.01',
    wallPbr: 'material.bricks.01',
    props: [
      { id: 'scenery.dungeon.pillar.01', height: 6.5, radiusScale: 1.4, angles: [-0.85, -0.35, 0.35, 0.85] },
      { id: 'scenery.dungeon.banner.01', height: 4.8, radiusScale: 1.36, angles: [-0.6, 0, 0.6], faceCenter: true },
      { id: 'nature.tree.oak.01', height: 9.5, radiusScale: 1.85, angles: [-0.92, 0.92] },
    ],
    crowd: { count: 10, radiusScale: 1.24, height: 1.65, spreadArc: 1.55 },
  },
}

export interface GameDetailedProfile {
  theme: DetailedThemeId
  /** 覆寫是否開啟 360° HDRI 背景（例如夜空、問答題板、2D 風格面板遊戲應關閉） */
  hdriBackground?: boolean
  /** 覆寫遠景佈景半徑（公尺）；未指定時自動從相機距離推算 */
  backdropRadius?: number
  /** 是否跳過擺放遠景 3D 物件（例如純特寫面板／桌面解謎類，避免遮擋） */
  skipProps?: boolean
  /** 是否跳過場邊 3D 觀眾 */
  skipCrowd?: boolean
  /** 長賽道等場地的淨空範圍（公尺）：遠景物件與觀眾落在裡面就不擺，避免站在跑道上或擋住選手 */
  keepClear?: KeepClearArea
}

export interface KeepClearArea { minX: number; maxX: number; minZ: number; maxZ: number }

/** margin 是物件本身的大略半徑，大石頭只有邊緣伸進賽道也算 */
export function blocksKeepClear(area: KeepClearArea | undefined, x: number, z: number, margin: number): boolean {
  return !!area && x > area.minX - margin && x < area.maxX + margin && z > area.minZ - margin && z < area.maxZ + margin
}

/**
 * 295 款遊戲精細版專屬主題與場景配置表（分 6 批每批 50 款逐一審核建立）。
 */
export const GAME_DETAILED_PROFILES: Record<string, GameDetailedProfile> = {
  // ── Batch 1: #001–#050 ──
  '001-mash-sprint': { theme: 'meadow', backdropRadius: 32 },
  '002-quick-fishing': { theme: 'beach', backdropRadius: 20 },
  '003-mining-race': { theme: 'dungeon', hdriBackground: false, backdropRadius: 18 },
  '004-robo-arm': { theme: 'space', hdriBackground: false, backdropRadius: 16 },
  '005-hammer-nails': { theme: 'indoor', backdropRadius: 16 },
  '006-power-generator': { theme: 'space', hdriBackground: false, backdropRadius: 18 },
  '007-cliff-stop': { theme: 'beach', backdropRadius: 24 },
  '008-observation-test': { theme: 'indoor', hdriBackground: false, skipProps: true, skipCrowd: true },
  '009-spot-difference': { theme: 'indoor', hdriBackground: false, skipProps: true, skipCrowd: true },
  '010-quick-quiz': { theme: 'arena', hdriBackground: false, backdropRadius: 20 },
  '011-balloon-pump': { theme: 'arena', backdropRadius: 18 },
  '012-quick-draw': { theme: 'beach', backdropRadius: 22 },
  '013-lumber-chop': { theme: 'meadow', backdropRadius: 20 },
  '014-pancake-flip': { theme: 'indoor', backdropRadius: 15 },
  '015-rowing-race': { theme: 'beach', backdropRadius: 32 },
  '016-tower-stack': { theme: 'city', backdropRadius: 22 },
  '017-red-light': { theme: 'city', backdropRadius: 30 },
  '018-beat-drummer': { theme: 'arena', hdriBackground: false, backdropRadius: 18 },
  '019-kitchen-rhythm': { theme: 'indoor', backdropRadius: 16 },
  '020-copy-clap': { theme: 'arena', backdropRadius: 18 },
  '021-soda-shake': { theme: 'beach', backdropRadius: 16 },
  '022-snowball-roll': { theme: 'snow', backdropRadius: 32, skipCrowd: true },
  '023-stopwatch': { theme: 'arena', hdriBackground: false, skipProps: true },
  '024-flash-count': { theme: 'indoor', hdriBackground: false, skipProps: true, skipCrowd: true },
  '025-memory-lights': { theme: 'space', hdriBackground: false, skipProps: true },
  '026-jump-rope': { theme: 'meadow', backdropRadius: 20 },
  '027-whack-mole': { theme: 'meadow', backdropRadius: 18 },
  '028-basket-shot': { theme: 'city', backdropRadius: 20 },
  '029-dart-throw': { theme: 'indoor', hdriBackground: false, skipProps: true },
  '030-firework': { theme: 'city', hdriBackground: false, backdropRadius: 26 },
  '031-radish-pull': { theme: 'meadow', backdropRadius: 18 },
  '032-hot-potato': { theme: 'dungeon', backdropRadius: 18 },
  '033-dance-copy': { theme: 'arena', hdriBackground: false, backdropRadius: 18 },
  '034-conductor': { theme: 'indoor', hdriBackground: false, backdropRadius: 18 },
  '035-hotdog-catch': { theme: 'city', backdropRadius: 18 },
  '036-sandwich-stack': { theme: 'indoor', backdropRadius: 16 },
  '037-tilt-maze': { theme: 'indoor', hdriBackground: false, skipProps: true, skipCrowd: true },
  '038-balance-tray': { theme: 'indoor', backdropRadius: 16 },
  '039-tilt-golf': { theme: 'meadow', backdropRadius: 22 },
  '040-flashlight-hunt': { theme: 'dungeon', hdriBackground: false, skipProps: true, skipCrowd: true },
  '041-twist-sort': { theme: 'indoor', backdropRadius: 16 },
  '042-line-draw': { theme: 'indoor', hdriBackground: false, skipProps: true, skipCrowd: true },
  '043-scratch-card': { theme: 'indoor', hdriBackground: false, skipProps: true, skipCrowd: true },
  '044-fruit-slice': { theme: 'indoor', hdriBackground: false, skipProps: true },
  '045-jigsaw-rush': { theme: 'indoor', hdriBackground: false, skipProps: true, skipCrowd: true },
  '046-mini-logic': { theme: 'indoor', hdriBackground: false, skipProps: true, skipCrowd: true },
  '047-stroop-color': { theme: 'arena', hdriBackground: false, skipProps: true, skipCrowd: true },
  '048-math-sprint': { theme: 'arena', hdriBackground: false, skipProps: true, skipCrowd: true },
  '049-shadow-match': { theme: 'indoor', hdriBackground: false, skipProps: true, skipCrowd: true },
  '050-flip-match': { theme: 'indoor', hdriBackground: false, skipProps: true, skipCrowd: true },

  // ── Batch 2: #051–#100 ──
  '051-which-more': { theme: 'indoor', hdriBackground: false, skipProps: true, skipCrowd: true },
  '052-scale-guess': { theme: 'indoor', hdriBackground: false, skipProps: true },
  '053-rotate-fit': { theme: 'indoor', hdriBackground: false, skipProps: true, skipCrowd: true },
  '054-arrow-route': { theme: 'dungeon', hdriBackground: false, skipProps: true, skipCrowd: true },
  '055-color-domination': { theme: 'arena', hdriBackground: false, skipProps: true, skipCrowd: true },
  '056-slide-puzzle': { theme: 'indoor', hdriBackground: false, skipProps: true, skipCrowd: true },
  '057-constellation': { theme: 'space', hdriBackground: false, skipProps: true, skipCrowd: true },
  '058-price-guess': { theme: 'indoor', hdriBackground: false, backdropRadius: 18 },
  '059-ice-push': { theme: 'snow', backdropRadius: 20, skipCrowd: true },
  '060-flag-grab': { theme: 'meadow', backdropRadius: 22 },
  '061-rock-dodge': { theme: 'dungeon', backdropRadius: 22 },
  '062-hot-floor': { theme: 'dungeon', backdropRadius: 20 },
  '063-falling-floor': { theme: 'dungeon', backdropRadius: 20 },
  '064-spin-dodge': { theme: 'arena', backdropRadius: 20 },
  '065-block-squeeze': { theme: 'dungeon', backdropRadius: 20 },
  '066-sled-edge': { theme: 'snow', backdropRadius: 30, skipCrowd: true },
  '067-kart-dash': { theme: 'city', backdropRadius: 28 },
  '068-obstacle-run': { theme: 'meadow', backdropRadius: 28 },
  '069-mini-triathlon': { theme: 'beach', backdropRadius: 32, keepClear: { minX: -4, maxX: 108, minZ: -13, maxZ: 45 } },
  '070-burning-bridge': { theme: 'dungeon', backdropRadius: 24 },
  '071-bumper-cars': { theme: 'city', backdropRadius: 22 },
  '072-coin-rush': { theme: 'meadow', backdropRadius: 22 },
  '073-trampoline': { theme: 'arena', backdropRadius: 22 },
  '074-shuttle-dock': { theme: 'space', hdriBackground: false, backdropRadius: 22 },
  '075-boulder-escape': { theme: 'dungeon', backdropRadius: 30, skipCrowd: true },
  '076-ice-skate-coins': { theme: 'snow', backdropRadius: 22, skipCrowd: true },
  '077-treasure-dive': { theme: 'beach', hdriBackground: false, backdropRadius: 24, skipCrowd: true },
  '078-treetop-treasure': { theme: 'meadow', backdropRadius: 22 },
  '079-platform-peril': { theme: 'arena', backdropRadius: 22 },
  '080-stomp-battle': { theme: 'arena', backdropRadius: 20 },
  '081-light-wave': { theme: 'space', hdriBackground: false, backdropRadius: 22 },
  '082-cold-front': { theme: 'snow', backdropRadius: 22 },
  '083-team-paddle': { theme: 'beach', backdropRadius: 32, skipCrowd: true, skipProps: true },
  '084-team-tug': { theme: 'meadow', backdropRadius: 24, skipCrowd: true },
  '085-two-axis-taxi': { theme: 'city', backdropRadius: 24 },
  '086-defuse-team': { theme: 'space', hdriBackground: false, skipProps: true },
  '087-shadow-sync': { theme: 'arena', hdriBackground: false, backdropRadius: 18 },
  '088-match-makers': { theme: 'indoor', hdriBackground: false, skipProps: true, skipCrowd: true },
  '089-jump-the-gun': { theme: 'meadow', backdropRadius: 28, skipCrowd: true },
  '090-turntable': { theme: 'arena', backdropRadius: 20 },
  '091-coin-corral': { theme: 'meadow', backdropRadius: 22 },
  '092-produce-pick': { theme: 'meadow', backdropRadius: 22 },
  '093-sunset-standoff': { theme: 'beach', hdriBackground: false, skipProps: true, skipCrowd: true },
  '094-cookie-cutter': { theme: 'indoor', backdropRadius: 20 },
  '095-ufo-catch': { theme: 'space', hdriBackground: false, backdropRadius: 22 },
  '096-arch-rival': { theme: 'arena', backdropRadius: 22 },
  '097-on-off': { theme: 'space', hdriBackground: false, backdropRadius: 20 },
  '098-crane-blame': { theme: 'city', backdropRadius: 24 },
  '099-snow-brawl': { theme: 'snow', backdropRadius: 22 },
  '100-cage-catch': { theme: 'dungeon', backdropRadius: 22 },

  // ── Batch 3: #101–#150 ──
  '101-dragon-raid': { theme: 'dungeon', backdropRadius: 26 },
  '102-stinger-stomp': { theme: 'dungeon', backdropRadius: 24 },
  '103-wrench-wreck': { theme: 'space', hdriBackground: false, backdropRadius: 22 },
  '104-sumo-boss': { theme: 'arena', backdropRadius: 22 },
  '105-castle-crash': { theme: 'dungeon', backdropRadius: 26 },
  '106-juice-works': { theme: 'indoor', hdriBackground: false, skipProps: true },
  '107-ball-volley': { theme: 'beach', backdropRadius: 22 },
  '108-bingo-cannon': { theme: 'arena', backdropRadius: 24 },
  '109-triple-challenge': { theme: 'meadow', backdropRadius: 26 },
  '110-rescue-op': { theme: 'city', backdropRadius: 24 },
  '111-pinball-arcade': { theme: 'space', hdriBackground: false, skipProps: true, skipCrowd: true },
  '112-mountain-relay': { theme: 'meadow', backdropRadius: 30 },
  '113-tower-smash': { theme: 'arena', backdropRadius: 22 },
  '114-returning-disc': { theme: 'arena', backdropRadius: 24 },
  '115-six-face-grill': { theme: 'indoor', backdropRadius: 18 },
  '116-candy-jar': { theme: 'indoor', backdropRadius: 18 },
  '117-sleepy-bear': { theme: 'meadow', backdropRadius: 20 },
  '118-switch-survivor': { theme: 'dungeon', backdropRadius: 20 },
  '119-trike-dash': { theme: 'city', backdropRadius: 28 },
  '120-flag-signal': { theme: 'arena', backdropRadius: 20 },
  '121-bomb-ring': { theme: 'dungeon', backdropRadius: 20 },
  '122-flashlight-stop': { theme: 'space', hdriBackground: false, backdropRadius: 22 },
  '123-baseball-derby': { theme: 'meadow', backdropRadius: 26 },
  '124-popcorn-catch': { theme: 'arena', backdropRadius: 22 },
  '125-bumper-balls': { theme: 'arena', backdropRadius: 22 },
  '126-penguin-parade': { theme: 'snow', backdropRadius: 24, skipCrowd: true },
  '127-book-escape': { theme: 'indoor', backdropRadius: 20 },
  '128-photo-scramble': { theme: 'city', backdropRadius: 22 },
  '129-snowball-arena': { theme: 'snow', backdropRadius: 24 },
  '130-balloon-team-burst': { theme: 'arena', backdropRadius: 20 },
  '131-leaf-climb': { theme: 'meadow', backdropRadius: 22 },
  '132-pattern-islands': { theme: 'beach', backdropRadius: 24, skipCrowd: true },
  '133-orchard-hive': { theme: 'meadow', backdropRadius: 20 },
  '134-balloon-buggies': { theme: 'city', backdropRadius: 24 },
  '135-dizzy-notes': { theme: 'arena', hdriBackground: false, backdropRadius: 22 },
  '136-sleepy-guard': { theme: 'indoor', backdropRadius: 20 },
  '137-spinner-blasters': { theme: 'space', hdriBackground: false, backdropRadius: 22 },
  '138-mail-mayhem': { theme: 'city', backdropRadius: 24 },
  '139-fish-escape': { theme: 'beach', backdropRadius: 28, skipCrowd: true },
  '140-tilting-island': { theme: 'beach', backdropRadius: 24, skipCrowd: true },
  '141-burrow-revenge': { theme: 'meadow', backdropRadius: 22 },
  '142-rain-garden': { theme: 'meadow', backdropRadius: 22 },
  '143-critter-traps': { theme: 'meadow', backdropRadius: 22 },
  '144-slot-speedway': { theme: 'city', backdropRadius: 28 },
  '145-berry-bakery': { theme: 'indoor', backdropRadius: 20 },
  '146-windup-flight': { theme: 'meadow', backdropRadius: 30 },
  '147-shelf-memory': { theme: 'indoor', hdriBackground: false, skipProps: true },
  '148-door-manor': { theme: 'dungeon', hdriBackground: false, backdropRadius: 22 },
  '149-rapid-hovercraft': { theme: 'beach', backdropRadius: 28, skipCrowd: true },
  '150-rocking-race': { theme: 'meadow', backdropRadius: 28 },

  // ── Batch 4: #151–#200 ──
  '151-snow-spin': { theme: 'snow', backdropRadius: 28, skipCrowd: true },
  '152-xray-boxes': { theme: 'space', hdriBackground: false, backdropRadius: 20 },
  '153-pizza-feast': { theme: 'indoor', backdropRadius: 20 },
  '154-island-chip': { theme: 'beach', backdropRadius: 26, skipCrowd: true },
  '155-bomb-conveyor': { theme: 'dungeon', backdropRadius: 22 },
  '156-treasure-cast': { theme: 'beach', backdropRadius: 26, skipCrowd: true },
  '157-face-match': { theme: 'indoor', hdriBackground: false, skipProps: true, skipCrowd: true },
  '158-canyon-paths': { theme: 'dungeon', backdropRadius: 28, skipCrowd: true },
  '159-night-dragon': { theme: 'dungeon', hdriBackground: false, backdropRadius: 24 },
  '160-vine-swing': { theme: 'meadow', backdropRadius: 28, skipCrowd: true },
  '161-rotating-bridges': { theme: 'arena', backdropRadius: 28, skipCrowd: true },
  '162-ice-laps': { theme: 'snow', backdropRadius: 28, skipCrowd: true },
  '163-asteroid-float': { theme: 'space', hdriBackground: false, backdropRadius: 28 },
  '164-cherry-relay': { theme: 'meadow', backdropRadius: 24 },
  '165-raft-treasure': { theme: 'beach', backdropRadius: 28, skipCrowd: true },
  '166-mushroom-mayhem': { theme: 'meadow', backdropRadius: 22 },
  '167-speed-hockey': { theme: 'space', hdriBackground: false, backdropRadius: 22 },
  '168-tunnel-racers': { theme: 'space', hdriBackground: false, skipProps: true, skipCrowd: true },
  '169-cube-chase': { theme: 'arena', backdropRadius: 22 },
  '170-wave-boat': { theme: 'beach', backdropRadius: 26, skipCrowd: true },
  '171-hill-boulders': { theme: 'dungeon', backdropRadius: 28, skipCrowd: true },
  '172-wing-pilots': { theme: 'meadow', backdropRadius: 32, skipCrowd: true },
  '173-belt-bounty': { theme: 'city', backdropRadius: 24 },
  '174-paint-robots': { theme: 'space', hdriBackground: false, backdropRadius: 22 },
  '175-sky-catapult': { theme: 'meadow', backdropRadius: 28, skipCrowd: true },
  '176-barrel-rally': { theme: 'meadow', backdropRadius: 28 },
  '177-magnet-haul': { theme: 'space', hdriBackground: false, backdropRadius: 24 },
  '178-pancake-pile': { theme: 'indoor', backdropRadius: 20 },
  '179-nesting-shuffle': { theme: 'indoor', hdriBackground: false, backdropRadius: 20 },
  '180-grid-charge': { theme: 'arena', backdropRadius: 24 },
  '181-fountain-duel': { theme: 'arena', backdropRadius: 22 },
  '182-heart-compass': { theme: 'arena', hdriBackground: false, backdropRadius: 20 },
  '183-fish-feeder': { theme: 'beach', backdropRadius: 24 },
  '184-land-grab': { theme: 'meadow', backdropRadius: 22 },
  '185-metal-scout': { theme: 'beach', backdropRadius: 22 },
  '186-ripple-fishing': { theme: 'beach', backdropRadius: 26, skipCrowd: true },
  '187-pulse-match': { theme: 'space', hdriBackground: false, backdropRadius: 20 },
  '188-cloud-bid': { theme: 'meadow', backdropRadius: 26, skipCrowd: true },
  '189-coin-roulette': { theme: 'arena', backdropRadius: 22 },
  '190-crab-hammers': { theme: 'beach', backdropRadius: 24 },
  '191-vacuum-hoses': { theme: 'indoor', backdropRadius: 22 },
  '192-drone-parcels': { theme: 'city', backdropRadius: 24 },
  '193-cannon-towers': { theme: 'dungeon', backdropRadius: 24 },
  '194-glow-ring': { theme: 'space', hdriBackground: false, backdropRadius: 22 },
  '195-bomb-racket': { theme: 'arena', backdropRadius: 22 },
  '196-tilt-reveal': { theme: 'indoor', hdriBackground: false, backdropRadius: 22 },
  '197-tank-crossfire': { theme: 'city', backdropRadius: 24 },
  '198-countdown-deck': { theme: 'dungeon', backdropRadius: 22 },
  '199-panel-archery': { theme: 'meadow', backdropRadius: 24 },
  '200-sand-vortex': { theme: 'beach', backdropRadius: 24, skipCrowd: true },

  // ── Batch 5: #201–#250 ──
  '201-searchlight-pool': { theme: 'beach', hdriBackground: false, backdropRadius: 24, skipCrowd: true },
  '202-goal-barrage': { theme: 'meadow', backdropRadius: 24 },
  '203-pogo-carousel': { theme: 'arena', backdropRadius: 22 },
  '204-orbit-five': { theme: 'space', hdriBackground: false, backdropRadius: 22 },
  '205-rising-star-blocks': { theme: 'space', hdriBackground: false, backdropRadius: 22 },
  '206-storm-skate': { theme: 'city', hdriBackground: false, backdropRadius: 28, skipCrowd: true },
  '207-secret-glance': { theme: 'indoor', hdriBackground: false, backdropRadius: 20 },
  '208-coconut-barrel': { theme: 'beach', backdropRadius: 24 },
  '209-snow-tube-chase': { theme: 'snow', backdropRadius: 28, skipCrowd: true },
  '210-touchdown-rush': { theme: 'meadow', backdropRadius: 26 },
  '211-spike-shelter': { theme: 'dungeon', backdropRadius: 22 },
  '212-sync-dungeon': { theme: 'dungeon', backdropRadius: 24 },
  '213-crayon-rescue': { theme: 'indoor', hdriBackground: false, backdropRadius: 22 },
  '214-clockwork-duos': { theme: 'dungeon', backdropRadius: 24 },
  '215-ricochet-soccer': { theme: 'meadow', backdropRadius: 24 },
  '216-lens-focus': { theme: 'city', hdriBackground: false, backdropRadius: 22 },
  '217-missing-mascot': { theme: 'arena', hdriBackground: false, backdropRadius: 22 },
  '218-trap-quiz': { theme: 'arena', hdriBackground: false, backdropRadius: 22 },
  '219-ice-sculpture': { theme: 'snow', backdropRadius: 22 },
  '220-product-castle': { theme: 'dungeon', backdropRadius: 24 },
  '221-acorn-crates': { theme: 'meadow', backdropRadius: 22 },
  '222-cube-couplers': { theme: 'space', hdriBackground: false, backdropRadius: 22 },
  '223-fruit-brackets': { theme: 'meadow', backdropRadius: 22 },
  '224-ball-sorting-line': { theme: 'indoor', backdropRadius: 22 },
  '225-fence-racket': { theme: 'arena', backdropRadius: 22 },
  '226-pole-grip': { theme: 'meadow', backdropRadius: 26 },
  '227-rainbow-pump': { theme: 'meadow', backdropRadius: 22 },
  '228-tunnel-gliders': { theme: 'space', hdriBackground: false, backdropRadius: 28 },
  '229-slippery-crossing': { theme: 'city', backdropRadius: 26 },
  '230-clockwork-bull': { theme: 'arena', backdropRadius: 24 },
  '231-cream-pie-duel': { theme: 'indoor', backdropRadius: 22 },
  '232-crest-rendezvous': { theme: 'dungeon', backdropRadius: 24 },
  '233-river-net-sync': { theme: 'beach', backdropRadius: 26, skipCrowd: true },
  '234-shuffle-suits': { theme: 'indoor', hdriBackground: false, backdropRadius: 20 },
  '235-candle-catacombs': { theme: 'dungeon', hdriBackground: false, backdropRadius: 24 },
  '236-kitchen-orders': { theme: 'indoor', backdropRadius: 22 },
  '237-string-pattern': { theme: 'indoor', hdriBackground: false, backdropRadius: 20 },
  '238-caboose-clash': { theme: 'city', backdropRadius: 26 },
  '239-balloon-guard': { theme: 'arena', backdropRadius: 22 },
  '240-quadrant-trap': { theme: 'dungeon', backdropRadius: 22 },
  '241-roller-jump': { theme: 'arena', backdropRadius: 22 },
  '242-penguin-herd': { theme: 'snow', backdropRadius: 24, skipCrowd: true },
  '243-firework-relay': { theme: 'city', hdriBackground: false, backdropRadius: 26 },
  '244-fan-balloon-route': { theme: 'arena', backdropRadius: 24 },
  '245-crystal-cart': { theme: 'dungeon', backdropRadius: 24 },
  '246-forked-corridor': { theme: 'dungeon', hdriBackground: false, backdropRadius: 24 },
  '247-suction-darts': { theme: 'indoor', backdropRadius: 22 },
  '248-canopy-fruit': { theme: 'meadow', backdropRadius: 24 },
  '249-crystal-switches': { theme: 'dungeon', backdropRadius: 24 },
  '250-tablecloth-pull': { theme: 'indoor', backdropRadius: 20 },

  // ── Batch 6: #251–#295 ──
  '251-marching-baton': { theme: 'arena', backdropRadius: 24 },
  '252-scoop-tower': { theme: 'beach', backdropRadius: 22 },
  '253-open-goal': { theme: 'meadow', backdropRadius: 26 },
  '254-cliff-tug': { theme: 'dungeon', backdropRadius: 24 },
  '255-towed-river': { theme: 'beach', backdropRadius: 28, skipCrowd: true },
  '256-fossil-drill': { theme: 'beach', backdropRadius: 22 },
  '257-sky-column-coins': { theme: 'arena', backdropRadius: 24 },
  '258-parasol-drift': { theme: 'meadow', backdropRadius: 28, skipCrowd: true },
  '259-cloud-leap': { theme: 'meadow', backdropRadius: 28, skipCrowd: true },
  '260-curtain-hide': { theme: 'indoor', hdriBackground: false, backdropRadius: 20 },
  '261-boulder-road': { theme: 'dungeon', backdropRadius: 28 },
  '262-oasis-traps': { theme: 'beach', backdropRadius: 24 },
  '263-pair-block-crush': { theme: 'space', hdriBackground: false, backdropRadius: 22 },
  '264-duo-ice-sled': { theme: 'snow', backdropRadius: 28, skipCrowd: true },
  '265-fruit-skewer-beat': { theme: 'indoor', backdropRadius: 20 },
  '266-ice-spike-dodge': { theme: 'snow', backdropRadius: 24, skipCrowd: true },
  '267-bounce-spin-isles': { theme: 'beach', backdropRadius: 24, skipCrowd: true },
  '268-coin-obstacle-road': { theme: 'city', backdropRadius: 28 },
  '269-three-touch-volley': { theme: 'beach', backdropRadius: 24 },
  '270-goalie-ice-hockey': { theme: 'snow', backdropRadius: 24 },
  '271-volcanic-handcar': { theme: 'dungeon', backdropRadius: 28 },
  '272-lava-team-turnstile': { theme: 'dungeon', backdropRadius: 24 },
  '273-stacked-critter-count': { theme: 'meadow', hdriBackground: false, backdropRadius: 22 },
  '274-buoy-paddle-slalom': { theme: 'beach', backdropRadius: 28, skipCrowd: true },
  '275-two-axis-portrait': { theme: 'indoor', hdriBackground: false, backdropRadius: 20 },
  '276-photo-platform': { theme: 'arena', backdropRadius: 22 },
  '277-train-census': { theme: 'city', backdropRadius: 26 },
  '278-charge-ball-teams': { theme: 'arena', backdropRadius: 24 },
  '279-spark-coin-storm': { theme: 'space', hdriBackground: false, backdropRadius: 24 },
  '280-clock-hand-hop': { theme: 'arena', backdropRadius: 22 },
  '281-salvage-breath': { theme: 'beach', hdriBackground: false, backdropRadius: 26, skipCrowd: true },
  '282-shadow-union': { theme: 'indoor', hdriBackground: false, backdropRadius: 20 },
  '283-three-role-cage': { theme: 'beach', backdropRadius: 24, skipCrowd: true },
  '284-shutter-odd-one': { theme: 'indoor', hdriBackground: false, backdropRadius: 20 },
  '285-pulse-ring-duel': { theme: 'space', hdriBackground: false, backdropRadius: 22 },
  '286-lava-block-path': { theme: 'dungeon', backdropRadius: 24 },
  '287-key-gate-memory': { theme: 'dungeon', backdropRadius: 24 },
  '288-spike-drop-ship': { theme: 'space', hdriBackground: false, backdropRadius: 24 },
  '289-carousel-claw': { theme: 'arena', backdropRadius: 22 },
  '290-axis-track-race': { theme: 'city', backdropRadius: 28 },
  '291-fireball-rows': { theme: 'dungeon', backdropRadius: 24 },
  '292-multiball-bricks': { theme: 'space', hdriBackground: false, backdropRadius: 22 },
  '293-equal-slice': { theme: 'indoor', hdriBackground: false, backdropRadius: 20 },
  '294-cog-secret-turn': { theme: 'dungeon', backdropRadius: 22 },
  '295-waterway-scooters': { theme: 'beach', backdropRadius: 28, skipCrowd: true },
}
