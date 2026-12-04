# GAME_ROADMAP

> 由 `scripts/gen-roadmap.mjs` 依 `backend/internal/catalog/games.json` 與 `docs/game-expansion.json` 產生，請勿手動編輯表格。

現有執行目錄 **185** 款，已標記實作完成 **112** 款（不代表全部通過實機視覺驗收）。

所有遊戲名稱與機制皆為原創設計，只參考派對遊戲常見的玩法類型與分類比例，
不使用任何既有作品的角色、名稱、美術、音效或關卡。

所有遊戲都支援 2～8 人；「人數擴充方式」欄說明無法等比放大的玩法如何處理（分組、輪替、平行賽道、動態難度）。

## 里程碑

| 里程碑 | 範圍 | 狀態 |
|---|---|---|
| M1 | 核心平台 + 第一批 10 款（001–010） | ✅ |
| M2 | P0 全部 36 款 | ✅ |
| M3 | P0 + P1 = 58 款 | ✅ |
| M4 | + P2 = 82 款 | ✅ |
| M5 | + P3 = 112 款 | ✅ |

## P0：簡單按鍵、體感、節奏類（36/74）

| # | gameId | 名稱 | 分類 | 控制器 | 秒數 | 玩法 | 人數擴充方式 | 狀態 |
|---|---|---|---|---|---|---|---|---|
| 001 | `001-mash-sprint` | 極速連打 | 按鍵 | 單鍵 | 20 | 狂按按鈕讓角色往終點衝，先到或跑最遠者勝 | 平行跑道，每人一條 | ✅ 完成 |
| 002 | `002-quick-fishing` | 快手釣魚 | 反應 | 單鍵 | 50 | 浮標出現「！」瞬間按下收竿，太早按會嚇跑魚 | 平行釣竿，5 輪比反應時間 | ✅ 完成 |
| 003 | `003-mining-race` | 挖礦大賽 | 按鍵 | 多鍵 | 20 | 左右兩鍵交替敲擊往下挖，挖到的礦石價值越高越好 | 每人一條礦坑，礦脈配置相同 | ✅ 完成 |
| 004 | `004-robo-arm` | 機械腕力王 | 體感 | 搖晃 | 25 | 搖晃手機（或連打）對抗越來越強的機械手臂，撐越久越好 | 每人各自對抗一台機械手臂 | ✅ 完成 |
| 005 | `005-hammer-nails` | 敲釘子 | 體感 | 揮動 | 30 | 揮動手機當槌子，把釘子剛好敲平；力道太大會敲彎 | 每人一塊木板，比敲平的釘子數 | ✅ 完成 |
| 006 | `006-power-generator` | 發電大賽 | 觸控 | 觸控板 | 20 | 在手機上畫圓轉動發電機搖桿，轉越快發越多電 | 每人一台發電機，比總發電量 | ✅ 完成 |
| 007 | `007-cliff-stop` | 懸崖急停 | 按鍵 | 按住放開 | 30 | 按住加速、放開煞車，停得最靠近懸崖邊又沒掉下去者勝 | 平行車道，同時出發 | ✅ 完成 |
| 008 | `008-observation-test` | 觀察力測驗 | 益智 | 多鍵 | 75 | 大螢幕閃現一幅畫面後消失，回答關於畫面的問題 | 同題同時作答，答對越快分越高 | ✅ 完成 |
| 009 | `009-spot-difference` | 找不同 | 益智 | 觸控板 | 60 | 比對左右兩張圖，在手機格子上點出不同的位置 | 同題同時作答，點錯暫停 2 秒 | ✅ 完成 |
| 010 | `010-quick-quiz` | 極速搶答 | 益智 | 多鍵 | 70 | 看題目選答案，答對的人依速度排名得分，答錯扣分 | 同題同時作答 | ✅ 完成 |
| 011 | `011-balloon-pump` | 氣球打氣 | 按鍵 | 單鍵 | 25 | 連打幫氣球打氣到目標大小就停手，打爆歸零 | 每人一顆氣球 | ✅ 完成 |
| 012 | `012-quick-draw` | 西部快槍手 | 體感 | 揮動 | 30 | 看到訊號後往上揮手機拔槍，最快者勝，偷跑出局 | 5 輪平行對決 | ✅ 完成 |
| 013 | `013-lumber-chop` | 伐木衝刺 | 按鍵 | 多鍵 | 25 | 左右切換位置砍樹，避開掉下來的樹枝 | 每人一棵樹，砍越多越好 | ✅ 完成 |
| 014 | `014-pancake-flip` | 煎餅翻翻 | 體感 | 揮動 | 30 | 往上揮動翻煎餅，力道剛好才能翻正接住 | 每人一個平底鍋 | ✅ 完成 |
| 015 | `015-rowing-race` | 划船競速 | 體感 | 揮動 | 30 | 有節奏地前後揮動划槳，節奏穩定船才會快 | 平行水道 | ✅ 完成 |
| 016 | `016-tower-stack` | 疊疊高塔 | 按鍵 | 單鍵 | 40 | 在方塊左右移動時按下放置，對不準的部分會被切掉 | 每人一座塔，比高度 | ✅ 完成 |
| 017 | `017-red-light` | 紅綠燈 | 按鍵 | 單鍵 | 30 | 綠燈時連打前進，紅燈時還在按就退回起點 | 平行跑道 | ✅ 完成 |
| 018 | `018-beat-drummer` | 節拍鼓手 | 節奏 | 節奏 | 40 | 跟著節拍在正確時機敲鼓，越準分數越高 | 同一首曲子同時演奏 | ✅ 完成 |
| 019 | `019-kitchen-rhythm` | 節奏廚房 | 節奏 | 節奏 | 40 | 跟著拍子切菜、攪拌，時機準確才算成功 | 同一首曲子同時演奏 | ✅ 完成 |
| 020 | `020-copy-clap` | 跟我拍拍 | 節奏 | 節奏 | 45 | 聽完示範節奏後原樣拍出來，逐輪變難 | 同題同時作答 | ✅ 完成 |
| 021 | `021-soda-shake` | 搖搖汽水 | 體感 | 搖晃 | 25 | 搖晃汽水累積壓力，在爆掉前停在最高的安全區 | 每人一瓶 | ✅ 完成 |
| 022 | `022-snowball-roll` | 雪球滾滾 | 體感 | 搖晃 | 25 | 搖晃手機讓雪球越滾越大，比最終大小 | 平行雪道 | ✅ 完成 |
| 023 | `023-stopwatch` | 盲停碼錶 | 按鍵 | 單鍵 | 45 | 碼錶中途會隱藏，在心中數到目標秒數時按下 | 同時進行 3 輪 | ✅ 完成 |
| 024 | `024-flash-count` | 數字閃現 | 益智 | 多鍵 | 50 | 畫面快速閃過一群物件，選出指定物件的數量 | 同題同時作答 | ✅ 完成 |
| 025 | `025-memory-lights` | 記憶燈號 | 益智 | 多鍵 | 60 | 記住燈號亮起的順序並依序按出，越來越長 | 淘汰制，同時作答 | ✅ 完成 |
| 026 | `026-jump-rope` | 跳繩大賽 | 按鍵 | 單鍵 | 60 | 繩子轉到腳下時按跳，速度逐漸變快，最後留下者勝 | 全員同一條繩子 | ✅ 完成 |
| 027 | `027-whack-mole` | 打地鼠派對 | 按鍵 | 多鍵 | 30 | 九宮格按鍵對應地洞，打中冒出的地鼠 | 每人一塊地鼠板 | ✅ 完成 |
| 028 | `028-basket-shot` | 投籃高手 | 體感 | 揮動 | 30 | 揮動手機投籃，力道決定弧線 | 每人一個籃框 | ✅ 完成 |
| 029 | `029-dart-throw` | 射飛鏢 | 按鍵 | 按住放開 | 35 | 按住瞄準搖晃的準心、放開出手 | 每人一個鏢靶 | ✅ 完成 |
| 030 | `030-firework` | 煙火時機 | 按鍵 | 單鍵 | 30 | 煙火升到最高點時按下引爆，越準越漂亮 | 平行發射台 | ✅ 完成 |
| 031 | `031-radish-pull` | 拔蘿蔔 | 按鍵 | 按住放開 | 30 | 按住拉繩，張力進入綠區時放開才拔得起來 | 每人一排蘿蔔 | ✅ 完成 |
| 032 | `032-hot-potato` | 燙手山芋 | 按鍵 | 單鍵 | 100 | 輪到你時趕快按下把炸彈傳出去，爆炸時拿著的人出局 | 輪替傳遞，淘汰制 | ✅ 完成 |
| 033 | `033-dance-copy` | 舞步模仿 | 節奏 | 節奏 | 45 | 跟著畫面提示按出上下左右舞步 | 同一首曲子同時演奏 | ✅ 完成 |
| 034 | `034-conductor` | 小小指揮家 | 體感 | 揮動 | 40 | 跟著拍子揮動指揮棒，拍點越準樂團越整齊 | 同一首曲子同時演奏 | ✅ 完成 |
| 035 | `035-hotdog-catch` | 熱狗接接樂 | 節奏 | 節奏 | 40 | 配料跟著節拍落下，在正確拍點按下接住 | 同一首曲子同時演奏 | ✅ 完成 |
| 036 | `036-sandwich-stack` | 三明治疊疊 | 節奏 | 節奏 | 40 | 食材隨節拍滑過麵包上方，按下放上去 | 同一首曲子同時演奏 | ✅ 完成 |
| 113 | `113-tower-smash` | 積木塔粉碎賽 | 按鍵 | 單鍵 | 25 | 連打揮槌，每五擊移除一節，率先清空積木塔者勝 | 每人一座塔，5～8 人雙排工作台 | 🚧 開發中 |
| 114 | `114-returning-disc` | 迴旋飛鏢團 | 體感 | 揮動 | 30 | 揮動投出迴旋鏢，擊中移動塔身得 1 分、頂端得 3 分，全隊合作 | 共同靶場，依人數增加靶塔 | 🚧 開發中 |
| 115 | `115-six-face-grill` | 六面煎煎樂 | 體感 | 揮動 | 40 | 翻動鍋中方塊煎熟六面，力道過大掉鍋重來 | 每人一鍋 | 🚧 開發中 |
| 116 | `116-candy-jar` | 糖罐搖搖樂 | 體感 | 搖晃 | 30 | 先開罐再搖晃，讓糖果穿過窄口落出，先清空者勝 | 每人一罐 | 🚧 開發中 |
| 117 | `117-sleepy-bear` | 別吵醒睡熊 | 體感 | 揮動 | 60 | 輪流輕撫睡熊累積分數，吵醒者歸零，其他人依分數排名 | 2～8 人輪流，限時自動換人 | 🚧 開發中 |
| 118 | `118-switch-survivor` | 爆破開關生存賽 | 按鍵 | 多鍵 | 60 | 輪流選擇未用開關，隱藏危險開關觸發動畫淘汰，最後存活者勝 | 2～8 人依存活數配置3～9個開關 | 🚧 開發中 |
| 119 | `119-trike-dash` | 三輪車衝刺 | 體感 | 搖晃 | 30 | 連續搖晃累積踩踏動能，三輪車依速度前進，最快衝過終點獲勝 | 每人獨立平行車道 | 🚧 開發中 |
| 120 | `120-flag-signal` | 雙旗反應挑戰 | 按鍵 | 多鍵 | 45 | 辨認紅白旗及假動作，錯誤或超時淘汰，最後存活者勝 | 2～8 人共同看旗手，獨立答題 | 🚧 開發中 |
| 121 | `121-bomb-ring` | 團隊炸彈攻防 | 按鍵 | 單鍵 | 60 | 多人圍圈同時傳多顆炸彈，下一位空手才能傳，逐輪減少，最後存活隊勝 | 兩隊交錯圍圈，2～8 人自動調整炸彈數 | 🚧 開發中 |
| 122 | `122-flashlight-stop` | 極限照光挑戰 | 按鍵 | 單鍵 | 30 | 不同速度的機械怪獸接近，按一下照光立即停住，越近且沒撞到得分越高 | 每人獨立巷道，三輪挑戰 | 🚧 開發中 |
| 123 | `123-baseball-derby` | 棒球打擊王 | 按鍵 | 單鍵 | 45 | 不同球速的發球機連投30球，判斷到達打擊區的時機揮棒，命中最多者勝 | 每人一台發球機，公平共用球序 | 🚧 開發中 |
| 124 | `124-popcorn-catch` | 爆米花搶接大戰 | 移動 | 搖桿 | 30 | 共用場地爭搶掉落爆米花，地面影子預告，落石擊中扣一半爆米花並暈眩 | 2～8 人共同競爭，按人數調整掉落數量 | 🚧 開發中 |
| 125 | `125-bumper-balls` | 碰碰球淘汰賽 | 移動 | 搖桿 | 60 | 站在滾球上純搖桿互撞，固定圓台，慣性擊落對手；最後存活者勝 | 2～8 人均勻出生，固定場地大小按人數調整 | 🚧 開發中 |
| 126 | `126-penguin-parade` | 企鵝大推擠 | 移動 | 搖桿 | 30 | 躲避成群穿越冰台的小企鵝與大企鵝，碰撞實際推擠，落水淘汰 | 2～8 人共享冰台，企鵝波次依人數調整 | 🚧 開發中 |
| 127 | `127-book-escape` | 巨書躲躲樂 | 移動 | 搖桿 | 45 | 看清旋轉落下的巨書頁洞口，移動至安全區，壓到就淘汰 | 2～8 人共享書頁，洞口數量及大小依人數與輪次調整 | 🚧 開發中 |
| 128 | `128-photo-scramble` | 搶鏡頭大作戰 | 移動 | 搖桿 | 45 | 七輪攝影師換位，搖桿搶鏡、按鍵推開對手，每張照片依中心位置及遮擋得0～3分 | 2～8 人共同圓形舞台，五個相機位置 | 🚧 開發中 |
| 129 | `129-snowball-arena` | 雪球攻防淘汰賽 | 移動 | 搖桿 | 60 | 連按造雪球、移動養大、推射擊飛對手，雪球相撞抵消；落台淘汰 | 2～8 人共享雪台，半徑按人數調整 | 🚧 開發中 |
| 130 | `130-balloon-team-burst` | 團隊氣球爆破競速 | 按鍵 | 按住放開 | 30 | 按住吸氣、滿格放開充氣，共用團隊氣球，率先爆破的隊伍獲勝 | 2～8 人紅藍分隊，依隊伍人數補正氣量 | 🚧 開發中 |
| 131 | `131-leaf-climb` | 藤蔓登高賽 | 按鍵 | 多鍵 | 30 | 依下一片葉片方向左右跳躍，跳錯落至下方葉片；時間到高度最高勝 | 2～8 人獨立藤蔓，共用葉片序列 | 🚧 開發中 |
| 132 | `132-pattern-islands` | 彩島求生賽 | 移動 | 搖桿 | 60 | 依色牌及數字搶安全島、跳躍與重踏暈眩對手，其他島下沉，落水淘汰 | 2～8 人共享七座彩島，安全島可容納全部玩家 | 🚧 開發中 |
| 133 | `133-orchard-hive` | 果園蜂巢陷阱 | 按鍵 | 單鍵 | 100 | 輪流依1或2號方塊取果實，計算序列避免蜂巢；取得蜂巢淘汰 | 2～8 人輪替、短回合自動取物、淘汰後重新配置 | 🚧 開發中 |
| 134 | `134-balloon-buggies` | 氣球碰碰車 | 移動 | 搖桿 | 30 | 坦克式轉向、前進後退，車頭尖端刺破對手車尾氣球，碰撞暈眩，最後存活勝 | 2～8 人共用圓形競技場，半徑按人數調整 | 🚧 開發中 |
| 135 | `135-dizzy-notes` | 暈眩音符大亂鬥 | 移動 | 搖桿 | 30 | 旋轉舞台上搖桿方向持續偏轉，跳起搶音符，空中再按重踏暈眩對手 | 2～8 人共享唱盤，按人數調整同時音符數 | 🚧 開發中 |
| 136 | `136-sleepy-guard` | 偷偷逃出警衛室 | 移動 | 搖桿 | 60 | 趁警衛睡著前往開關再折返，放開搖桿有減速與躲藏延遲，醒來時未藏好即淘汰 | 2～8 人平行走道、共用警衛與公平醒睡時間 | 🚧 開發中 |
| 137 | `137-spinner-blasters` | 旋轉砲台大亂鬥 | 按鍵 | 單鍵 | 60 | 固定砲台持續轉向，單鍵抓時機發射，砲管可擋住射彈，兩彈互消，三次受擊淘汰 | 2～8 人圓周獨立砲台，按人數調整場地 | 🚧 開發中 |
| 138 | `138-mail-mayhem` | 郵差搶信大作戰 | 移動 | 搖桿 | 30 | 競爭拾取落地信件，每次帶一封交給移動中的郵差才計分，普通信1分、粉色信3分 | 2～8 人共享廣場，普通信數依人數調整，兩封高分信 | 🚧 開發中 |
| 139 | `139-fish-escape` | 巨魚追逐逃生賽 | 按鍵 | 多鍵 | 45 | 連打游泳加速，預判水雷使用潛水鍵，碰撞減速，落後遭巨魚追上淘汰，先達終點勝 | 2～8 人平行水道、同一障礙配置與追擊速度 | 🚧 開發中 |
| 140 | `140-tilting-island` | 浮島砲彈求生 | 移動 | 搖桿 | 30 | 閃避砲彈落點，跳躍免除撞島震動，傾斜滑動與落水淘汰 | 2～8人共享圓島，依人數調整半徑 | 🚧 開發中 |
| 141 | `141-burrow-revenge` | 地洞反擊戰 | 移動 | 搖桿 | 30 | 洞間換位，切換探頭累計秒數，敵人移動舉槌後落槌，受擊暈眩 | 2～8人共用11至15洞，3至4名追蹤敵人 | 🚧 開發中 |
| 142 | `142-rain-garden` | 追雨雲種花大賽 | 移動 | 搖桿 | 30 | 追逐移動雨雲，雨區內持續澆水累積盆栽成長，閃避中途冒出的障礙 | 2～8人共享庭園，雨區半徑隨人數調整 | 🚧 開發中 |
| 143 | `143-critter-traps` | 一鍵落籠搶捕賽 | 按鍵 | 單鍵 | 30 | 三輪各一次落籠，計算動物移動路線，捕獲普通1分、金色3分 | 2～8人共享場地，固定籠位置及動物數量依人數配置 | 🚧 開發中 |
| 144 | `144-slot-speedway` | 軌道飛車四圈賽 | 按鍵 | 搖桿 | 60 | 固定車槽，搖桿幅值控制油門，彎道超速打滑，落後一圈淘汰，先完賽勝 | 2～8條平行軌道，統一等效圈長 | 🚧 開發中 |
| 145 | `145-berry-bakery` | 草莓蛋糕工廠 | 按鍵 | 單鍵 | 30 | 兩隊各自抓取、放置蛋糕底與草莓，按順序組裝，錯放廢品，傳送帶加速 | 2～8人紅藍分組，角色輪替、每角色共用取放機會 | 🚧 開發中 |
| 146 | `146-windup-flight` | 發條飛行競賽 | 按鍵 | 多鍵 | 22 | 雙鍵配對快速蓄力10秒，原創機械飛行器隨蓄力滑翔，落地最遠勝 | 2～8人平行等長飛行跑道 | 🚧 開發中 |
| 150 | `150-rocking-race` | 木馬耐力競速 | 按鍵 | 多鍵 | 45 | 左右交替按鍵加速、消耗體力，休息恢復，經過橙藍蘿蔔加減速 | 2～8人同一等效圈長、同樣加減速板 | 🚧 開發中 |
| 151 | `151-snow-spin` | 滑雪空中旋轉王 | 按鍵 | 多鍵 | 18 | 三次跳台空中依 A B Y X 順序旋轉，每個正確鍵90度，最佳角度勝 | 2～8人相同空中時間與平行雪道 | 🚧 開發中 |
| 152 | `152-xray-boxes` | X 光開箱淘金 | 按鍵 | 單鍵 | 30 | 記住三箱前的X光內容，選擇開箱；幣1／5分，拳套與炸彈暈眩跳過箱子 | 2～8人等序列獨立輸送帶 | 🚧 開發中 |
| 160 | `160-vine-swing` | 叢林藤蔓飛躍 | 按鍵 | 單鍵 | 45 | 觀察藤蔓擺盪相位，跳往下一藤蔓，精準跳躍可跨越，失敗退回 | 2～8人相同10段藤蔓獨立路線 | 🚧 開發中 |

