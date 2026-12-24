/**
 * 309-memory-flash 原創高細節向量 SVG 場景庫
 *
 * 所有場景皆以 800×450 向量繪製，無外部圖片或商業 IP。
 * 每道題目的正確答案與高亮框座標（highlight）皆直接由該場景的結構化資料產生，
 * 確保 SVG 畫面與題目答案 100% 吻合。
 */

export interface HighlightRect {
  x: number
  y: number
  w: number
  h: number
}

export interface MemoryQuestionDef {
  id: string
  prompt: string
  options: [string, string, string, string]
  answerIndex: 0 | 1 | 2 | 3
  explanation: string
  highlight: HighlightRect
}

export interface MemorySceneDef {
  id: string
  title: string
  theme: string
  accent: string
  svg: string
  questions: MemoryQuestionDef[]
}

const COLOR_ZH: Record<string, string> = {
  '#ef4444': '紅色',
  '#f97316': '橘色',
  '#f59e0b': '金黃色',
  '#eab308': '黃色',
  '#22c55e': '綠色',
  '#10b981': '薄荷綠',
  '#06b6d4': '青色',
  '#3b82f6': '藍色',
  '#6366f1': '靛藍色',
  '#8b5cf6': '紫色',
  '#ec4899': '粉紅色',
  '#f472b6': '粉紅色',
  '#92400e': '咖啡色',
  '#ffffff': '白色',
  '#334155': '深灰色',
}

function zh(hex: string): string {
  return COLOR_ZH[hex] ?? '彩色'
}

/** 繪製圓形指針壁鐘（回傳 SVG 與精確時間說明） */
function wallClockSvg(cx: number, cy: number, r: number, hour: number, minute: number, rimColor = '#1e293b'): string {
  const ticks = Array.from({ length: 12 }, (_, i) => {
    const ang = (i / 12) * Math.PI * 2 - Math.PI / 2
    const x1 = cx + Math.cos(ang) * (r * 0.78)
    const y1 = cy + Math.sin(ang) * (r * 0.78)
    const x2 = cx + Math.cos(ang) * (r * 0.9)
    const y2 = cy + Math.sin(ang) * (r * 0.9)
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#334155" stroke-width="${i % 3 === 0 ? 3 : 1.6}" stroke-linecap="round"/>`
  }).join('')
  const hAng = (((hour % 12) + minute / 60) / 12) * Math.PI * 2 - Math.PI / 2
  const mAng = (minute / 60) * Math.PI * 2 - Math.PI / 2
  const hx = cx + Math.cos(hAng) * (r * 0.48)
  const hy = cy + Math.sin(hAng) * (r * 0.48)
  const mx = cx + Math.cos(mAng) * (r * 0.72)
  const my = cy + Math.sin(mAng) * (r * 0.72)
  return `
    <g>
      <circle cx="${cx}" cy="${cy + 3}" r="${r + 4}" fill="rgba(15,23,42,0.28)"/>
      <circle cx="${cx}" cy="${cy}" r="${r + 4}" fill="${rimColor}"/>
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="#fffdf7" stroke="#e2e8f0" stroke-width="2"/>
      ${ticks}
      <text x="${cx}" y="${cy - r * 0.56}" text-anchor="middle" font-size="11" font-weight="800" fill="#1e293b">12</text>
      <text x="${cx + r * 0.62}" y="${cy + 4}" text-anchor="middle" font-size="11" font-weight="800" fill="#1e293b">3</text>
      <text x="${cx}" y="${cy + r * 0.69}" text-anchor="middle" font-size="11" font-weight="800" fill="#1e293b">6</text>
      <text x="${cx - r * 0.62}" y="${cy + 4}" text-anchor="middle" font-size="11" font-weight="800" fill="#1e293b">9</text>
      <line x1="${cx}" y1="${cy}" x2="${hx.toFixed(1)}" y2="${hy.toFixed(1)}" stroke="#0f172a" stroke-width="4" stroke-linecap="round"/>
      <line x1="${cx}" y1="${cy}" x2="${mx.toFixed(1)}" y2="${my.toFixed(1)}" stroke="#dc2626" stroke-width="2.6" stroke-linecap="round"/>
      <circle cx="${cx}" cy="${cy}" r="3.6" fill="#0f172a"/>
    </g>`
}

/** 繪製電子數位時鐘 */
function digitalClockSvg(x: number, y: number, w: number, h: number, timeStr: string, bg = '#0f172a', fg = '#38bdf8'): string {
  return `
    <g>
      <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="${bg}" stroke="#475569" stroke-width="3"/>
      <rect x="${x + 5}" y="${y + 5}" width="${w - 10}" height="${h - 10}" rx="6" fill="#020617"/>
      <text x="${x + w / 2}" y="${y + h * 0.66}" text-anchor="middle" font-family="ui-monospace,monospace" font-size="${Math.round(h * 0.52)}" font-weight="900" fill="${fg}" letter-spacing="2">${timeStr}</text>
    </g>`
}

/** 繪製可愛小貓咪（可指定毛色與朝向） */
function cuteCatSvg(cx: number, cy: number, color: string, scale = 1): string {
  return `
    <g transform="translate(${cx},${cy}) scale(${scale})">
      <ellipse cx="0" cy="24" rx="22" ry="7" fill="rgba(15,23,42,0.22)"/>
      <path d="M18 14 Q36 8 30 -8" stroke="${color}" stroke-width="7" stroke-linecap="round" fill="none"/>
      <ellipse cx="0" cy="6" rx="20" ry="18" fill="${color}"/>
      <ellipse cx="0" cy="-16" rx="16" ry="14" fill="${color}"/>
      <polygon points="-13,-24 -8,-40 -1,-28" fill="${color}"/>
      <polygon points="13,-24 8,-40 1,-28" fill="${color}"/>
      <polygon points="-10,-26 -7,-35 -3,-28" fill="#fda4af"/>
      <polygon points="10,-26 7,-35 3,-28" fill="#fda4af"/>
      <circle cx="-6" cy="-17" r="2.6" fill="#0f172a"/>
      <circle cx="6" cy="-17" r="2.6" fill="#0f172a"/>
      <circle cx="-5.2" cy="-17.8" r="0.9" fill="#ffffff"/>
      <circle cx="6.8" cy="-17.8" r="0.9" fill="#ffffff"/>
      <polygon points="0,-13 -3,-10 3,-10" fill="#fb7185"/>
      <line x1="-18" y1="-13" x2="-9" y2="-11" stroke="#334155" stroke-width="1.4"/>
      <line x1="-18" y1="-8" x2="-9" y2="-9" stroke="#334155" stroke-width="1.4"/>
      <line x1="18" y1="-13" x2="9" y2="-11" stroke="#334155" stroke-width="1.4"/>
      <line x1="18" y1="-8" x2="9" y2="-9" stroke="#334155" stroke-width="1.4"/>
      <ellipse cx="-8" cy="21" rx="6" ry="4" fill="#fff7ed"/>
      <ellipse cx="8" cy="21" rx="6" ry="4" fill="#fff7ed"/>
    </g>`
}

/** 繪製簡單的人物上半身／剪影（高辨識度衣著與配件） */
function personSvg(
  cx: number,
  cy: number,
  shirtColor: string,
  opts: { hair?: string; hat?: string; glasses?: boolean; apron?: string; waveRight?: boolean; scale?: number } = {},
): string {
  const s = opts.scale ?? 1
  const hair = opts.hair ?? '#1e293b'
  return `
    <g transform="translate(${cx},${cy}) scale(${s})">
      <ellipse cx="0" cy="48" rx="22" ry="6" fill="rgba(15,23,42,0.16)"/>
      <rect x="-18" y="4" width="36" height="42" rx="14" fill="${shirtColor}"/>
      ${opts.apron ? `<rect x="-13" y="16" width="26" height="30" rx="6" fill="${opts.apron}"/>` : ''}
      ${opts.apron ? `<rect x="-10" y="4" width="4" height="14" fill="${opts.apron}"/><rect x="6" y="4" width="4" height="14" fill="${opts.apron}"/>` : ''}
      ${opts.waveRight ? `<path d="M16 14 L34 -12" stroke="${shirtColor}" stroke-width="10" stroke-linecap="round"/><circle cx="36" cy="-16" r="6" fill="#fed7aa"/>` : ''}
      <circle cx="0" cy="-16" r="18" fill="#fed7aa"/>
      <path d="M-19 -17 Q-18 -38 0 -36 Q18 -38 19 -17 Q14 -24 0 -22 Q-14 -24 -19 -17 Z" fill="${hair}"/>
      ${opts.hat ? `<ellipse cx="0" cy="-29" rx="22" ry="5" fill="${opts.hat}"/><path d="M-15 -29 Q-14 -47 0 -47 Q14 -47 15 -29 Z" fill="${opts.hat}"/>` : ''}
      <circle cx="-6" cy="-15" r="2.2" fill="#0f172a"/>
      <circle cx="6" cy="-15" r="2.2" fill="#0f172a"/>
      ${opts.glasses ? `<circle cx="-6" cy="-15" r="6" fill="none" stroke="#1e293b" stroke-width="2"/><circle cx="6" cy="-15" r="6" fill="none" stroke="#1e293b" stroke-width="2"/><line x1="0" y1="-15" x2="0" y2="-15" stroke="#1e293b" stroke-width="2"/>` : ''}
      <path d="M-5 -7 Q0 -2 5 -7" fill="none" stroke="#9a3412" stroke-width="2" stroke-linecap="round"/>
    </g>`
}

