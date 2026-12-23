/**
 * Semantic motion layer. Games keep calling `character.setAnimation('attack')`; this file
 * decides which retargeted clip plays for that intent in the current game.
 *
 *   action  → ActionSpec (clip pool, play mode, enter / exit transitions)
 *   gameId  → MotionProfile (per-game overrides, from game-animation-matrix.json)
 */
import matrix from './catalog/game-animation-matrix.json'
import { clipMeta } from './catalog'

/** The ten legacy states every game already uses. */
export type LegacyAnim = 'idle' | 'run' | 'jump' | 'attack' | 'swing' | 'hit' | 'fall' | 'wave' | 'victory' | 'lose'
/** Extra intents games (and profiles) may use. Each degrades to a legacy state. */
export const EXTENDED_ACTIONS = {
  walk: 'run', sprint: 'run', crouch: 'idle', crawl: 'run', sneak: 'run', carry: 'run', balance: 'run', hop: 'jump', land: 'idle',
  punch: 'attack', kick: 'attack', sword: 'attack', slam: 'swing', block: 'idle', dodge: 'jump', roll: 'jump', throw: 'swing', shoot: 'attack', aim: 'idle',
  cast: 'attack', chop: 'swing', push: 'swing', pickup: 'swing', drive: 'idle', swim: 'run', climb: 'jump', slide: 'run', runshoot: 'run', release: 'swing',
  knockdown: 'fall', getup: 'idle', dance: 'victory', cheer: 'victory', bow: 'wave', taunt: 'wave', sad: 'lose', angry: 'lose',
  nod: 'wave', shake: 'lose', sit: 'idle', eat: 'swing', phone: 'idle', plant: 'swing', water: 'swing', harvest: 'swing',
  clap: 'wave', highfive: 'wave', laugh: 'victory', cry: 'lose', surprised: 'hit', scared: 'hit', dizzy: 'hit', shiver: 'idle',
  archery: 'attack', row: 'swing', tug: 'swing', armwrestle: 'swing', golf: 'swing', bat: 'swing', pitch: 'swing', kickball: 'attack',
  emote: 'wave', superhero: 'victory', hoop: 'swing', fish: 'swing', dig: 'swing', stir: 'swing', rake: 'swing', drum: 'swing', conduct: 'swing', flag: 'wave', ride: 'idle', skate: 'run',
} as const satisfies Record<string, LegacyAnim>
export type ExtendedAction = keyof typeof EXTENDED_ACTIONS
export type MotionAction = LegacyAnim | ExtendedAction

export function legacyOf(action: MotionAction): LegacyAnim {
  return (EXTENDED_ACTIONS as Record<string, LegacyAnim>)[action] ?? (action as LegacyAnim)
}

import type { BodyType } from './body-type'

export type PlayMode = 'loop' | 'once' | 'hold' | 'repeat'
export interface ActionSpec {
  /** Clip pool; one is chosen per character (stable by seed) for crowd variety. */
  clips: string[]
  mode: PlayMode
  /** Per-body-type pools that replace `clips` for that body type (e.g. feminine vs masculine dances). */
  byBody?: Partial<Record<BodyType, string[]>>
  /** Locomotion: pick walk/run/sprint by measured ground speed (m/s). */
  gait?: { walk: string; run: string; sprint?: string; walkMax: number; runMax: number }
  enter?: string
  exit?: string
  fade?: number
  /** Playback rate multiplier on top of speed sync. */
  rate?: number
  /** Pick a random clip from the pool every time the action starts, instead of one fixed clip per character. */
  shuffle?: boolean
}

const A = (clips: string | string[], mode: PlayMode = 'loop', extra: Partial<ActionSpec> = {}): ActionSpec => ({ clips: Array.isArray(clips) ? clips : [clips], mode, ...extra })
const GAIT = { walk: 'walk-mocap', run: 'run-mocap', sprint: 'sprint', walkMax: 2.0, runMax: 5.5 }

