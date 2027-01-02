// Package room 是記憶體房間管理。每間 Room 自帶 mutex，
// Room 的所有欄位只能在 room.mu 內讀寫；廣播請在解鎖後進行。
package room

import (
	"math/rand"
	"sort"
	"sync"
	"time"

	"party-games/internal/match"
)

// Status 房間狀態
type Status string

const (
	StatusLobby    Status = "lobby"
	StatusPlaying  Status = "playing"
	StatusFinished Status = "finished"
)

// Colors 玩家顏色（8 色，房內不可重複）
var Colors = []string{"red", "blue", "green", "yellow", "purple", "orange", "pink", "cyan"}

// Characters 角色 ID（原創動物與動漫造型，與前端角色庫一致）
var Characters = []string{"bunny", "bear", "cat", "frog", "fox", "penguin", "panda", "chick", "otter", "dino", "owl", "pig", "naruto", "sasuke", "sakura", "kakashi", "itachi", "gaara", "hinata", "jiraiya", "ichigo", "rukia", "renji", "byakuya", "hitsugaya", "aizen", "orihime", "kenpachi", "frieren", "fern", "stark", "himmel", "heiter", "eisen", "rimuru", "milim", "benimaru", "shuna", "shion", "soei", "diablo", "veldora", "eren", "mikasa", "armin", "levi", "hange", "erwin", "lucia", "hanon", "lina", "karen", "noel", "coco", "sara", "seira", "doraemon", "nobita", "shizuka", "gian", "suneo", "dorami", "pikachu", "charmander", "squirtle", "bulbasaur", "eevee", "snorlax", "psyduck", "gengar", "luffy", "zoro", "nami", "sanji", "chopper", "robin", "usopp", "brook", "goku", "vegeta", "gohan", "piccolo", "krillin", "trunks", "buu", "frieza", "tanjiro", "nezuko", "zenitsu", "inosuke", "giyu", "shinobu", "rengoku", "muichiro", "yuji", "megumi", "nobara", "gojo", "sukuna", "inumaki", "jjk-panda", "yuta", "anya", "loid", "yor", "bond", "cc-sakura", "syaoran", "tomoyo", "kero", "yukito", "touya", "usagi", "ami", "rei", "makoto", "minako", "shinchan", "himawari", "shiro", "kazama", "nene", "masao", "bochan", "conan", "ran", "haibara", "kaito", "heiji", "amuro", "chiikawa", "hachiware", "usagi-chiikawa", "momonga", "kurimanju", "shisa", "hello-kitty", "kuromi", "my-melody", "cinnamoroll", "pompompurin", "pochacco", "agumon", "gabumon", "patamon", "gatomon", "biyomon", "tentomon", "vroid-vivi", "vroid-vita", "vroid-victoria", "vroid-shibu", "vroid-shino", "vroid-cis-aisa", "vroid-cis-ayasa", "vroid-cis-eru", "vroid-cis-hagumi", "vroid-cis-hinari", "vroid-cis-hinase", "vroid-cis-irori", "vroid-cis-kanade", "vroid-cis-kanami", "vroid-cis-kizuna", "vroid-cis-konon", "vroid-cis-memi", "vroid-cis-miyuka", "vroid-cis-momoa", "vroid-cis-moyu", "vroid-cis-noan", "vroid-cis-nona", "vroid-cis-rena", "vroid-cis-rii", "vroid-cis-rise", "vroid-cis-rizu", "vroid-cis-ruika", "vroid-cis-saori", "vroid-cis-uina", "vroid-cis-yuduki", "vroid-cis-yue", "vroid-cis-yukako", "vroid-cis-yukana", "vroid-cis-yukina", "vroid-cis-yumeka", "vroid-cis-meimi", "vroid-cis-yuyu", "vroid-fumiriya", "vroid-hair-female", "vroid-hair-male", "vroid-sample-a", "vroid-sample-b", "vroid-sample-c", "vrm-seed-san", "vrm-twist-sample", "broadside-66", "broadside-100", "broadside-243", "broadside-480", "broadside-632", "broadside-830", "broadside-1149", "broadside-1158", "broadside-1388", "broadside-1444", "broadside-1471", "broadside-1704", "broadside-2196", "broadside-3004", "broadside-3016", "broadside-6878", "broadside-11", "broadside-84", "broadside-13", "broadside-212", "broadside-14", "broadside-230", "broadside-54", "broadside-889", "broadside-60", "broadside-905", "broadside-112", "broadside-1103", "broadside-148", "broadside-1108", "broadside-196", "broadside-1178", "broadside-420", "broadside-1203", "broadside-471", "broadside-3325", "broadside-488", "broadside-3493", "broadside-742", "broadside-3602", "broadside-776", "broadside-4038", "broadside-1510", "broadside-4261", "broadside-1665", "broadside-5329", "broadside-1852", "broadside-7155", "broadside-7", "broadside-25", "broadside-34", "broadside-45", "broadside-107", "broadside-109", "broadside-152", "vroid-sunshine", "vroid-savi", "law", "genos", "hl-scientist", "drive-teal", "drive-blond", "drive-red", "drive-masked", "drive-hoodie", "drive-vrm-1240506149768638779", "drive-vrm-179792471686646844", "drive-vrm-2145546052324132898", "drive-vrm-2531419525577818593", "drive-vrm-2861061835363829081", "drive-vrm-3815958207988631437", "drive-vrm-381924456204499850", "drive-vrm-3930719021866106395", "drive-vrm-4748169743500498410", "drive-vrm-5011405940678667962", "drive-vrm-5322322630051222762", "drive-vrm-5705387240128128727", "drive-vrm-6785778170331831411", "drive-vrm-6851608415014992982", "drive-vrm-6932322303204853225", "drive-vrm-7402565212630494522", "drive-vrm-7518183779043534036", "drive-vrm-7587893613865004042", "drive-vrm-8006885179281925448", "drive-vrm-8540541796829702454", "drive-vrm-8861982719771861728", "drive-vrm-8940454959860112738", "drive-vrm-2829455611345264776", "drive-vrm-3207299144306890529", "drive-vrm-992298973531826124", "drive-vrm-1714716549723617137", "drive-vrm-1881038370999093848", "drive-vrm-1922670871650969122", "drive-vrm-5583293456854137352", "drive-vrm-7729436538395307809", "drive-vrm-8400049718397641289", "drive-vrm-3670781288375008967", "drive-vrm-5695276742145937629", "drive-vrm-6896014018007976127", "drive-vrm-8688481635474892591", "drive-vrm-7674795155506982054", "drive-vrm-9194654833395403063", "drive-vrm-4400594943451194853", "drive-vrm-8669388601910529539", "drive-vrm-5687271529366335108", "drive-vrm-639106420226012412", "drive-vrm-3901654770087219644", "drive-vrm-5151073746469944000", "drive-vrm-2351442366949295466", "drive-vrm-4592657800668539269", "drive-vrm-8759076128427663637", "drive-vrm-7125742087912228467", "drive-vrm-8991973257341501768", "drive-vrm-4328776757768057579", "drive-vrm-5120883618463686378", "drive-vrm-3384082866828365030", "drive-vrm-3525043541554790875", "drive-vrm-3967275601872646647", "drive-vrm-4012944760923712328", "drive-vrm-6633345318536563986", "drive-vrm-6656586954493392716", "drive-vrm-7535030957077201612", "drive-vrm-9021011962865843127"}

