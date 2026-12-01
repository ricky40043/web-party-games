/**
 * 010 極速搶答題庫：原創、適合全家的常識題。
 * 每題 4 個不重複選項，answer 必須是 choices 之一（logic.test.ts 會檢查）。
 * 選項順序在出題時會再打亂，這裡的順序不重要。
 */
export interface Question {
  question: string
  choices: [string, string, string, string]
  answer: string
}

export const QUESTIONS: Question[] = [
  // 台灣在地
  { question: '台灣最高的山是哪一座？', choices: ['玉山', '雪山', '合歡山', '阿里山'], answer: '玉山' },
  { question: '台灣最長的河流是哪一條？', choices: ['濁水溪', '淡水河', '高屏溪', '大甲溪'], answer: '濁水溪' },
  { question: '台灣面積最大的縣是哪一個？', choices: ['花蓮縣', '南投縣', '台東縣', '屏東縣'], answer: '花蓮縣' },
  { question: '日月潭位於哪一個縣？', choices: ['南投縣', '彰化縣', '嘉義縣', '雲林縣'], answer: '南投縣' },
  { question: '阿里山位於哪一個縣？', choices: ['嘉義縣', '南投縣', '雲林縣', '苗栗縣'], answer: '嘉義縣' },
  { question: '台北 101 位於台北市的哪一區？', choices: ['信義區', '大安區', '中正區', '松山區'], answer: '信義區' },
  { question: '台灣本島最北端是哪裡？', choices: ['富貴角', '鵝鑾鼻', '三貂角', '貓鼻頭'], answer: '富貴角' },
  { question: '澎湖群島位於哪一個海峽？', choices: ['台灣海峽', '巴士海峽', '麻六甲海峽', '對馬海峽'], answer: '台灣海峽' },
  { question: '台灣的國際電話國碼是多少？', choices: ['+886', '+86', '+852', '+81'], answer: '+886' },
  { question: '台語說「旺來」指的是哪一種水果？', choices: ['鳳梨', '芒果', '蓮霧', '芭樂'], answer: '鳳梨' },
  { question: '「蚵仔煎」裡的「蚵仔」是什麼？', choices: ['牡蠣', '蛤蜊', '蝦子', '花枝'], answer: '牡蠣' },
  { question: '珍珠奶茶的「珍珠」主要用什麼粉做成？', choices: ['樹薯粉', '麵粉', '綠豆粉', '玉米粉'], answer: '樹薯粉' },
  { question: '下列哪一種鳥是台灣特有種？', choices: ['台灣藍鵲', '麻雀', '綠繡眼', '家燕'], answer: '台灣藍鵲' },

  // 節日與生活
  { question: '端午節最常吃的應景食物是？', choices: ['粽子', '月餅', '湯圓', '潤餅'], answer: '粽子' },
  { question: '中秋節最常吃的應景點心是？', choices: ['月餅', '粽子', '湯圓', '年糕'], answer: '月餅' },
  { question: '元宵節在農曆的哪一天？', choices: ['正月十五', '正月初一', '五月初五', '八月十五'], answer: '正月十五' },
  { question: '紅綠燈亮哪一個顏色代表「停」？', choices: ['紅燈', '綠燈', '黃燈', '白燈'], answer: '紅燈' },
  { question: '一「打」是幾個？', choices: ['12 個', '10 個', '6 個', '20 個'], answer: '12 個' },
  { question: '閏年的二月有幾天？', choices: ['29 天', '28 天', '30 天', '31 天'], answer: '29 天' },
  { question: '一年之中有幾個月有 31 天？', choices: ['7 個', '6 個', '5 個', '8 個'], answer: '7 個' },
  { question: '一小時等於幾秒？', choices: ['3600 秒', '360 秒', '6000 秒', '1800 秒'], answer: '3600 秒' },
  { question: '人體最大的器官是哪一個？', choices: ['皮膚', '肝臟', '心臟', '肺臟'], answer: '皮膚' },
  { question: '成年人的恆牙（含智齒）一共有幾顆？', choices: ['32 顆', '28 顆', '24 顆', '36 顆'], answer: '32 顆' },

  // 數學
  { question: '12 × 12 等於多少？', choices: ['144', '124', '132', '154'], answer: '144' },
  { question: '三角形的三個內角加起來是幾度？', choices: ['180 度', '90 度', '270 度', '360 度'], answer: '180 度' },
  { question: '1 公里等於幾公尺？', choices: ['1000 公尺', '100 公尺', '10000 公尺', '500 公尺'], answer: '1000 公尺' },
  { question: '下列哪一個數是質數？', choices: ['17', '21', '27', '15'], answer: '17' },
  { question: '3 + 5 × 2 等於多少？', choices: ['13', '16', '11', '10'], answer: '13' },
  { question: '25 的平方根是多少？', choices: ['5', '6', '4', '12.5'], answer: '5' },
  { question: '正方形有幾條對稱軸？', choices: ['4 條', '2 條', '1 條', '8 條'], answer: '4 條' },
  { question: '100 的 25% 是多少？', choices: ['25', '20', '40', '75'], answer: '25' },

  // 地理
  { question: '世界上面積最大的海洋是？', choices: ['太平洋', '大西洋', '印度洋', '北冰洋'], answer: '太平洋' },
  { question: '世界上面積最大的國家是？', choices: ['俄羅斯', '加拿大', '中國', '美國'], answer: '俄羅斯' },
  { question: '日本的首都是哪一個城市？', choices: ['東京', '大阪', '京都', '名古屋'], answer: '東京' },
  { question: '澳洲的首都是哪一個城市？', choices: ['坎培拉', '雪梨', '墨爾本', '伯斯'], answer: '坎培拉' },
  { question: '艾菲爾鐵塔位於哪一個城市？', choices: ['巴黎', '倫敦', '羅馬', '柏林'], answer: '巴黎' },
  { question: '吉薩金字塔位於哪一個國家？', choices: ['埃及', '希臘', '印度', '巴西'], answer: '埃及' },

  // 自然科學
  { question: '太陽系中最大的行星是？', choices: ['木星', '土星', '地球', '海王星'], answer: '木星' },
  { question: '太陽系中離太陽最近的行星是？', choices: ['水星', '金星', '火星', '地球'], answer: '水星' },
  { question: '在一大氣壓下，水的沸點是幾度？', choices: ['100°C', '90°C', '80°C', '120°C'], answer: '100°C' },
  { question: '植物行光合作用時主要吸收哪一種氣體？', choices: ['二氧化碳', '氧氣', '氮氣', '氫氣'], answer: '二氧化碳' },
  { question: '冰塊變成水的過程叫做什麼？', choices: ['熔化', '凝固', '蒸發', '凝結'], answer: '熔化' },

  // 動物
  { question: '陸地上短距離跑得最快的動物是？', choices: ['獵豹', '獅子', '鴕鳥', '斑馬'], answer: '獵豹' },
  { question: '地球上體型最大的動物是？', choices: ['藍鯨', '非洲象', '長頸鹿', '鯨鯊'], answer: '藍鯨' },
  { question: '下列哪一種動物是哺乳類？', choices: ['海豚', '鯊魚', '企鵝', '鱷魚'], answer: '海豚' },
  { question: '蜘蛛有幾隻腳？', choices: ['8 隻', '6 隻', '10 隻', '4 隻'], answer: '8 隻' },
  { question: '昆蟲成蟲有幾隻腳？', choices: ['6 隻', '8 隻', '4 隻', '10 隻'], answer: '6 隻' },
  { question: '無尾熊主要吃什麼？', choices: ['尤加利葉', '竹子', '香蕉', '昆蟲'], answer: '尤加利葉' },
  { question: '大貓熊最主要的食物是？', choices: ['竹子', '尤加利葉', '魚', '蜂蜜'], answer: '竹子' },
  { question: '青蛙小時候叫什麼？', choices: ['蝌蚪', '孑孓', '毛毛蟲', '蛹'], answer: '蝌蚪' },
  { question: '野生企鵝大多生活在哪裡？', choices: ['南半球', '北極', '沙漠', '熱帶雨林'], answer: '南半球' },

  // 食物
  { question: '被稱為「水果之王」、外殼有尖刺的水果是？', choices: ['榴槤', '鳳梨', '釋迦', '芒果'], answer: '榴槤' },
  { question: '壽司是哪一個國家的代表料理？', choices: ['日本', '泰國', '義大利', '墨西哥'], answer: '日本' },
  { question: '豆腐主要是用什麼做的？', choices: ['黃豆', '綠豆', '紅豆', '花生'], answer: '黃豆' },
]
