import { characterGroup } from '@/players'
import type { ActionSpec, MotionAction } from './actions'

/** Fan-made Naruto characters move and fight as ninja; see players.ts for the series grouping. */
export const isNinja = (characterId: string) => characterGroup(characterId) === '火影忍者'

/** What a character carries, which decides how the same game action looks on it. */
export type Loadout = 'ninja' | 'rifle' | 'thrower'

const RUN: ActionSpec = { clips: ['run-ninja-back'], mode: 'loop', gait: { walk: 'walk-mocap', run: 'run-ninja-back', walkMax: 1.2, runMax: 99 } }
const SLASH: ActionSpec = { clips: ['slash-overhead', 'slash-heavy'], mode: 'once', shuffle: true, fade: 0.06, rate: 1.7 }
const THROW: ActionSpec = { clips: ['knife-throw'], mode: 'once', fade: 0.05, rate: 1.5 }
const FIRE: ActionSpec = { clips: ['rifle-fire'], mode: 'repeat', fade: 0.08 }

export const LOADOUT_ACTIONS: Record<Loadout, Partial<Record<MotionAction, ActionSpec>>> = {
  ninja: {
    idle: { clips: ['blade-idle'], mode: 'loop' }, aim: { clips: ['knife-ready'], mode: 'hold', fade: 0.12 },
    run: RUN, sprint: RUN, attack: SLASH, sword: SLASH,
    release: { clips: ['knife-release'], mode: 'once', fade: 0.03, rate: 2.2 },
    throw: THROW,
  },
  /** Anyone who picked up something to throw: their own way of moving, the ninja's throw. */
  thrower: { throw: THROW },
  rifle: {
    idle: { clips: ['rifle-idle'], mode: 'loop' }, aim: { clips: ['rifle-idle'], mode: 'loop' },
    run: { clips: ['rifle-run'], mode: 'loop', gait: { walk: 'rifle-walk', run: 'rifle-run', walkMax: 1.2, runMax: 99 } },
    attack: FIRE, shoot: FIRE, runshoot: { clips: ['rifle-run-fire'], mode: 'loop', fade: 0.1 },
  },
}
/** Seconds from the start of a throw until the kunai leaves the hand. */
export const THROW_RELEASE = 0.15
/** The same for `release`, which starts from the raised hand. */
export const READY_RELEASE = 0.07

/** Games whose ninja characters use the ninja run. Piloted on a few games before every running game gets it. */
export const NINJA_RUN_GAMES: ReadonlySet<string> = new Set(['001-mash-sprint'])

/** The actions that replace the game's profile for this character, or null to keep the profile. */
export function characterActions(characterId: string, gameId: string | null, loadout: Loadout | null) {
  if (loadout) return LOADOUT_ACTIONS[loadout]
  return gameId && NINJA_RUN_GAMES.has(gameId) && isNinja(characterId) ? { run: RUN, sprint: RUN } : null
}