// CharacterNames 自動暱稱用的角色名稱
var CharacterNames = map[string]string{
	"drive-vrm-2829455611345264776": "春野櫻（博人傳）",
	"drive-vrm-3207299144306890529": "阿飛／帶土",
	"drive-vrm-992298973531826124":  "漩渦鳴人（仙人模式）",
	"drive-vrm-1714716549723617137": "孫悟空",
	"drive-vrm-1881038370999093848": "弗利沙",
	"drive-vrm-1922670871650969122": "人造人 18 號",
	"drive-vrm-5583293456854137352": "人造人 17 號",
	"drive-vrm-7729436538395307809": "悟吉塔",
	"drive-vrm-8400049718397641289": "女賽亞人（超賽 2）",
	"drive-vrm-3670781288375008967": "星野愛（Vega）",
	"drive-vrm-5695276742145937629": "星野愛（AF）",
	"drive-vrm-6896014018007976127": "星野愛（Onibaba）",
	"drive-vrm-8688481635474892591": "星野愛（Aelynn）",
	"drive-vrm-7674795155506982054": "星野露比",
	"drive-vrm-9194654833395403063": "星野阿奎亞",
	"drive-vrm-4400594943451194853": "竈門禰豆子",
	"drive-vrm-8669388601910529539": "我妻善逸",
	"drive-vrm-5687271529366335108": "美音（Uta）",
	"drive-vrm-639106420226012412":  "大和（狼形態）",
	"drive-vrm-3901654770087219644": "小傑",
	"drive-vrm-5151073746469944000": "奇犽",
	"drive-vrm-2351442366949295466": "鏈鋸人",
	"drive-vrm-4592657800668539269": "禪院真希",
	"drive-vrm-8759076128427663637": "芙莉蓮",
	"drive-vrm-7125742087912228467": "BLEACH 死神角色",
	"drive-vrm-8991973257341501768": "尤彌爾·弗里茨",
	"drive-vrm-4328776757768057579": "索尼克",
	"drive-vrm-5120883618463686378": "初音未來",
	"drive-vrm-3384082866828365030": "Boredtest",
	"drive-vrm-3525043541554790875": "妮可·羅賓",
	"drive-vrm-3967275601872646647": "時透無一郎",
	"drive-vrm-4012944760923712328": "西魯",
	"drive-vrm-6633345318536563986": "松本亂菊",
	"drive-vrm-6656586954493392716": "酷拉皮卡",
	"drive-vrm-7535030957077201612": "大衛·馬丁尼茲",
	"drive-vrm-9021011962865843127": "日向雛田",

	"drive-vrm-1240506149768638779": "minato",
	"drive-vrm-179792471686646844":  "1",
	"drive-vrm-2145546052324132898": "132898",
	"drive-vrm-2531419525577818593": "Yellow",
	"drive-vrm-2861061835363829081": "sasuke",
	"drive-vrm-3815958207988631437": "JinWoo v1",
	"drive-vrm-381924456204499850":  "1",
	"drive-vrm-3930719021866106395": "Alan",
	"drive-vrm-4748169743500498410": "untitled",
	"drive-vrm-5011405940678667962": "667962",
	"drive-vrm-5322322630051222762": "1",
	"drive-vrm-5705387240128128727": "pain",
	"drive-vrm-6785778170331831411": "Evan",
	"drive-vrm-6851608415014992982": "992982",
	"drive-vrm-6932322303204853225": "Ryuk",
	"drive-vrm-7402565212630494522": "494522",
	"drive-vrm-7518183779043534036": "sasori",
	"drive-vrm-7587893613865004042": "Boy",
	"drive-vrm-8006885179281925448": "Itachi [Mangekyou Sharingan]",
	"drive-vrm-8540541796829702454": "random guy",
	"drive-vrm-8861982719771861728": "Male Free Model",
	"drive-vrm-8940454959860112738": "Tobirama",
	"law":                           "羅",
	"genos":                         "傑諾斯",
	"hl-scientist":                  "科學家",
	"drive-teal":                    "藍綠髮少年",
	"drive-blond":                   "金髮少年",
	"drive-red":                     "紅髮劍士",
	"drive-masked":                  "面具旅人",
	"drive-hoodie":                  "藍髮少女",
	"vroid-savi":                    "Savi",
	"vroid-sunshine":                "Sunshine",
	"broadside-776":                 "Steph",
	"broadside-4038":                "Tomas",
	"broadside-1510":                "Gira",
	"broadside-4261":                "Zeena",
	"broadside-1665":                "Will",
	"broadside-5329":                "Sultress",
	"broadside-1852":                "Rails",
	"broadside-7155":                "Swanson",
	"broadside-7":                   "Loch",
	"broadside-25":                  "Havock",
	"broadside-34":                  "Zhulan",
	"broadside-45":                  "Zyphyr",
	"broadside-107":                 "Omeek",
	"broadside-109":                 "Zipper",
	"broadside-152":                 "Fizz",
	"broadside-1471":                "Electzy",
	"broadside-1704":                "Makara",
	"broadside-2196":                "Isadora",
	"broadside-3004":                "Xiao",
	"broadside-3016":                "Perseus",
	"broadside-6878":                "Bilge",
	"broadside-11":                  "Roller",
	"broadside-84":                  "Jedda",
	"broadside-13":                  "Freezey",
	"broadside-212":                 "Mars",
	"broadside-14":                  "Spider",
	"broadside-230":                 "Crimson",
	"broadside-54":                  "Shiven",
	"broadside-889":                 "Khaled",
	"broadside-60":                  "Chalmers",
	"broadside-905":                 "Zeta",
	"broadside-112":                 "Ramz",
	"broadside-1103":                "Zayir",
	"broadside-148":                 "Atlanta",
	"broadside-1108":                "Squiggy",
	"broadside-196":                 "Tripp",
	"broadside-1178":                "Abhay",
	"broadside-420":                 "Angelia",
	"broadside-1203":                "Zeneta",
	"broadside-471":                 "Goblyn",
	"broadside-3325":                "Drivio",
	"broadside-488":                 "Zimmer",
	"broadside-3493":                "Frankie",
	"broadside-742":                 "Sylar",
	"broadside-3602":                "Panotti",
	"broadside-66":                  "Aleran",
	"broadside-100":                 "Activity",
	"broadside-243":                 "Adagio",
	"broadside-480":                 "Barkley",
	"broadside-632":                 "Boyd",
	"broadside-830":                 "Alizia",
	"broadside-1149":                "Spark",
	"broadside-1158":                "Reya",
	"broadside-1388":                "Nicol",
	"broadside-1444":                "Feiddy",
	"vroid-sample-a":                "Avatar Sample A",
	"vroid-sample-b":                "Avatar Sample B",
	"vroid-sample-c":                "Avatar Sample C",
	"vrm-seed-san":                  "Seed-san",
	"vrm-twist-sample":              "VRM Sample",
	"vroid-cis-meimi":               "Meimi",
	"vroid-cis-yuyu":                "Yuyu",
	"vroid-fumiriya":                "桜田史弥",
	"vroid-hair-female":             "Hair Sample F",
	"vroid-hair-male":               "Hair Sample M",
	"vroid-cis-aisa":                "Aisa",
	"vroid-cis-ayasa":               "Ayasa",
	"vroid-cis-eru":                 "Eru",
	"vroid-cis-hagumi":              "Hagumi",
	"vroid-cis-hinari":              "Hinari",
	"vroid-cis-hinase":              "Hinase",
	"vroid-cis-irori":               "Irori",
	"vroid-cis-kanade":              "Kanade",
	"vroid-cis-kanami":              "Kanami",
	"vroid-cis-kizuna":              "Kizuna",
	"vroid-cis-konon":               "Konon",
	"vroid-cis-memi":                "Memi",
	"vroid-cis-miyuka":              "Miyuka",
	"vroid-cis-momoa":               "Momoa",
	"vroid-cis-moyu":                "Moyu",
	"vroid-cis-noan":                "Noan",
	"vroid-cis-nona":                "Nona",
	"vroid-cis-rena":                "Rena",
	"vroid-cis-rii":                 "Rii",
	"vroid-cis-rise":                "Rise",
	"vroid-cis-rizu":                "Rizu",
	"vroid-cis-ruika":               "Ruika",
	"vroid-cis-saori":               "Saori",
	"vroid-cis-uina":                "Uina",
	"vroid-cis-yuduki":              "Yuduki",
	"vroid-cis-yue":                 "Yue",
	"vroid-cis-yukako":              "Yukako",
	"vroid-cis-yukana":              "Yukana",
	"vroid-cis-yukina":              "Yukina",
	"vroid-cis-yumeka":              "Yumeka",
	"vroid-vivi":                    "Vivi",
	"vroid-vita":                    "Vita",
	"vroid-victoria":                "Victoria Rubin",
	"vroid-shibu":                   "千駄ヶ谷澁",
	"vroid-shino":                   "千駄ヶ谷篠",
	"bunny":                         "跳跳兔", "bear": "大熊", "cat": "喵喵", "frog": "呱呱", "fox": "小狐", "penguin": "企鵝",
	"panda": "圓仔", "chick": "小雞", "otter": "水獺", "dino": "小恐龍", "owl": "貓頭鷹", "pig": "小豬",
	"naruto": "鳴人", "sasuke": "佐助", "sakura": "小櫻", "kakashi": "卡卡西", "itachi": "鼬", "gaara": "我愛羅", "hinata": "雛田", "jiraiya": "自來也",
	"ichigo": "一護", "rukia": "露琪亞", "renji": "戀次", "byakuya": "白哉", "hitsugaya": "冬獅郎", "aizen": "藍染", "orihime": "織姬", "kenpachi": "劍八",
	"frieren": "芙莉蓮", "fern": "費倫", "stark": "修塔爾克", "himmel": "欣梅爾", "heiter": "海塔", "eisen": "艾冉",
	"rimuru": "利姆路", "milim": "蜜莉姆", "benimaru": "紅丸", "shuna": "朱菜", "shion": "紫苑", "soei": "蒼影", "diablo": "迪亞布羅", "veldora": "維爾德拉",
	"eren": "艾連", "mikasa": "米卡莎", "armin": "阿爾敏", "levi": "里維", "hange": "漢吉", "erwin": "艾爾文",
	"lucia": "露亞", "hanon": "波音", "lina": "莉娜", "karen": "香蓮", "noel": "諾葳爾", "coco": "可可", "sara": "沙羅", "seira": "星羅",
	"doraemon": "哆啦 A 夢", "nobita": "大雄", "shizuka": "靜香", "gian": "胖虎", "suneo": "小夫", "dorami": "哆啦美",
	"pikachu": "皮卡丘", "charmander": "小火龍", "squirtle": "傑尼龜", "bulbasaur": "妙蛙種子", "eevee": "伊布", "snorlax": "卡比獸", "psyduck": "可達鴨", "gengar": "耿鬼",
	"luffy": "魯夫", "zoro": "索隆", "nami": "娜美", "sanji": "香吉士", "chopper": "喬巴", "robin": "羅賓", "usopp": "騙人布", "brook": "布魯克",
	"goku": "悟空", "vegeta": "達爾", "gohan": "悟飯", "piccolo": "比克", "krillin": "克林", "trunks": "特南克斯", "buu": "普烏", "frieza": "弗利沙",
	"tanjiro": "炭治郎", "nezuko": "禰豆子", "zenitsu": "善逸", "inosuke": "伊之助", "giyu": "義勇", "shinobu": "忍", "rengoku": "杏壽郎", "muichiro": "無一郎",
	"yuji": "虎杖", "megumi": "伏黑", "nobara": "釘崎", "gojo": "五條悟", "sukuna": "宿儺", "inumaki": "狗卷", "jjk-panda": "熊貓", "yuta": "乙骨",
	"anya": "安妮亞", "loid": "洛伊德", "yor": "約兒", "bond": "彭德",
	"cc-sakura": "小櫻", "syaoran": "小狼", "tomoyo": "知世", "kero": "小可", "yukito": "雪兔", "touya": "桃矢",
	"usagi": "月野兔", "ami": "水野亞美", "rei": "火野麗", "makoto": "木野真琴", "minako": "愛野美奈子",
	"shinchan": "小新", "himawari": "小葵", "shiro": "小白", "kazama": "風間", "nene": "妮妮", "masao": "正男", "bochan": "阿呆",
	"conan": "柯南", "ran": "小蘭", "haibara": "灰原哀", "kaito": "怪盜基德", "heiji": "服部平次", "amuro": "安室透",
	"chiikawa": "吉伊卡哇", "hachiware": "小八", "usagi-chiikawa": "兔兔", "momonga": "飛鼠", "kurimanju": "栗子饅頭", "shisa": "獅薩",
	"hello-kitty": "Hello Kitty", "kuromi": "酷洛米", "my-melody": "美樂蒂", "cinnamoroll": "大耳狗", "pompompurin": "布丁狗", "pochacco": "帕恰狗",
	"agumon": "亞古獸", "gabumon": "加布獸", "patamon": "巴達獸", "gatomon": "迪路獸", "biyomon": "比丘獸", "tentomon": "甲蟲獸",
}

