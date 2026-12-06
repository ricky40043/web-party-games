# 素材來源與授權紀錄（ASSET_LICENSES.md）

本專案所有 3D 引擎、模型、材質、角色動畫與音效皆嚴格遵守合法授權規範，不使用任何任天堂或其他商業遊戲之角色、商標、模型、圖片、音效或關卡。

## 1. 3D 遊戲引擎與核心函式庫

| 套件 | 版本 | 用途 | 授權 | 來源 |
|---|---|---|---|---|
| Three.js (`three`) | ^0.17x / npm 最新版 | 共用 WebGL Low Poly 3D 渲染引擎、陰影、燈光、鏡頭與粒子 | MIT License | https://threejs.org/ |

## 2. 3D 角色與場景素材

| 項目 | 位置 | 授權 | 說明 |
|---|---|---|---|
| 原創 Low Poly 3D 動物角色（12 種造型 + 9 種骨骼動畫） | `frontend/src/sdk/three/characters.ts` | 本專案原創（MIT / CC0） | 以 Three.js 基礎多面體與關節樞軸程序化建構，涵蓋 `bunny / bear / cat / frog / fox / penguin / panda / chick / otter / dino / owl / pig`，具備 `idle / run / jump / attack / swing / hit / fall / victory / lose` 9 種動畫。 |
| 原創 3D 田徑運動場場景 | `frontend/src/games/001-mash-sprint/stadium.ts` | 本專案原創（MIT / CC0） | 包含紅土跑道、分道線、起跑器、棋盤格終點線、終點拱門與衝線彩帶、四層觀眾席與歡呼觀眾、彩色三角旗、探照燈塔、花圃、Low Poly 樹木、白雲與 3D 頒獎台。 |
| 3D 粒子系統（煙塵、五彩紙屑、星光） | `frontend/src/sdk/three/particles.ts` | 本專案原創（MIT / CC0） | 物件池化 3D 幾何粒子。 |

## 3. 音效與背景音樂（BGM）

| 項目 | 位置 | 授權 | 說明 |
|---|---|---|---|
| 原創派對運動會 BGM 與遊戲音效 | `frontend/src/sdk/audio.ts` | 本專案原創（MIT / CC0） | 全程透過瀏覽器 Web Audio API 程式合成（含原創 C 大調派對 BGM、倒數音、起跑鳴槍音、操作音、得分音、結束音、勝利號角），並內建主畫面音量滑桿與靜音控制。 |

## 4. 未來擴充第三方 3D 素材規範

若後續於其他小遊戲導入第三方 GLB/GLTF 素材，僅允許使用以下明確 CC0 / 合法商用授權來源，並必須於本表新增下載日期、檔案路徑、原始連結與授權條款：
- Kenney Assets（CC0 1.0 Universal）：https://kenney.nl/assets
- Quaternius（CC0 1.0 Universal）：https://quaternius.com/
- KayKit by Kay Lousberg（CC0 1.0 Universal）：https://kaylousberg.itch.io/

### Savi
- Original character by 白い白米 (siroihakumai), [VRoid Hub model and creator's usage terms](https://hub.vroid.com/en/characters/2429851961943508100/models/8345008525443929374).
- The author permits in-game use. The Hub terms embedded in the supplied VRM grant commercial use, alterations and redistribution. Not CC0; do not use for politics or religion.
- This project converted the model to glTF, simplified its mesh, optimized textures, rendered an in-game portrait and added shared gameplay animations. See `frontend/public/character-models/vroid-savi.json` for source and output digests and embedded terms.
