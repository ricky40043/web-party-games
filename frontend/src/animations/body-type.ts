/**
 * Body type of each selectable character, used to give feminine and masculine characters their
 * own dance / idle pools and to group the character picker. Labelled by looking at every model's
 * portrait (2026-12-09). Characters that read as neither (masked streetwear mannequins, mascots,
 * monsters) are 'neutral' and use the shared pools.
 */
export type BodyType = 'female' | 'male' | 'neutral'

const FEMALE = new Set([
  'vroid-vivi', 'vroid-vita', 'vroid-victoria', 'vroid-shibu', 'vroid-shino',
  'vroid-cis-aisa', 'vroid-cis-ayasa', 'vroid-cis-eru', 'vroid-cis-hagumi', 'vroid-cis-hinari', 'vroid-cis-hinase',
  'vroid-cis-irori', 'vroid-cis-kanade', 'vroid-cis-kanami', 'vroid-cis-kizuna', 'vroid-cis-konon', 'vroid-cis-memi',
  'vroid-cis-miyuka', 'vroid-cis-momoa', 'vroid-cis-moyu', 'vroid-cis-noan', 'vroid-cis-nona', 'vroid-cis-rena',
  'vroid-cis-rii', 'vroid-cis-rise', 'vroid-cis-rizu', 'vroid-cis-ruika', 'vroid-cis-saori', 'vroid-cis-uina',
  'vroid-cis-yuduki', 'vroid-cis-yue', 'vroid-cis-yukako', 'vroid-cis-yukana', 'vroid-cis-yukina', 'vroid-cis-yumeka',
  'vroid-cis-meimi', 'vroid-cis-yuyu',
  'vroid-hair-female', 'vroid-sample-a', 'vroid-sample-b', 'vrm-seed-san', 'vrm-twist-sample', 'drive-hoodie',
  'anya', 'usagi', 'cc-sakura',
])

const MALE = new Set([
  'vroid-fumiriya', 'vroid-hair-male', 'vroid-sample-c', 'vroid-sunshine', 'vroid-savi',
  'drive-teal', 'drive-blond', 'drive-red', 'drive-masked',
  'naruto', 'zoro', 'sanji', 'goku', 'law', 'genos', 'hl-scientist', 'luffy', 'tanjiro', 'conan',
  'drive-vrm-1240506149768638779', 'drive-vrm-2145546052324132898', 'drive-vrm-2531419525577818593',
  'drive-vrm-2861061835363829081', 'drive-vrm-3815958207988631437', 'drive-vrm-381924456204499850',
  'drive-vrm-3930719021866106395', 'drive-vrm-4748169743500498410', 'drive-vrm-5011405940678667962',
  'drive-vrm-5322322630051222762', 'drive-vrm-5705387240128128727', 'drive-vrm-6785778170331831411',
  'drive-vrm-6851608415014992982', 'drive-vrm-7402565212630494522', 'drive-vrm-7518183779043534036',
  'drive-vrm-7587893613865004042', 'drive-vrm-8006885179281925448', 'drive-vrm-8540541796829702454',
  'drive-vrm-8861982719771861728', 'drive-vrm-8940454959860112738',
])

export function bodyTypeOf(characterId: string | null | undefined): BodyType {
  if (!characterId) return 'neutral'
  return FEMALE.has(characterId) ? 'female' : MALE.has(characterId) ? 'male' : 'neutral'
}