// Player 玩家
type Player struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Avatar    string `json:"avatar"`
	Color     string `json:"color"`
	Character string `json:"character"`
	Ready     bool   `json:"ready"`
	Connected bool   `json:"connected"`

	Lobby LobbyPose `json:"-"`

	Token    string    `json:"-"` // 重連憑證，只交給本人
	ConnID   string    `json:"-"` // 目前代表他的連線；舊連線的事件以此判斷要不要理會
	JoinedAt time.Time `json:"-"`
}

// Settings 大廳設定
type Settings struct {
	SelectionMode   string   `json:"selectionMode"` // custom / random
	Playlist        []string `json:"playlist"`      // custom 時的順序
	Rounds          int      `json:"rounds"`        // random 時抽幾款
	Practice        bool     `json:"practice"`      // 每款開始前預設提供試玩
	Intro           bool     `json:"intro"`         // 播玩法說明動畫
	RequireNickname bool     `json:"requireNickname"`
	LobbyVenue      string   `json:"lobbyVenue,omitempty"`
}

func ValidLobbyVenue(v string) bool {
	switch v {
	case "cyber_rooftop", "sakura_shrine", "beach_resort", "sky_castle":
		return true
	default:
		return false
	}
}

// Room 一間房
type Room struct {
	mu sync.Mutex

	ID            string
	HostName      string
	HostToken     string
	HostConnID    string
	HostConnected bool
	HostLostAt    time.Time

	Players map[string]*Player
	Kicked  map[string]bool
	Status  Status
	Match   *match.Match

	Settings Settings

	LobbyRevision    uint64
	LobbyProps       []LobbyProp
	LobbyProjectiles []LobbyProjectile
	LobbyPropSeq     uint64

	// SnapshotRev 每組一份快照就 +1；廣播在解鎖後送出，順序可能對調，前端據此丟掉較舊的
	SnapshotRev uint64

	CreatedAt    time.Time
	LastActivity time.Time

	// TimerGen 每次重新排程計時器就 +1，舊計時器觸發時比對不同就放棄
	TimerGen uint64
	Timer    *time.Timer
}