/** 繪製天空浮雲 */
function cloudSvg(cx: number, cy: number, scale = 1, opacity = 0.92): string {
  return `
    <g transform="translate(${cx},${cy}) scale(${scale})" opacity="${opacity}">
      <circle cx="-24" cy="4" r="18" fill="#ffffff"/>
      <circle cx="0" cy="-6" r="24" fill="#ffffff"/>
      <circle cx="26" cy="4" r="17" fill="#ffffff"/>
      <rect x="-26" y="4" width="54" height="18" rx="9" fill="#ffffff"/>
    </g>`
}

/** 繪製五角星 */
function starSvg(cx: number, cy: number, r: number, fill = '#fde047'): string {
  const pts: string[] = []
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.44
    const ang = (i / 10) * Math.PI * 2 - Math.PI / 2
    pts.push(`${(cx + Math.cos(ang) * rad).toFixed(1)},${(cy + Math.sin(ang) * rad).toFixed(1)}`)
  }
  return `<polygon points="${pts.join(' ')}" fill="${fill}"/>`
}

// =========================================================================
// 1. 夜市攤位 night-market
// =========================================================================
function buildNightMarket(): MemorySceneDef {
  const lanternColors = ['#ef4444', '#f59e0b', '#ef4444', '#3b82f6', '#ef4444']
  const skewers = 4
  const clockText = '21:15'
  const apronColor = '#22c55e'
  const bobaCount = 3

  const lanterns = lanternColors
    .map((c, i) => {
      const lx = 95 + i * 152
      const ly = 68 + (i % 2 === 0 ? 6 : 16)
      return `
        <line x1="${lx}" y1="36" x2="${lx}" y2="${ly - 22}" stroke="#fde68a" stroke-width="2"/>
        <ellipse cx="${lx}" cy="${ly}" rx="22" ry="26" fill="${c}" stroke="#7f1d1d" stroke-width="1.5"/>
        <ellipse cx="${lx - 6}" cy="${ly - 7}" rx="6" ry="12" fill="rgba(255,255,255,0.28)"/>
        <rect x="${lx - 9}" y="${ly - 28}" width="18" height="6" rx="2" fill="#facc15"/>
        <rect x="${lx - 9}" y="${ly + 22}" width="18" height="6" rx="2" fill="#facc15"/>
        <line x1="${lx}" y1="${ly + 28}" x2="${lx}" y2="${ly + 42}" stroke="#facc15" stroke-width="3"/>`
    })
    .join('')

  const awningStripes = Array.from({ length: 10 }, (_, i) => {
    const color = i % 2 === 0 ? '#ef4444' : '#fef3c7'
    return `<rect x="${120 + i * 56}" y="142" width="56" height="44" fill="${color}"/>`
  }).join('')

  const skewerItems = Array.from({ length: skewers }, (_, i) => {
    const sx = 240 + i * 32
    return `
      <line x1="${sx}" y1="316" x2="${sx}" y2="258" stroke="#d97706" stroke-width="3"/>
      <circle cx="${sx}" cy="296" r="9" fill="#92400e"/>
      <circle cx="${sx}" cy="280" r="8" fill="#16a34a"/>
      <circle cx="${sx}" cy="265" r="9" fill="#b45309"/>`
  }).join('')

  const bobaCups = Array.from({ length: bobaCount }, (_, i) => {
    const bx = 468 + i * 38
    return `
      <polygon points="${bx},276 ${bx + 26},276 ${bx + 22},316 ${bx + 4},316" fill="#fef3c7" stroke="#92400e" stroke-width="1.5"/>
      <rect x="${bx + 2}" y="286" width="22" height="14" fill="#d97706" opacity="0.65"/>
      <circle cx="${bx + 9}" cy="309" r="3" fill="#1e293b"/>
      <circle cx="${bx + 15}" cy="311" r="3" fill="#1e293b"/>
      <circle cx="${bx + 19}" cy="307" r="3" fill="#1e293b"/>
      <rect x="${bx - 2}" y="271" width="30" height="6" rx="3" fill="#ef4444"/>
      <line x1="${bx + 16}" y1="271" x2="${bx + 20}" y2="248" stroke="#ec4899" stroke-width="4" stroke-linecap="round"/>`
  }).join('')

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450" role="img" aria-label="夜市攤位場景">
    <defs>
      <linearGradient id="mf-nm-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#0f172a"/>
        <stop offset="100%" stop-color="#312e81"/>
      </linearGradient>
      <linearGradient id="mf-nm-ground" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#334155"/>
        <stop offset="100%" stop-color="#1e293b"/>
      </linearGradient>
    </defs>
    <rect width="800" height="450" fill="url(#mf-nm-sky)"/>
    ${starSvg(62, 54, 6)}${starSvg(210, 32, 5)}${starSvg(690, 42, 7)}${starSvg(742, 92, 4)}
    <rect x="0" y="340" width="800" height="110" fill="url(#mf-nm-ground)"/>
    <line x1="0" y1="365" x2="800" y2="365" stroke="#475569" stroke-width="2" stroke-dasharray="18 14"/>
    <!-- 遠處街樓 -->
    <rect x="18" y="130" width="90" height="220" fill="#1e1b4b"/>
    <rect x="34" y="154" width="20" height="26" fill="#fde68a" opacity="0.7"/>
    <rect x="70" y="198" width="20" height="26" fill="#fde68a" opacity="0.5"/>
    <rect x="698" y="116" width="92" height="234" fill="#1e1b4b"/>
    <rect x="716" y="150" width="22" height="26" fill="#38bdf8" opacity="0.55"/>
    <rect x="748" y="210" width="22" height="26" fill="#fde68a" opacity="0.75"/>
    <!-- 燈籠繩與燈籠 -->
    <path d="M0 44 Q400 18 800 44" fill="none" stroke="#94a3b8" stroke-width="3"/>
    ${lanterns}
    <!-- 攤位骨架與招牌 -->
    <rect x="130" y="160" width="540" height="190" fill="#fef3c7"/>
    <rect x="130" y="142" width="16" height="218" fill="#78350f"/>
    <rect x="654" y="142" width="16" height="218" fill="#78350f"/>
    <rect x="150" y="186" width="500" height="48" rx="8" fill="#7f1d1d"/>
    <text x="360" y="219" text-anchor="middle" font-size="28" font-weight="900" fill="#fde047" letter-spacing="4">阿明串燒．珍奶</text>
    ${digitalClockSvg(548, 192, 92, 36, clockText, '#1e293b', '#4ade80')}
    <!-- 遮雨棚 -->
    <clipPath id="mf-nm-awn"><rect x="120" y="142" width="560" height="44" rx="8"/></clipPath>
    <g clip-path="url(#mf-nm-awn)">${awningStripes}</g>
    <!-- 店員 -->
    ${personSvg(392, 266, '#f8fafc', { apron: apronColor, hat: '#ef4444', waveRight: true, scale: 1.05 })}
    <!-- 攤台 -->
    <rect x="126" y="308" width="548" height="72" rx="8" fill="#b45309"/>
    <rect x="126" y="308" width="548" height="16" rx="4" fill="#d97706"/>
    <rect x="158" y="336" width="484" height="30" rx="6" fill="#fef08a" opacity="0.9"/>
    <text x="400" y="357" text-anchor="middle" font-size="18" font-weight="900" fill="#9a3412">現烤多汁・買三送一</text>
    <!-- 烤爐與串燒 -->
    <rect x="208" y="294" width="168" height="22" rx="5" fill="#1e293b"/>
    ${skewerItems}
    <!-- 珍奶杯 -->
    ${bobaCups}
    <!-- 橘貓在右側地上 -->
    ${cuteCatSvg(712, 378, '#f97316', 1.15)}
    <!-- 攤位左側垃圾桶 -->
    <rect x="64" y="336" width="42" height="54" rx="6" fill="#0ea5e9"/>
    <rect x="58" y="330" width="54" height="10" rx="4" fill="#0284c7"/>
  </svg>`

  return {
    id: 'night-market',
    title: '夜市攤位',
    theme: '街道美食',
    accent: '#f59e0b',
    svg,
    questions: [
      {
        id: 'nm-1',
        prompt: '招牌右側的電子時鐘顯示幾點幾分？',
        options: [clockText, '20:45', '21:30', '22:05'],
        answerIndex: 0,
        explanation: `招牌右上電子鐘顯示 ${clockText}。`,
        highlight: { x: 542, y: 186, w: 104, h: 48 },
      },
      {
        id: 'nm-2',
        prompt: '上方掛的 5 顆燈籠中，有幾顆是藍色的？',
        options: ['0 顆', '1 顆', '2 顆', '3 顆'],
        answerIndex: 1,
        explanation: '左數第 4 顆燈籠是藍色的，共 1 顆。',
        highlight: { x: 520, y: 40, w: 62, h: 86 },
      },
      {
        id: 'nm-3',
        prompt: '烤爐上整齊插著幾串烤串？',
        options: ['3 串', `${skewers} 串`, '5 串', '6 串'],
        answerIndex: 1,
        explanation: `烤爐上共有 ${skewers} 串烤串。`,
        highlight: { x: 214, y: 248, w: 152, h: 72 },
      },
      {
        id: 'nm-4',
        prompt: '店員身上穿的是什麼顏色的圍裙？',
        options: ['藍色', '黃色', zh(apronColor), '紫色'],
        answerIndex: 2,
        explanation: `店員穿著${zh(apronColor)}圍裙。`,
        highlight: { x: 360, y: 266, w: 66, h: 52 },
      },
      {
        id: 'nm-5',
        prompt: '畫面右下角的地上蹲著哪隻動物？',
        options: ['橘貓', '白狗', '兔子', '企鵝'],
        answerIndex: 0,
        explanation: '攤位右下側蹲著一隻可愛的橘貓。',
        highlight: { x: 670, y: 328, w: 94, h: 90 },
      },
    ],
  }
}

// =========================================================================
// 2. 咖啡廳窗邊 cafe-window
// =========================================================================
function buildCafeWindow(): MemorySceneDef {
  const hour = 3
  const minute = 20
  const cupCount = 2
  const sofaColor = '#10b981'
  const mugColor = '#ef4444'

  const rainDrops = Array.from({ length: 14 }, (_, i) => {
    const rx = 128 + ((i * 31) % 210)
    const ry = 88 + ((i * 53) % 165)
    return `<line x1="${rx}" y1="${ry}" x2="${rx - 6}" y2="${ry + 18}" stroke="#bae6fd" stroke-width="2.4" stroke-linecap="round"/>`
  }).join('')

  const cups = Array.from({ length: cupCount }, (_, i) => {
    const cx = 365 + i * 74
    const col = i === 0 ? mugColor : '#ffffff'
    return `
      <rect x="${cx}" y="274" width="38" height="32" rx="7" fill="${col}" stroke="#334155" stroke-width="2"/>
      <path d="M${cx + 38} 282 Q${cx + 50} 290 ${cx + 38} 298" fill="none" stroke="${col}" stroke-width="5"/>
      <ellipse cx="${cx + 19}" cy="308" rx="28" ry="5" fill="#e2e8f0"/>
      <path d="M${cx + 12} 268 Q${cx + 8} 256 ${cx + 14} 248" fill="none" stroke="#94a3b8" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M${cx + 24} 268 Q${cx + 28} 256 ${cx + 22} 248" fill="none" stroke="#94a3b8" stroke-width="2.2" stroke-linecap="round"/>`
  }).join('')

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450" role="img" aria-label="咖啡廳窗邊場景">
    <defs>
      <linearGradient id="mf-cf-wall" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#fef3c7"/>
        <stop offset="100%" stop-color="#fde68a"/>
      </linearGradient>
      <linearGradient id="mf-cf-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#334155"/>
        <stop offset="100%" stop-color="#64748b"/>
      </linearGradient>
    </defs>
    <rect width="800" height="450" fill="url(#mf-cf-wall)"/>
    <!-- 木地板 -->
    <rect x="0" y="348" width="800" height="102" fill="#b45309"/>
    <line x1="0" y1="378" x2="800" y2="378" stroke="#92400e" stroke-width="2"/>
    <line x1="0" y1="412" x2="800" y2="412" stroke="#92400e" stroke-width="2"/>
    <!-- 窗戶（雨天） -->
    <rect x="108" y="66" width="248" height="202" rx="12" fill="url(#mf-cf-sky)" stroke="#78350f" stroke-width="10"/>
    ${cloudSvg(190, 114, 0.85, 0.72)}
    ${cloudSvg(282, 128, 0.7, 0.65)}
    ${rainDrops}
    <line x1="232" y1="66" x2="232" y2="268" stroke="#78350f" stroke-width="8"/>
    <line x1="108" y1="168" x2="356" y2="168" stroke="#78350f" stroke-width="8"/>
    <!-- 壁鐘 -->
    ${wallClockSvg(472, 122, 46, hour, minute, '#78350f')}
    <!-- 掛畫：富士山雪峰 -->
    <rect x="572" y="74" width="142" height="104" rx="8" fill="#fefce8" stroke="#78350f" stroke-width="8"/>
    <rect x="580" y="82" width="126" height="88" fill="#bae6fd"/>
    <circle cx="678" cy="108" r="14" fill="#ef4444"/>
    <polygon points="586,170 638,104 690,170" fill="#3b82f6"/>
    <polygon points="622,124 638,104 654,124 646,120 638,128 630,120" fill="#ffffff"/>
    <!-- 吊燈 -->
    <line x1="422" y1="0" x2="422" y2="48" stroke="#1e293b" stroke-width="3"/>
    <path d="M388 74 Q422 36 456 74 Z" fill="#f59e0b"/>
    <!-- 薄荷綠沙發 -->
    <rect x="92" y="276" width="190" height="84" rx="20" fill="${sofaColor}"/>
    <rect x="82" y="314" width="210" height="58" rx="16" fill="#059669"/>
    <rect x="122" y="294" width="52" height="44" rx="10" fill="#fbbf24"/>
    <!-- 咖啡桌 -->
    <rect x="314" y="308" width="224" height="18" rx="8" fill="#78350f"/>
    <rect x="336" y="326" width="16" height="72" fill="#78350f"/>
    <rect x="502" y="326" width="16" height="72" fill="#78350f"/>
    <!-- 咖啡杯與草莓蛋糕 -->
    ${cups}
    <polygon points="282,306 320,306 312,282 288,282" fill="#fbcfe8" stroke="#9d174d" stroke-width="1.5"/>
    <rect x="284" y="292" width="32" height="6" fill="#ffffff"/>
    <circle cx="300" cy="276" r="7" fill="#ef4444"/>
    <!-- 右側綠色盆栽 -->
    <polygon points="622,340 676,340 666,396 632,396" fill="#c2410c"/>
    <ellipse cx="649" cy="300" rx="16" ry="42" fill="#16a34a" transform="rotate(-22 649 300)"/>
    <ellipse cx="649" cy="300" rx="16" ry="42" fill="#22c55e" transform="rotate(20 649 300)"/>
    <ellipse cx="649" cy="288" rx="14" ry="42" fill="#15803d"/>
    <!-- 黑貓在沙發旁邊地板 -->
    ${cuteCatSvg(578, 372, '#334155', 0.95)}
    <text x="649" y="198" text-anchor="middle" font-size="14" font-weight="800" fill="#78350f">雪峰晨曦</text>
  </svg>`

  return {
    id: 'cafe-window',
    title: '咖啡廳窗邊',
    theme: '日常休憩',
    accent: '#10b981',
    svg,
    questions: [
      {
        id: 'cf-1',
        prompt: '牆上的圓形壁鐘現在是幾點幾分？',
        options: ['3:20', '2:40', '4:15', '3:50'],
        answerIndex: 0,
        explanation: '時針指向 3 點多、分針指向 4（20 分），是 3:20。',
        highlight: { x: 420, y: 70, w: 104, h: 104 },
      },
      {
        id: 'cf-2',
        prompt: '窗戶外面是什麼天氣？',
        options: ['大太陽晴天', '下雪天', '下雨天', '彩虹天'],
        answerIndex: 2,
        explanation: '窗外是烏雲與斜落的雨滴，代表下雨天。',
        highlight: { x: 108, y: 66, w: 248, h: 202 },
      },
      {
        id: 'cf-3',
        prompt: '牆上掛畫裡畫的是什麼景色？',
        options: ['向日葵花田', '雪頂高山與紅日', '海洋帆船', '夜空彎月'],
        answerIndex: 1,
        explanation: '右上角掛畫是藍色雪頂高山與紅太陽。',
        highlight: { x: 568, y: 70, w: 150, h: 112 },
      },
      {
        id: 'cf-4',
        prompt: '咖啡桌上左邊的馬克杯是什麼顏色？',
        options: [zh(mugColor), '藍色', '黃色', '紫色'],
        answerIndex: 0,
        explanation: `桌面左側馬克杯是${zh(mugColor)}，右側是白色。`,
        highlight: { x: 356, y: 262, w: 62, h: 52 },
      },
      {
        id: 'cf-5',
        prompt: '店裡左側的大沙發主要是什麼顏色？',
        options: ['咖啡色', '橘色', '紫色', zh(sofaColor)],
        answerIndex: 3,
        explanation: `左側大沙發是${zh(sofaColor)}，放著黃色抱枕。`,
        highlight: { x: 80, y: 274, w: 214, h: 100 },
      },
    ],
  }
}

// =========================================================================
// 3. 露營營火 camping-fire
// =========================================================================
function buildCampingFire(): MemorySceneDef {
  const tentColors = ['#f59e0b', '#3b82f6']
  const flagCount = 5
  const chairCount = 2
  const flagPalette = ['#ef4444', '#facc15', '#22c55e', '#38bdf8', '#ec4899']

  const flags = Array.from({ length: flagCount }, (_, i) => {
    const fx = 235 + i * 68
    return `<polygon points="${fx},182 ${fx + 42},186 ${fx + 18},224" fill="${flagPalette[i]}"/>`
  }).join('')

  const chairs = Array.from({ length: chairCount }, (_, i) => {
    const cx = i === 0 ? 276 : 510
    return `
      <line x1="${cx - 18}" y1="362" x2="${cx + 18}" y2="394" stroke="#cbd5e1" stroke-width="5"/>
      <line x1="${cx + 18}" y1="362" x2="${cx - 18}" y2="394" stroke="#cbd5e1" stroke-width="5"/>
      <rect x="${cx - 22}" y="330" width="44" height="32" rx="6" fill="#06b6d4"/>`
  }).join('')

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450" role="img" aria-label="露營營火場景">
    <defs>
      <linearGradient id="mf-cp-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#020617"/>
        <stop offset="65%" stop-color="#1e1b4b"/>
        <stop offset="100%" stop-color="#312e81"/>
      </linearGradient>
    </defs>
    <rect width="800" height="450" fill="url(#mf-cp-sky)"/>
    <!-- 星空與左上彎月 -->
    <circle cx="118" cy="76" r="34" fill="#fef08a"/>
    <circle cx="134" cy="68" r="29" fill="#0c102e"/>
    ${starSvg(248, 52, 6)}${starSvg(356, 86, 5)}${starSvg(486, 44, 7)}${starSvg(612, 72, 5)}${starSvg(712, 50, 6)}${starSvg(680, 128, 4)}
    <!-- 遠山 -->
    <polygon points="0,310 180,196 360,310" fill="#1e293b"/>
    <polygon points="240,310 470,174 700,310" fill="#0f172a"/>
    <polygon points="560,310 730,206 800,310" fill="#1e293b"/>
    <!-- 草地 -->
    <rect x="0" y="302" width="800" height="148" fill="#14532d"/>
    <ellipse cx="400" cy="368" rx="92" ry="30" fill="#f59e0b" opacity="0.24"/>
    <!-- 彩旗繩 -->
    <path d="M180 180 Q400 202 620 180" fill="none" stroke="#e2e8f0" stroke-width="2.5"/>
    ${flags}
    <!-- 左側金黃色帳篷 -->
    <polygon points="78,342 162,216 246,342" fill="${tentColors[0]}" stroke="#92400e" stroke-width="2"/>
    <polygon points="142,342 162,262 184,342" fill="#451a03"/>
    <!-- 右側藍色帳篷 -->
    <polygon points="564,342 648,224 732,342" fill="${tentColors[1]}" stroke="#1e3a8a" stroke-width="2"/>
    <polygon points="628,342 648,270 668,342" fill="#172554"/>
    <!-- 松樹與貓頭鷹 -->
    <rect x="34" y="294" width="16" height="44" fill="#78350f"/>
    <polygon points="42,174 4,296 80,296" fill="#15803d"/>
    <polygon points="42,148 14,234 70,234" fill="#16a34a"/>
    <rect x="742" y="274" width="18" height="62" fill="#78350f"/>
    <polygon points="751,164 706,280 796,280" fill="#15803d"/>
    <!-- 折疊椅 -->
    ${chairs}
    <!-- 營火 -->
    <rect x="364" y="362" width="72" height="14" rx="6" fill="#78350f" transform="rotate(-14 400 369)"/>
    <rect x="364" y="362" width="72" height="14" rx="6" fill="#92400e" transform="rotate(14 400 369)"/>
    <path d="M400 286 Q436 322 424 364 Q400 374 376 364 Q364 322 400 286 Z" fill="#f97316"/>
    <path d="M400 310 Q422 334 414 362 Q400 368 386 362 Q378 334 400 310 Z" fill="#fde047"/>
    <!-- 紅色提燈 -->
    <rect x="444" y="346" width="24" height="32" rx="5" fill="#ef4444"/>
    <rect x="448" y="352" width="16" height="18" rx="3" fill="#fef08a"/>
  </svg>`

  return {
    id: 'camping-fire',
    title: '露營營火',
    theme: '戶外探險',
    accent: '#f97316',
    svg,
    questions: [
      {
        id: 'cp-1',
        prompt: '畫面中共有幾頂帳篷？',
        options: ['1 頂', '2 頂', '3 頂', '4 頂'],
        answerIndex: 1,
        explanation: '左右兩側各有一頂，共 2 頂帳篷。',
        highlight: { x: 74, y: 210, w: 664, h: 138 },
      },
      {
        id: 'cp-2',
        prompt: '右邊那頂帳篷是什麼顏色？',
        options: ['紅色', '紫色', '藍色', '綠色'],
        answerIndex: 2,
        explanation: '右側帳篷是藍色，左側是金黃色。',
        highlight: { x: 560, y: 220, w: 176, h: 128 },
      },
      {
        id: 'cp-3',
        prompt: '營火上方繩子共掛了幾面三角形彩旗？',
        options: ['3 面', '4 面', `${flagCount} 面`, '6 面'],
        answerIndex: 2,
        explanation: `彩旗繩上依序掛著 ${flagCount} 面彩色三角旗。`,
        highlight: { x: 228, y: 176, w: 342, h: 56 },
      },
      {
        id: 'cp-4',
        prompt: '彎月位在夜空的哪一側？',
        options: ['左上角', '正上方', '右上角', '右下角'],
        answerIndex: 0,
        explanation: '黃色彎月位於畫面左上角的夜空。',
        highlight: { x: 76, y: 34, w: 84, h: 84 },
      },
      {
        id: 'cp-5',
        prompt: '營火旁邊放著什麼顏色的手提露營燈？',
        options: ['綠色', '藍色', '白色', '紅色'],
        answerIndex: 3,
        explanation: '營火右前方地上放著一盞紅色提燈。',
        highlight: { x: 438, y: 340, w: 36, h: 44 },
      },
    ],
  }
}

