import { bodyTypeOf } from '@/animations/body-type'
import { CATEGORY_FALLBACKS, VOCAL_TRACKS, type VocalCategory, type VocalTrack } from './vocal-catalog'

/**
 * 192 個已接入 3D 角色模型（含目前暫時隱藏 4 位；可選 188 位）的固定歌聲類別對應（依外型、作品氣質與性別聲部整理）。
 * - 每個角色永遠屬於固定主類別，換局不變。
 * - 若該類別尚未補入專屬曲目，或同場人數超過該類歌數，會依 CATEGORY_FALLBACKS 挑未重複曲目。
 */
export const CHARACTER_VOCAL_CATEGORY: Readonly<Record<string, VocalCategory>> = {
  // === 歌劇女高音・典雅美聲（soprano）===
  pig: 'soprano', // 桃酥（小豬）
  'vroid-victoria': 'soprano',
  'vroid-shino': 'soprano',
  'vroid-hair-female': 'soprano',
  'vroid-sample-a': 'soprano',
  'drive-vrm-8759076128427663637': 'soprano', // 芙莉蓮
  'drive-vrm-3525043541554790875': 'soprano', // 妮可·羅賓
  'drive-vrm-9021011962865843127': 'soprano', // 日向雛田
  'drive-vrm-6633345318536563986': 'soprano', // 松本亂菊
  'drive-vrm-8991973257341501768': 'soprano', // 尤彌爾·弗里茨
  'drive-vrm-2829455611345264776': 'soprano', // 春野櫻（博人傳）

  // === 偶像流行・夢幻日系女聲（idol_pop / jpop）===
  bunny: 'idol_pop', // 麻糬（跳跳兔）
  'vroid-vivi': 'idol_pop',
  'vroid-vita': 'idol_pop',
  'vroid-shibu': 'idol_pop',
  'vroid-sample-b': 'idol_pop',
  'vrm-seed-san': 'idol_pop',
  'vrm-twist-sample': 'idol_pop',
  'drive-hoodie': 'idol_pop',
  'drive-vrm-3670781288375008967': 'idol_pop', // 星野愛（Vega）
  'drive-vrm-5695276742145937629': 'idol_pop', // 星野愛（AF）
  'drive-vrm-6896014018007976127': 'idol_pop', // 星野愛（Onibaba）
  'drive-vrm-8688481635474892591': 'idol_pop', // 星野愛（Aelynn）
  'drive-vrm-7674795155506982054': 'idol_pop', // 星野露比
  'drive-vrm-5687271529366335108': 'idol_pop', // 美音（Uta）
  usagi: 'idol_pop', // 月野兔
  cat: 'jpop', // 布丁（喵喵）
  'drive-vrm-5120883618463686378': 'jpop', // 初音未來
  'cc-sakura': 'jpop', // 小櫻
  'drive-vrm-4400594943451194853': 'cute_quirky', // 竈門禰豆子

  // === 靈魂藍調・酷帥女聲（soul_rock）===
  'drive-vrm-4592657800668539269': 'soul_rock', // 禪院真希
  'drive-vrm-639106420226012412': 'soul_rock', // 大和（狼形態）
  'drive-vrm-1922670871650969122': 'soul_rock', // 人造人 18 號
  'drive-vrm-8400049718397641289': 'soul_rock', // 女賽亞人（超賽 2）

  // === 歌劇男中音・戲劇紳士（opera_baritone）===
  owl: 'opera_baritone', // 米穀（貓頭鷹）
  sanji: 'opera_baritone',
  law: 'opera_baritone',
  'hl-scientist': 'opera_baritone',
  'drive-vrm-3207299144306890529': 'opera_baritone', // 阿飛／帶土
  'drive-vrm-7125742087912228467': 'opera_baritone', // BLEACH 死神角色
  'drive-vrm-8540541796829702454': 'opera_baritone', // random guy
  'drive-vrm-8861982719771861728': 'opera_baritone', // Male Free Model

  // === 男低音・魔王反派（bass_boss）===
  dino: 'bass_boss', // 咕嚕（小恐龍）
  'drive-vrm-1881038370999093848': 'bass_boss', // 弗利沙
  'drive-vrm-4012944760923712328': 'bass_boss', // 西魯
  'drive-vrm-5705387240128128727': 'bass_boss', // 培因
  'drive-vrm-8006885179281925448': 'bass_boss', // 鼬
  'drive-vrm-6932322303204853225': 'bass_boss', // 路克
  'drive-vrm-7518183779043534036': 'bass_boss', // 蠍

  // === 百老匯爵士・魅力男聲（stage_jazz）===
  bear: 'stage_jazz', // 波波熊（大熊）
  panda: 'stage_jazz', // 圓仔（熊貓）
  'drive-vrm-1240506149768638779': 'stage_jazz', // 四代火影
  'drive-vrm-8940454959860112738': 'stage_jazz', // 二代火影 扉間
  'drive-vrm-3815958207988631437': 'stage_jazz', // 程肖宇
  'drive-vrm-5583293456854137352': 'stage_jazz', // 人造人 17 號
  genos: 'stage_jazz',
  'vroid-sample-c': 'stage_jazz',

  // === 抒情流行男聲・少年美聲（tenor_pop）===
  fox: 'tenor_pop', // 楓葉（小狐）
  'drive-vrm-9194654833395403063': 'tenor_pop', // 星野阿奎亞
  'drive-vrm-6656586954493392716': 'tenor_pop', // 酷拉皮卡
  'drive-vrm-3967275601872646647': 'tenor_pop', // 時透無一郎
  conan: 'tenor_pop', // 柯南
  rimuru: 'tenor_pop', // 利姆路
  'vroid-fumiriya': 'tenor_pop',
  'vroid-hair-male': 'tenor_pop',
  'vroid-sunshine': 'tenor_pop',
  'vroid-savi': 'tenor_pop',
  'drive-teal': 'tenor_pop',
  'drive-blond': 'tenor_pop',
  'drive-masked': 'tenor_pop',
  'drive-vrm-2145546052324132898': 'tenor_pop',
  'drive-vrm-2531419525577818593': 'tenor_pop',
  'drive-vrm-381924456204499850': 'tenor_pop',
  'drive-vrm-3930719021866106395': 'tenor_pop',
  'drive-vrm-5011405940678667962': 'tenor_pop',
  'drive-vrm-5322322630051222762': 'tenor_pop',
  'drive-vrm-6785778170331831411': 'tenor_pop',
  'drive-vrm-6851608415014992982': 'tenor_pop',
  'drive-vrm-7402565212630494522': 'tenor_pop',
  'drive-vrm-7587893613865004042': 'tenor_pop',

  // === 熱血搖滾・少年王道主角（rock）===
  otter: 'rock', // 貝果（水獺）
  naruto: 'rock',
  goku: 'rock',
  zoro: 'rock',
  luffy: 'rock', // 魯夫
  tanjiro: 'rock', // 炭治郎
  'drive-red': 'rock',
  'drive-vrm-4748169743500498410': 'rock', // 魯夫
  'drive-vrm-992298973531826124': 'rock', // 漩渦鳴人（仙人模式）
  'drive-vrm-2861061835363829081': 'rock', // 佐助
  'drive-vrm-1714716549723617137': 'rock', // 孫悟空
  'drive-vrm-7729436538395307809': 'rock', // 悟吉塔
  'drive-vrm-3901654770087219644': 'rock', // 小傑
  'drive-vrm-5151073746469944000': 'rock', // 奇犽
  'drive-vrm-2351442366949295466': 'rock', // 鏈鋸人
  'drive-vrm-7535030957077201612': 'rock', // 大衛·馬丁尼茲
  'drive-vrm-8669388601910529539': 'rock', // 我妻善逸
  'drive-vrm-3384082866828365030': 'rock', // Boredtest

  // === 可愛搞怪・吉祥物（cute_quirky）===
  penguin: 'cute_quirky', // 噗嚕（企鵝）
  frog: 'cute_quirky', // 露露（青蛙）
  chick: 'hiphop_street', // 蛋塔（小雞）
  pikachu: 'cute_quirky',
  anya: 'cute_quirky', // 安妮亞
  'drive-vrm-179792471686646844': 'cute_quirky', // 皮卡丘（VRoid 版）
  'drive-vrm-4328776757768057579': 'cute_quirky', // 索尼克
}