// Lock / Unlock 讓 ws 套件在多步驟操作時持有鎖
func (r *Room) Lock()   { r.mu.Lock() }
func (r *Room) Unlock() { r.mu.Unlock() }

// PlayerList 依加入順序（需持有鎖）
func (r *Room) PlayerList() []Player {
	out := make([]Player, 0, len(r.Players))
	for _, p := range r.Players {
		out = append(out, *p)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].JoinedAt.Before(out[j].JoinedAt) })
	return out
}

// PlayerOrder 依加入順序的 id（需持有鎖）
func (r *Room) PlayerOrder() []string {
	list := r.PlayerList()
	ids := make([]string, len(list))
	for i, p := range list {
		ids[i] = p.ID
	}
	return ids
}

// ConnectedPlayers 連線中的玩家 id（依加入順序，需持有鎖）
func (r *Room) ConnectedPlayers() []string {
	out := make([]string, 0)
	for _, p := range r.PlayerList() {
		if p.Connected {
			out = append(out, p.ID)
		}
	}
	return out
}

// FreeColor 第一個沒人用的顏色（需持有鎖）
func (r *Room) FreeColor() string {
	used := map[string]bool{}
	for _, p := range r.Players {
		used[p.Color] = true
	}
	for _, c := range Colors {
		if !used[c] {
			return c
		}
	}
	return Colors[0]
}