// =========================================================================
// 4. 海邊沙灘 beach-shore
// =========================================================================
function buildBeachShore(): MemorySceneDef {
  const seagulls = 3
  const surfboardColor = '#ec4899'
  const signTemp = '32°C'

  const birds = Array.from({ length: seagulls }, (_, i) => {
    const bx = 240 + i * 76
    const by = 82 + (i % 2) * 26
    return `<path d="M${bx - 16} ${by} Q${bx - 8} ${by - 12} ${bx} ${by} Q${bx + 8} ${by - 12} ${bx + 16} ${by}" fill="none" stroke="#1e293b" stroke-width="3" stroke-linecap="round"/>`
  }).join('')

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450" role="img" aria-label="海邊沙灘場景">
    <defs>
      <linearGradient id="mf-bs-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#0ea5e9"/>
        <stop offset="100%" stop-color="#bae6fd"/>
      </linearGradient>
      <linearGradient id="mf-bs-sea" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#0284c7"/>
        <stop offset="100%" stop-color="#38bdf8"/>
      </linearGradient>
    </defs>
    <rect width="800" height="450" fill="url(#mf-bs-sky)"/>
    <circle cx="676" cy="78" r="42" fill="#fde047"/>
    ${cloudSvg(130, 82, 0.9)}
    ${birds}
    <!-- 海面與波浪 -->
    <rect x="0" y="210" width="800" height="92" fill="url(#mf-bs-sea)"/>
    <path d="M0 296 Q120 282 240 296 T480 296 T720 296 T840 296 L840 318 L0 318 Z" fill="#e0f2fe"/>
    <!-- 遠方燈塔小島 -->
    <ellipse cx="102" cy="212" rx="68" ry="18" fill="#15803d"/>
    <rect x="88" y="138" width="26" height="68" fill="#ffffff"/>
    <rect x="88" y="156" width="26" height="16" fill="#ef4444"/>
    <rect x="88" y="182" width="26" height="12" fill="#ef4444"/>
    <polygon points="82,138 101,116 120,138" fill="#ef4444"/>
    <!-- 沙灘 -->
    <rect x="0" y="302" width="800" height="148" fill="#fde68a"/>
    <ellipse cx="420" cy="396" rx="340" ry="30" fill="#fcd34d" opacity="0.5"/>
    <!-- 遮陽傘（紅白相間） -->
    <line x1="258" y1="240" x2="258" y2="386" stroke="#78350f" stroke-width="8"/>
    <path d="M168 258 Q258 176 348 258 Z" fill="#ef4444"/>
    <path d="M218 258 Q258 186 298 258 Z" fill="#ffffff"/>
    <!-- 沙灘球 -->
    <circle cx="388" cy="382" r="24" fill="#ffffff" stroke="#334155" stroke-width="1.5"/>
    <path d="M388 358 A24 24 0 0 1 412 382 L388 382 Z" fill="#ef4444"/>
    <path d="M388 406 A24 24 0 0 1 364 382 L388 382 Z" fill="#3b82f6"/>
    <!-- 衝浪板 -->
    <ellipse cx="520" cy="322" rx="22" ry="68" fill="${surfboardColor}" transform="rotate(14 520 322)" stroke="#831843" stroke-width="2"/>
    <line x1="534" y1="262" x2="506" y2="382" stroke="#fde047" stroke-width="6"/>
    <!-- 木牌氣溫告示 -->
    <rect x="652" y="318" width="12" height="78" fill="#78350f"/>
    <rect x="608" y="278" width="100" height="46" rx="8" fill="#fef3c7" stroke="#92400e" stroke-width="4"/>
    <text x="658" y="309" text-anchor="middle" font-size="24" font-weight="900" fill="#dc2626">${signTemp}</text>
    <!-- 紅色小螃蟹 -->
    <ellipse cx="146" cy="396" rx="18" ry="12" fill="#ef4444"/>
    <circle cx="138" cy="380" r="3.5" fill="#ef4444"/><circle cx="154" cy="380" r="3.5" fill="#ef4444"/>
    <path d="M128 394 Q112 382 122 372" fill="none" stroke="#ef4444" stroke-width="6" stroke-linecap="round"/>
    <path d="M164 394 Q180 382 170 372" fill="none" stroke="#ef4444" stroke-width="6" stroke-linecap="round"/>
  </svg>`

  return {
    id: 'beach-shore',
    title: '海邊沙灘',
    theme: '夏日海風',
    accent: '#0ea5e9',
    svg,
    questions: [
      {
        id: 'bs-1',
        prompt: '天空中總共飛著幾隻海鷗？',
        options: ['2 隻', `${seagulls} 隻`, '4 隻', '5 隻'],
        answerIndex: 1,
        explanation: `海面上空飛著 ${seagulls} 隻黑色剪影海鷗。`,
        highlight: { x: 214, y: 66, w: 204, h: 60 },
      },
      {
        id: 'bs-2',
        prompt: '插在沙灘上的衝浪板是什麼顏色？',
        options: [zh(surfboardColor), '綠色', '紫色', '深灰色'],
        answerIndex: 0,
        explanation: `衝浪板主色為${zh(surfboardColor)}，中間有黃色直條。`,
        highlight: { x: 482, y: 248, w: 78, h: 148 },
      },
      {
        id: 'bs-3',
        prompt: '右側木牌上寫著今日氣溫是幾度？',
        options: ['28°C', '30°C', signTemp, '35°C'],
        answerIndex: 2,
        explanation: `右側木牌顯示氣溫為 ${signTemp}。`,
        highlight: { x: 602, y: 272, w: 112, h: 58 },
      },
      {
        id: 'bs-4',
        prompt: '遠方海中的小島上有什麼建築？',
        options: ['風車', '燈塔', '城堡', '摩天輪'],
        answerIndex: 1,
        explanation: '左後方海中小島上矗立著一座紅白條紋燈塔。',
        highlight: { x: 60, y: 112, w: 84, h: 108 },
      },
      {
        id: 'bs-5',
        prompt: '沙灘左下角爬著哪種紅色海洋生物？',
        options: ['海星', '烏龜', '章魚', '螃蟹'],
        answerIndex: 3,
        explanation: '沙灘左下角有一隻舉著大螯的紅色小螃蟹。',
        highlight: { x: 106, y: 364, w: 80, h: 50 },
      },
    ],
  }
}

// =========================================================================
// 5. 捷運車廂 metro-car
// =========================================================================
function buildMetroCar(): MemorySceneDef {
  const handleColors = ['#facc15', '#facc15', '#ec4899', '#facc15', '#facc15']
  const nextStation = '淡水站'
  const clockText = '18:40'
  const seatColor = '#2563eb'

  const handles = handleColors
    .map((c, i) => {
      const hx = 172 + i * 114
      return `
        <line x1="${hx}" y1="108" x2="${hx}" y2="146" stroke="#64748b" stroke-width="4"/>
        <circle cx="${hx}" cy="162" r="17" fill="none" stroke="${c}" stroke-width="7"/>`
    })
    .join('')

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450" role="img" aria-label="捷運車廂場景">
    <rect width="800" height="450" fill="#e2e8f0"/>
    <!-- 天花板與扶手桿 -->
    <rect x="0" y="0" width="800" height="84" fill="#f8fafc"/>
    <rect x="140" y="22" width="520" height="32" rx="16" fill="#0f172a"/>
    <text x="356" y="45" text-anchor="middle" font-size="20" font-weight="900" fill="#4ade80">下一站：${nextStation}</text>
    ${digitalClockSvg(516, 20, 108, 36, clockText, '#1e293b', '#38bdf8')}
    <!-- 車窗與車外夜景 -->
    <rect x="52" y="136" width="214" height="126" rx="14" fill="#1e3a8a" stroke="#94a3b8" stroke-width="8"/>
    <rect x="534" y="136" width="214" height="126" rx="14" fill="#1e3a8a" stroke="#94a3b8" stroke-width="8"/>
    <!-- 車門 -->
    <rect x="316" y="114" width="168" height="248" rx="8" fill="#cbd5e1" stroke="#64748b" stroke-width="4"/>
    <line x1="400" y1="114" x2="400" y2="362" stroke="#475569" stroke-width="4"/>
    <rect x="330" y="136" width="58" height="114" rx="6" fill="#0f172a"/>
    <rect x="412" y="136" width="58" height="114" rx="6" fill="#0f172a"/>
    <!-- 扶手橫桿與吊環 -->
    <line x1="60" y1="108" x2="740" y2="108" stroke="#94a3b8" stroke-width="10"/>
    ${handles}
    <!-- 地板 -->
    <rect x="0" y="362" width="800" height="88" fill="#94a3b8"/>
    <line x1="0" y1="362" x2="800" y2="362" stroke="#facc15" stroke-width="6"/>
    <!-- 藍色長座椅 -->
    <rect x="36" y="294" width="256" height="68" rx="10" fill="${seatColor}"/>
    <rect x="508" y="294" width="256" height="68" rx="10" fill="${seatColor}"/>
    <!-- 三位乘客 -->
    ${personSvg(124, 266, '#f97316', { glasses: true, hair: '#451a03' })}
    ${personSvg(222, 266, '#a855f7', { hat: '#facc15' })}
    ${personSvg(632, 266, '#10b981', { hair: '#1e293b' })}
  </svg>`

  return {
    id: 'metro-car',
    title: '捷運車廂',
    theme: '城市交通',
    accent: '#3b82f6',
    svg,
    questions: [
      {
        id: 'mt-1',
        prompt: '上方跑馬燈顯示的下一站是哪一站？',
        options: ['台北車站', nextStation, '信義安和', '西門站'],
        answerIndex: 1,
        explanation: `車廂上方電子看板顯示「下一站：${nextStation}」。`,
        highlight: { x: 140, y: 18, w: 368, h: 42 },
      },
      {
        id: 'mt-2',
        prompt: '上方電子鐘顯示幾點幾分？',
        options: [clockText, '18:10', '19:20', '17:40'],
        answerIndex: 0,
        explanation: `上方電子時鐘顯示 ${clockText}。`,
        highlight: { x: 510, y: 16, w: 120, h: 44 },
      },
      {
        id: 'mt-3',
        prompt: '5 個圓形吊環中，只有第幾個是粉紅色的？',
        options: ['第 1 個', '第 2 個', '第 3 個', '第 5 個'],
        answerIndex: 2,
        explanation: '正中央（左數第 3 個）吊環是粉紅色，其餘都是黃色。',
        highlight: { x: 374, y: 132, w: 52, h: 56 },
      },
      {
        id: 'mt-4',
        prompt: '車廂裡總共坐著幾位乘客？',
        options: ['2 位', '3 位', '4 位', '5 位'],
        answerIndex: 1,
        explanation: '左側坐 2 位、右側坐 1 位，共 3 位乘客。',
        highlight: { x: 84, y: 214, w: 590, h: 124 },
      },
      {
        id: 'mt-5',
        prompt: '戴黃色帽子的乘客穿著什麼顏色的上衣？',
        options: ['橘色', '綠色', '藍色', '紫色'],
        answerIndex: 3,
        explanation: '左側靠門那位戴黃帽的乘客穿著紫色上衣。',
        highlight: { x: 192, y: 214, w: 62, h: 108 },
      },
    ],
  }
}

