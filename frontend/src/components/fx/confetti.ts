// 成為學伴的慶祝（redesign-v2 §8.4）。canvas-confetti 只以動態 import 載入，不進主 bundle。
const COLOR_TOKENS = ['--mint-3', '--mint-4', '--sand-1', '--sand-2', '--ink']

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

function tokenColors(): string[] {
  const style = getComputedStyle(document.documentElement)
  return COLOR_TOKENS.map((t) => style.getPropertyValue(t).trim()).filter(Boolean)
}

/** 放一次紙花；reduced-motion 或載入失敗時靜默略過（呼叫端以靜態 emoji＋文字回饋）。 */
export async function celebrate(origin: { x: number; y: number } = { x: 0.5, y: 0.6 }): Promise<void> {
  if (prefersReducedMotion()) return
  try {
    const { default: confetti } = await import('canvas-confetti')
    const colors = tokenColors()
    await confetti({
      particleCount: 50,
      spread: 70,
      ticks: 120,
      origin,
      ...(colors.length ? { colors } : {}),
      disableForReducedMotion: true,
    })
  } catch {
    // 慶祝只是點綴，失敗不影響流程
  }
}