## P1：觸控、傾斜、益智類（22/26）

| # | gameId | 名稱 | 分類 | 控制器 | 秒數 | 玩法 | 人數擴充方式 | 狀態 |
|---|---|---|---|---|---|---|---|---|
| 037 | `037-tilt-maze` | 傾斜迷宮 | 傾斜 | 傾斜 | 45 | 傾斜手機讓彈珠滾過迷宮避開洞 | 每人一座迷宮 | ✅ 完成 |
| 038 | `038-balance-tray` | 平衡托盤 | 傾斜 | 傾斜 | 40 | 傾斜手機保持托盤上的杯子不掉，越來越多杯 | 每人一個托盤 | ✅ 完成 |
| 039 | `039-tilt-golf` | 滾球高爾夫 | 傾斜 | 傾斜 | 45 | 傾斜球場讓球滾進洞，桿數越少越好 | 每人一座球場 | ✅ 完成 |
| 040 | `040-flashlight-hunt` | 夜空手電筒 | 傾斜 | 傾斜 | 40 | 傾斜手機移動手電筒光圈，找到藏起來的星星 | 共用夜空，各自光圈 | ✅ 完成 |
| 041 | `041-twist-sort` | 旋轉分類 | 傾斜 | 傾斜 | 40 | 旋轉手機把掉下來的物品倒進正確的籃子 | 每人一組籃子 | ✅ 完成 |
| 042 | `042-line-draw` | 一筆畫 | 觸控 | 觸控板 | 40 | 照著提示圖形在手機上畫線，越接近原圖越高分 | 同題同時作答 | ✅ 完成 |
| 043 | `043-scratch-card` | 刮刮樂 | 觸控 | 觸控板 | 40 | 刮開卡片找出指定圖案，先找到者勝 | 同題同時作答 | ✅ 完成 |
| 044 | `044-fruit-slice` | 水果切切 | 觸控 | 觸控板 | 30 | 在手機上劃線切開大螢幕飛出的水果，避開炸彈 | 每人一個果盤 | ✅ 完成 |
| 045 | `045-jigsaw-rush` | 拼圖快手 | 益智 | 觸控板 | 60 | 點選格子交換拼圖塊，先拼完者勝 | 同題同時作答 | ✅ 完成 |
| 046 | `046-mini-logic` | 數字小方塊 | 益智 | 多鍵 | 50 | 依規則在 3×3 方格填入缺少的數字 | 同題同時作答 | ✅ 完成 |
| 047 | `047-stroop-color` | 顏色陷阱 | 益智 | 多鍵 | 72 | 前 6 題選字體顏色，後 6 題選文字意思；每題 3～5 秒 | 同題同時作答 | ✅ 完成 |
| 048 | `048-math-sprint` | 算術衝刺 | 益智 | 多鍵 | 70 | 快速心算選出正確答案 | 同題同時作答 | ✅ 完成 |
| 049 | `049-shadow-match` | 影子配對 | 益智 | 多鍵 | 45 | 找出與剪影相符的圖形 | 同題同時作答 | ✅ 完成 |
| 050 | `050-flip-match` | 翻牌記憶 | 益智 | 觸控板 | 60 | 輪流翻牌找出相同的一對 | 分組輪替 | ✅ 完成 |
| 051 | `051-which-more` | 哪邊比較多 | 益智 | 多鍵 | 50 | 估算兩邊哪一邊的物品比較多 | 同題同時作答 | ✅ 完成 |
| 052 | `052-scale-guess` | 天平猜重 | 益智 | 多鍵 | 45 | 依天平提示推理哪個物品最重 | 同題同時作答 | ✅ 完成 |
| 053 | `053-rotate-fit` | 旋轉對位 | 益智 | 觸控板 | 60 | 旋轉圖塊讓它剛好塞進缺口 | 同題同時作答 | ✅ 完成 |
| 054 | `054-arrow-route` | 迷宮指路 | 益智 | 多鍵 | 50 | 輸入上下左右指令帶角色走出迷宮 | 同題同時作答 | ✅ 完成 |
| 055 | `055-color-domination` | 色塊佔地 | 觸控 | 觸控板 | 40 | 點擊格子塗上自己的顏色，佔最多格者勝 | 共用棋盤 | ✅ 完成 |
| 056 | `056-slide-puzzle` | 滑塊快拼 | 益智 | 觸控板 | 60 | 滑動方塊還原圖片 | 同題同時作答 | ✅ 完成 |
| 057 | `057-constellation` | 星座連線 | 觸控 | 觸控板 | 65 | 依序點擊星星連出指定星座 | 同題同時作答 | ✅ 完成 |
| 058 | `058-price-guess` | 價格猜猜 | 益智 | 觸控板 | 100 | 拖動滑桿猜商品價格，最接近者勝 | 同題同時作答 | ✅ 完成 |
| 147 | `147-shelf-memory` | 玩具歸位記憶賽 | 益智 | 多鍵 | 36 | 記憶10件物品位置，抓放五件散落物品，遮簾防抄，正確位置最多勝 | 2～8人獨立同題置物架 | 🚧 開發中 |
| 157 | `157-face-match` | 搞怪表情複製賽 | 移動 | 搖桿 | 30 | 移動五個臉部特徵，對照範例，依位置誤差評分 | 2～8人獨立同目標機器人表情 | 🚧 開發中 |
| 179 | `179-nesting-shuffle` | 套娃追蹤王 | 益智 | 搖桿 | 25 | 先觀察哪個套娃內部層數最多，再追蹤五個外觀相同的套娃換位；15秒後用左右搖桿選位置並確認；答對且越快得分越高 | 五個選項供2～8人獨立作答，沒有選項互斥 | 🚧 開發中 |
| 184 | `184-land-grab` | 地塊大小搶先選 | 益智 | 搖桿 | 50 | 五輪、每輪10秒，觀察不同大小的地塊，移動到想要的地塊按佔領；已被佔領的地塊不能再選；每人每輪限一次，依面積排名計分 | 2～8人每輪生成相同人數的地塊，先選者獨占 | 🚧 開發中 |

