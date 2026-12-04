// 來源候選清單獨立於遊戲執行目錄；不把未開發遊戲暴露到房間選單。
export function renderExpansion(data) {
  const {sources, candidates, priority, composition, sharedEngines, existingMappings = [], reviewHolds = [], implementations = [], researchQueue = []} = data
  const byId = new Map(candidates.map(r => [r.sourceId, r]))
  const ranks = new Map(priority.map(p => [p.sourceId, p.rank]))
  const existing = new Map(existingMappings.map(m => [m.sourceId, m]))
  if (existing.size !== existingMappings.length || existingMappings.some(m=>!byId.has(m.sourceId) || !m.gameId || m.sourceId===composition.sourceId)) throw Error('既有映射無效')
  const implementationsBySource = new Map(implementations.map(m=>[m.sourceId,m]))
  if (implementationsBySource.size !== implementations.length || new Set(implementations.map(m=>m.gameId)).size !== implementations.length || implementations.some(m=>!byId.has(m.sourceId)||existing.has(m.sourceId)||!m.gameId||((m.videoVerification==='pending'||m.screenshotVerification==='pending')&&m.status==='done'))) throw Error('開發映射重複、無效或影片待驗證卻標完成')
  const implementationStatus = id => { const m = implementationsBySource.get(id); return m ? '`'+m.gameId+'` '+(m.status==='done'?'完成':'開發中，待實機驗收'+(m.videoVerification==='pending'?'、原版影片待查證':'')+(m.screenshotVerification==='pending'?'、原版截圖待查證':'')) : '待研究' }
  const queue = candidates.filter(r=>!existing.has(r.sourceId)&&r.sourceId!==composition.sourceId)
  const pending = queue.filter(r=>!implementationsBySource.has(r.sourceId))
  const researchIds = new Set(researchQueue.map(r=>r.sourceId))
  if (researchIds.size!==researchQueue.length || researchQueue.some((r,i)=>!byId.has(r.sourceId)||r.rank!==i+1||r.status!=='video-pending'||!r.research||existing.has(r.sourceId)||implementationsBySource.has(r.sourceId)||r.sourceId===composition.sourceId)) throw Error('待影片查證研究隊列無效')
  const newPriority = priority.filter(p=>!existing.has(p.sourceId)&&p.sourceId!==composition.sourceId)
  const sourceLabel = id => { const r = byId.get(id); if (!r) throw Error('未知來源：' + id); return r.year + ' ' + r.name }
  const link = r => '[' + r.name + '](https://www.mariowiki.com/' + encodeURIComponent(r.name.replaceAll(' ', '_')) + ')'
  if (byId.size !== candidates.length || candidates.length !== 292) throw Error('來源候選清單必須為 292 個唯一來源 ID')
  for (const [year, s] of Object.entries(sources)) {
    if (candidates.filter(r => r.year === Number(year)).length !== s.count) throw Error(year + ' 來源數量錯誤')
  }
  if (priority.length !== 20 || ranks.size !== 20 || priority.some((p,i) => p.rank !== i+1 || !byId.has(p.sourceId))) throw Error('優先清單錯誤')
  const lines = [
    '## 擴充計畫：三版 292 個主要候選項目',
    '',
    '> 既有 001–112 為已實作的原創遊戲，不等於已完成原版逐項對照或實機驗收。以下來源名稱僅供內部研發識別；候選數不是承諾新增 180 個模組，更不是 292 款已完成。保留既有 ID、玩法、計分及完成狀態。',
    '',
    '| 版本 | 候選數 | 來源與範圍 |',
    '|---|---:|---|',
    ...Object.entries(sources).map(([year,s]) => '| ' + year + ' ' + s.title + ' | ' + s.count + ' | [圖鑑](' + s.url + ')；' + s.excluded + ' |'),
    '| 合計 | **292** | 主要選單候選，包含組合挑戰 |',
    '',
    '### 去重、模組共用與計數',
    '',
    '1. 以來源版本＋原版英文名稱及來源 ID 追蹤。先核對實際規則、勝負、控制及關卡，再決定沿用、共用引擎或新增。完全相同的遊戲只保留一個 canonical gameId；不同來源可以映射同一模組，不另外開發或計數。',
    '2. ' + sourceLabel(composition.sourceId) + '：共用 ' + composition.dependencies.map(sourceLabel).join('、') + '。' + composition.note,
    ...sharedEngines.map(e => '3. ' + e.sourceIds.map(sourceLabel).join(' 與 ') + '：' + e.note),
    '4. 相似玩法共用 Game Engine、Controller、Physics、Assets，但保留獨立規則；操作相同不構成刪除理由。既有 026、032、059、084 等只作待比較候選，未核對不得強制映射。',
    '5. 每個來源維護映射狀態（未研究／研究完成／沿用既有／共用引擎另立規則／新增／組合），只有研究完成後才配置 113 起的正式 gameId；候選 ID 永不當作 runtime gameId。',
    '',
    '### 優先新開發 '+newPriority.length+' 款（已去重，保留原指定順序）',
    '',
    '下列控制及時間是網頁改編初案，非原版規則或已實作承諾；原版核心規則須逐款查證；先寫測試再實作；影片與截圖分析可延後，記錄缺口，不得標 done。若核對後已有等價模組，改為沿用及驗收，不另建重複遊戲。',
    '',
    '| 新順序 | 原指定順序 | 來源 ID | 原版英文名稱 | 來源 | 手機控制初案 | 目標秒數 | 網頁改編／共用方向 | 狀態 |',
    '|---:|---:|---|---|---:|---|---|---|---|',
    ...newPriority.map((p,i)=>{const r=byId.get(p.sourceId); return '| '+(i+1)+' | '+p.rank+' | '+r.sourceId+' | '+link(r)+' | '+r.year+' | '+p.controller+' | '+p.duration+' | '+p.proposal+' | '+implementationStatus(p.sourceId)+' |'}),
    '',
    '### 開發里程碑與派對優先級',
    '',
    '| 里程碑 | 工作 | 驗收條件 |',
    '|---|---|---|',
    '| M6 | 來源盤點、去重、前 20 款 | 292 筆來源核對、前 20 依指定次序逐款研究與交付 |',
    '| M7 | 組合挑戰與共用引擎 | Leaf Leap、Bumper Balls、Shy Guy Says 共用編排；弓箭攻防共用底層 |',
    '| M8 | 其餘候選逐批交付 | 按派對價值排序，逐款驗收；依去重結果確定最終模組數 |',
    '',
    '前 20 以外的候選，研究完成後依 100 分排序：2–8 人同時參與 25、玩家互動 20、易理解 15、單鍵／揮動／搖晃適配 15、刺激及不確定性 10、趣味失敗／勝利動畫 10、15–60 秒適配 5。分數須有原版研究依據；同分先做能支援共用引擎或組合依賴者，不因容易開發而提高優先級。特殊原版模式可分隊、輪替、平行賽道或多人擴充，不能讓玩家長時間閒置。',
    '',
    '### 每款研究、實作與驗收關卡（強制）',
    '',
    '1. 每批十款，先查證原版核心規則、去重、確認改編設計並先寫邏輯測試及 E2E 驗收規格，再實作。原版影片與截圖分析可延後，必須記錄 videoVerification/screenshotVerification: pending；核心規則不明不得開工，完整驗收前不得標 done。',
    '2. 在 docs/game-research/<sourceId>.md 分別記錄「原版玩法」與「網頁改編玩法」：來源、原版輸入、目標、計分、時間、淘汰、特殊階段、多人配置；網頁控制、2–8 人擴充、差異理由、共用引擎、候選 gameId 與去重結論。保留資料來源，不複製未授權素材。',
    '3. 重用目前 Go 房間／WebSocket、Vue 3 手機控制器、Three.js 原創角色、物理、音效、動畫及 SDK。體感在玩法說明階段完成授權與校正；倒數不送輸入。完整 3D 場景、實體模型、道具、互動、失敗／淘汰／勝利動畫，拒絕只有進度條或圖示移動的展示。',
    '4. 每款必須有邏輯測試、Bot、2–8 人測試、完整正式結算及視覺驗收。至少實測 2 與 8 人，涵蓋奇數人、分隊及輪替；檢查斷線、重連、暫停、重新開始及資源釋放。Mac 硬體 GPU 驗收 8 人目標 60 FPS，保留倒數、遊玩、結算截圖；有效 FPS 驗證的實拍封面與玩法影片。SwiftShader 不作 Metal FPS 證據。',
    '5. 開發中模組可加入 backend/internal/catalog/games.json 並標 in-progress（僅供編譯及隔離測試，不開放正式選單）；實機與視覺驗收完成後才標 done（原創中文名稱、原創素材；不得使用任天堂原始角色、模型、商標、音效、關卡或其他未授權素材），更新 roadmap 及 media manifest。執行 Vitest、vue-tsc、build、Go race；提交一款一個 commit。只有實際遊玩及人工視覺驗收皆完成才標 done。',
    '6. 擴充前移除或參數化測試、錄製及工具中硬編碼的 112 款數量或編號範圍，保留 001–112 的既有相容性；候選清單不可直接當作已實作 registry。',
    '',
    '### 去重後的新開發隊列',
    '',
    '原版來源 **'+candidates.length+'** 筆；本輪排除 **'+existingMappings.length+'** 筆已由既有遊戲覆蓋核心玩法的候選，以及 **1** 筆只需組合編排的挑戰；已建立 **'+implementations.length+'** 筆新增模組映射；剩餘 **'+pending.length+'** 筆尚未映射的新開發候選（上限，非最終新增數）。原始 20 個優先項目剩 **'+newPriority.length+'** 個新開發候選，維持相對順序。',
    '',
    '已排除項目不得配置新 gameId、不得新增重複選單；需要保留的原版差異應先評估既有模組內的規則配置。以下是核心玩法覆蓋判斷，非宣稱原版細節完全一致或已完成影片驗收。',
    '',
    '| 來源 | 沿用 gameId | 不重複開發理由 |',
    '|---|---|---|',
    ...existingMappings.map(m=>'| '+link(byId.get(m.sourceId))+'（'+byId.get(m.sourceId).year+'） | `'+m.gameId+'` | '+m.reason+' |'),
    '',
    '#### 相似但不可直接刪除的項目',
    '',
    ...reviewHolds.map(h=>'- '+h.names.join('、')+' ↔ '+h.existing.map(x=>'`'+x+'`').join('、')+'：'+h.reason),
    '',
    '#### 第二階段已建立實作的候選',
    '',
    '| 來源 ID | 原版名稱 | 狀態 |',
    '|---|---|---|',
    ...queue.filter(r=>implementationsBySource.has(r.sourceId)&&!newPriority.some(p=>p.sourceId===r.sourceId)).map(r=>'| '+r.sourceId+' | '+link(r)+' | '+implementationStatus(r.sourceId)+' |'),
    '',
    '#### 下一批優先研究（規則已核對，影片未完成）',
    '',
    '此處僅記錄研究候選，不分配正式 gameId、不增加執行目錄數量。核心規則明確時可建立 in-progress 實作，影片查證缺口須保留；初評非全候選排名。',
    '',
    '| 順序 | 來源 ID | 原版 | 改編暫名 | 控制 | 秒數 | 派對初評 | 研究 |',
    '|---:|---|---|---|---|---:|---:|---|',
    ...researchQueue.map(r=>'| '+r.rank+' | '+r.sourceId+' | '+link(byId.get(r.sourceId))+' | '+r.proposedName+' | '+r.controller+' | '+r.duration+' | '+r.partyScore+' | [待完整影片]('+r.research+') |'),
    '',
    '#### 其他待研究的新開發候選',
    '',
    '以下只列未排除來源；已沿用及組合項目不在此表。研究尚未完成，不得直接實作；若有重複，更新映射並從此隊列自動移除。',
    '',
    '| 來源 ID | 原版名稱 | 分類 |',
    '|---|---|---|',
    ...pending.filter(r=>!researchIds.has(r.sourceId)&&!newPriority.some(p=>p.sourceId===r.sourceId)).map(r=>'| '+r.sourceId+' | '+link(r)+' | '+r.category+' |'),
    '',
    '',
    '完整原版來源索引（292 筆）及排除紀錄保存在 [docs/game-expansion.json](docs/game-expansion.json)，不重複列入開發清單。',
    '',
  ]
  return lines.join('\n')+'\n'
}