function stableHash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** 固定把任何角色對應到一個歌聲類別（覆蓋全部 180 個可選角色與未來新角）。 */
export function characterVocalCategory(characterId: string | null | undefined): VocalCategory {
  if (!characterId) return 'tenor_pop'
  const explicit = CHARACTER_VOCAL_CATEGORY[characterId]
  if (explicit) return explicit

  // VRoid 學院制服 33 位：依穩定雜湊分散在偶像流行／女高音／日系流行
  if (characterId.startsWith('vroid-cis-')) {
    const r = stableHash(characterId) % 5
    return r === 0 ? 'soprano' : r === 1 ? 'jpop' : 'idol_pop'
  }
  // Broadside 街頭潮人 55 位：依系列外觀分派至嘻哈電音、靈魂酷女聲、可愛搞怪
  if (characterId.startsWith('broadside-')) {
    const r = stableHash(characterId) % 10
    if (r <= 5) return 'hiphop_street'
    if (r <= 7) return 'soul_rock'
    return 'rock'
  }
  // 舊原創動物兜底
  const body = bodyTypeOf(characterId)
  if (body === 'female') return 'idol_pop'
  if (body === 'male') return 'tenor_pop'
  return 'cute_quirky'
}

/**
 * 為整場比賽分配角色歌聲：
 * - 每位角色優先拿自己主類別裡尚未被占用的固定曲目（同一角色每次出場一致）。
 * - 若同場有角色撞歌或該類別尚未放歌，依 CATEGORY_FALLBACKS 挑尚未被占用的曲目。
 * - 若玩家數 <= 可用曲數，保證 100% 零重複。
 */
