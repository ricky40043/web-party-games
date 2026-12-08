# 角色動畫遷移報告（ANIMATION_MIGRATION_REPORT）

## 架構

```
來源素材（本機快取 ~/.cache/wpg3d/anim-src，不進 Git）
  └─ scripts/animations/fetch_sources.py   下載、續傳、重試、SHA256、解壓、manifest
  └─ frontend/tools/animations/gen-clips.py  精選清單 → clips.json（去重、時段不重疊檢查、淘汰清單）
  └─ frontend/tools/animations/build-clips.ts 轉檔：BVH／GLB → T-pose 推導 → 標準人形 → 30 FPS
        跳點修補、自動裁切、步態週期擷取＋接縫混合、原地化、接地校正、量測步速
        → public/animations/packs/*.json（7 包，2.7 MB，依需求延遲載入）
        → src/animations/catalog/animation-catalog.json
執行期（frontend/src/animations）
  core/humanoid.ts      標準人形骨架、骨架 Adapter（VRoid／Mixamo／UE／MMD／自製）、T-pose 推導、重定向烘焙
  core/clip-pack.ts     動畫包載入與解碼（全域快取、同源靜態檔）
  core/animator.ts      每個模型一份重定向快取；每個角色獨立播放狀態、crossfade、步態相位對齊、步速同步
  actions.ts            語意動作（原 10 種＋42 種擴充）、預設對應、遊戲設定檔、目前遊戲
  character-motion.ts   每個 GLB 角色的狀態機（進出場過渡、repeat／hold／once、依實際速度切走跑衝刺、強化模式防穿地）
  core/skirt.ts         裙子修正：掛在大腿下的裙子骨每幀轉回相對骨盆的垂掛角度（遊戲無布料物理）
  quality.ts            動作品質：舊版／標準／強化（與美術風格、渲染畫質互相獨立；預設強化）
```

遊戲端完全不需要改程式：所有 3D 遊戲原本就透過共用的 `PartyCharacter.setAnimation()`。現在這個呼叫會先經過語意層，再依 `GameRuntime` 設定的目前遊戲設定檔選出動畫片段。遊戲邏輯、判定、計分、冷卻與 WebSocket 同步都**沒有任何改動**。

## 已修改的既有檔案
- `sdk/three/characters.ts`：GLB 角色改由 `CharacterMotion` 驅動，量測實際地面速度。`setAnimation` 可接受擴充動作，並在稽核資料加入動作狀態與 Fallback 原因。Q 版程式動畫**完全未動**（依擁有者決定不做 Q 版動作）。
- `sdk/three/character-model.ts`：讓舊版片段與動捕片段共用同一個 mixer，可以互相淡入淡出（`releaseLegacy`）。
- `sdk/runtime.ts`：遊戲開始與結束時設定／清除目前遊戲設定檔。
- `components/CharacterScene.vue`（大廳）：傳送門吐出時播滯空，落地自動接落地緩衝。攻擊改用 `punch`。
- `components/GrandAwardStage.vue`：頒獎台使用 awards 設定檔（多種勝利動作輪替）。
- `components/HostStage.vue`：齒輪選單新增「角色動作：舊版／標準／強化」與授權連結。
- `games/101-dragon-raid/scene3d.ts`：舉盾時播格擋動作（只讀既有的 `shieldAt`，不改邏輯）。
- 新增 `/credits`（素材授權頁）、`/dev/animations`（開發者預覽頁），首頁頁尾加上「素材與授權」連結。

## Fallback
- 骨架無法對應（缺少必要骨骼）：自動退回該角色原本烘焙的 10 段動畫，並在稽核資料寫明原因。145 隻 GLB 中有 136 隻可以重定向。無法重定向的 9 隻：`drive-vrm-3815958207988631437`、`drive-vrm-381924456204499850`、`drive-vrm-6932322303204853225`、`drive-vrm-8006885179281925448`、`drive-vrm-8940454959860112738`、`genos`、`goku`、`vrm-seed-san`、`drive-vrm-debug-candidate`（未追蹤的除錯檔）。
- 動畫包尚未載入完成：繼續播放舊動畫，不會出現 T-pose。
- 設定檔標為 `legacy` 的動作（划船、拔河）：保留原動作，因為找不到合法的免費素材。
- 動作品質設為「舊版」：全部回到原本的動畫。預設為「強化」。
- Q 版程式角色：維持原本動作（不在本次範圍）。

## 缺件與替代（照實列出）
| 需求動作 | 狀態 |
|---|---|
| 擊掌 High Five（雙人對位） | 缺：無合法免費素材，大廳擊掌暫用揮手 |
| 拍手 Clap | 缺 |
| 划船 Rowing、拔河 Pull | 缺：保留舊動作 |
| 拉弓 Archery | 缺：以持槍瞄準／射擊代替（姿勢相近） |
| 棒球／網球／高爾夫揮擊 | 以劍的橫斬 `sword-b` 代替 |
| 保齡球低手投、籃球投籃 | 以過肩投擲 `throw` 代替 |
| 釣魚 | 拋竿用 `throw`，收線缺 |
| 跳繩專屬起跳預備 | 用滯空＋落地 |
| 哭、笑、驚訝 | 缺；失敗改用沮喪／搖頭／生氣待機 |
| Foot IK／Hand IK | 未完成完整雙骨 IK。強化模式只做「腳掌不穿地」的骨盆抬升修正；Hand IK 未做 |
| 雙人互動對位 | 未做 |
| 動畫 LOD／不可見角色降頻 | 未做（實測 16 隻角色仍有 400+ FPS，暫不需要） |

## 去重
KinemIQ 的 34 段 README 明載是 Quaternius UAL 重定向版，因此不另計。同一段動捕錄製最多只取不重疊的時段（產生器會檢查）。另有 4 段因循環接縫或長度不合格而淘汰，見 `ANIMATION_ASSET_CATALOG.json` 的 `rejected`。