export const DEFAULT_ACTIONS: Record<MotionAction, ActionSpec> = {
  // Upright captured idles. The Quaternius 'idle' leans forward with hanging arms (reads as hunched).
  // Each character keeps one ready pose (stable by seed); the arms-down sway read as odd, so it is no longer used.
  idle: A(['idle-akimbo', 'idle-hands-back', 'idle-arms-crossed', 'idle-pockets'], 'loop', { byBody: { female: ['idle-hands-back', 'idle-akimbo', 'idle-arms-crossed'], male: ['idle-pockets', 'idle-akimbo', 'idle-arms-crossed'] } }),
  run: A('run-mocap', 'loop', { gait: GAIT }),
  jump: A('jump-air', 'loop', { exit: 'jump-land', fade: 0.1 }),
  attack: A(['punch-cross', 'punch-jab', 'cross-right', 'hook-right'], 'repeat', { fade: 0.08 }),
  swing: A('chop', 'repeat', { fade: 0.1 }),
  hit: A(['hit-chest', 'hit-head'], 'hold', { fade: 0.06 }),
  fall: A('knockback', 'hold', { fade: 0.1, exit: 'get-up' }),
  // Men raise a hand high above the head; women wave small and quick beside the face.
  // Owner's picks (2026-12-11 candidate reel): female #24, male #25.
  wave: A('wave-big', 'once', { byBody: { female: ['wave-hello'], male: ['wave-big'] } }),
  // Women cheer with a two-foot jump and both arms up; men punch a fist up or flex.
  // Winning at game end: female jumps up and down (#10), male throws both arms up (#1).
  victory: A(['cheer-open', 'jump-joy'], 'loop', { byBody: { female: ['jump-joy'], male: ['cheer-open'] } }),
  lose: A(['sad-idle', 'shake-no', 'angry-idle'], 'loop', { byBody: { female: ['sad-idle', 'cry'], male: ['sad-idle', 'shake-no', 'angry-idle'] } }),
  walk: A('walk-mocap', 'loop', { gait: { walk: 'walk-mocap', run: 'walk-mocap', walkMax: 99, runMax: 99 } }),
  sprint: A('sprint', 'loop', { gait: { walk: 'run-mocap', run: 'sprint', walkMax: 0, runMax: 3.5, sprint: 'sprint' } }),
  crouch: A('crouch-idle'), crawl: A('crawl'), sneak: A('tiptoe'), carry: A('carry-box-walk', 'loop', { enter: 'pickup-box', exit: 'putdown-box' }),
  balance: A('balance-walk'), hop: A('bunny-hop'), land: A('jump-land', 'once'),
  punch: A(['jab-right', 'cross-right', 'hook-left', 'uppercut-right', 'punch-cross'], 'repeat', { fade: 0.08 }),
  kick: A(['kick-front', 'kick-roundhouse', 'kick-side', 'kick-push'], 'repeat', { fade: 0.08 }),
  sword: A(['sword-a', 'sword-b', 'sword-c'], 'repeat', { fade: 0.08 }),
  slam: A('sword-heavy', 'once', { fade: 0.08 }),
  block: A(['block-high', 'sword-block', 'shield-idle']), dodge: A(['dodge-left', 'dodge-right', 'duck'], 'once', { fade: 0.08 }),
  roll: A('roll', 'once', { fade: 0.08 }), throw: A('throw', 'repeat', { fade: 0.1 }),
  runshoot: A('rifle-run-fire'), release: A('knife-release', 'once'), shoot: A('pistol-shoot', 'repeat', { fade: 0.06 }), aim: A('pistol-aim'), cast: A('spell-cast', 'repeat', { enter: 'spell-enter' }),
  chop: A('chop', 'repeat'), push: A('push'), pickup: A(['pickup', 'pickup-box'], 'once'),
  drive: A('drive'), swim: A('swim', 'loop', { gait: { walk: 'swim-idle', run: 'swim', walkMax: 0.3, runMax: 99 } }), climb: A('climb', 'repeat'),
  slide: A('slide', 'loop', { enter: 'slide-start', exit: 'slide-exit' }),
  knockdown: A('knockback', 'hold', { exit: 'get-up' }), getup: A(['get-up', 'lie-get-up'], 'once'),
  dance: A(['dance-twist', 'dance-chicken', 'dance-macarena', 'dance-groove'], 'loop', { shuffle: true }), cheer: A(['cheer-open', 'jump-joy'], 'loop', { byBody: { female: ['jump-joy'], male: ['cheer-open'] } }), bow: A('bow', 'once'), taunt: A('taunt', 'once'),
  sad: A('sad-idle'), angry: A('angry-idle'), nod: A('nod-yes', 'once'), shake: A('shake-no'), sit: A('sit-idle', 'loop', { enter: 'sit-down', exit: 'stand-up' }),
  // Tapping a character: one of five reactions at random (never the same one twice in a row) —
  // wave, cheer, a random dance, clap, bow. '@dance' draws from the dance pool.
  emote: A(['wave-big', 'cheer-open', '@dance', 'clap', 'bow'], 'once', { shuffle: true, byBody: { female: ['wave-hello', 'jump-joy', '@dance', 'clap', 'bow'], male: ['wave-big', 'cheer-open', '@dance', 'clap', 'bow'] } }),
  clap: A('clap', 'repeat'), highfive: A('high-five', 'once'), laugh: A('laugh-point', 'loop'), superhero: A('superhero', 'loop'), cry: A('cry'),
  surprised: A('surprised', 'once', { fade: 0.08 }), scared: A('scared', 'once', { fade: 0.08 }), dizzy: A('dizzy', 'loop', { fade: 0.15 }), shiver: A('shiver'),
  archery: A('archery', 'repeat'), row: A('row-stroke'), tug: A('tug-pull'), armwrestle: A('arm-wrestle'), golf: A('golf-swing', 'once'),
  bat: A('bat-swing', 'once'), pitch: A('pitch', 'once'), kickball: A('kick-ball', 'once', { fade: 0.08 }), hoop: A('shoot-hoop', 'once'),
  fish: A('fish-cast', 'once'), dig: A('dig-shovel', 'repeat'), stir: A('stir'), rake: A('rake'), drum: A('drum'), conduct: A('conduct'),
  flag: A('flag-signal'), ride: A('ride'), skate: A('skate-push', 'repeat'),
  eat: A('eat', 'repeat'), phone: A('phone'), plant: A('plant', 'repeat'), water: A('water', 'repeat'), harvest: A('harvest', 'repeat'),
}

