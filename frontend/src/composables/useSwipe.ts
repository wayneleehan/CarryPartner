import { getCurrentScope, onScopeDispose, ref } from 'vue'

export type SwipeDir = 'left' | 'right'

/** 位移超過卡片寬度的這個比例即提交 */
export const COMMIT_RATIO = 0.3
/** 快速甩動：速度（px/ms）與最小位移（px） */
export const FLICK_VELOCITY = 0.5
export const FLICK_MIN_DX = 40
/** 位移小於此（px）且時間小於 TAP_MAX_MS 視為點擊 */
export const TAP_SLOP = 6
export const TAP_MAX_MS = 250
/** 速度取樣窗（ms） */
const VELOCITY_WINDOW_MS = 80
const TILT_PER_WIDTH = 12
const TILT_MAX = 15
const FLY_TILT = 20
const DY_FACTOR = 0.25
const SPRING_BACK_MS = 320
const ENTER_MS = 360
const REDUCED_FADE_MS = 120

function clamp(v: number, min: number, max: number): number {
  return Math.min(Math.max(v, min), max)
}

export function tiltDeg(dx: number, width: number): number {
  if (width <= 0) return 0
  return clamp((dx / width) * TILT_PER_WIDTH, -TILT_MAX, TILT_MAX)
}

/** 拖動時的 transform：垂直只跟 25%、依位移傾斜（reduced-motion 不傾斜） */
export function dragTransform(dx: number, dy: number, width: number, reduced: boolean): string {
  const move = `translate3d(${dx}px, ${dy * DY_FACTOR}px, 0)`
  return reduced ? move : `${move} rotate(${tiltDeg(dx, width)}deg)`
}

export function shouldCommit(dx: number, vx: number, width: number): boolean {
  return (
    Math.abs(dx) > COMMIT_RATIO * width ||
    (Math.abs(vx) > FLICK_VELOCITY && Math.abs(dx) > FLICK_MIN_DX)
  )
}

/** 拖動進度 -1..1（以 30% 寬為 1），給 stamp 與下一張卡連動 */
export function dragProgress(dx: number, width: number): number {
  if (width <= 0) return 0
  return clamp(dx / (COMMIT_RATIO * width), -1, 1)
}

interface Sample {
  t: number
  x: number
}

export function velocityOf(samples: Sample[]): number {
  if (samples.length < 2) return 0
  const first = samples[0]!
  const last = samples[samples.length - 1]!
  const dt = last.t - first.t
  return dt > 0 ? (last.x - first.x) / dt : 0
}

