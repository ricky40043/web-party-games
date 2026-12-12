# 297 星際節奏航行

原創太空航行改編；不是 Rotaeno 的素材、曲目或譜面移植。

參考（可讀資料）：
- https://www.rotaeno.com/en/post/dev-talk-4-our-level-design-procedure — 官方說明旋轉與 Catch 譜面導引。
- https://wikiwiki.jp/rotaeno/ルール — TAP、SLIDE/小 SLIDE、CATCH、FLICK、雙方向 ROTATE、特殊避障音符及判定。
- https://wikiwiki.jp/rotaeno/Tutorial — 進階教學的混合音符。
- https://www.youtube.com/watch?v=iEd1Mb8RzkA — 手持遊玩影片參考入口；工具只能開啟公開頁面，未實際逐幀觀看。

玩法：外圈音符由遠方飛近，TAP 點擊、SLIDE 手指停留、Mini SLIDE 更小容差、FLICK 任意快速掃過、CATCH 旋入兩側接收區、ROTATE 指定方向快速轉動、AVOID 大隕石避開接收區；難度 IV 有Tap／Slide／Mini Slide／Flick 與 Catch 混合判定、雙押、半拍。原創曲庫實測拍點程式化生成，四級難度；分數最高 1,000,000，護盾另計。不是原版精確計分、譜面或故事的完整複製。

本地判分不等待網路；Go GAME_INPUT 只轉發合併判定和低頻轉向顯示。主機去重音符 ID、重新加權計分，非防作弊證明。兩端共享 Canvas 2D 透視飛行渲染器，非真實 WebGL 3D；主畫面 1–8 個玩家視角。體感以重力平面角及旋轉速率備援，Safari 權限、方向符號、實機同步與多人效能需驗收。未取得實際商業模型或錄影封面。

## 主持端真實資產改版
主持端改用一個 Three.js WebGLRenderer、分割 viewport，真實 boulder glTF 與兩個既有太空艙 glTF；HUD 仍以 Canvas 繪製，手機判分與原先手機畫面不變。既有庫沒有太空船、星空 HDRI、能量晶體模型，所以暫不畫替代實體；HUD 明示待補，不可當作正式美術完成。#296 亦移除自製洗衣機、衣物方塊與泡泡球；使用已登錄 tiles PBR 材質和既有 GLB 角色，等待真實洗衣機、衣物、泡泡模型。沒有引入外部素材，也沒有將太空艙冒充飛船。兩款仍是 beta。

## 現成素材重製
本版手機與主持端共用 WebGL 場景，真實 Kenney GLB racer、meteor、crystal 及本地星空全景 PNG；無 WebGL 則保留 HUD 與判定，不自行畫物件。主機仍單一 context 分割視角，手機額外一個 context。#296 採 Kenney 家具 GLB 及原始衣物/泡泡 PNG sprites，手機縮放圓環。來源與授權見 THIRD_PARTY_ASSETS.md 及 provenance.json。仍需實機效能及美術審查。

## 第一人稱銀河航道 v1
主持人和手機均不再採第三人稱追尾。攝影機位於既有 racer GLB 船頭上方，後半截在近裁切面後，只露下方鼻端；航行視角固定，星空與判定物依 roll 旋轉。真正 ESO/S. Brunier 的銀河全景 JPEG（CC BY 4.0，鏡像固定 commit / blob，保留署名）作球面遠景和環境反射，既有 meteor GLB 做非判分的中景飛掠隕石；原節奏目標仍是原始 GLB，HUD 及速度線是特效。單一主持 WebGL context，手機一個，素材共用；不新增手工物件。保留 40 秒音樂、判分與 8 人分割。這是首輪候選，不宣稱已匹配概念圖。高精細隕石、星雲近景與駕駛艙模型尚待素材；實機效能和真實截圖需驗收。

## Flight v2（美術修正候選）
保留原本真實銀河與授權 GLB。依 racer 實際尺寸將船體移至近裁切面前方，改為可見前甲板、冷色材質與輕微側傾；放大節奏隕石和外圈飛掠，加入漸層速度線、雙束命中光效、衝擊擴散和撞擊邊緣警示。取消照片的 PMREM 環境反射以降低雙 WebGL context 開銷，保留真實背景及方向光。手機縮短輔助控制列；判分、音樂與共用 SDK 不改。E2E 截圖在判分測試前取得，明確拒絕結果遮罩。仍使用既有低面數 Kenney 模型，不宣稱高精度駕駛艙或完成實機美術驗收。

## Flight v3 — NASA Bennu detail (partial art replacement)
Active rhythm rocks load NASA's original 1999 RQ36 (Bennu) GLB (329596 bytes, 18240 triangles), with neutral stone material and normalized scale. Far scenery keeps Kenney's light GLB, and asset failures fall back to it. Scoring, timing and eight-player shared context unchanged. The spacecraft is still the existing racer; a high-detail replacement has not yet been acquired. Source and hash in bennu-provenance.json. No NASA endorsement implied. Browser screenshots and performance require acceptance.

## Flight v4 — existing PBR assets (interim)
Active rocks use the already-vendored Poly Haven boulder_01 (66,122 triangles, original 1K color/normal/roughness maps, CC0). Bennu remains a fallback and low-poly distant objects stay lightweight with a neutral rock tint. The existing racer receives ambientCG Metal064 maps with planar UVs, lowered placement and less saturated cinematic lighting; this is not a replacement spacecraft. No source geometry generated and no gameplay changes. Existing assets pinned by Git blob hashes. Physical-device and visual acceptance pending.

## Flight v5 — textured Insurgent spacecraft
Replaces the Kenney racer with Quaternius Insurgent (8,292 triangles, 2,460,520 bytes, original embedded PNG). Source pack CC0, pinned showcase mirror and Git blob hash in `insurgent-provenance.json`. Model faces forward with its actual narrow nose at the lower edge of the judgement area; original geometry and UVs retained. Brighter rock and ship lighting, longer speed streaks. Retains Poly Haven boulder PBR model, song/chart scoring and shared host WebGL context. No new procedural physical objects. Browser and visual acceptance pending.
