// The five downloaded candidates passed technical gates, not human visual review.
import { APPROVED_CHARACTER_MODELS, type ApprovedCharacterModel } from './approved-character-models'
export const TRIAL_CHARACTER_MODELS: Readonly<Record<string, ApprovedCharacterModel>> = {
  "vroid-vivi": {
    "file": "vroid-vivi.glb",
    "front": "-Z",
    "portrait": "vroid-vivi.webp"
  },
  "vroid-vita": {
    "file": "vroid-vita.glb",
    "front": "-Z",
    "portrait": "vroid-vita.webp"
  },
  "vroid-victoria": {
    "file": "vroid-victoria.glb",
    "front": "-Z",
    "portrait": "vroid-victoria.webp"
  },
  "vroid-shibu": {
    "file": "vroid-shibu.glb",
    "front": "-Z",
    "portrait": "vroid-shibu.webp"
  },
  "vroid-shino": {
    "file": "vroid-shino.glb",
    "front": "-Z",
    "portrait": "vroid-shino.webp"
  }
}
export const PLAYABLE_CHARACTER_MODELS: Readonly<Record<string, ApprovedCharacterModel>> = {...APPROVED_CHARACTER_MODELS,...TRIAL_CHARACTER_MODELS}