// =========================================================================
// 6. 客廳派對 living-party
// =========================================================================
function buildLivingParty(): MemorySceneDef {
  const candles = 5
  const balloonColors = ['#ef4444', '#3b82f6', '#facc15', '#ec4899']
  const hour = 8
  const minute = 0

  const balloons = balloonColors
    .map((c, i) => {
      const bx = 94 + i * 62 + (i >= 2 ? 390 : 0)
      const by = 114 + (i % 2) * 26
      return `
        <line x1="${bx}" y1="${by + 28}" x2="${bx}" y2="${by + 96}" stroke="#cbd5e1" stroke-width="2"/>
        <ellipse cx="${bx}" cy="${by}" rx="22" ry="28" fill="${c}"/>
        <ellipse cx="${bx - 7}" cy="${by - 9}" rx="5" ry="10" fill="rgba(255,255,255,0.34)"/>`
    })
    .join('')

  const candleItems = Array.from({ length: candles }, (_, i) => {
    const cx = 352 + i * 24
    return `
      <rect x="${cx - 4}" y="226" width="8" height="30" rx="2" fill="${i % 2 === 0 ? '#38bdf8' : '#f472b6'}"/>
      <ellipse cx="${cx}" cy="218" rx="4.5" ry="7" fill="#fde047"/>`
  }).join('')

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450" role="img" aria-label="客廳派對場景">
    <rect width="800" height="450" fill="#312e81"/>
    <rect x="0" y="340" width="800" height="110" fill="#7c2d12"/>
    <!-- 圓形牆鐘 -->
    ${wallClockSvg(400, 108, 44, hour, minute, '#f59e0b')}
    <!-- 彩旗與氣球 -->
    <path d="M20 40 Q400 94 780 40" fill="none" stroke="#fef08a" stroke-width="3"/>
    <polygon points="100,52 132,58 112,92" fill="#ef4444"/>
    <polygon points="180,62 212,66 194,102" fill="#22c55e"/>
    <polygon points="270,68 302,70 286,106" fill="#38bdf8"/>
    <polygon points="500,68 532,66 516,104" fill="#facc15"/>
    <polygon points="590,62 622,58 606,96" fill="#ec4899"/>
    <polygon points="680,52 712,46 698,84" fill="#a855f7"/>
    ${balloons}
    <!-- 生日蛋糕與桌子 -->
    <rect x="276" y="316" width="248" height="20" rx="8" fill="#fef3c7"/>
    <rect x="306" y="336" width="16" height="62" fill="#fde68a"/>
    <rect x="478" y="336" width="16" height="62" fill="#fde68a"/>
    <rect x="330" y="256" width="140" height="60" rx="10" fill="#fbcfe8"/>
    <rect x="330" y="282" width="140" height="12" fill="#f472b6"/>
    ${candleItems}
    <!-- 左右禮盒 -->
    <rect x="114" y="324" width="68" height="64" rx="8" fill="#ef4444"/>
    <rect x="142" y="324" width="12" height="64" fill="#fde047"/>
    <rect x="114" y="350" width="68" height="12" fill="#fde047"/>
    <rect x="614" y="316" width="76" height="72" rx="8" fill="#22c55e"/>
    <rect x="646" y="316" width="12" height="72" fill="#f472b6"/>
    <rect x="614" y="346" width="76" height="12" fill="#f472b6"/>
    <!-- 白色小貓 -->
    ${cuteCatSvg(224, 368, '#ffffff', 0.9)}
  </svg>`

  return {
    id: 'living-party',
    title: '客廳派對',
    theme: '節慶聚會',
    accent: '#ec4899',
    svg,
    questions: [
      {
        id: 'lp-1',
        prompt: '生日蛋糕上總共插著幾根點燃的蠟燭？',
        options: ['3 根', '4 根', `${candles} 根`, '6 根'],
        answerIndex: 2,
        explanation: `粉紅生日蛋糕上共有 ${candles} 根蠟燭。`,
        highlight: { x: 334, y: 206, w: 132, h: 58 },
      },
      {
        id: 'lp-2',
        prompt: '牆上的圓形時鐘顯示幾點整？',
        options: ['7:00', '8:00', '9:00', '10:00'],
        answerIndex: 1,
        explanation: '時針指 8、分針指 12，是 8:00。',
        highlight: { x: 350, y: 58, w: 100, h: 100 },
      },
      {
        id: 'lp-3',
        prompt: '現場總共飄著幾顆氣球？',
        options: ['2 顆', '3 顆', `${balloonColors.length} 顆`, '6 顆'],
        answerIndex: 2,
        explanation: `左右各 2 顆，共有 ${balloonColors.length} 顆氣球。`,
        highlight: { x: 64, y: 80, w: 636, h: 112 },
      },
      {
        id: 'lp-4',
        prompt: '畫面右下方綠色禮盒綁著什麼顏色的緞帶？',
        options: ['粉紅色', '黃色', '白色', '藍色'],
        answerIndex: 0,
        explanation: '右側綠色禮盒綁著粉紅色十字緞帶。',
        highlight: { x: 608, y: 310, w: 88, h: 84 },
      },
      {
        id: 'lp-5',
        prompt: '紅禮盒旁邊蹲著什麼顏色的貓咪？',
        options: ['橘色', '黑色', '白色', '棕色'],
        answerIndex: 2,
        explanation: '左側紅禮盒旁蹲著一隻白色小貓。',
        highlight: { x: 188, y: 320, w: 72, h: 78 },
      },
    ],
  }
}

// =========================================================================
// 7. 書桌角落 desk-corner
// =========================================================================
function buildDeskCorner(): MemorySceneDef {
  const penCount = 4
  const clockText = '23:05'
  const lampColor = '#facc15'
  const noteColor = '#ec4899'

  const pens = ['#ef4444', '#3b82f6', '#22c55e', '#f59e0b']
    .slice(0, penCount)
    .map((c, i) => `<rect x="${560 + i * 10}" y="${224 + (i % 2) * 8}" width="7" height="58" rx="3" fill="${c}"/>`)
    .join('')

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450" role="img" aria-label="書桌角落場景">
    <rect width="800" height="450" fill="#fef3c7"/>
    <!-- 軟木公佈欄 -->
    <rect x="276" y="42" width="248" height="114" rx="10" fill="#d97706" stroke="#78350f" stroke-width="6"/>
    <rect x="304" y="64" width="64" height="54" fill="${noteColor}" transform="rotate(-4 336 91)"/>
    <rect x="424" y="68" width="64" height="54" fill="#bae6fd" transform="rotate(5 456 95)"/>
    <circle cx="336" cy="70" r="4" fill="#dc2626"/>
    <circle cx="456" cy="74" r="4" fill="#2563eb"/>
    <!-- 桌面 -->
    <rect x="0" y="308" width="800" height="142" fill="#92400e"/>
    <rect x="0" y="302" width="800" height="16" fill="#b45309"/>
    <!-- 檯燈 -->
    <rect x="92" y="286" width="86" height="18" rx="6" fill="#334155"/>
    <line x1="134" y1="286" x2="108" y2="174" stroke="#475569" stroke-width="10"/>
    <line x1="108" y1="174" x2="196" y2="136" stroke="#475569" stroke-width="10"/>
    <path d="M168 158 L226 116 L246 154 L182 184 Z" fill="${lampColor}"/>
    <!-- 筆電螢幕顯示時間 -->
    <rect x="282" y="180" width="236" height="122" rx="10" fill="#1e293b"/>
    <rect x="294" y="192" width="212" height="98" rx="6" fill="#0f172a"/>
    <text x="400" y="250" text-anchor="middle" font-family="ui-monospace,monospace" font-size="40" font-weight="900" fill="#38bdf8">${clockText}</text>
    <rect x="250" y="298" width="300" height="12" rx="6" fill="#94a3b8"/>
    <!-- 筆筒 -->
    ${pens}
    <rect x="552" y="256" width="52" height="50" rx="8" fill="#6366f1"/>
    <!-- 一疊三本書 -->
    <rect x="634" y="276" width="122" height="28" rx="5" fill="#22c55e"/>
    <rect x="642" y="248" width="108" height="28" rx="5" fill="#3b82f6"/>
    <rect x="650" y="220" width="96" height="28" rx="5" fill="#ef4444"/>
    <!-- 仙人掌小盆栽 -->
    <polygon points="184,268 232,268 224,306 192,306" fill="#f97316"/>
    <rect x="196" y="218" width="24" height="52" rx="12" fill="#16a34a"/>
    <rect x="180" y="236" width="18" height="10" rx="5" fill="#16a34a"/>
    <rect x="218" y="232" width="18" height="10" rx="5" fill="#16a34a"/>
  </svg>`

  return {
    id: 'desk-corner',
    title: '書桌角落',
    theme: '學習生活',
    accent: '#6366f1',
    svg,
    questions: [
      {
        id: 'dk-1',
        prompt: '筆記型電腦螢幕顯示幾點幾分？',
        options: ['22:15', clockText, '23:35', '00:05'],
        answerIndex: 1,
        explanation: `筆電螢幕中央顯示時間 ${clockText}。`,
        highlight: { x: 288, y: 186, w: 224, h: 110 },
      },
      {
        id: 'dk-2',
        prompt: '筆筒裡面總共插著幾枝筆？',
        options: ['2 枝', '3 枝', `${penCount} 枝`, '5 枝'],
        answerIndex: 2,
        explanation: `靛藍色筆筒裡插著紅、藍、綠、橘共 ${penCount} 枝筆。`,
        highlight: { x: 546, y: 216, w: 66, h: 94 },
      },
      {
        id: 'dk-3',
        prompt: '右側疊在一起的三本書，最上面那本是什麼顏色？',
        options: ['紅色', '藍色', '綠色', '黃色'],
        answerIndex: 0,
        explanation: '書疊由下到上依序是綠、藍、紅，最上面是紅色。',
        highlight: { x: 644, y: 216, w: 108, h: 36 },
      },
      {
        id: 'dk-4',
        prompt: '左邊這盞檯燈的燈罩是什麼顏色？',
        options: ['藍色', '綠色', '白色', '黃色'],
        answerIndex: 3,
        explanation: '書桌左側檯燈有著醒目的黃色燈罩。',
        highlight: { x: 162, y: 112, w: 88, h: 78 },
      },
      {
        id: 'dk-5',
        prompt: '牆上公佈欄左邊的便條紙是什麼顏色？',
        options: ['綠色', '白色', zh(noteColor), '紫色'],
        answerIndex: 2,
        explanation: `公佈欄左側是${zh(noteColor)}便條紙，右側是淺藍色。`,
        highlight: { x: 298, y: 58, w: 76, h: 66 },
      },
    ],
  }
}