// ColorTaken 顏色是否被別人用了（需持有鎖）
func (r *Room) ColorTaken(color, except string) bool {
	for id, p := range r.Players {
		if id != except && p.Color == color {
			return true
		}
	}
	return false
}

// Touch 更新活動時間（需持有鎖）
func (r *Room) Touch() { r.LastActivity = time.Now() }

func validColor(c string) bool {
	for _, x := range Colors {
		if x == c {
			return true
		}
	}
	return false
}

// HiddenCharacters 本版先不開放的角色，與前端 players.ts 的 HIDDEN_CHARACTERS 一致；模型與名稱都保留
var HiddenCharacters = map[string]bool{"luffy": true, "tanjiro": true, "usagi": true, "cc-sakura": true, "anya": true}

// replacementCharacters 替補隱藏角色用，都有 3D 模型
var replacementCharacters = []string{"bear", "cat", "fox", "penguin", "panda", "bunny", "frog", "chick", "otter", "owl", "pig", "dino", "naruto", "goku", "pikachu", "law"}

// availableCharacter 隱藏角色換成房裡沒人用的可用角色（需持有鎖）；其餘原樣傳回
func (r *Room) availableCharacter(id string) string {
	if !HiddenCharacters[id] {
		return id
	}
	used := make(map[string]bool, len(r.Players))
	for _, p := range r.Players {
		used[p.Character] = true
	}
	start := rand.Intn(len(replacementCharacters))
	for i := range replacementCharacters {
		c := replacementCharacters[(start+i)%len(replacementCharacters)]
		if !used[c] {
			return c
		}
	}
	return replacementCharacters[start]
}

// ReplaceHiddenCharacter 接回的玩家若仍是隱藏角色就換掉（需持有鎖）
func (r *Room) ReplaceHiddenCharacter(p *Player) {
	p.Character = r.availableCharacter(p.Character)
}

func validCharacter(c string) bool {
	for _, x := range Characters {
		if x == c {
			return true
		}
	}
	return false
}
