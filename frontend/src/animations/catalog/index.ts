import catalog from './animation-catalog.json'

export interface ClipMeta {
  id: string; name: string; category: string; pack: string; loop: boolean; duration: number; fps: number; frames: number
  speed: number; locomotion: boolean; events: Record<string, number>
  source: { id: string; file: string; take: string | null; url: string; author: string; license: string; licenseUrl: string; mocap: boolean; sha256: string }
  convertedSha256: string; modifications: string[]; notes: string
}
export const CLIPS: readonly ClipMeta[] = catalog.clips as ClipMeta[]
const byId = new Map(CLIPS.map(c => [c.id, c]))
export function clipMeta(id: string): ClipMeta | undefined { return byId.get(id) }
