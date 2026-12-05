// Procedural fan-style chibi presets; no external model or texture downloads.
export interface AnimeStyle {
  id: string
  label: string
  series: string
  emoji: string
  hair: string
  outfit: string
  accent: string
  haircut: string
  features: readonly string[]
  eyes: string
}
export const ANIME_CHARACTERS: readonly AnimeStyle[] = [
  {"id":"naruto","label":"鳴人","series":"火影忍者","emoji":"🥷","hair":"#f5cb36","outfit":"#ef781e","accent":"#242c3d","haircut":"spiky","features":["band","whiskers"],"eyes":"#368bda"},
  {"id":"sasuke","label":"佐助","series":"火影忍者","emoji":"🥷","hair":"#202235","outfit":"#233b7a","accent":"#e6e7eb","haircut":"spiky","features":["band","collar"],"eyes":"#252633"},
  {"id":"sakura","label":"小櫻","series":"火影忍者","emoji":"🥷","hair":"#f48da9","outfit":"#b52d51","accent":"#f7e4d1","haircut":"bob","features":["band","gloves"],"eyes":"#45885b"},
  {"id":"kakashi","label":"卡卡西","series":"火影忍者","emoji":"🥷","hair":"#d1d9e5","outfit":"#52694c","accent":"#303d55","haircut":"spiky","features":["slantband","mask","vest"],"eyes":"#262b39"},
  {"id":"itachi","label":"鼬","series":"火影忍者","emoji":"🥷","hair":"#24212d","outfit":"#22222e","accent":"#b8283f","haircut":"pony","features":["band","cloud","collar"],"eyes":"#be2639"},
  {"id":"gaara","label":"我愛羅","series":"火影忍者","emoji":"🥷","hair":"#a82e28","outfit":"#822b34","accent":"#b8a284","haircut":"spiky","features":["gourd","mark"],"eyes":"#79b4ae"},
  {"id":"hinata","label":"雛田","series":"火影忍者","emoji":"🥷","hair":"#30304d","outfit":"#c5bce3","accent":"#e3d7c3","haircut":"long","features":["neckband","collar"],"eyes":"#b9b7d7"},
  {"id":"jiraiya","label":"自來也","series":"火影忍者","emoji":"🥷","hair":"#eeeeef","outfit":"#b53937","accent":"#5f8156","haircut":"longspike","features":["band","redmarks","vest"],"eyes":"#292c35"},
  {"id":"ichigo","label":"一護","series":"BLEACH 死神","emoji":"⚔️","hair":"#ee7923","outfit":"#202129","accent":"#f7f4ed","haircut":"spiky","features":["robe","sash"],"eyes":"#74402f"},
  {"id":"rukia","label":"露琪亞","series":"BLEACH 死神","emoji":"⚔️","hair":"#22232e","outfit":"#22232c","accent":"#f5f2e9","haircut":"bob","features":["robe","sash"],"eyes":"#705496"},
  {"id":"renji","label":"戀次","series":"BLEACH 死神","emoji":"⚔️","hair":"#be2639","outfit":"#202129","accent":"#f8f6ef","haircut":"pony","features":["robe","sash","band","mark"],"eyes":"#634337"},
  {"id":"byakuya","label":"白哉","series":"BLEACH 死神","emoji":"⚔️","hair":"#23232e","outfit":"#232530","accent":"#f5f4ed","haircut":"long","features":["robe","haori","scarf","clips"],"eyes":"#51484a"},
  {"id":"hitsugaya","label":"冬獅郎","series":"BLEACH 死神","emoji":"⚔️","hair":"#e9f3f7","outfit":"#20242e","accent":"#f1f5f7","haircut":"spiky","features":["robe","haori","sash"],"eyes":"#47b9b7"},
  {"id":"aizen","label":"藍染","series":"BLEACH 死神","emoji":"⚔️","hair":"#68422c","outfit":"#e7e5e0","accent":"#39333f","haircut":"swept","features":["robe","glasses","collar"],"eyes":"#785234"},
  {"id":"orihime","label":"織姬","series":"BLEACH 死神","emoji":"⚔️","hair":"#c87539","outfit":"#f5f3ec","accent":"#24303f","haircut":"long","features":["clips","collar"],"eyes":"#946442"},
  {"id":"kenpachi","label":"劍八","series":"BLEACH 死神","emoji":"⚔️","hair":"#1c1d25","outfit":"#202129","accent":"#f7f5eb","haircut":"spiky","features":["robe","haori","eyepatch"],"eyes":"#292424"},
  {"id":"frieren","label":"芙莉蓮","series":"葬送的芙莉蓮","emoji":"🪄","hair":"#e9edf5","outfit":"#f4efe4","accent":"#c6a34a","haircut":"twintail","features":["elf","robe","earring","staff"],"eyes":"#5eaf71"},
  {"id":"fern","label":"費倫","series":"葬送的芙莉蓮","emoji":"🪄","hair":"#674382","outfit":"#302735","accent":"#f5f3e9","haircut":"long","features":["robe","staff","clips"],"eyes":"#78519a"},
  {"id":"stark","label":"修塔爾克","series":"葬送的芙莉蓮","emoji":"🪄","hair":"#d54b35","outfit":"#b13c33","accent":"#303239","haircut":"spiky","features":["collar","vest"],"eyes":"#ae5140"},
  {"id":"himmel","label":"欣梅爾","series":"葬送的芙莉蓮","emoji":"🪄","hair":"#78b8e9","outfit":"#497da7","accent":"#e9e2cc","haircut":"swept","features":["cape","brooch"],"eyes":"#5795c9"},
  {"id":"heiter","label":"海塔","series":"葬送的芙莉蓮","emoji":"🪄","hair":"#4a896c","outfit":"#f1eee2","accent":"#383849","haircut":"swept","features":["robe","glasses","cross"],"eyes":"#494644"},
  {"id":"eisen","label":"艾冉","series":"葬送的芙莉蓮","emoji":"🪄","hair":"#835742","outfit":"#955b41","accent":"#b3b6bc","haircut":"short","features":["helmet","beard","vest"],"eyes":"#40342d"},
  {"id":"rimuru","label":"利姆路","series":"轉生史萊姆","emoji":"💧","hair":"#85d6ef","outfit":"#273a57","accent":"#e6e8e9","haircut":"long","features":["scarf","collar"],"eyes":"#d9b24e"},
  {"id":"milim","label":"蜜莉姆","series":"轉生史萊姆","emoji":"💧","hair":"#f7a3cc","outfit":"#343047","accent":"#e8d6ef","haircut":"twintail","features":["bow","gloves"],"eyes":"#64a5dd"},
  {"id":"benimaru","label":"紅丸","series":"轉生史萊姆","emoji":"💧","hair":"#d93b36","outfit":"#b93632","accent":"#f3e9df","haircut":"spiky","features":["horns","robe"],"eyes":"#bc3c2f"},
  {"id":"shuna","label":"朱菜","series":"轉生史萊姆","emoji":"💧","hair":"#f3a7bd","outfit":"#f8edec","accent":"#c83d59","haircut":"long","features":["horns","robe","sash"],"eyes":"#ca647f"},
  {"id":"shion","label":"紫苑","series":"轉生史萊姆","emoji":"💧","hair":"#8450ac","outfit":"#514079","accent":"#f0e7ef","haircut":"pony","features":["horns","collar"],"eyes":"#a66ecc"},
  {"id":"soei","label":"蒼影","series":"轉生史萊姆","emoji":"💧","hair":"#263f78","outfit":"#233354","accent":"#b6c8e7","haircut":"swept","features":["horns","scarf"],"eyes":"#4486b3"},
  {"id":"diablo","label":"迪亞布羅","series":"轉生史萊姆","emoji":"💧","hair":"#26212c","outfit":"#25232e","accent":"#b72935","haircut":"swept","features":["redstreak","collar","tie"],"eyes":"#dfb744"},
  {"id":"veldora","label":"維爾德拉","series":"轉生史萊姆","emoji":"💧","hair":"#eaca53","outfit":"#363847","accent":"#e2b94f","haircut":"spiky","features":["cape","collar"],"eyes":"#c9a42e"},
  {"id":"eren","label":"艾連","series":"進擊的巨人","emoji":"🪽","hair":"#65432c","outfit":"#9b6941","accent":"#395d45","haircut":"spiky","features":["scout"],"eyes":"#4b926d"},
  {"id":"mikasa","label":"米卡莎","series":"進擊的巨人","emoji":"🪽","hair":"#242530","outfit":"#9b6941","accent":"#a92f3d","haircut":"bob","features":["scout","scarf"],"eyes":"#464a52"},
  {"id":"armin","label":"阿爾敏","series":"進擊的巨人","emoji":"🪽","hair":"#e5c978","outfit":"#9b6941","accent":"#395d45","haircut":"bob","features":["scout"],"eyes":"#639dc4"},
  {"id":"levi","label":"里維","series":"進擊的巨人","emoji":"🪽","hair":"#24252b","outfit":"#9b6941","accent":"#395d45","haircut":"undercut","features":["scout","cravat"],"eyes":"#68717d"},
  {"id":"hange","label":"漢吉","series":"進擊的巨人","emoji":"🪽","hair":"#70452d","outfit":"#9b6941","accent":"#395d45","haircut":"pony","features":["scout","glasses"],"eyes":"#765139"},
  {"id":"erwin","label":"艾爾文","series":"進擊的巨人","emoji":"🪽","hair":"#e9cf7b","outfit":"#9b6941","accent":"#395d45","haircut":"swept","features":["scout","cravat"],"eyes":"#6497bd"},
  {"id":"lucia","label":"露亞","series":"真珠美人魚","emoji":"🎤","hair":"#f8d16d","outfit":"#ec6aab","accent":"#ffd8e8","haircut":"twintail","features":["idol","pearl","bow"],"eyes":"#d686ad"},
  {"id":"hanon","label":"波音","series":"真珠美人魚","emoji":"🎤","hair":"#6fc8ed","outfit":"#399fd9","accent":"#d4f4ff","haircut":"long","features":["idol","pearl","bow"],"eyes":"#3b9dd0"},
  {"id":"lina","label":"莉娜","series":"真珠美人魚","emoji":"🎤","hair":"#47a975","outfit":"#32996c","accent":"#c3efc6","haircut":"long","features":["idol","pearl"],"eyes":"#3b9663"},
  {"id":"karen","label":"香蓮","series":"真珠美人魚","emoji":"🎤","hair":"#9962c0","outfit":"#8755b0","accent":"#e7d2ff","haircut":"long","features":["idol","pearl"],"eyes":"#8755b0"},
  {"id":"noel","label":"諾葳爾","series":"真珠美人魚","emoji":"🎤","hair":"#444d9d","outfit":"#435cb0","accent":"#d5defa","haircut":"long","features":["idol","pearl"],"eyes":"#6872c9"},
  {"id":"coco","label":"可可","series":"真珠美人魚","emoji":"🎤","hair":"#f5d76b","outfit":"#edb52f","accent":"#fff1c0","haircut":"long","features":["idol","pearl","bow"],"eyes":"#d6a927"},
  {"id":"sara","label":"沙羅","series":"真珠美人魚","emoji":"🎤","hair":"#ec853d","outfit":"#e47d31","accent":"#ffdfaf","haircut":"long","features":["idol","pearl"],"eyes":"#cd7534"},
  {"id":"seira","label":"星羅","series":"真珠美人魚","emoji":"🎤","hair":"#f9ac63","outfit":"#f4a24b","accent":"#fff0c9","haircut":"twintail","features":["idol","pearl","bow"],"eyes":"#dd8a46"},
  {"id":"doraemon","label":"哆啦 A 夢","series":"哆啦 A 夢","emoji":"🔔","hair":"#2196dc","outfit":"#2196dc","accent":"#e52e42","haircut":"roundcat","features":["robotcat"],"eyes":"#222222"},
  {"id":"nobita","label":"大雄","series":"哆啦 A 夢","emoji":"🔔","hair":"#25242b","outfit":"#f2c631","accent":"#364d91","haircut":"short","features":["roundglasses","collar"],"eyes":"#28272d"},
  {"id":"shizuka","label":"靜香","series":"哆啦 A 夢","emoji":"🔔","hair":"#30252c","outfit":"#ec82a2","accent":"#faf4ea","haircut":"twintail","features":["skirt","collar"],"eyes":"#3c2d36"},
  {"id":"gian","label":"胖虎","series":"哆啦 A 夢","emoji":"🔔","hair":"#29262a","outfit":"#ea8e2a","accent":"#e6d3a7","haircut":"short","features":["stripe","stout"],"eyes":"#302823"},
  {"id":"suneo","label":"小夫","series":"哆啦 A 夢","emoji":"🔔","hair":"#28252c","outfit":"#64b97c","accent":"#435d8c","haircut":"swept","features":["collar","pointnose"],"eyes":"#29242b"},
  {"id":"dorami","label":"哆啦美","series":"哆啦 A 夢","emoji":"🔔","hair":"#f8cf38","outfit":"#f8cf38","accent":"#e62f4b","haircut":"roundcat","features":["robotcat","bow"],"eyes":"#222222"},
]
export const ANIME_BY_ID: ReadonlyMap<string, AnimeStyle> = new Map(ANIME_CHARACTERS.map(c => [c.id, c]))