// =========================================================================
// 8. 公園野餐 park-picnic
// =========================================================================
function buildParkPicnic(): MemorySceneDef {
  const apples = 3
  const kiteColor = '#8b5cf6'

  const appleItems = Array.from({ length: apples }, (_, i) => {
    const ax = 368 + i * 28
    return `
      <circle cx="${ax}" cy="348" r="11" fill="#ef4444"/>
      <line x1="${ax}" y1="336" x2="${ax + 2}" y2="328" stroke="#15803d" stroke-width="3"/>`
  }).join('')

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450" role="img" aria-label="公園野餐場景">
    <defs>
      <linearGradient id="mf-pk-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#38bdf8"/>
        <stop offset="100%" stop-color="#e0f2fe"/>
      </linearGradient>
    </defs>
    <rect width="800" height="450" fill="url(#mf-pk-sky)"/>
    <circle cx="102" cy="78" r="38" fill="#fde047"/>
    ${cloudSvg(312, 86, 0.85)}
    ${cloudSvg(660, 102, 0.72)}
    <!-- 紫色菱形風箏 -->
    <path d="M510 118 Q478 214 438 296" fill="none" stroke="#475569" stroke-width="2" stroke-dasharray="5 5"/>
    <polygon points="528,46 568,94 528,142 488,94" fill="${kiteColor}" stroke="#4c1d95" stroke-width="2"/>
    <line x1="528" y1="46" x2="528" y2="142" stroke="#fde047" stroke-width="3"/>
    <line x1="488" y1="94" x2="568" y2="94" stroke="#fde047" stroke-width="3"/>
    <!-- 草坡與大樹 -->
    <rect x="0" y="256" width="800" height="194" fill="#4ade80"/>
    <ellipse cx="220" cy="274" rx="280" ry="42" fill="#22c55e"/>
    <rect x="78" y="182" width="38" height="122" fill="#78350f"/>
    <circle cx="96" cy="170" r="68" fill="#16a34a"/>
    <circle cx="144" cy="188" r="46" fill="#15803d"/>
    <!-- 公園長椅 -->
    <rect x="614" y="264" width="136" height="24" rx="6" fill="#b45309"/>
    <rect x="628" y="288" width="12" height="36" fill="#78350f"/>
    <rect x="724" y="288" width="12" height="36" fill="#78350f"/>
    <!-- 紅白格紋野餐墊 -->
    <polygon points="184,398 256,314 544,314 616,398" fill="#ffffff" stroke="#ef4444" stroke-width="4"/>
    <polygon points="220,398 276,314 332,314 294,398" fill="#ef4444" opacity="0.55"/>
    <polygon points="368,398 388,314 446,314 446,398" fill="#ef4444" opacity="0.55"/>
    <polygon points="502,398 492,314 544,314 584,398" fill="#ef4444" opacity="0.55"/>
    <!-- 藤編野餐籃 -->
    <rect x="258" y="316" width="84" height="44" rx="8" fill="#d97706" stroke="#78350f" stroke-width="2"/>
    <path d="M270 316 Q300 264 330 316" fill="none" stroke="#78350f" stroke-width="6"/>
    <!-- 盤子上的紅蘋果 -->
    <ellipse cx="396" cy="354" rx="54" ry="14" fill="#e2e8f0"/>
    ${appleItems}
    <!-- 橘色果汁壺 -->
    <rect x="468" y="314" width="38" height="46" rx="8" fill="#f97316"/>
    <rect x="476" y="302" width="22" height="14" rx="3" fill="#ffffff"/>
    <!-- 黃色小狗／白貓 -->
    ${cuteCatSvg(650, 366, '#f59e0b', 0.92)}
  </svg>`

  return {
    id: 'park-picnic',
    title: '公園野餐',
    theme: '悠閒假日',
    accent: '#22c55e',
    svg,
    questions: [
      {
        id: 'pk-1',
        prompt: '天空高飛的菱形風箏是什麼顏色？',
        options: ['紅色', zh(kiteColor), '黃色', '綠色'],
        answerIndex: 1,
        explanation: `天空中飄著一隻${zh(kiteColor)}十字骨架菱形風箏。`,
        highlight: { x: 482, y: 40, w: 94, h: 108 },
      },
      {
        id: 'pk-2',
        prompt: '野餐墊白色盤子上放了幾顆紅蘋果？',
        options: ['2 顆', `${apples} 顆`, '4 顆', '5 顆'],
        answerIndex: 1,
        explanation: `白盤上共有 ${apples} 顆紅蘋果。`,
        highlight: { x: 344, y: 322, w: 104, h: 48 },
      },
      {
        id: 'pk-3',
        prompt: '地上的野餐墊是什麼顏色？',
        options: ['紅白條紋／格紋', '藍黃格紋', '全綠色', '純黑色'],
        answerIndex: 0,
        explanation: '野餐墊是經典紅白配色。',
        highlight: { x: 184, y: 312, w: 432, h: 88 },
      },
      {
        id: 'pk-4',
        prompt: '蘋果右邊擺的是什麼顏色的果汁壺？',
        options: ['藍色', '紫色', '橘色', '白色'],
        answerIndex: 2,
        explanation: '盤子右側放著一壺橘色果汁。',
        highlight: { x: 460, y: 298, w: 54, h: 68 },
      },
      {
        id: 'pk-5',
        prompt: '大樹與太陽位於畫面的哪一側？',
        options: ['左側', '右側', '正中間', '下方'],
        answerIndex: 0,
        explanation: '太陽與大樹都在畫面左側。',
        highlight: { x: 24, y: 36, w: 168, h: 274 },
      },
    ],
  }
}

// =========================================================================
// 9. 廚房料理台 kitchen-counter
// =========================================================================
function buildKitchenCounter(): MemorySceneDef {
  const clockText = '07:45'
  const potColor = '#ef4444'
  const jarCount = 4
  const kettleColor = '#06b6d4'

  const jars = ['#facc15', '#22c55e', '#f97316', '#ffffff']
    .slice(0, jarCount)
    .map((c, i) => {
      const jx = 120 + i * 52
      return `
        <rect x="${jx}" y="128" width="34" height="44" rx="6" fill="${c}" stroke="#64748b" stroke-width="2"/>
        <rect x="${jx + 2}" y="120" width="30" height="10" rx="3" fill="#78350f"/>`
    })
    .join('')

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450" role="img" aria-label="廚房料理台場景">
    <rect width="800" height="450" fill="#f1f5f9"/>
    <!-- 壁磚格線 -->
    <line x1="0" y1="210" x2="800" y2="210" stroke="#cbd5e1" stroke-width="2"/>
    <line x1="0" y1="254" x2="800" y2="254" stroke="#cbd5e1" stroke-width="2"/>
    <!-- 牆上木層架與調味料罐 -->
    <rect x="94" y="172" width="256" height="14" rx="5" fill="#92400e"/>
    ${jars}
    <!-- 掛鉤廚具 -->
    <line x1="398" y1="168" x2="546" y2="168" stroke="#475569" stroke-width="5"/>
    <line x1="426" y1="168" x2="426" y2="216" stroke="#334155" stroke-width="4"/><circle cx="426" cy="224" r="12" fill="#475569"/>
    <line x1="472" y1="168" x2="472" y2="214" stroke="#334155" stroke-width="4"/><rect x="460" y="214" width="24" height="22" rx="4" fill="#475569"/>
    <line x1="518" y1="168" x2="518" y2="226" stroke="#334155" stroke-width="4"/>
    <!-- 微波爐含電子時鐘 -->
    <rect x="572" y="210" width="188" height="98" rx="10" fill="#ffffff" stroke="#64748b" stroke-width="4"/>
    <rect x="588" y="226" width="94" height="66" rx="6" fill="#0f172a"/>
    ${digitalClockSvg(692, 228, 56, 26, clockText, '#0f172a', '#4ade80')}
    <circle cx="720" cy="274" r="9" fill="#94a3b8"/>
    <!-- 料理台 -->
    <rect x="0" y="308" width="800" height="142" fill="#b45309"/>
    <rect x="0" y="300" width="800" height="18" rx="4" fill="#fde68a"/>
    <!-- 紅色湯鍋 -->
    <rect x="134" y="256" width="114" height="50" rx="8" fill="${potColor}"/>
    <rect x="128" y="246" width="126" height="12" rx="5" fill="#b91c1c"/>
    <circle cx="191" cy="240" r="8" fill="#1e293b"/>
    <!-- 青色水壺 -->
    <circle cx="332" cy="278" r="28" fill="${kettleColor}"/>
    <path d="M358 272 L378 260" stroke="${kettleColor}" stroke-width="9" stroke-linecap="round"/>
    <path d="M312 254 Q332 232 352 254" fill="none" stroke="#1e293b" stroke-width="6"/>
    <!-- 砧板與荷包蛋 -->
    <rect x="424" y="284" width="116" height="18" rx="5" fill="#d97706"/>
    <ellipse cx="480" cy="280" rx="28" ry="8" fill="#ffffff"/>
    <circle cx="480" cy="277" r="9" fill="#facc15"/>
  </svg>`

  return {
    id: 'kitchen-counter',
    title: '廚房料理台',
    theme: '居家日常',
    accent: '#ef4444',
    svg,
    questions: [
      {
        id: 'kc-1',
        prompt: '右側微波爐面板顯示幾點幾分？',
        options: ['07:15', '07:30', clockText, '08:45'],
        answerIndex: 2,
        explanation: `微波爐電子鐘顯示 ${clockText}。`,
        highlight: { x: 686, y: 222, w: 68, h: 38 },
      },
      {
        id: 'kc-2',
        prompt: '牆上木架總共擺了幾罐調味料？',
        options: ['2 罐', '3 罐', `${jarCount} 罐`, '5 罐'],
        answerIndex: 2,
        explanation: `層架上有黃、綠、橘、白共 ${jarCount} 罐調味料。`,
        highlight: { x: 112, y: 114, w: 214, h: 64 },
      },
      {
        id: 'kc-3',
        prompt: '台面左側的湯鍋是什麼顏色？',
        options: [zh(potColor), '藍色', '黃色', '綠色'],
        answerIndex: 0,
        explanation: `左側料理台擺著一口${zh(potColor)}湯鍋。`,
        highlight: { x: 122, y: 228, w: 138, h: 82 },
      },
      {
        id: 'kc-4',
        prompt: '湯鍋旁邊的水壺是什麼顏色？',
        options: ['粉紅色', zh(kettleColor), '白色', '紫色'],
        answerIndex: 1,
        explanation: `湯鍋右側有一把${zh(kettleColor)}水壺。`,
        highlight: { x: 296, y: 234, w: 92, h: 74 },
      },
      {
        id: 'kc-5',
        prompt: '木頭砧板上放著哪種早餐？',
        options: ['鬆餅', '飯糰', '麵包', '荷包蛋'],
        answerIndex: 3,
        explanation: '砧板中央放著一顆白邊黃蛋黃的荷包蛋。',
        highlight: { x: 422, y: 262, w: 120, h: 42 },
      },
    ],
  }
}

