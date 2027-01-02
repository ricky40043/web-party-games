/**
 * 共用響應式防重疊派對舞台樣式（#303–#317）。
 *
 * 設計重點：
 * 1. `.ps-root` 採用 `container-type: size`（`party-stage`），同步支援 960×540 橫向主畫面與 390×844 手機直向 `/solo`。
 * 2. `.ps-header`、`.ps-footer` 為正常 flex 流（`flex: 0 0 auto`），不採絕對定位覆蓋。
 * 3. `.ps-main` 設 `min-height: 0; overflow-y: auto`，內容交給內層 `.ps-center { margin: auto 0; }` 置中：
 *    矮時垂直置中，高時絕不向上溢出蓋住頂欄。
 * 4. 平台介面會蓋住右側：設定齒輪（右上 40px）與加入房號側標（寬為舞台 1.75%）。
 *    `--ps-safe-top`（頂欄右側）與 `--ps-safe-side`（內容左右）是共用留白，遊戲要改 padding 時沿用這兩個變數。
 * 5. 所有操作按鈕透過 `.ps-btn` / `.ps-actions > button` 保護最小寬高與換行，避免窄螢幕壓扁。
 */

const STYLE_ID = 'wpg-party-stage-css'

const PARTY_STAGE_CSS = `
.ps-root {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: 2;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-sizing: border-box;
  color: #f8fafc;
  font-family: system-ui, -apple-system, 'Noto Sans TC', 'PingFang TC', sans-serif;
  container-type: size;
  container-name: party-stage;
  --ps-safe-top: 76px;
  --ps-safe-side: max(14px, 2.2cqw);
}
.ps-root *,
.ps-root *::before,
.ps-root *::after {
  box-sizing: border-box;
}

.ps-header {
  flex: 0 0 auto;
  width: 100%;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  padding: 8px var(--ps-safe-top) 8px 14px;
  background: rgba(12, 10, 30, 0.86);
  border-bottom: 1px solid rgba(255, 255, 255, 0.14);
  z-index: 4;
}

.ps-header-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  min-width: 0;
  max-width: 100%;
}

.ps-main {
  flex: 1 1 auto;
  width: 100%;
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 10px var(--ps-safe-side);
  gap: 10px;
  position: relative;
  z-index: 2;
  -webkit-overflow-scrolling: touch;
}

.ps-center {
  margin: auto 0;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.ps-footer {
  flex: 0 0 auto;
  width: 100%;
  min-width: 0;
  padding: 8px 14px;
  background: rgba(12, 10, 30, 0.86);
  border-top: 1px solid rgba(255, 255, 255, 0.12);
  z-index: 3;
}

.ps-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  min-width: 0;
}

.ps-btn,
.ps-actions > button {
  min-height: 36px;
  min-width: 72px;
  white-space: nowrap;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  line-height: 1.2;
}

.ps-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  white-space: nowrap;
  border-radius: 999px;
  padding: 3px 10px;
  font-size: 12px;
  font-weight: 800;
  line-height: 1.25;
}

.ps-card {
  background: rgba(18, 16, 44, 0.86);
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 16px;
  padding: 12px 14px;
  max-width: 100%;
  min-width: 0;
}

.ps-two-col {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 10px;
  width: 100%;
  min-width: 0;
}

.ps-split-stage {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(170px, 230px);
  gap: 10px;
  width: 100%;
  min-width: 0;
  align-items: stretch;
}

.ps-roster-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: safe center;
  gap: 6px;
  width: 100%;
  max-width: 100%;
  overflow: visible;
  padding: 2px 4px;
}
.ps-roster-strip > * {
  min-width: 0;
  max-width: 100%;
  flex: 0 1 auto;
}

/* 角色頭像與登場聚光卡（由 party-avatar.ts 產生） */
.pa-avatar {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  overflow: hidden;
  border-style: solid;
  border-width: 2px;
  border-color: var(--pa-ring, rgba(255, 255, 255, 0.35));
  background: linear-gradient(155deg, rgba(30, 27, 75, 0.95), rgba(15, 23, 42, 0.95));
  vertical-align: middle;
  transition: transform 0.2s ease, filter 0.2s ease, box-shadow 0.2s ease;
}
.pa-avatar.pa-round-full { border-radius: 999px; }
.pa-avatar.pa-round-xl { border-radius: 12px; }
.pa-avatar.pa-round-2xl { border-radius: 16px; }
.pa-avatar.pa-glow {
  box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.16), 0 0 18px var(--pa-ring, rgba(251, 191, 36, 0.65));
}
.pa-avatar.pa-grayscale {
  filter: grayscale(0.95) brightness(0.65);
}
.pa-avatar-img {
  width: 100%;
  height: 100%;
  display: block;
  user-select: none;
  pointer-events: none;
}
.pa-avatar-img.pa-fit-cover { object-fit: cover; object-position: center top; }
.pa-avatar-img.pa-fit-contain { object-fit: contain; object-position: center bottom; }
.pa-fallback-emoji {
  width: 100%;
  height: 100%;
  place-items: center;
  line-height: 1;
  user-select: none;
}
.pa-avatar-badge {
  position: absolute;
  right: -1px;
  bottom: -1px;
  background: rgba(15, 23, 42, 0.92);
  border: 1px solid rgba(255, 255, 255, 0.28);
  border-radius: 999px;
  padding: 1px 4px;
  font-size: 10px;
  font-weight: 900;
  line-height: 1.1;
  color: #fde68a;
}

.pa-spotlight {
  position: relative;
  display: flex;
  max-width: 100%;
  min-width: 0;
  border-radius: 16px;
  border: 1.5px solid var(--pa-accent, rgba(251, 191, 36, 0.62));
  background: linear-gradient(
    135deg,
    rgba(255, 255, 255, 0.10),
    rgba(15, 23, 42, 0.78) 55%
  );
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3), 0 0 22px color-mix(in srgb, var(--pa-accent, #fbbf24) 26%, transparent);
  overflow: hidden;
}
.pa-spotlight-row {
  flex-direction: row;
  align-items: center;
  gap: 10px;
  padding: 6px 12px;
}
.pa-spotlight-hero {
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 6px;
  padding: 10px 12px;
}
.pa-spotlight-sm.pa-spotlight-row { padding: 4px 10px; gap: 8px; border-radius: 12px; }
.pa-spotlight-lg.pa-spotlight-row { padding: 8px 14px; gap: 12px; }

.pa-spotlight-portrait {
  position: relative;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.pa-spotlight-hero .pa-spotlight-portrait {
  width: 100%;
  max-width: 160px;
  height: 150px;
  border-radius: 12px;
  background: radial-gradient(circle at 50% 62%, color-mix(in srgb, var(--pa-accent, #fbbf24) 35%, transparent), transparent 72%);
  overflow: hidden;
}
.pa-spotlight-sm.pa-spotlight-hero .pa-spotlight-portrait { height: 108px; max-width: 120px; }
.pa-spotlight-lg.pa-spotlight-hero .pa-spotlight-portrait { height: 185px; max-width: 190px; }

.pa-spotlight-hero .pa-spotlight-portrait .pa-avatar {
  width: 100% !important;
  height: 100% !important;
  border: none;
  background: transparent;
  box-shadow: none;
}
.pa-spotlight-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1 1 auto;
}
.pa-spotlight-hero .pa-spotlight-meta {
  align-items: center;
  flex: 0 0 auto;
  width: 100%;
}
.pa-spotlight-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  width: fit-content;
  max-width: 100%;
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 900;
  line-height: 1.3;
  letter-spacing: 0.03em;
  color: #0f172a;
  background: var(--pa-accent, #fbbf24);
  white-space: nowrap;
}
.pa-spotlight-name {
  font-size: 15px;
  font-weight: 900;
  line-height: 1.24;
  color: #fff;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: normal;
  word-break: break-word;
  max-width: 100%;
}
.pa-spotlight-sm .pa-spotlight-name { font-size: 13px; }
.pa-spotlight-lg .pa-spotlight-name { font-size: 18px; }
.pa-spotlight-sub {
  font-size: 12px;
  font-weight: 700;
  line-height: 1.3;
  color: rgba(248, 250, 252, 0.8);
  max-width: 100%;
  word-break: break-word;
}
.pa-spotlight-badge {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 900;
  color: #fef3c7;
  background: rgba(15, 23, 42, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.2);
  white-space: nowrap;
}

/* 960×540 橫向主畫面或矮容器 */
@container party-stage (max-height: 580px) {
  .ps-header {
    padding: 5px var(--ps-safe-top) 5px 10px;
    gap: 4px 8px;
  }
  .ps-main {
    padding: 6px var(--ps-safe-side);
    gap: 6px;
  }
  .ps-center {
    gap: 6px;
  }
  .ps-footer {
    padding: 5px 10px;
  }
  .ps-card {
    padding: 8px 12px;
  }
  .pa-spotlight-hero .pa-spotlight-portrait {
    height: 112px;
    max-width: 128px;
  }
  .pa-spotlight-lg.pa-spotlight-hero .pa-spotlight-portrait {
    height: 132px;
    max-width: 145px;
  }
}

/* 390×844 手機直向或窄容器 */
@container party-stage (max-width: 560px) {
  .ps-header {
    padding: 6px 10px;
    gap: 4px 6px;
  }
  .ps-main {
    padding: 8px 10px;
    gap: 8px;
  }
  .ps-footer {
    padding: 6px 10px;
  }
  .ps-roster-strip {
    flex-wrap: nowrap;
    justify-content: flex-start;
    overflow-x: auto;
  }
  .ps-roster-strip > * {
    flex-shrink: 0;
  }
  .ps-two-col {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }
  .ps-split-stage {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }
  .ps-btn,
  .ps-actions > button {
    min-width: 96px;
    flex: 1 1 auto;
    max-width: 100%;
    padding-left: 10px;
    padding-right: 10px;
  }
  .pa-spotlight-hero {
    flex-direction: row;
    text-align: left;
    justify-content: flex-start;
    padding: 6px 10px;
    gap: 10px;
  }
  .pa-spotlight-hero .pa-spotlight-portrait,
  .pa-spotlight-sm.pa-spotlight-hero .pa-spotlight-portrait,
  .pa-spotlight-lg.pa-spotlight-hero .pa-spotlight-portrait {
    width: 64px;
    max-width: 64px;
    height: 64px;
    flex-shrink: 0;
  }
  .pa-spotlight-hero .pa-spotlight-meta {
    align-items: flex-start;
    flex: 1 1 auto;
    width: auto;
  }
  .pa-spotlight-name {
    font-size: 14px;
  }
  .pa-spotlight-sub {
    font-size: 11px;
  }
}
`

/** 冪等注入共用派對舞台防重疊與角色立繪樣式至 `document.head`。 */
export function ensurePartyStageStyles(): void {
  if (typeof document === 'undefined' || !document.head) return
  if (document.getElementById(STYLE_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = PARTY_STAGE_CSS
  document.head.appendChild(style)
}