## P2：角色移動、競速、碰撞及生存類（24/44）

| # | gameId | 名稱 | 分類 | 控制器 | 秒數 | 玩法 | 人數擴充方式 | 狀態 |
|---|---|---|---|---|---|---|---|---|
| 059 | `059-ice-push` | 冰原推推樂 | 碰撞 | 搖桿 | 60 | 在冰台上推擠對手，把別人推下去最後留下 | 全員同一個冰台 | ✅ 完成 |
| 060 | `060-flag-grab` | 搶旗大戰 | 移動 | 搖桿 | 60 | 跑去搶場上出現的旗子，持有最多者勝 | 共用場地 | ✅ 完成 |
| 061 | `061-rock-dodge` | 落石閃避 | 生存 | 搖桿 | 60 | 閃避從天而降的落石，撐越久越好 | 共用場地 | ✅ 完成 |
| 062 | `062-hot-floor` | 熱地板跳跳 | 生存 | 搖桿 | 60 | 地板輪流變燙，跳到安全格子上 | 共用場地 | ✅ 完成 |
| 063 | `063-falling-floor` | 消失的地板 | 生存 | 搖桿 | 60 | 走過的地板會掉落，最後一個站著的人勝 | 共用場地 | ✅ 完成 |
| 064 | `064-spin-dodge` | 旋轉臂閃避 | 生存 | 搖桿 | 60 | 中央旋轉臂越轉越快，跳過或閃開 | 共用場地 | ✅ 完成 |
| 065 | `065-block-squeeze` | 磚塊夾擊 | 生存 | 搖桿 | 60 | 兩側磚牆夾過來時找到缺口躲進去 | 共用場地 | ✅ 完成 |
| 066 | `066-sled-edge` | 雪橇衝崖 | 移動 | 搖桿 | 40 | 操控雪橇滑下坡，停在越靠近崖邊越好 | 平行雪道 | ✅ 完成 |
| 067 | `067-kart-dash` | 小車衝刺 | 競速 | 傾斜 | 60 | 傾斜手機當方向盤跑完賽道 | 共用賽道 | ✅ 完成 |
| 068 | `068-obstacle-run` | 障礙跑酷 | 競速 | 多鍵 | 50 | 在正確時機跳躍或滑行通過障礙 | 平行跑道 | ✅ 完成 |
| 069 | `069-mini-triathlon` | 迷你三項 | 競速 | 揮動 | 60 | 游泳、騎車、跑步三段用不同動作前進 | 平行賽道 | ✅ 完成 |
| 070 | `070-burning-bridge` | 燃燒的橋 | 生存 | 搖桿 | 60 | 橋從兩端燒過來，往安全的地方移動 | 共用場地 | ✅ 完成 |
| 071 | `071-bumper-cars` | 碰碰車 | 碰撞 | 搖桿 | 60 | 撞擊別人得分，被撞出場扣分 | 共用場地 | ✅ 完成 |
| 072 | `072-coin-rush` | 金幣大搜刮 | 移動 | 搖桿 | 45 | 在場上撿金幣，碰到別人會掉幣 | 共用場地 | ✅ 完成 |
| 073 | `073-trampoline` | 彈跳床 | 移動 | 單鍵 | 45 | 在彈跳床最低點按下彈更高，摘取高空星星 | 平行彈跳床 | ✅ 完成 |
| 074 | `074-shuttle-dock` | 太空接駁 | 傾斜 | 傾斜 | 50 | 傾斜手機駕駛太空船安全停靠 | 每人一艘 | ✅ 完成 |
| 075 | `075-boulder-escape` | 滾石逃亡 | 生存 | 搖桿 | 50 | 巨石從後方追來，閃避障礙往前逃 | 共用跑道 | ✅ 完成 |
| 076 | `076-ice-skate-coins` | 溜冰撿幣 | 移動 | 搖桿 | 45 | 在滑溜冰面上撿幣，慣性很大 | 共用場地 | ✅ 完成 |
| 077 | `077-treasure-dive` | 寶藏潛水 | 移動 | 搖桿 | 50 | 潛到海底撿寶物，注意氧氣 | 共用海域 | ✅ 完成 |
| 078 | `078-treetop-treasure` | 樹頂尋寶 | 移動 | 搖桿 | 50 | 在樹枝間跳躍找寶箱 | 共用場地 | ✅ 完成 |
| 079 | `079-platform-peril` | 平台危機 | 生存 | 搖桿 | 50 | 移動平台不斷變換，掉下去就出局 | 共用場地 | ✅ 完成 |
| 080 | `080-stomp-battle` | 踩踩大戰 | 碰撞 | 搖桿 | 60 | 跳起來踩別人頭上得分 | 共用場地 | ✅ 完成 |
| 081 | `081-light-wave` | 光波對決 | 碰撞 | 搖桿 | 60 | 發射光波擊退對手，最後留下者勝 | 共用場地 | ✅ 完成 |
| 082 | `082-cold-front` | 寒流來襲 | 生存 | 搖桿 | 60 | 寒流掃過時躲到暖爐旁，撐到最後 | 共用場地 | ✅ 完成 |
| 148 | `148-door-manor` | 鬼屋迷門逃生 | 移動 | 搖桿 | 45 | 四樓六門唯一正解，同樓錯門傳送，觀察對手找出出口 | 2～8人共享四樓門配置 | 🚧 開發中 |
| 149 | `149-rapid-hovercraft` | 急流氣墊船競速 | 移動 | 搖桿 | 45 | 六段加速、左右換位、撞上海膽回到第一段並暈眩，先到終點勝 | 2～8人共享等距障礙配置，獨立水道 | 🚧 開發中 |
| 154 | `154-island-chip` | 島嶼短桿高爾夫 | 移動 | 搖桿 | 20 | 搖桿調方向和力量、一次擊球，落島上距洞最近勝，落水零分 | 2～8人獨立同題球場與相同擊球時間 | 🚧 開發中 |
| 156 | `156-treasure-cast` | 海上拋繩淘寶 | 移動 | 搖桿 | 60 | 選擇三列、拋繩捕捉漂浮寶物，連打收回才得分 | 2～8人共用漂浮寶物與獨立拋繩位置 | 🚧 開發中 |
| 158 | `158-canyon-paths` | 峽谷窄橋競走 | 移動 | 搖桿 | 60 | 實時走過兩處岔路窄橋，跌落回檢查點，先到終點勝 | 2～8人獨立同題峽谷橋 | 🚧 開發中 |
| 159 | `159-night-dragon` | 暗夜火龍求生 | 移動 | 搖桿 | 30 | 暗場躲避不可見火龍、直線衝撞、扇形噴火及平台落坑 | 2～8人共用圓形暗場，依人數調整半徑 | 🚧 開發中 |
| 161 | `161-rotating-bridges` | 旋轉橋迷陣 | 移動 | 搖桿 | 45 | 在兩列八關橋網中等待旋轉台方向對齊，藍全轉紅往返，先完成勝 | 2～8人相同旋轉橋網與時鐘 | 🚧 開發中 |
| 162 | `162-ice-laps` | 冰上五圈競速 | 移動 | 搖桿 | 60 | 搖桿上推加速、左右轉向調整冰環半徑、冰面慣性及撞壁減速，五圈完賽 | 2～8人相同冰環與獨立進度 | 🚧 開發中 |
| 163 | `163-asteroid-float` | 太空隕石漂流 | 移動 | 搖桿 | 45 | 二維慣性漂浮閃躲小行星，撞擊暈眩並推開隕石，抵達終點環勝 | 2～8人同初始障礙與獨立碰撞狀態 | 🚧 開發中 |
| 166 | `166-mushroom-mayhem` | 巨化方塊追逐戰 | 生存 | 搖桿 | 60 | 敲開方塊找到強化道具，拾取後巨大化，四方向直線衝撞淘汰對手 | 2～8人同場；巨人撞牆暈眩，60秒存活者並列 | 🚧 開發中 |
| 168 | `168-tunnel-racers` | 電光管道競速 | 競速 | 搖桿 | 60 | 沿圓形管壁旋轉，對準加速區、躲過八區中的電擊區，先抵達終點 | 2～8人各自管道同一關卡序列，先完賽勝 | 🚧 開發中 |
| 173 | `173-belt-bounty` | 雙層輸送帶淘金 | 收集 | 搖桿 | 30 | 上下層輸送帶走位撿金幣與錢袋，障礙會推落，等待重新進場 | 2～8人，上層一人、下層多人，依人數增加下層長度及產幣量 | 🚧 開發中 |
| 176 | `176-barrel-rally` | 滾桶草地競速 | 競速 | 搖桿 | 40 | 向上推搖桿滾動木桶；左右移動避開泥地及草叢；踩過綠藍箭頭加速帶可加速，最先到終點獲勝 | 保留原版路面減速與加速帶，2～8人共用寬道 | 🚧 開發中 |
| 177 | `177-magnet-haul` | 磁力飛船搬運賽 | 收集 | 搖桿 | 30 | 移動到金屬球附近按吸取，空中靠近磁鐵的球自動吸附；銀球1分、金球3分；搬回玩家顏色基地才能計分，負重會減速 | 共用礦場及個人基地，球數依玩家數增加 | 🚧 開發中 |
| 178 | `178-pancake-pile` | 鬆餅疊疊搶食 | 收集 | 搖桿 | 35 | 靠近鬆餅按搶取，只有沒有被上層鬆餅遮住的才能拿；星形糖霜3分、普通1分；桌面清空或時間到，最多分者勝 | 共用餐桌，每疊三層；疊盤隨人數增加 | 🚧 開發中 |
| 180 | `180-grid-charge` | 球場衝鋒閃避 | 生存 | 搖桿 | 30 | 看球場黃色預警帶，移動避開即將衝過整列的機器人；每人3命，衝鋒命中扣1命；三次出局，存活者並列勝 | 2～8人共用球場；後半段橫縱多列預警 | 🚧 開發中 |
| 181 | `181-fountain-duel` | 噴泉水槍擂台 | 生存 | 搖桿 | 30 | 移動時決定朝向，按動作鍵朝前噴水，將對手推下圓形平台；水槍五發，耗盡按動作鍵補滿；30秒存活者並列勝 | 2～8人共享擂台；有方向、射程、彈藥及水柱推力 | 🚧 開發中 |
| 182 | `182-heart-compass` | 愛心方向反應賽 | 反應 | 搖桿 | 35 | 十輪找出四方向的愛心；推搖桿選方向，再按確認；依正確答題速度得5、3、2、1分；答錯或逾時零分 | 2～8人獨立作答；主畫面和手機同時顯示圖案 | 🚧 開發中 |
| 183 | `183-fish-feeder` | 機械魚投球秀 | 反應 | 搖桿 | 30 | 搖桿向下選低魚嘴、向上選高魚嘴；按投球，球有飛行時間；魚嘴開啟命中1分、金色發光開口3分、關閉0分，30秒最多分獲勝 | 各自雙魚嘴場地，共用開口節奏與投球飛行時間 | 🚧 開發中 |
| 185 | `185-metal-scout` | 沙灘探金冒險 | 收集 | 搖桿 | 30 | 移動找金屬探測訊號，訊號越強越靠近埋藏物；接近後按挖掘；金幣依價值加分、陷阱扣3分（最低0）；挖過位置不能重挖 | 2～8人共享沙灘，依人數增加埋藏點；手機顯示訊號 | 🚧 開發中 |

