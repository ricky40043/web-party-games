export { DragonRig as RiggedDragon, DRAGON_CLIPS } from '@/sdk/three/dragon-rig'
// The original user-supplied GLB is stored as byte-exact parts to accommodate
// the GitHub upload transport. No mesh, texture or animation re-encoding.
export const DRAGON_ASSET_ID = 'vinish-shadow-dragon'
export const DRAGON_PART_URLS = Array.from({ length: 7 }, (_, i) => '/game-assets/shadow-dragon/part-' + i + '.bin')
export const DRAGON_BYTES = 3825128
export const DRAGON_SHA256 = 'd07a7f1cb81e7bc0a3093ebb7b6f380225565151bcce502c21ccbc87bcefb321'