// =========================================================================
// 10. 宇宙觀測站 space-observatory
// =========================================================================
function buildSpaceObservatory(): MemorySceneDef {
  const starCount = 6
  const countdown = 'T-09'
  const planetColor = '#f97316'
  const lightColors = ['#ef4444', '#22c55e', '#facc15', '#38bdf8']

  const stars = [
    [186, 86], [248, 58], [322, 102], [442, 68], [526, 94], [588, 62],
  ]
    .slice(0, starCount)
    .map(([x, y]) => starSvg(x!, y!, 6, '#fde047'))
    .join('')

  const lights = lightColors
    .map((c, i) => `<circle cx="${524 + i * 32}" cy="356" r="10" fill="${c}"/>`)
    .join('')

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450" role="img" aria-label="宇宙觀測站場景">
    <defs>
      <linearGradient id="mf-sp-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#020617"/>
        <stop offset="100%" stop-color="#1e1b4b"/>
      </linearGradient>
    </defs>
    <rect width="800" height="450" fill="#1e293b"/>
    <!-- 天文台觀測圓頂開口 -->
    <path d="M124 272 A276 232 0 0 1 676 272 Z" fill="url(#mf-sp-sky)" stroke="#475569" stroke-width="14"/>
    ${stars}
    <!-- 土星樣貌行星 -->
    <ellipse cx="520" cy="154" rx="56" ry="13" fill="none" stroke="#fde68a" stroke-width="8" transform="rotate(-14 520 154)"/>
    <circle cx="520" cy="154" r="30" fill="${planetColor}"/>
    <!-- 大望遠鏡 -->
    <line x1="256" y1="358" x2="296" y2="262" stroke="#94a3b8" stroke-width="14"/>
    <line x1="336" y1="358" x2="296" y2="262" stroke="#94a3b8" stroke-width="14"/>
    <rect x="218" y="182" width="194" height="46" rx="12" fill="#e2e8f0" transform="rotate(-32 315 205)" stroke="#334155" stroke-width="3"/>
    <rect x="380" y="132" width="22" height="58" rx="4" fill="#38bdf8" transform="rotate(-32 391 161)"/>
    <!-- 倒數螢幕 -->
    ${digitalClockSvg(486, 250, 152, 54, countdown, '#0f172a', '#f43f5e')}
    <!-- 控制台 -->
    <rect x="466" y="326" width="218" height="84" rx="12" fill="#334155" stroke="#64748b" stroke-width="3"/>
    ${lights}
    <!-- 左下角白色太空頭盔 -->
    <circle cx="112" cy="368" r="34" fill="#f8fafc"/>
    <rect x="86" y="352" width="52" height="28" rx="12" fill="#0ea5e9"/>
    <circle cx="102" cy="362" r="5" fill="#bae6fd" opacity="0.7"/>
    <!-- 地板 -->
    <rect x="0" y="408" width="800" height="42" fill="#0f172a"/>
  </svg>`

  return {
    id: 'space-observatory',
    title: '宇宙觀測站',
    theme: '奇幻科學',
    accent: '#38bdf8',
    svg,
    questions: [
      {
        id: 'sp-1',
        prompt: '觀測站右側螢幕顯示的倒數代碼是什麼？',
        options: ['T-05', countdown, 'T-12', 'T-99'],
        answerIndex: 1,
        explanation: `螢幕上以紅色顯示倒數代碼 ${countdown}。`,
        highlight: { x: 480, y: 244, w: 164, h: 66 },
      },
      {
        id: 'sp-2',
        prompt: '圓頂窗外那顆有光環的行星是什麼顏色？',
        options: [zh(planetColor), '綠色', '紫色', '白色'],
        answerIndex: 0,
        explanation: `窗外懸浮著一顆${zh(planetColor)}的環狀行星。`,
        highlight: { x: 458, y: 112, w: 124, h: 86 },
      },
      {
        id: 'sp-3',
        prompt: '控制台上一共有幾顆彩色指示燈按鈕？',
        options: ['2 顆', '3 顆', `${lightColors.length} 顆`, '6 顆'],
        answerIndex: 2,
        explanation: `控制台排著紅、綠、黃、藍共 ${lightColors.length} 顆按鈕。`,
        highlight: { x: 506, y: 338, w: 138, h: 36 },
      },
      {
        id: 'sp-4',
        prompt: '望遠鏡鏡筒的前端鏡頭是什麼顏色？',
        options: ['青色／淺藍', '粉紅色', '紅色', '黃色'],
        answerIndex: 0,
        explanation: '大型望遠鏡朝右上方仰望，前端透鏡是淺藍青色。',
        highlight: { x: 356, y: 118, w: 66, h: 72 },
      },
      {
        id: 'sp-5',
        prompt: '畫面左下角地板上放著哪件裝備？',
        options: ['望遠鏡盒', '工具箱', '太空頭盔', '氧氣瓶'],
        answerIndex: 2,
        explanation: '畫面左下角放著一頂藍色面罩的白色太空頭盔。',
        highlight: { x: 74, y: 330, w: 76, h: 76 },
      },
    ],
  }
}

export const MEMORY_SCENES: MemorySceneDef[] = [
  buildNightMarket(),
  buildCafeWindow(),
  buildCampingFire(),
  buildBeachShore(),
  buildMetroCar(),
  buildLivingParty(),
  buildDeskCorner(),
  buildParkPicnic(),
  buildKitchenCounter(),
  buildSpaceObservatory(),
]