export function assignMatchVocals(
  players: readonly { id: string; character?: string }[],
  tracks: readonly VocalTrack[] = VOCAL_TRACKS,
): Map<string, VocalTrack> {
  const result = new Map<string, VocalTrack>()
  if (tracks.length === 0) return result

  const byCat = new Map<VocalCategory, VocalTrack[]>()
  for (const t of tracks) {
    const list = byCat.get(t.category)
    if (list) list.push(t)
    else byCat.set(t.category, [t])
  }

  const used = new Set<string>()
  const pickFromList = (list: readonly VocalTrack[] | undefined, seed: number, allowUsed: boolean): VocalTrack | undefined => {
    if (!list || list.length === 0) return undefined
    const start = seed % list.length
    for (let k = 0; k < list.length; k++) {
      const candidate = list[(start + k) % list.length]
      if (allowUsed || !used.has(candidate.id)) return candidate
    }
    return undefined
  }

  for (const p of players) {
    const charKey = p.character || p.id
    const seed = stableHash(charKey)
    const primary = characterVocalCategory(p.character)
    const order: VocalCategory[] = [primary, ...CATEGORY_FALLBACKS[primary]]

    let chosen: VocalTrack | undefined
    // 第一輪：在主類別與備選類別中挑還沒被占用的曲目
    for (const cat of order) {
      chosen = pickFromList(byCat.get(cat), seed, false)
      if (chosen) break
    }
    // 第二輪：如果還有未占用曲目（防止漏列），依序挑出
    if (!chosen) {
      chosen = pickFromList(tracks, seed, false)
    }
    // 第三輪：玩家數超過可用曲數，回到主／備選類別循環分配
    if (!chosen) {
      for (const cat of order) {
        chosen = pickFromList(byCat.get(cat), seed, true)
        if (chosen) break
      }
    }
    if (!chosen) chosen = tracks[seed % tracks.length]
    used.add(chosen.id)
    result.set(p.id, chosen)
  }

  return result
}