function prefersReduced(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

function cssVar(name: string, fallback: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return v || fallback
}

function cssMs(name: string, fallback: number): number {
  const n = parseFloat(cssVar(name, ''))
  return Number.isFinite(n) && n > 0 ? n : fallback
}

export interface UseSwipeOptions {
  /** 目前可拖動的卡片元素 */
  target: () => HTMLElement | null
  disabled?: () => boolean
  /** 拖動連動（stamp、下一張）：每個 animation frame 一次，dx 為卡片位移 px。直接寫 style，勿更新響應式狀態 */
  onMove?: (dx: number, width: number) => void
  /** 放手但未提交（回彈） */
  onRelease?: () => void
  /** 放手提交 */
  onCommit: (dir: SwipeDir) => void
  onTap?: () => void
}

interface Drag {
  pointerId: number
  startX: number
  startY: number
  baseX: number
  baseY: number
  startT: number
  width: number
  dx: number
  dy: number
  maxMove: number
  interrupted: boolean
  samples: Sample[]
}

/**
 * 只做手勢量測與 transform 寫入（Pointer Events，無依賴）。
 * 追蹤階段 1:1 直接寫 transform（rAF 批次、不經 Vue 響應式）；放手後用 WAAPI 收尾，可隨時被接手。
 */
export function useSwipe(options: UseSwipeOptions) {
  const dragging = ref(false)
  let drag: Drag | null = null
  let anim: Animation | null = null
  let raf = 0
  let flying = false
  let lastDy = 0
  /** 放手時的水平速度（px/ms），飛出時延續這股動量 */
  let lastVx = 0

  function interrupt(el: HTMLElement): { x: number; y: number } {
    if (!anim) return { x: 0, y: 0 }
    let x = 0
    let y = 0
    const current = getComputedStyle(el).transform
    if (current && current !== 'none' && typeof DOMMatrixReadOnly !== 'undefined') {
      const m = new DOMMatrixReadOnly(current)
      x = m.m41
      y = m.m42 / DY_FACTOR
    }
    el.style.transform = current === 'none' ? '' : current
    anim.cancel()
    anim = null
    return { x, y }
  }

  function apply(el: HTMLElement): void {
    raf = 0
    if (!drag) return
    el.style.transform = dragTransform(drag.dx, drag.dy, drag.width, prefersReduced())
    options.onMove?.(drag.dx, drag.width)
  }

  function onPointerdown(e: PointerEvent): void {
    const el = options.target()
    if (!el || drag || flying || options.disabled?.()) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const base = interrupt(el)
    drag = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseX: base.x,
      baseY: base.y,
      startT: e.timeStamp,
      width: el.offsetWidth || 1,
      dx: base.x,
      dy: base.y,
      maxMove: 0,
      interrupted: base.x !== 0 || base.y !== 0,
      samples: [{ t: e.timeStamp, x: base.x }],
    }
    dragging.value = true
    el.setPointerCapture?.(e.pointerId)
  }

  function onPointermove(e: PointerEvent): void {
    const el = options.target()
    if (!el || !drag || e.pointerId !== drag.pointerId) return
    drag.dx = drag.baseX + e.clientX - drag.startX
    drag.dy = drag.baseY + e.clientY - drag.startY
    drag.maxMove = Math.max(drag.maxMove, Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY))
    drag.samples.push({ t: e.timeStamp, x: drag.dx })
    while (drag.samples.length > 2 && e.timeStamp - drag.samples[0]!.t > VELOCITY_WINDOW_MS) {
      drag.samples.shift()
    }
    if (!raf) raf = requestAnimationFrame(() => apply(el))
  }

  function finishDrag(e: PointerEvent, cancelled: boolean): void {
    const el = options.target()
    const d = drag
    if (!d || e.pointerId !== d.pointerId) return
    drag = null
    lastDy = d.dy
    dragging.value = false
    if (raf) {
      cancelAnimationFrame(raf)
      raf = 0
    }
    if (!el) return
    if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId)

    const isTap = !cancelled && !d.interrupted && d.maxMove < TAP_SLOP && e.timeStamp - d.startT < TAP_MAX_MS
    if (isTap) {
      el.style.transform = ''
      options.onMove?.(0, d.width)
      options.onTap?.()
      return
    }
    // 最後一個位置先寫入，再決定提交或回彈
    el.style.transform = dragTransform(d.dx, d.dy, d.width, prefersReduced())
    const vx = velocityOf(d.samples)
    if (!cancelled && shouldCommit(d.dx, vx, d.width)) {
      lastVx = vx
      options.onCommit(d.dx > 0 ? 'right' : 'left')
    } else {
      springBack(el)
    }
  }

  function springBack(el: HTMLElement): void {
    const from = el.style.transform
    options.onRelease?.()
    el.style.transform = ''
    if (!el.animate || prefersReduced()) return
    anim = el.animate([{ transform: from }, { transform: 'none' }], {
      duration: SPRING_BACK_MS,
      easing: cssVar('--ease-spring', 'cubic-bezier(0.34, 1.35, 0.64, 1)'),
    })
    const a = anim
    a.onfinish = a.oncancel = () => {
      if (anim === a) anim = null
    }
  }

  /** 按鈕／鍵盤／sheet 觸發與手勢共用：飛出，resolve 時才由呼叫端更新佇列 */
  function flyOut(dir: SwipeDir): Promise<void> {
    const el = options.target()
    if (!el || flying) return Promise.resolve()
    flying = true
    const sign = dir === 'right' ? 1 : -1
    const width = el.offsetWidth || 1
    options.onMove?.(sign * width, width)
    const done = (): void => {
      flying = false
    }
    if (!el.animate) {
      done()
      return Promise.resolve()
    }
    const reduced = prefersReduced()
    const from = el.style.transform || 'none'
    const dy = from === 'none' ? 0 : lastDy
    // 一定要飛到畫面外並完全淡出，卸載時才不會有「停在邊緣再消失」的頓點
    const viewport = typeof window !== 'undefined' ? window.innerWidth : width
    const distance = Math.max(viewport, width) + width
    // 甩得越快飛得越快（延續放手速度），按鈕觸發則用預設時長
    const base = cssMs('--dur-fly', 280)
    const speed = Math.abs(lastVx)
    lastVx = 0
    const duration = speed > 0 ? clamp(distance / (speed * 2.2), 180, base) : base
    const keyframes: Keyframe[] = reduced
      ? [{ opacity: 1 }, { opacity: 0 }]
      : [
          { transform: from, opacity: 1 },
          { opacity: 1, offset: 0.55 },
          {
            transform: `translate3d(${sign * distance}px, ${dy * DY_FACTOR}px, 0) rotate(${sign * FLY_TILT}deg)`,
            opacity: 0,
          },
        ]
    anim?.cancel()
    const a = el.animate(keyframes, {
      duration: reduced ? REDUCED_FADE_MS : duration,
      // 起速不歸零、尾段不過度減速：比 ease-out 更像「甩出去」
      easing: reduced ? 'linear' : 'cubic-bezier(0.25, 0.6, 0.4, 1)',
      fill: 'forwards',
    })
    anim = a
    return new Promise<void>((resolve) => {
      const end = (): void => {
        if (anim === a) anim = null
        done()
        resolve()
      }
      a.onfinish = end
      a.oncancel = end
    })
  }

  /** 復原：新卡片從飛出的那一側彈回最上層 */
  function enter(dir: SwipeDir): void {
    const el = options.target()
    if (!el?.animate) return
    const sign = dir === 'right' ? 1 : -1
    const width = el.offsetWidth || 1
    const reduced = prefersReduced()
    anim?.cancel()
    const a = el.animate(
      reduced
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [
            { transform: `translate3d(${sign * width * 1.3}px, 0, 0) rotate(${sign * FLY_TILT}deg)`, opacity: 0.6 },
            { transform: 'none', opacity: 1 },
          ],
      {
        duration: reduced ? REDUCED_FADE_MS : ENTER_MS,
        easing: reduced ? 'linear' : cssVar('--ease-spring', 'cubic-bezier(0.34, 1.35, 0.64, 1)'),
      },
    )
    anim = a
    a.onfinish = a.oncancel = () => {
      if (anim === a) anim = null
    }
  }

  function dispose(): void {
    if (raf) cancelAnimationFrame(raf)
    raf = 0
    anim?.cancel()
    anim = null
    drag = null
    flying = false
  }
  if (getCurrentScope()) onScopeDispose(dispose)

  return {
    dragging,
    handlers: {
      onPointerdown,
      onPointermove,
      onPointerup: (e: PointerEvent) => finishDrag(e, false),
      onPointercancel: (e: PointerEvent) => finishDrag(e, true),
    },
    flyOut,
    enter,
    /** 換張後呼叫：清除飛出狀態旗標（元素已被換掉） */
    reset: dispose,
  }
}
