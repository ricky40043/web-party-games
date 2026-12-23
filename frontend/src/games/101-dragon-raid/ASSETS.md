# 灰燼神殿素材來源

巨龍、神殿、地面警示、火焰均為本 PR 原創 Three.js 程式幾何與材質，未下載第三方模型或購買素材。玩家角色沿用專案既有 PartyCharacter 與既有授權，不新增外部角色資產。此版本尚待瀏覽器視覺與模型載入驗證。

## 資產驅動試點

12 根神殿柱及外圍碎石改用 Kay Lousberg 的 KayKit Dungeon Remastered 1.0（CC0-1.0），原檔與來源見 `frontend/src/sdk/three/static-props.json`、`frontend/public/game-assets/kaykit-dungeon/LICENSE.txt`。僅替換裝飾，不變更碰撞或計分。巨龍本體仍是既有程式幾何；尚未完成骨架巨龍替換。瀏覽器視覺、實機 FPS 與人工驗收待執行。

## 骨架巨龍與神殿重製試點

- Quaternius, Animated Monster Pack / LowPoly Animated Monsters, CC0-1.0: https://quaternius.com/packs/animatedmonster.html ; https://quaternius.itch.io/lowpoly-animated-monsters 。原作者提供 FBX/OBJ/Blend；本 GLB 為 cairnfall-public 公開 Blender 轉換版，來源 https://github.com/euuuuuuan/cairnfall-public/blob/8ee4cfd789282c59632a9339e61564b7d6c1acfe/assets/vendor/quaternius_monsters/Dragon.glb ，原始 Git blob SHA `499df45a338da67a6a36600d168368f017fedfe0`，324860 bytes，2 skins、5 clips、無外部依賴。保留二進位原檔；遊戲內調整材質與尺寸，使用 Idle/Attack2/Hit/Death 骨架動畫。非新生成模型，仍是低多邊形風格。
- 神殿使用前批 KayKit CC0 GLB：拱牆、裂牆、殘牆、階梯、火把、石磚外圍及碎石，保持遊戲區及所有判定不變。相機降低但須以 4/8 人截圖驗證。舊幾何龍僅作載入失敗備援，不得以備援冒充完成。
- 新版實際截圖、動畫視覺、效能及人工品質尚待驗收。

## Shadow Dragon（使用者指定替換）

以 Drive 提供的 Shadow Dragon GLB 取代上述 Quaternius 試作（不再載入或散布該試作模型）。作者 vinish.dev，CC BY 4.0；https://vinish.dev/free-3d-models/dragons 。原始檔 3,825,128 bytes、SHA256 `d07a7f1cb81e7bc0a3093ebb7b6f380225565151bcce502c21ccbc87bcefb321`，89,149 tris、1 skin、9 embedded images、Idle/Walk/Fly/Roar/Attack。因連接器單次二進位傳輸限制，分七段保存，載入時還原原始 GLB，無重新編碼；CI 檢驗完整 SHA256。遊戲僅調整整體位置/等比例尺寸及動畫控制，保留原材質。原檔無 Hit/Death，使用視覺 recoil/collapse；不改碰撞、計分、手機操作、鏡頭、神殿。遊戲 HUD 與素材目錄保留作者署名。新一輪視覺驗收待 CI。

## 精細版裝甲與動作更新（待人工確認）

Shadow Dragon 七段原檔與署名保留，共用 AssetManager 重新組合並驗證 SHA256（安全環境）。Web Party Games 自製的 wyrm-regalia.glb 以原骨架的局部座標掛載。角冠、頸甲與尾刃隨動作移動，發光材質依遊戲和蓄力狀態調整。101、102、159 共用動作控制，101 額外使用下顎節點定位噴火特效。原檔資訊與裝備授權詳見 THIRD_PARTY_ASSETS.md。
