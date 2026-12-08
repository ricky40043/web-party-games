/**
 * 徹底禁止手機端（特別是 iOS Safari 與 Android Chrome）的雙指捏合縮放與雙擊放大，
 * 避免玩家在遊戲快速連打或雙指操作時頁面被放大而卡住無法控制。
 */
export function installNoZoom(target: Document = document): () => void {
  const preventGesture = (e: Event) => {
    e.preventDefault()
  }

  const preventPinchTouch = (e: TouchEvent) => {
    if (e.touches && e.touches.length > 1) {
      e.preventDefault()
    }
  }

  const preventDoubleTapZoom = (e: MouseEvent) => {
    const el = e.target as HTMLElement | null
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) return
    e.preventDefault()
  }

  const preventCtrlWheel = (e: WheelEvent) => {
    if (e.ctrlKey) {
      e.preventDefault()
    }
  }

  target.addEventListener('gesturestart', preventGesture, { passive: false })
  target.addEventListener('gesturechange', preventGesture, { passive: false })
  target.addEventListener('gestureend', preventGesture, { passive: false })
  target.addEventListener('touchmove', preventPinchTouch, { passive: false })
  target.addEventListener('dblclick', preventDoubleTapZoom, { passive: false })
  target.addEventListener('wheel', preventCtrlWheel, { passive: false })

  return () => {
    target.removeEventListener('gesturestart', preventGesture)
    target.removeEventListener('gesturechange', preventGesture)
    target.removeEventListener('gestureend', preventGesture)
    target.removeEventListener('touchmove', preventPinchTouch)
    target.removeEventListener('dblclick', preventDoubleTapZoom)
    target.removeEventListener('wheel', preventCtrlWheel)
  }
}
