type Game = { gameId: string; number: number; name: string }
type Files = Record<'cover' | 'coverProof' | 'mp4' | 'webm' | 'proof' | 'attempt', string>
type Job = { game: Game; files: Files; replaceCover: boolean; recordVideo: boolean }

export const root: string
export function mediaOutput(): string
export function fileSize(path: string): number
export function checksum(path: string): string
export function readRecord(path: string): { operation?: string } | null
export function clipPasses(clip: { effectiveFps: number; duplicateRatio: number; longestSourceGapMs: number; dynamicFreezeMs: number }): boolean
export function planRecordings(options: {
  output?: string; requested?: string; range?: string; coversOnly?: boolean; videosOnly?: boolean; videoRevision?: string; mode?: string
}): { jobs: Job[] }