## P3：團隊、非對稱對戰、魔王及複合類（30/41）

| # | gameId | 名稱 | 分類 | 控制器 | 秒數 | 玩法 | 人數擴充方式 | 狀態 |
|---|---|---|---|---|---|---|---|---|
| 083 | `083-team-paddle` | 團隊划槳 | 團隊 | 揮動 | 50 | 同隊一起揮動划槳，動作越同步船越快 | 自動分 2～4 隊 | ✅ 完成 |
| 084 | `084-team-tug` | 團隊拔河 | 團隊 | 搖晃 | 40 | 同隊一起搖晃手機拔河 | 自動分 2 隊 | ✅ 完成 |
| 085 | `085-two-axis-taxi` | 雙軸計程車 | 團隊 | 搖桿 | 60 | 一人控制左右、一人控制上下，合作載客 | 兩人一組 | ✅ 完成 |
| 086 | `086-defuse-team` | 拆彈小組 | 團隊 | 多鍵 | 90 | 每人手機只看到部分線索，溝通後剪對線 | 兩人以上一組 | ✅ 完成 |
| 087 | `087-shadow-sync` | 默契影子 | 團隊 | 多鍵 | 60 | 同隊做出相同動作才得分 | 自動分隊 | ✅ 完成 |
| 088 | `088-match-makers` | 配對高手 | 團隊 | 觸控板 | 60 | 隊友分工找出成對的圖案 | 自動分隊 | ✅ 完成 |
| 089 | `089-jump-the-gun` | 搶先起跑 | 團隊 | 單鍵 | 50 | 全隊同時按下才會起跑，偷跑重來 | 自動分隊 | ✅ 完成 |
| 090 | `090-turntable` | 旋轉盤收集 | 團隊 | 搖桿 | 60 | 在旋轉圓盤上合作收集物品 | 自動分隊 | ✅ 完成 |
| 091 | `091-coin-corral` | 牧場圍幣 | 團隊 | 傾斜 | 60 | 傾斜手機合作把金幣趕進圍欄 | 自動分隊 | ✅ 完成 |
| 092 | `092-produce-pick` | 果菜採收 | 團隊 | 多鍵 | 60 | 分工採收指定蔬果，交件越多越好 | 自動分隊 | ✅ 完成 |
| 093 | `093-sunset-standoff` | 夕陽對決 | 非對稱 | 單鍵 | 60 | 一人當守門員猜方向，其他人選擇躲藏位置 | 一對多輪替 | ✅ 完成 |
| 094 | `094-cookie-cutter` | 餅乾切割 | 非對稱 | 觸控板 | 60 | 一人切餅乾，其他人躲在不會被切到的位置 | 一對多輪替 | ✅ 完成 |
| 095 | `095-ufo-catch` | 飛碟抓人 | 非對稱 | 搖桿 | 60 | 一人駕駛飛碟抓人，其他人四處逃 | 一對多輪替 | ✅ 完成 |
| 096 | `096-arch-rival` | 拱門平衡 | 非對稱 | 傾斜 | 60 | 一人傾斜拱門想讓其他人掉落 | 一對多輪替 | ✅ 完成 |
| 097 | `097-on-off` | 開關陷阱 | 非對稱 | 多鍵 | 60 | 一人切換開關讓地板消失，其他人猜安全區 | 一對多輪替 | ✅ 完成 |
| 098 | `098-crane-blame` | 起重機危機 | 非對稱 | 搖桿 | 60 | 一人操作起重機丟障礙，其他人閃避 | 一對多輪替 | ✅ 完成 |
| 099 | `099-snow-brawl` | 雪球大亂鬥 | 非對稱 | 搖桿 | 60 | 一人對全隊互丟雪球 | 一對多輪替 | ✅ 完成 |
| 100 | `100-cage-catch` | 吊籠捕手 | 非對稱 | 搖桿 | 60 | 一人放下吊籠抓人，其他人躲避 | 一對多輪替 | ✅ 完成 |
| 101 | `101-dragon-raid` | 巨龍討伐 | 魔王 | 多鍵 | 90 | 全員合作攻擊巨龍弱點，比傷害貢獻 | 全員合作 | ✅ 完成 |
| 102 | `102-stinger-stomp` | 巨蜂踩踏 | 魔王 | 搖桿 | 90 | 閃避攻擊並踩踏魔王 | 全員合作 | ✅ 完成 |
| 103 | `103-wrench-wreck` | 扳手機器人 | 魔王 | 揮動 | 90 | 揮動手機敲壞機器人零件 | 全員合作 | ✅ 完成 |
| 104 | `104-sumo-boss` | 相撲魔王 | 魔王 | 搖桿 | 90 | 合力把巨大相撲手推出場外 | 全員合作 | ✅ 完成 |
| 105 | `105-castle-crash` | 魔王城突擊 | 魔王 | 搖桿 | 120 | 多階段攻城，每階段換玩法 | 全員合作 | ✅ 完成 |
| 106 | `106-juice-works` | 果汁工廠 | 團隊 | 多鍵 | 90 | 分工榨汁、裝瓶、出貨達成訂單 | 全員合作 | ✅ 完成 |
| 107 | `107-ball-volley` | 排球對打 | 團隊 | 揮動 | 60 | 揮動手機擊球過網 | 自動分 2 隊 | ✅ 完成 |
| 108 | `108-bingo-cannon` | 賓果砲台 | 團隊 | 觸控板 | 60 | 發射砲彈連成賓果線 | 自動分隊 | ✅ 完成 |
| 109 | `109-triple-challenge` | 三連冠挑戰 | 複合 | 多鍵 | 120 | 連續三個小關卡累積分數 | 平行進行 | ✅ 完成 |
| 110 | `110-rescue-op` | 救援大作戰 | 複合 | 搖桿 | 120 | 分頭救援、搬運、撤離 | 全員合作 | ✅ 完成 |
| 111 | `111-pinball-arcade` | 彈珠台 | 複合 | 多鍵 | 90 | 控制左右擋板把彈珠打高分 | 每人一台 | ✅ 完成 |
| 112 | `112-mountain-relay` | 山道接力賽 | 複合 | 搖桿 | 120 | 分段接力爬山，每段不同操作 | 自動分隊 | ✅ 完成 |
| 153 | `153-pizza-feast` | 巨型披薩吃吃樂 | 團隊 | 搖桿 | 30 | 兩隊分工移動連打吃披薩，配料及餅皮較耐咬，共用咬食冷卻 | 2～8人均衡分隊，每隊同樣25格披薩 | 🚧 開發中 |
| 155 | `155-bomb-conveyor` | 炸彈輸送帶攻防 | 團隊 | 搖桿 | 30 | 兩隊移動至六條輸送帶亮燈位置按鍵反轉炸彈，受10次爆炸淘汰 | 2～8人均衡分組、隊伍共用反轉間隔，六條軌道 | 🚧 開發中 |
| 164 | `164-cherry-relay` | 盪繩櫻桃接力 | 團隊 | 單鍵 | 30 | 抓取、拋傳、接住、放籃四階段，櫻桃大小改變接力時機，共用角色輪替 | 2～8人紅藍隊，輪換接力角色，單人隊自行接力 | 🚧 開發中 |
| 165 | `165-raft-treasure` | 雙槳木筏淘金 | 團隊 | 搖桿 | 30 | 兩隊共同操縱木筏，搖桿合力、連打划槳，追逐落水金幣袋並躲槌子 | 2～8人共用水域，兩隊平均輸入及每人動力依隊員數補正 | 🚧 開發中 |
| 167 | `167-speed-hockey` | 極速氣墊球團戰 | 團隊 | 搖桿 | 60 | 兩隊固定防線上下移動擋球，每次反彈加速，率先進三球勝 | 2～8人兩隊；每隊依人數配置擋板及獨立防線 | 🚧 開發中 |
| 169 | `169-cube-chase` | 巨方塊圍捕戰 | 非對稱 | 搖桿 | 30 | 單人小方塊快速移動一格，多人大方塊覆蓋2×2並翻兩格，合作壓住單人 | 2～8人一對多，隨機單人；大型方塊不得重疊 | 🚧 開發中 |
| 170 | `170-wave-boat` | 浪潮跳躍攻防 | 非對稱 | 搖桿 | 30 | 單人跳船或空中重踏製造環形波浪，其他人跳過波浪及避免被推落 | 2～8人一對多，共用圓環；每道波只命中一次 | 🚧 開發中 |
| 171 | `171-hill-boulders` | 山坡滾石攻防 | 非對稱 | 搖桿 | 30 | 單人山頂左右瞄準放滾石，多人向上攀登，被砸中滑退暈眩，任一人到頂隊伍勝 | 2～8人一對多共用坡面；滾石碰壁反彈 | 🚧 開發中 |
| 172 | `172-wing-pilots` | 雙翼飛行接力賽 | 團隊 | 搖桿 | 60 | 操舵與上下交替揮翼分工，穿越彩圈加速，撞障礙後退，先到終點 | 2～8人分兩隊；單人隊搖桿與動作鍵同時操控 | 🚧 開發中 |
| 174 | `174-paint-robots` | 彩彈機器人爭奪戰 | 團隊 | 搖桿 | 30 | 兩隊固定舞台兩側，移動發射彩彈染色十一個目標，可重新染色，打中對手暈眩 | 2～8人兩隊，同側分配移動區，射速依隊員數補正 | 🚧 開發中 |
| 175 | `175-sky-catapult` | 雲端蹺蹺板淘金 | 團隊 | 搖桿 | 60 | 兩隊各四次蹺蹺板彈射，輪流操縱空中飛行者收集20枚金幣，落地換人 | 2～8人分兩隊；固定四次團隊彈射，按隊伍順序輪流，單人隊自行飛行 | 🚧 開發中 |

## 擴充計畫：三版 292 個主要候選項目

> 既有 001–112 為已實作的原創遊戲，不等於已完成原版逐項對照或實機驗收。以下來源名稱僅供內部研發識別；候選數不是承諾新增 180 個模組，更不是 292 款已完成。保留既有 ID、玩法、計分及完成狀態。