export interface MotionProfile { id: string; actions: Partial<Record<MotionAction, ActionSpec>> }
interface MatrixGame { gameId: string; profile: string; overrides?: Partial<Record<string, string | string[]>>; status: string }
interface MatrixJson { profiles: Record<string, Partial<Record<string, string | string[] | { clips: string[]; mode?: PlayMode; rate?: number }>>>; games: MatrixGame[] }
const M = matrix as unknown as MatrixJson

/**
 * Seconds of standing still at the head of captured clips. Games show an attack for 0.2–0.5 s after a press, so
 * one-shot plays skip it: otherwise the blow, kick or swing never gets seen.
 */
export const CLIP_LEAD: Readonly<Record<string, number>> = {
  'kick-ball': 0.75, 'golf-swing': 0.5, 'bat-swing': 0.42, 'dig-shovel': 0.35, 'hammer-nail': 0.45, 'throw-disc': 0.3, 'fish-cast': 0.4, archery: 0.35,
  'kick-front': 0.42, 'kick-side': 0.5, 'kick-push': 0.2, 'jab-right': 0.4, 'cross-right': 0.48, 'hook-right': 0.42, 'hook-left': 0.42, 'uppercut-right': 0.35,
}

export const LEGACY_CLIP = 'legacy'
function specFrom(base: ActionSpec, v: string | string[] | { clips: string[]; mode?: PlayMode; rate?: number; byBody?: ActionSpec['byBody'] }): ActionSpec {
  if (typeof v === 'string' && v.startsWith('@')) return DEFAULT_ACTIONS[v.slice(1) as MotionAction] ?? base
  if (v === LEGACY_CLIP) return { clips: [LEGACY_CLIP], mode: base.mode }
  if (typeof v === 'string' || Array.isArray(v)) {
    const clips = Array.isArray(v) ? v : [v]
    // Plain clip lists inherit the action's play mode but drop gait/enter/exit (they referenced other clips).
    return { clips, mode: base.mode, fade: base.fade }
  }
  return { clips: v.clips, mode: v.mode ?? base.mode, fade: base.fade, ...(v.rate ? { rate: v.rate } : {}), ...(v.byBody ? { byBody: v.byBody } : {}) }
}
const profileCache = new Map<string, MotionProfile>()
export function profileFor(gameId: string | null): MotionProfile {
  const key = gameId ?? '__lobby__'
  let p = profileCache.get(key)
  if (p) return p
  const game = gameId ? M.games.find(g => g.gameId === gameId) : undefined
  // Non-game contexts ('awards') name a profile directly; null = lobby.
  const pid = game?.profile ?? (gameId && M.profiles[gameId] ? gameId : gameId ? 'default' : 'lobby')
  const actions: MotionProfile['actions'] = {}
  for (const src of [M.profiles[pid] ?? {}, game?.overrides ?? {}])
    for (const [k, v] of Object.entries(src)) if (v) actions[k as MotionAction] = specFrom(DEFAULT_ACTIONS[k as MotionAction] ?? A('idle'), v as any)
  p = { id: pid, actions }
  profileCache.set(key, p)
  return p
}
export function resolveAction(action: MotionAction, profile: MotionProfile): ActionSpec {
  return profile.actions[action] ?? DEFAULT_ACTIONS[action] ?? DEFAULT_ACTIONS[legacyOf(action)]
}
/** Stable per-character pick so 8 players don't move in lockstep. */
export function pickClip(spec: ActionSpec, seed: number, body: BodyType = 'neutral') {
  const pool = (spec.byBody?.[body] ?? spec.clips).filter(c => clipMeta(c))
  return pool.length ? pool[Math.abs(seed) % pool.length] : null
}
export function allClipsOf(spec: ActionSpec): string[] {
  const raw: string[] = [...spec.clips, ...Object.values(spec.byBody ?? {}).flat()].flatMap(c => c.startsWith('@') ? allClipsOf(DEFAULT_ACTIONS[c.slice(1) as MotionAction] ?? A([])) : [c])
  return [...raw, spec.enter, spec.exit, spec.gait?.walk, spec.gait?.run, spec.gait?.sprint].filter((x): x is string => !!x && !!clipMeta(x))
}
/**
 * A random clip for a `shuffle` action, never `prev` when there is another choice. Pool entries
 * like '@dance' stand for one slot that draws from that action's own pool.
 */
export function shuffleClipOf(spec: ActionSpec, body: BodyType, prev: string | null, rand: () => number = Math.random): string | null {
  const slots = (spec.byBody?.[body] ?? spec.clips).map(c => c.startsWith('@')
    ? (() => { const sub = DEFAULT_ACTIONS[c.slice(1) as MotionAction]; return sub ? (sub.byBody?.[body] ?? sub.clips).filter(x => clipMeta(x)) : [] })()
    : clipMeta(c) ? [c] : []).filter(s => s.length)
  const open = slots.length > 1 ? slots.map(s => s.filter(c => c !== prev)).filter(s => s.length) : slots
  if (!open.length) return null
  const slot = open[Math.floor(rand() * open.length) % open.length]
  return slot[Math.floor(rand() * slot.length) % slot.length]
}

/** Which game is currently on the host stage (set by GameRuntime / lobby). */
let activeGame: string | null = null
const listeners = new Set<() => void>()
export function setActiveMotionGame(gameId: string | null) { if (activeGame !== gameId) { activeGame = gameId; listeners.forEach(l => l()) } }
export function activeMotionGame() { return activeGame }
export function onActiveMotionGame(fn: () => void) { listeners.add(fn); return () => listeners.delete(fn) }
