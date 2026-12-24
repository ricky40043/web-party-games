// 單人試玩模式專用的本地記憶體照片暫存區（不送後端、結束自動釋放 Object URL）
const practiceUrls = new Map<string, string>()
let practiceSeq = 0

export function putPracticePhoto(blob: Blob): { photoId: string; url: string } {
  const photoId = `practice-${Date.now()}-${++practiceSeq}`
  const url = URL.createObjectURL(blob)
  practiceUrls.set(photoId, url)
  return { photoId, url }
}

export function getPracticePhoto(photoId: string): string | undefined {
  return practiceUrls.get(photoId)
}

export function clearPracticePhotos() {
  for (const url of practiceUrls.values()) {
    try {
      URL.revokeObjectURL(url)
    } catch {
      /* ignore */
    }
  }
  practiceUrls.clear()
}

/** 電腦沒接相機時，在單人試玩模式用 Canvas 繪製一張拍立得示範自拍 JPEG Blob */
export function renderSampleSelfieBlob(playerName: string, playerHex: string, promptText: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas')
    canvas.width = 640
    canvas.height = 640
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      reject(new Error('無法建立畫布'))
      return
    }
    const grad = ctx.createLinearGradient(0, 0, 640, 640)
    grad.addColorStop(0, playerHex || '#ec4899')
    grad.addColorStop(1, '#312e81')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 640, 640)

    // 拍立得白框
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(36, 36, 568, 568)
    ctx.fillStyle = '#1e1b4b'
    ctx.fillRect(62, 62, 516, 412)

    // 可愛表情角色
    ctx.font = 'bold 170px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const emojis = ['🤪', '🤩', '😎', '🥳', '😂', '🫶']
    const emoji = emojis[practiceSeq % emojis.length]
    ctx.fillText(emoji, 320, 238)

    ctx.fillStyle = '#fde68a'
    ctx.font = 'bold 34px system-ui, sans-serif'
    ctx.fillText(`${playerName} 拍貼測試照`, 320, 390)

    ctx.fillStyle = '#1e293b'
    ctx.font = 'bold 26px system-ui, sans-serif'
    const shortPrompt = promptText.length > 18 ? `${promptText.slice(0, 18)}…` : promptText
    ctx.fillText(shortPrompt, 320, 538)

    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new Error('產生測試照失敗'))
      },
      'image/jpeg',
      0.85,
    )
  })
}