| 版本 | 候選數 | 來源與範圍 |
|---|---:|---|
| 2018 Super Mario Party | 80 | [圖鑑](https://www.mariowiki.com/List_of_Super_Mario_Party_minigames)；另有 Toad's Rec Room 4 款（Mini League Baseball、Puzzle Hustle、Shell Shocked Deluxe、Banana, Split），不納入本期。 |
| 2021 Mario Party Superstars | 100 | [圖鑑](https://www.mariowiki.com/List_of_Mario_Party_Superstars_minigames)；另有 5 款道具遊戲（Roll Out the Barrels、Hammer Slammer、Bobbing Bow-loons、Swinging with Sharks、Winner's Wheel），不納入本期。 |
| 2024 Super Mario Party Jamboree | 112 | [圖鑑](https://www.mariowiki.com/List_of_Super_Mario_Party_Jamboree_minigames)；包含原版 5 款道具遊戲；排除 Switch 2 Edition + Jamboree TV 新增 20 款。Mario's Three-peat 為一個組合選單項目，子遊戲不另外計入 2024 數量。 |
| 合計 | **292** | 主要選單候選，包含組合挑戰 |

### 去重、模組共用與計數

1. 以來源版本＋原版英文名稱及來源 ID 追蹤。先核對實際規則、勝負、控制及關卡，再決定沿用、共用引擎或新增。完全相同的遊戲只保留一個 canonical gameId；不同來源可以映射同一模組，不另外開發或計數。
2. 2024 Mario's Three-peat：共用 2021 Leaf Leap、2021 Bumper Balls、2021 Shy Guy Says。共用三個可獨立遊玩的模組，另做流程與總分編排；既有 109-triple-challenge 是不同規則，不視為原版已完成。
3. 2024 Arch Rivals 與 2021 Archer-ival：共用瞄準、彈道、命中及一對多角色輪替。2024 版：射手搭乘自動移動平台，對手傾斜靶面，30 秒內累積 100 分勝利；2021 版：射手及對手可左右移動，30 秒內清除所有對手靶面勝利。規則不同，分別保留。既有 096-arch-rival 是傾斜拱門，不能當成弓箭原版。
4. 相似玩法共用 Game Engine、Controller、Physics、Assets，但保留獨立規則；操作相同不構成刪除理由。既有 026、032、059、084 等只作待比較候選，未核對不得強制映射。
5. 每個來源維護映射狀態（未研究／研究完成／沿用既有／共用引擎另立規則／新增／組合），只有研究完成後才配置 113 起的正式 gameId；候選 ID 永不當作 runtime gameId。

### 優先新開發 18 款（已去重，保留原指定順序）

下列控制及時間是網頁改編初案，非原版規則或已實作承諾；原版核心規則須逐款查證；先寫測試再實作；影片與截圖分析可延後，記錄缺口，不得標 done。若核對後已有等價模組，改為沿用及驗收，不另建重複遊戲。

| 新順序 | 原指定順序 | 來源 ID | 原版英文名稱 | 來源 | 手機控制初案 | 目標秒數 | 網頁改編／共用方向 | 狀態 |
|---:|---:|---|---|---:|---|---|---|---|
| 1 | 1 | 2021-049 | [Pokey Pummel](https://www.mariowiki.com/Pokey_Pummel) | 2021 | 單鍵／揮動 | 20–30 | 每人一座可破壞的分節目標，比擊破速度；可共用 005 的揮動及打擊特效，不共用其精準敲釘規則。 | `113-tower-smash` 開發中，待實機驗收 |
| 2 | 2 | 2018-063 | [Home on the 'Rang](https://www.mariowiki.com/Home_on_the_'Rang) | 2018 | 揮動 | 30 | 共用移動目標及迴旋投射物；2–8 人合作，保留不同部位的得分差異。 | `114-returning-disc` 開發中，待實機驗收 |
| 3 | 3 | 2018-003 | [Sizzling Stakes](https://www.mariowiki.com/Sizzling_Stakes) | 2018 | 揮動 | 30–45 | 每人一鍋六面食材，翻面、熟度提示及落鍋失敗；共用 014 物理及翻鍋動畫。 | `115-six-face-grill` 開發中，待實機驗收 |
| 4 | 4 | 2018-013 | [Candy Shakedown](https://www.mariowiki.com/Candy_Shakedown) | 2018 | 搖晃 | 20–30 | 先開蓋，再搖出容器內的糖果；可共用 021/022 感測器，另做容器及糖果碰撞。 | `116-candy-jar` 開發中，待實機驗收 |
| 5 | 5 | 2018-021 | [Don't Wake Wiggler!](https://www.mariowiki.com/Don't_Wake_Wiggler!) | 2018 | 單鍵／觸控 | 30–60 | 輪流操作與驚醒淘汰；詳細觸碰動作、隨機機制及輪次須查原版。 | `117-sleepy-bear` 開發中，待實機驗收 |
| 6 | 6 | 2021-017 | [Bowser's Big Blast](https://www.mariowiki.com/Bowser's_Big_Blast) | 2021 | 多鍵 | 30–60 | 輪流選擇開關、未知爆炸結果與淘汰；與 032 共用輪替框架但不共用傳遞規則。 | `118-switch-survivor` 開發中，待實機驗收 |
| 7 | 7 | 2018-001 | [Trike Harder](https://www.mariowiki.com/Trike_Harder) | 2018 | 搖晃／旋轉手勢 | 20–30 | 平行三輪車競速；原版手勢及計速規則待完整圖鑑與影片確認。 | `119-trike-dash` 開發中，待實機驗收 |
| 8 | 8 | 2021-003 | [Shy Guy Says](https://www.mariowiki.com/Shy_Guy_Says) | 2021 | 雙鍵 | 30–60 | 依主持角色旗號反應，錯誤及超時淘汰；同時 2–8 人，供組合挑戰共用。 | `120-flag-signal` 開發中，待實機驗收 |
| 9 | 9 | 2018-058 | [Lit Potato](https://www.mariowiki.com/Lit_Potato) | 2018 | 搖桿／單鍵 | 30–60 | 團隊傳遞危險物件；先與 032 比較原版傳遞、場地及勝負規則，不直接視為重複。 | `121-bomb-ring` 開發中，待實機驗收 |
| 10 | 10 | 2021-038 | [Night-Light Fright](https://www.mariowiki.com/Night-Light_Fright) | 2021 | 單鍵 | 20–40 | 接近中的危險物，玩家決定停止距離；共用 007 的距離判定概念，保留獨立規則。 | `122-flashlight-stop` 開發中，待實機驗收 |
| 11 | 12 | 2021-033 | [Dinger Derby](https://www.mariowiki.com/Dinger_Derby) | 2021 | 揮動／單鍵 | 30–45 | 投球機與擊球時機判定；每人一區，展示擊中、揮空與飛球。 | `123-baseball-derby` 開發中，待實機驗收 |
| 12 | 13 | 2018-004 | [Snack Attack](https://www.mariowiki.com/Snack_Attack) | 2018 | 搖桿 | 30–45 | 共用場地爭取掉落食物，障礙與勝負規則待查證；保留玩家互動。 | `124-popcorn-catch` 開發中，待實機驗收 |
| 13 | 14 | 2021-010 | [Bumper Balls](https://www.mariowiki.com/Bumper_Balls) | 2021 | 搖桿 | 30–60 | 共用 059/071 碰撞底層；滾球推落對手，保留獨立淘汰規則與球體慣性，供組合挑戰共用。 | `125-bumper-balls` 開發中，待實機驗收 |
| 14 | 15 | 2021-035 | [Pushy Penguins](https://www.mariowiki.com/Pushy_Penguins) | 2021 | 搖桿 | 30–60 | 共用場地躲避成群移動障礙，不被擠下邊界；共用生存／碰撞引擎。 | `126-penguin-parade` 開發中，待實機驗收 |
| 15 | 16 | 2021-031 | [Booksquirm](https://www.mariowiki.com/Booksquirm) | 2021 | 搖桿 | 30–60 | 辨認落下板面的洞口並移動到安全區，逐輪淘汰；共用 065 避障底層。 | `127-book-escape` 開發中，待實機驗收 |
| 16 | 17 | 2018-002 | [Slaparazzi](https://www.mariowiki.com/Slaparazzi) | 2018 | 搖桿＋單鍵 | 30–60 | 爭取拍照位置與推擠；拍攝次數、攝影機和得分規則須查證。 | `128-photo-scramble` 開發中，待實機驗收 |
| 17 | 18 | 2021-020 | [Snowball Summit](https://www.mariowiki.com/Snowball_Summit) | 2021 | 搖桿＋動作鍵 | 30–60 | 雪球養成後推擊對手，保留競爭淘汰；共用 022 雪球外觀及 059 碰撞，不等同 022/099。 | `129-snowball-arena` 開發中，待實機驗收 |
| 18 | 20 | 2021-076 | [Balloon Burst](https://www.mariowiki.com/Balloon_Burst) | 2021 | 按住放開／雙鍵 | 20–40 | 分隊依壓力表節奏充氣，先爆破得勝；與 011 爆破歸零規則不同。 | `130-balloon-team-burst` 開發中，待實機驗收 |

### 開發里程碑與派對優先級

| 里程碑 | 工作 | 驗收條件 |
|---|---|---|
| M6 | 來源盤點、去重、前 20 款 | 292 筆來源核對、前 20 依指定次序逐款研究與交付 |
| M7 | 組合挑戰與共用引擎 | Leaf Leap、Bumper Balls、Shy Guy Says 共用編排；弓箭攻防共用底層 |
| M8 | 其餘候選逐批交付 | 按派對價值排序，逐款驗收；依去重結果確定最終模組數 |

前 20 以外的候選，研究完成後依 100 分排序：2–8 人同時參與 25、玩家互動 20、易理解 15、單鍵／揮動／搖晃適配 15、刺激及不確定性 10、趣味失敗／勝利動畫 10、15–60 秒適配 5。分數須有原版研究依據；同分先做能支援共用引擎或組合依賴者，不因容易開發而提高優先級。特殊原版模式可分隊、輪替、平行賽道或多人擴充，不能讓玩家長時間閒置。

### 每款研究、實作與驗收關卡（強制）

1. 每批十款，先查證原版核心規則、去重、確認改編設計並先寫邏輯測試及 E2E 驗收規格，再實作。原版影片與截圖分析可延後，必須記錄 videoVerification/screenshotVerification: pending；核心規則不明不得開工，完整驗收前不得標 done。
2. 在 docs/game-research/<sourceId>.md 分別記錄「原版玩法」與「網頁改編玩法」：來源、原版輸入、目標、計分、時間、淘汰、特殊階段、多人配置；網頁控制、2–8 人擴充、差異理由、共用引擎、候選 gameId 與去重結論。保留資料來源，不複製未授權素材。
3. 重用目前 Go 房間／WebSocket、Vue 3 手機控制器、Three.js 原創角色、物理、音效、動畫及 SDK。體感在玩法說明階段完成授權與校正；倒數不送輸入。完整 3D 場景、實體模型、道具、互動、失敗／淘汰／勝利動畫，拒絕只有進度條或圖示移動的展示。
4. 每款必須有邏輯測試、Bot、2–8 人測試、完整正式結算及視覺驗收。至少實測 2 與 8 人，涵蓋奇數人、分隊及輪替；檢查斷線、重連、暫停、重新開始及資源釋放。Mac 硬體 GPU 驗收 8 人目標 60 FPS，保留倒數、遊玩、結算截圖；有效 FPS 驗證的實拍封面與玩法影片。SwiftShader 不作 Metal FPS 證據。
5. 開發中模組可加入 backend/internal/catalog/games.json 並標 in-progress（僅供編譯及隔離測試，不開放正式選單）；實機與視覺驗收完成後才標 done（原創中文名稱、原創素材；不得使用任天堂原始角色、模型、商標、音效、關卡或其他未授權素材），更新 roadmap 及 media manifest。執行 Vitest、vue-tsc、build、Go race；提交一款一個 commit。只有實際遊玩及人工視覺驗收皆完成才標 done。
6. 擴充前移除或參數化測試、錄製及工具中硬編碼的 112 款數量或編號範圍，保留 001–112 的既有相容性；候選清單不可直接當作已實作 registry。

### 去重後的新開發隊列

原版來源 **292** 筆；本輪排除 **8** 筆已由既有遊戲覆蓋核心玩法的候選，以及 **1** 筆只需組合編排的挑戰；已建立 **73** 筆新增模組映射；剩餘 **210** 筆尚未映射的新開發候選（上限，非最終新增數）。原始 20 個優先項目剩 **18** 個新開發候選，維持相對順序。

已排除項目不得配置新 gameId、不得新增重複選單；需要保留的原版差異應先評估既有模組內的規則配置。以下是核心玩法覆蓋判斷，非宣稱原版細節完全一致或已完成影片驗收。

| 來源 | 沿用 gameId | 不重複開發理由 |
|---|---|---|
| [Hot Rope Jump](https://www.mariowiki.com/Hot_Rope_Jump)（2021） | `026-jump-rope` | 共同旋轉繩、單鍵跳躍、失誤淘汰、加速生存；原版長按跳躍高度及 99 次上限可作規則配置，不能另立同玩法選單。 |
| [Pull It Together](https://www.mariowiki.com/Pull_It_Together)（2018） | `084-team-tug` | 兩方拔河、快速輸入累積力量、拉過界線或時間到較近方勝；原版按鍵及短輪次可由既有拔河配置支援，不另做一款。 |
| [Fast Fishing](https://www.mariowiki.com/Fast_Fishing)（2024） | `002-quick-fishing` | 等待浮標訊號、太早失敗、反應較快者勝；網頁已有多人多輪改編，原版單輪體感屬操作／輪次差異。 |
| [Sled to the Edge](https://www.mariowiki.com/Sled_to_the_Edge)（2024） | `066-sled-edge` | 雪橇慣性滑行、放開後減速、停在崖邊且不得墜落；既有三輪計分與搖桿是網頁改編。 |
| [Granite Getaway](https://www.mariowiki.com/Granite_Getaway)（2024） | `075-boulder-escape` | 巨石從背後追趕、避開障礙並存活；網頁採捲動賽道與橫移躲避，原版跳躍可列既有模組改編差異，禁止再做同核心的逃亡遊戲。 |
| [Snag the Flags](https://www.mariowiki.com/Snag_the_Flags)（2024） | `060-flag-grab` | 共享場地競速搶旗、以旗數／分數比較；球面、固定旗及網頁補生金旗屬差異，列為既有模組的配置或改良，不另建搶旗項目。 |
| [Rinks to Riches](https://www.mariowiki.com/Rinks_to_Riches)（2024） | `076-ice-skate-coins` | 共享冰場、滑行慣性、撿幣及雪球障礙；原版大雪球破壞掉紅幣與網頁冰鑽差異另列改良，不另建溜冰撿幣項目。 |
| [Which Door Has More?](https://www.mariowiki.com/Which_Door_Has_More%3F)（2024） | `051-which-more` | 比較場上兩群物件數量，選出較多的一方；原版門後收幣及三選項是流程／題型差異，沿用既有比較數量模組。 |

#### 相似但不可直接刪除的項目

- Bumper Balls、Bumper Brawl、Ice-Rink Risk ↔ `059-ice-push`、`071-bumper-cars`：碰撞淘汰、團隊碰撞、閃避危險物並非同規則；Bumper Balls 必須有可被組合挑戰呼叫的獨立規則，不因球體外觀就與現有碰撞遊戲等同。
- Lit Potato、Bowser's Big Blast ↔ `032-hot-potato`：傳遞與選擇爆炸開關的決策、團隊及場地規則不同；保留，不能單憑炸彈外觀合併。
- Tug o' War ↔ `084-team-tug`：原版一對三非對稱，與 Pull It Together 對稱拔河不同；共用拔河引擎，保留不對稱規則。
- Treasure Divers ↔ `077-treasure-dive`：原版需搬回水面交付，現有碰觸立即得分；保留待研究，不能以潛水題材合併。
- Arch Rivals、Archer-ival ↔ `096-arch-rival`：原版弓箭攻防與現有傾斜拱門不同；兩原版共享底層但各自保留勝負規則。
- Two-Axis Taxi、Shadow Play、Cage Catch、Unfriendly Flying Object、Blame It on the Crane、Burning Bridges、Thwomp the Difference、Light-Wave Battle ↔ `085-two-axis-taxi`、`087-shadow-sync`、`100-cage-catch`、`095-ufo-catch`、`098-crane-blame`、`070-burning-bridge`、`009-spot-difference`、`081-light-wave`：已查原版有賽道／合成輪廓／多人分工／掉落尖刺／旋轉盤抓取／跳火球／找異類／三次受擊等差異；先完成逐款差異研究，再決定規則變體或新模組，不以近似名稱直接刪除。

#### 第二階段已建立實作的候選

| 來源 ID | 原版名稱 | 狀態 |
|---|---|---|
| 2018-005 | [Barreling Along](https://www.mariowiki.com/Barreling_Along) | `176-barrel-rally` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2018-006 | [Sphere Mongers](https://www.mariowiki.com/Sphere_Mongers) | `177-magnet-haul` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2018-009 | [Can Take Pancake](https://www.mariowiki.com/Can_Take_Pancake) | `178-pancake-pile` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2018-010 | [Lost in the Shuffle](https://www.mariowiki.com/Lost_in_the_Shuffle) | `179-nesting-shuffle` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2018-012 | [Gridiron Gauntlet](https://www.mariowiki.com/Gridiron_Gauntlet) | `180-grid-charge` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2018-015 | [Soak or Croak](https://www.mariowiki.com/Soak_or_Croak) | `181-fountain-duel` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2018-016 | [Looking for Love](https://www.mariowiki.com/Looking_for_Love) | `182-heart-compass` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2018-022 | [Feeding Friendsy](https://www.mariowiki.com/Feeding_Friendsy) | `183-fish-feeder` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2018-023 | [Stake Your Claim](https://www.mariowiki.com/Stake_Your_Claim) | `184-land-grab` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2018-026 | [Metal Detectors](https://www.mariowiki.com/Metal_Detectors) | `185-metal-scout` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-001 | [Mushroom Mix-Up](https://www.mariowiki.com/Mushroom_Mix-Up) | `132-pattern-islands` 開發中，待實機驗收 |
| 2021-002 | [Bombs Away](https://www.mariowiki.com/Bombs_Away) | `140-tilting-island` 開發中，待實機驗收、原版影片待查證 |
| 2021-006 | [Face-Lift](https://www.mariowiki.com/Face-Lift) | `157-face-match` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-008 | [Cast Aways](https://www.mariowiki.com/Cast_Aways) | `156-treasure-cast` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-009 | [Dizzy Dancing](https://www.mariowiki.com/Dizzy_Dancing) | `135-dizzy-notes` 開發中，待實機驗收 |
| 2021-013 | [Bumper Balloon Cars](https://www.mariowiki.com/Bumper_Balloon_Cars) | `134-balloon-buggies` 開發中，待實機驗收 |
| 2021-014 | [Sneak 'n' Snore](https://www.mariowiki.com/Sneak_'n'_Snore) | `136-sleepy-guard` 開發中，待實機驗收 |
| 2021-015 | [Mecha Marathon](https://www.mariowiki.com/Mecha_Marathon) | `146-windup-flight` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-016 | [Slot-Car Derby](https://www.mariowiki.com/Slot-Car_Derby) | `144-slot-speedway` 開發中，待實機驗收、原版影片待查證 |
| 2021-019 | [Honeycomb Havoc](https://www.mariowiki.com/Honeycomb_Havoc) | `133-orchard-hive` 開發中，待實機驗收 |
| 2021-023 | [Storm Chasers](https://www.mariowiki.com/Storm_Chasers) | `142-rain-garden` 開發中，待實機驗收、原版影片待查證 |
| 2021-024 | [Mush Pit](https://www.mariowiki.com/Mush_Pit) | `166-mushroom-mayhem` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-025 | [Cheep Cheep Chase](https://www.mariowiki.com/Cheep_Cheep_Chase) | `139-fish-escape` 開發中，待實機驗收 |
| 2021-026 | [Chip-Shot Challenge](https://www.mariowiki.com/Chip-Shot_Challenge) | `154-island-chip` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-027 | [Rockin' Raceway](https://www.mariowiki.com/Rockin'_Raceway) | `150-rocking-race` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-028 | [Messy Memory](https://www.mariowiki.com/Messy_Memory) | `147-shelf-memory` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-032 | [Paths of Peril](https://www.mariowiki.com/Paths_of_Peril) | `158-canyon-paths` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-034 | [Leaf Leap](https://www.mariowiki.com/Leaf_Leap) | `131-leaf-climb` 開發中，待實機驗收 |
| 2021-037 | [Bill Blasters](https://www.mariowiki.com/Bill_Blasters) | `137-spinner-blasters` 開發中，待實機驗收 |
| 2021-039 | [Later Skater](https://www.mariowiki.com/Later_Skater) | `162-ice-laps` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-040 | [Catch You Letter](https://www.mariowiki.com/Catch_You_Letter) | `138-mail-mayhem` 開發中，待實機驗收 |
| 2021-041 | [Trap Ease Artist](https://www.mariowiki.com/Trap_Ease_Artist) | `143-critter-traps` 開發中，待實機驗收、原版影片待查證 |
| 2021-043 | [Snow Whirled](https://www.mariowiki.com/Snow_Whirled) | `151-snow-spin` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-044 | [Dark 'n' Crispy](https://www.mariowiki.com/Dark_'n'_Crispy) | `159-night-dragon` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-046 | [X-Ray Payday](https://www.mariowiki.com/X-Ray_Payday) | `152-xray-boxes` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-047 | [Monty's Revenge](https://www.mariowiki.com/Monty's_Revenge) | `141-burrow-revenge` 開發中，待實機驗收、原版影片待查證 |
| 2021-050 | [Manor of Escape](https://www.mariowiki.com/Manor_of_Escape) | `148-door-manor` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-053 | [Rapid River Race](https://www.mariowiki.com/Rapid_River_Race) | `149-rapid-hovercraft` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-059 | [Tidal Toss](https://www.mariowiki.com/Tidal_Toss) | `170-wave-boat` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-060 | [Boulder Ball](https://www.mariowiki.com/Boulder_Ball) | `171-hill-boulders` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-066 | [Money Belts](https://www.mariowiki.com/Money_Belts) | `173-belt-bounty` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-067 | [Squared Away](https://www.mariowiki.com/Squared_Away) | `169-cube-chase` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-075 | [Speed Hockey](https://www.mariowiki.com/Speed_Hockey) | `167-speed-hockey` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-077 | [Cake Factory](https://www.mariowiki.com/Cake_Factory) | `145-berry-bakery` 開發中，待實機驗收、原版影片待查證 |
| 2021-078 | [Sky Pilots](https://www.mariowiki.com/Sky_Pilots) | `172-wing-pilots` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-080 | [Picking Panic](https://www.mariowiki.com/Picking_Panic) | `164-cherry-relay` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-081 | [Eatsa Pizza](https://www.mariowiki.com/Eatsa_Pizza) | `153-pizza-feast` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-082 | [Puddle Paddle](https://www.mariowiki.com/Puddle_Paddle) | `165-raft-treasure` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-084 | [Revers-a-Bomb](https://www.mariowiki.com/Revers-a-Bomb) | `155-bomb-conveyor` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-087 | [Cashapult](https://www.mariowiki.com/Cashapult) | `175-sky-catapult` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-088 | [Paint Misbehavin'](https://www.mariowiki.com/Paint_Misbehavin') | `174-paint-robots` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-091 | [Vine with Me](https://www.mariowiki.com/Vine_with_Me) | `160-vine-swing` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-092 | [Motor Rooter](https://www.mariowiki.com/Motor_Rooter) | `168-tunnel-racers` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-093 | [Mass Meteor](https://www.mariowiki.com/Mass_Meteor) | `163-asteroid-float` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |
| 2021-094 | [Spin Doctor](https://www.mariowiki.com/Spin_Doctor) | `161-rotating-bridges` 開發中，待實機驗收、原版影片待查證、原版截圖待查證 |

#### 下一批優先研究（規則已核對，影片未完成）

此處僅記錄研究候選，不分配正式 gameId、不增加執行目錄數量。核心規則明確時可建立 in-progress 實作，影片查證缺口須保留；初評非全候選排名。

| 順序 | 來源 ID | 原版 | 改編暫名 | 控制 | 秒數 | 派對初評 | 研究 |
|---:|---|---|---|---|---:|---:|---|

#### 其他待研究的新開發候選

以下只列未排除來源；已沿用及組合項目不在此表。研究尚未完成，不得直接實作；若有重複，更新映射並從此隊列自動移除。

| 來源 ID | 原版名稱 | 分類 |
|---|---|---|
| 2018-007 | [Senseless Census](https://www.mariowiki.com/Senseless_Census) | 四人對戰 |
| 2018-008 | [Social Climbers](https://www.mariowiki.com/Social_Climbers) | 四人對戰 |
| 2018-011 | [Precision Gardening](https://www.mariowiki.com/Precision_Gardening) | 四人對戰 |
| 2018-014 | [Fuzzy Flight School](https://www.mariowiki.com/Fuzzy_Flight_School) | 四人對戰 |
| 2018-017 | [Croozin' for a Broozin'](https://www.mariowiki.com/Croozin'_for_a_Broozin') | 四人對戰 |
| 2018-018 | [Trip Navigator](https://www.mariowiki.com/Trip_Navigator) | 四人對戰 |
| 2018-019 | [Look Sharp](https://www.mariowiki.com/Look_Sharp) | 四人對戰 |
| 2018-020 | [Absent Minded](https://www.mariowiki.com/Absent_Minded) | 四人對戰 |
| 2018-024 | [Rumble Fishing](https://www.mariowiki.com/Rumble_Fishing) | 四人對戰 |
| 2018-025 | [Rattle and Hmmm](https://www.mariowiki.com/Rattle_and_Hmmm) | 四人對戰 |
| 2018-027 | [Air to a Fortune](https://www.mariowiki.com/Air_to_a_Fortune) | 四人對戰 |
| 2018-028 | [Follow the Money](https://www.mariowiki.com/Follow_the_Money) | 四人對戰 |
| 2018-029 | [Lightning Round](https://www.mariowiki.com/Lightning_Round) | 四人對戰 |
| 2018-030 | [Timing Is Money](https://www.mariowiki.com/Timing_Is_Money) | 四人對戰 |
| 2018-031 | [Smash and Crab](https://www.mariowiki.com/Smash_and_Crab) | 一對三 |
| 2018-032 | [Off the Chain](https://www.mariowiki.com/Off_the_Chain) | 一對三 |
| 2018-033 | [Dust Buddies](https://www.mariowiki.com/Dust_Buddies) | 一對三 |
| 2018-034 | [Sign, Steal, Deliver](https://www.mariowiki.com/Sign%2C_Steal%2C_Deliver) | 一對三 |
| 2018-035 | [Dart Gallery](https://www.mariowiki.com/Dart_Gallery) | 一對三 |
| 2018-036 | [Block and Load](https://www.mariowiki.com/Block_and_Load) | 一對三 |
| 2018-037 | [Drop Shot](https://www.mariowiki.com/Drop_Shot) | 一對三 |
| 2018-038 | [Bopping Spree](https://www.mariowiki.com/Bopping_Spree) | 一對三 |
| 2018-039 | [Drop Quiz](https://www.mariowiki.com/Drop_Quiz) | 一對三 |
| 2018-040 | [What a Racket](https://www.mariowiki.com/What_a_Racket) | 一對三 |
| 2018-041 | [Pie Hard](https://www.mariowiki.com/Pie_Hard) | 二對二 |
| 2018-042 | [Tall Order](https://www.mariowiki.com/Tall_Order) | 二對二 |
| 2018-043 | [Making Faces](https://www.mariowiki.com/Making_Faces) | 二對二 |
| 2018-044 | [Maths of Glory](https://www.mariowiki.com/Maths_of_Glory) | 二對二 |
| 2018-045 | [Dash and Dine](https://www.mariowiki.com/Dash_and_Dine) | 二對二 |
| 2018-046 | [Fruit Forecast](https://www.mariowiki.com/Fruit_Forecast) | 二對二 |
| 2018-047 | [Nut Cases](https://www.mariowiki.com/Nut_Cases) | 二對二 |
| 2018-048 | [Tow the Line](https://www.mariowiki.com/Tow_the_Line) | 二對二 |
| 2018-049 | [Perfect Fit](https://www.mariowiki.com/Perfect_Fit) | 二對二 |
| 2018-050 | [Juice Box](https://www.mariowiki.com/Juice_Box) | 二對二 |
| 2018-051 | [Rowboat Uprising](https://www.mariowiki.com/Rowboat_Uprising) | 團隊 |
| 2018-052 | [Train in Pain](https://www.mariowiki.com/Train_in_Pain) | 團隊 |
| 2018-054 | [Hammer and Sic 'Em](https://www.mariowiki.com/Hammer_and_Sic_'Em) | 團隊 |
| 2018-055 | [It's the Pits](https://www.mariowiki.com/It's_the_Pits) | 團隊 |
| 2018-056 | [Just for Kicks](https://www.mariowiki.com/Just_for_Kicks) | 團隊 |
| 2018-057 | [Bumper Brawl](https://www.mariowiki.com/Bumper_Brawl) | 團隊 |
| 2018-059 | [Get Over It](https://www.mariowiki.com/Get_Over_It) | 團隊 |
| 2018-060 | [Half the Battle](https://www.mariowiki.com/Half_the_Battle) | 團隊 |
| 2018-061 | [Net Worth](https://www.mariowiki.com/Net_Worth) | 合作 |
| 2018-062 | [Sort of Fun](https://www.mariowiki.com/Sort_of_Fun) | 合作 |
| 2018-064 | [Penguin Pushers](https://www.mariowiki.com/Penguin_Pushers) | 合作 |
| 2018-065 | [Isthmus Be the Way](https://www.mariowiki.com/Isthmus_Be_the_Way) | 合作 |
| 2018-066 | [Go with the Flow](https://www.mariowiki.com/Go_with_the_Flow) | 合作 |
| 2018-067 | [Miner Setbacks](https://www.mariowiki.com/Miner_Setbacks) | 合作 |
| 2018-068 | [Fetch Quest](https://www.mariowiki.com/Fetch_Quest) | 合作 |
| 2018-069 | [Suit Yourselves](https://www.mariowiki.com/Suit_Yourselves) | 合作 |
| 2018-070 | [Fireplace Race](https://www.mariowiki.com/Fireplace_Race) | 合作 |
| 2018-071 | [Strike It Rich](https://www.mariowiki.com/Strike_It_Rich) | 節奏 |
| 2018-072 | [Time to Shine](https://www.mariowiki.com/Time_to_Shine) | 節奏 |
| 2018-073 | [Take a Stab](https://www.mariowiki.com/Take_a_Stab) | 節奏 |
| 2018-074 | [All-Star Swingers](https://www.mariowiki.com/All-Star_Swingers) | 節奏 |
| 2018-075 | [Rhythm and Bruise](https://www.mariowiki.com/Rhythm_and_Bruise) | 節奏 |
| 2018-076 | [Pep Rally](https://www.mariowiki.com/Pep_Rally) | 節奏 |
| 2018-077 | [Wiped Out](https://www.mariowiki.com/Wiped_Out) | 節奏 |
| 2018-078 | [Fiddler on the Hoof](https://www.mariowiki.com/Fiddler_on_the_Hoof) | 節奏 |
| 2018-079 | [Clearing the Table](https://www.mariowiki.com/Clearing_the_Table) | 節奏 |
| 2018-080 | [Baton and On](https://www.mariowiki.com/Baton_and_On) | 節奏 |
| 2021-004 | [Crazy Cutters](https://www.mariowiki.com/Crazy_Cutters) | 四人對戰 |
| 2021-005 | [Tipsy Tourney](https://www.mariowiki.com/Tipsy_Tourney) | 四人對戰 |
| 2021-007 | [Hammer Drop](https://www.mariowiki.com/Hammer_Drop) | 四人對戰 |
| 2021-012 | [Tread Carefully](https://www.mariowiki.com/Tread_Carefully) | 四人對戰 |
| 2021-018 | [Roll Call](https://www.mariowiki.com/Roll_Call) | 四人對戰 |
| 2021-021 | [Ice-Rink Risk](https://www.mariowiki.com/Ice-Rink_Risk) | 四人對戰 |
| 2021-022 | [Bounce 'n' Trounce](https://www.mariowiki.com/Bounce_'n'_Trounce) | 四人對戰 |
| 2021-029 | [Parasol Plummet](https://www.mariowiki.com/Parasol_Plummet) | 四人對戰 |
| 2021-030 | [Trace Race](https://www.mariowiki.com/Trace_Race) | 四人對戰 |
| 2021-036 | [Coney Island](https://www.mariowiki.com/Coney_Island) | 四人對戰 |
| 2021-042 | [What Goes Up...](https://www.mariowiki.com/What_Goes_Up...) | 四人對戰 |
| 2021-045 | [Pit Boss](https://www.mariowiki.com/Pit_Boss) | 四人對戰 |
| 2021-048 | [The Final Countdown](https://www.mariowiki.com/The_Final_Countdown) | 四人對戰 |
| 2021-051 | [Goomba Spotting](https://www.mariowiki.com/Goomba_Spotting) | 四人對戰 |
| 2021-052 | [Flash Forward](https://www.mariowiki.com/Flash_Forward) | 四人對戰 |
| 2021-054 | [Piranha's Pursuit](https://www.mariowiki.com/Piranha's_Pursuit) | 一對三 |
| 2021-055 | [Tug o' War](https://www.mariowiki.com/Tug_o'_War) | 一對三 |
| 2021-056 | [Archer-ival](https://www.mariowiki.com/Archer-ival) | 一對三 |
| 2021-057 | [Look Away](https://www.mariowiki.com/Look_Away) | 一對三 |
| 2021-058 | [Quicksand Cache](https://www.mariowiki.com/Quicksand_Cache) | 一對三 |
| 2021-061 | [Coconut Conk](https://www.mariowiki.com/Coconut_Conk) | 一對三 |
| 2021-062 | [Spotlight Swim](https://www.mariowiki.com/Spotlight_Swim) | 一對三 |
| 2021-063 | [Hide-and-Sneak](https://www.mariowiki.com/Hide-and-Sneak) | 一對三 |
| 2021-064 | [River Raiders](https://www.mariowiki.com/River_Raiders) | 一對三 |
| 2021-065 | [GOOOOOOOAL!!](https://www.mariowiki.com/GOOOOOOOAL!!) | 一對三 |
| 2021-068 | [Tube It or Lose It](https://www.mariowiki.com/Tube_It_or_Lose_It) | 一對三 |
| 2021-069 | [Pogo-a-Go-Go](https://www.mariowiki.com/Pogo-a-Go-Go) | 一對三 |
| 2021-070 | [Tackle Takedown](https://www.mariowiki.com/Tackle_Takedown) | 一對三 |
| 2021-071 | [Skewer Scurry](https://www.mariowiki.com/Skewer_Scurry) | 一對三 |
| 2021-072 | [Bobsled Run](https://www.mariowiki.com/Bobsled_Run) | 二對二 |
| 2021-073 | [Handcar Havoc](https://www.mariowiki.com/Handcar_Havoc) | 二對二 |
| 2021-074 | [Dungeon Dash](https://www.mariowiki.com/Dungeon_Dash) | 二對二 |
| 2021-079 | [Etch 'n' Catch](https://www.mariowiki.com/Etch_'n'_Catch) | 二對二 |
| 2021-083 | [Dungeon Duos](https://www.mariowiki.com/Dungeon_Duos) | 二對二 |
| 2021-085 | [Burnstile](https://www.mariowiki.com/Burnstile) | 二對二 |
| 2021-086 | [Rocky Road](https://www.mariowiki.com/Rocky_Road) | 二對二 |
| 2021-089 | [Winner or Dinner](https://www.mariowiki.com/Winner_or_Dinner) | 二對二 |
| 2021-090 | [Ticktock Hop](https://www.mariowiki.com/Ticktock_Hop) | 雙人決鬥 |
| 2021-095 | [Beach Volley Folly](https://www.mariowiki.com/Beach_Volley_Folly) | 運動與益智 |
| 2021-096 | [Ice Hockey](https://www.mariowiki.com/Ice_Hockey) | 運動與益智 |
| 2021-097 | [Shell Soccer](https://www.mariowiki.com/Shell_Soccer) | 運動與益智 |
| 2021-098 | [Mario's Puzzle Party](https://www.mariowiki.com/Mario's_Puzzle_Party) | 運動與益智 |
| 2021-099 | [Block Star](https://www.mariowiki.com/Block_Star) | 運動與益智 |
| 2021-100 | [Stick and Spin](https://www.mariowiki.com/Stick_and_Spin) | 運動與益智 |
| 2024-001 | [Lumber Tumble](https://www.mariowiki.com/Lumber_Tumble) | 自由對戰 |
| 2024-002 | [Big-Top Quiz](https://www.mariowiki.com/Big-Top_Quiz) | 自由對戰 |
| 2024-003 | [Camera-Ready](https://www.mariowiki.com/Camera-Ready) | 自由對戰 |
| 2024-004 | [Scare-ousel](https://www.mariowiki.com/Scare-ousel) | 自由對戰 |
| 2024-006 | [Sandwiched](https://www.mariowiki.com/Sandwiched) | 自由對戰 |
| 2024-007 | [Hot Cross Blocks](https://www.mariowiki.com/Hot_Cross_Blocks) | 自由對戰 |
| 2024-008 | [Light-Wave Battle](https://www.mariowiki.com/Light-Wave_Battle) | 自由對戰 |
| 2024-009 | [Thwomp the Difference](https://www.mariowiki.com/Thwomp_the_Difference) | 自由對戰 |
| 2024-010 | [Cold Front](https://www.mariowiki.com/Cold_Front) | 自由對戰 |
| 2024-011 | [Hot-Hot Hop](https://www.mariowiki.com/Hot-Hot_Hop) | 自由對戰 |
| 2024-012 | [Domination](https://www.mariowiki.com/Domination) | 自由對戰 |
| 2024-013 | [Three Throw](https://www.mariowiki.com/Three_Throw) | 自由對戰 |
| 2024-015 | [Tilt-a-Golf](https://www.mariowiki.com/Tilt-a-Golf) | 自由對戰 |
| 2024-016 | [Night Lights](https://www.mariowiki.com/Night_Lights) | 自由對戰 |
| 2024-017 | [Hammer It Home](https://www.mariowiki.com/Hammer_It_Home) | 自由對戰 |
| 2024-018 | [Twist and Sort](https://www.mariowiki.com/Twist_and_Sort) | 自由對戰 |
| 2024-019 | [Shuttle Scuttle](https://www.mariowiki.com/Shuttle_Scuttle) | 自由對戰 |
| 2024-020 | [Tiny Triathlon](https://www.mariowiki.com/Tiny_Triathlon) | 自由對戰 |
| 2024-021 | [Pickax Dash](https://www.mariowiki.com/Pickax_Dash) | 自由對戰 |
| 2024-022 | [Gate Key-pers](https://www.mariowiki.com/Gate_Key-pers) | 自由對戰 |
| 2024-025 | [Treetop Treasure](https://www.mariowiki.com/Treetop_Treasure) | 自由對戰 |
| 2024-026 | [Treasure Divers](https://www.mariowiki.com/Treasure_Divers) | 自由對戰 |
| 2024-027 | [Platform Peril](https://www.mariowiki.com/Platform_Peril) | 自由對戰 |
| 2024-028 | [Stamp Out!](https://www.mariowiki.com/Stamp_Out!) | 自由對戰 |
| 2024-029 | [Trample-line](https://www.mariowiki.com/Trample-line) | 自由對戰 |
| 2024-030 | [Sunset Standoff](https://www.mariowiki.com/Sunset_Standoff) | 一對三 |
| 2024-031 | [Cookie Cutters](https://www.mariowiki.com/Cookie_Cutters) | 一對三 |
| 2024-032 | [Unfriendly Flying Object](https://www.mariowiki.com/Unfriendly_Flying_Object) | 一對三 |
| 2024-033 | [Lost and Pound](https://www.mariowiki.com/Lost_and_Pound) | 一對三 |
| 2024-034 | [Arch Rivals](https://www.mariowiki.com/Arch_Rivals) | 一對三 |
| 2024-035 | [On-Again, Off-Again](https://www.mariowiki.com/On-Again%2C_Off-Again) | 一對三 |
| 2024-036 | [Broozer Bash](https://www.mariowiki.com/Broozer_Bash) | 一對三 |
| 2024-037 | [Cage Catch](https://www.mariowiki.com/Cage_Catch) | 一對三 |
| 2024-038 | [Income Stream](https://www.mariowiki.com/Income_Stream) | 一對三 |
| 2024-039 | [Blame It on the Crane](https://www.mariowiki.com/Blame_It_on_the_Crane) | 一對三 |
| 2024-040 | [Snow Brawl](https://www.mariowiki.com/Snow_Brawl) | 一對三 |
| 2024-041 | [Squeaky Shakedown](https://www.mariowiki.com/Squeaky_Shakedown) | 一對三 |
| 2024-042 | [Rocky Rope Race](https://www.mariowiki.com/Rocky_Rope_Race) | 二對二 |
| 2024-043 | [Pickin' Produce](https://www.mariowiki.com/Pickin'_Produce) | 二對二 |
| 2024-044 | [Prime Cut](https://www.mariowiki.com/Prime_Cut) | 二對二 |
| 2024-045 | [Dorrie Pedal-Paddle](https://www.mariowiki.com/Dorrie_Pedal-Paddle) | 二對二 |
| 2024-046 | [Robo Arm Wrestle](https://www.mariowiki.com/Robo_Arm_Wrestle) | 二對二 |
| 2024-047 | [Shadow Play](https://www.mariowiki.com/Shadow_Play) | 二對二 |
| 2024-048 | [Match Makers](https://www.mariowiki.com/Match_Makers) | 二對二 |
| 2024-049 | [Defuse or Lose](https://www.mariowiki.com/Defuse_or_Lose) | 二對二 |
| 2024-050 | [Jump the Gun](https://www.mariowiki.com/Jump_the_Gun) | 二對二 |
| 2024-051 | [Two-Axis Taxi](https://www.mariowiki.com/Two-Axis_Taxi) | 二對二 |
| 2024-052 | [Tricky Turntable](https://www.mariowiki.com/Tricky_Turntable) | 二對二 |
| 2024-053 | [Coin Corral](https://www.mariowiki.com/Coin_Corral) | 二對二 |
| 2024-055 | [Slappy-Go-Round](https://www.mariowiki.com/Slappy-Go-Round) | 雙人決鬥 |
| 2024-056 | [Stone-Eye Bowling](https://www.mariowiki.com/Stone-Eye_Bowling) | 雙人決鬥 |
| 2024-057 | [Fuzzy Heights](https://www.mariowiki.com/Fuzzy_Heights) | 雙人決鬥 |
| 2024-058 | [All the Marbles](https://www.mariowiki.com/All_the_Marbles) | 雙人決鬥 |
| 2024-059 | [Roll with It](https://www.mariowiki.com/Roll_with_It) | 道具 |
| 2024-060 | [Prize Line](https://www.mariowiki.com/Prize_Line) | 道具 |
| 2024-061 | [A Stone's Throw](https://www.mariowiki.com/A_Stone's_Throw) | 道具 |
| 2024-062 | [Flip 'n Find](https://www.mariowiki.com/Flip_'n_Find) | 道具 |
| 2024-063 | [Prize Drop](https://www.mariowiki.com/Prize_Drop) | 道具 |
| 2024-065 | [Luigi Rescue Operation](https://www.mariowiki.com/Luigi_Rescue_Operation) | Showdown |
| 2024-066 | [Peach's Day Off](https://www.mariowiki.com/Peach's_Day_Off) | Showdown |
| 2024-067 | [Daisy's Field Day](https://www.mariowiki.com/Daisy's_Field_Day) | Showdown |
| 2024-068 | [Wario's Buzzer Beater](https://www.mariowiki.com/Wario's_Buzzer_Beater) | Showdown |
| 2024-069 | [Waluigi's Pinball Arcade](https://www.mariowiki.com/Waluigi's_Pinball_Arcade) | Showdown |
| 2024-070 | [Yoshi's Mountain Race](https://www.mariowiki.com/Yoshi's_Mountain_Race) | Showdown |
| 2024-071 | [Rosalina's Radical Race](https://www.mariowiki.com/Rosalina's_Radical_Race) | Showdown |
| 2024-072 | [DK's Konga Line](https://www.mariowiki.com/DK's_Konga_Line) | Showdown |
| 2024-073 | [Jr.'s Jauntlet](https://www.mariowiki.com/Jr.'s_Jauntlet) | Showdown |
| 2024-074 | [Dragoneel Slayers](https://www.mariowiki.com/Dragoneel_Slayers) | 魔王 |
| 2024-075 | [Mega Stingby Stompers](https://www.mariowiki.com/Mega_Stingby_Stompers) | 魔王 |
| 2024-076 | [Mega Rocky Wrench Wreckers](https://www.mariowiki.com/Mega_Rocky_Wrench_Wreckers) | 魔王 |
| 2024-077 | [Boss Sumo Bro Blitzers](https://www.mariowiki.com/Boss_Sumo_Bro_Blitzers) | 魔王 |
| 2024-078 | [Bowser Crashers](https://www.mariowiki.com/Bowser_Crashers) | 魔王 |
| 2024-079 | [Noggin Knock](https://www.mariowiki.com/Noggin_Knock) | Koopathlon 金幣 |
| 2024-080 | [Brick Breaker](https://www.mariowiki.com/Brick_Breaker) | Koopathlon 金幣 |
| 2024-081 | [Gold 'n Brown](https://www.mariowiki.com/Gold_'n_Brown) | Koopathlon 金幣 |
| 2024-082 | [Spike's Gambit](https://www.mariowiki.com/Spike's_Gambit) | Koopathlon 金幣 |
| 2024-083 | [Down the Hatch](https://www.mariowiki.com/Down_the_Hatch) | Koopathlon 金幣 |
| 2024-084 | [Lane Change](https://www.mariowiki.com/Lane_Change) | Koopathlon 金幣 |
| 2024-085 | [Coin Conveyor](https://www.mariowiki.com/Coin_Conveyor) | Koopathlon 金幣 |
| 2024-087 | [Sky-High Cannons](https://www.mariowiki.com/Sky-High_Cannons) | Koopathlon 金幣 |
| 2024-088 | [Burning Bridges](https://www.mariowiki.com/Burning_Bridges) | Koopathlon 生存 |
| 2024-089 | [Castle Hassle](https://www.mariowiki.com/Castle_Hassle) | Koopathlon 生存 |
| 2024-090 | [Sleight of Shell](https://www.mariowiki.com/Sleight_of_Shell) | Koopathlon 生存 |
| 2024-091 | [Fire Away](https://www.mariowiki.com/Fire_Away) | Koopathlon 生存 |
| 2024-092 | [The Floor Is Falling](https://www.mariowiki.com/The_Floor_Is_Falling) | Koopathlon 生存 |
| 2024-093 | [Juiceworks](https://www.mariowiki.com/Juiceworks) | Kaboom-Squad |
| 2024-094 | [Ball Volley](https://www.mariowiki.com/Ball_Volley) | Kaboom-Squad |
| 2024-095 | [Ballistic Bingo](https://www.mariowiki.com/Ballistic_Bingo) | Kaboom-Squad |
| 2024-096 | [Bath Bob-ombs](https://www.mariowiki.com/Bath_Bob-ombs) | Kaboom-Squad |
| 2024-097 | [Chomp Wash](https://www.mariowiki.com/Chomp_Wash) | Kaboom-Squad |
| 2024-098 | [Match! That! Item!](https://www.mariowiki.com/Match!_That!_Item!) | Kaboom-Squad |
| 2024-099 | [Trading Cards](https://www.mariowiki.com/Trading_Cards) | Kaboom-Squad |
| 2024-100 | [Ski-daddle](https://www.mariowiki.com/Ski-daddle) | Kaboom-Squad |
| 2024-101 | [Look This Way](https://www.mariowiki.com/Look_This_Way) | Kaboom-Squad |
| 2024-102 | [Puzzle Pandemonium](https://www.mariowiki.com/Puzzle_Pandemonium) | Kaboom-Squad |
| 2024-103 | [Soup Troupe](https://www.mariowiki.com/Soup_Troupe) | 節奏 |
| 2024-104 | [Parfait the Course](https://www.mariowiki.com/Parfait_the_Course) | 節奏 |
| 2024-105 | [Whisk Cream](https://www.mariowiki.com/Whisk_Cream) | 節奏 |
| 2024-106 | [Spread 'n Butter](https://www.mariowiki.com/Spread_'n_Butter) | 節奏 |
| 2024-107 | [Short-Stack Chef](https://www.mariowiki.com/Short-Stack_Chef) | 節奏 |
| 2024-108 | [Burger Builders](https://www.mariowiki.com/Burger_Builders) | 節奏 |
| 2024-109 | [Footlong Frenzy](https://www.mariowiki.com/Footlong_Frenzy) | 節奏 |
| 2024-110 | [Copycat Curry](https://www.mariowiki.com/Copycat_Curry) | 節奏 |
| 2024-111 | [En Barb!](https://www.mariowiki.com/En_Barb!) | 節奏 |
| 2024-112 | [On the Beet](https://www.mariowiki.com/On_the_Beet) | 節奏 |


完整原版來源索引（292 筆）及排除紀錄保存在 [docs/game-expansion.json](docs/game-expansion.json)，不重複列入開發清單。

