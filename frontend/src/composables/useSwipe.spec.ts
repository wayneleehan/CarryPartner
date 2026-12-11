import { describe, expect, it, vi } from 'vitest'
import {
  dragProgress,
  dragTransform,
  shouldCommit,
  tiltDeg,
  useSwipe,
  velocityOf,
  type SwipeDir,
} from './useSwipe'

describe('swipe math', () => {
  it('commits beyond 30% of width, or on a fast flick beyond 40px', () => {
    expect(shouldCommit(91, 0, 300)).toBe(true)
    expect(shouldCommit(89, 0, 300)).toBe(false)
    expect(shouldCommit(-120, 0, 300)).toBe(true)
    expect(shouldCommit(45, 0.6, 300)).toBe(true)
    expect(shouldCommit(30, 0.9, 300)).toBe(false) // under 40px: not a flick
    expect(shouldCommit(60, 0.3, 300)).toBe(false) // too slow
  })

  it('clamps tilt to ±15deg and drops it under reduced motion', () => {
    expect(tiltDeg(150, 300)).toBe(6)
    expect(tiltDeg(900, 300)).toBe(15)
    expect(tiltDeg(-900, 300)).toBe(-15)
    expect(dragTransform(100, 40, 300, false)).toBe('translate3d(100px, 10px, 0) rotate(4deg)')
    expect(dragTransform(100, 40, 300, true)).toBe('translate3d(100px, 10px, 0)')
  })

  it('maps drag to a -1..1 progress at 30% of width', () => {
    expect(dragProgress(45, 300)).toBeCloseTo(0.5)
    expect(dragProgress(-500, 300)).toBe(-1)
    expect(dragProgress(0, 300)).toBe(0)
  })

  it('measures velocity from the sample window', () => {
    expect(velocityOf([])).toBe(0)
    expect(velocityOf([{ t: 0, x: 0 }, { t: 50, x: 40 }])).toBeCloseTo(0.8)
  })
})

function pe(type: string, x: number, y: number, t: number) {
  return { type, pointerId: 1, pointerType: 'touch', button: 0, clientX: x, clientY: y, timeStamp: t } as unknown as PointerEvent
}

function setup() {
  const el = document.createElement('div')
  Object.defineProperty(el, 'offsetWidth', { value: 300 })
  const onCommit = vi.fn<(d: SwipeDir) => void>()
  const onTap = vi.fn()
  const onRelease = vi.fn()
  const swipe = useSwipe({ target: () => el, onCommit, onTap, onRelease })
  return { el, swipe, onCommit, onTap, onRelease }
}

describe('useSwipe pointer handling', () => {
  it('treats a short quick press as a tap', () => {
    const { swipe, onTap, onCommit } = setup()
    swipe.handlers.onPointerdown(pe('pointerdown', 10, 10, 0))
    swipe.handlers.onPointerup(pe('pointerup', 12, 11, 100))
    expect(onTap).toHaveBeenCalledOnce()
    expect(onCommit).not.toHaveBeenCalled()
  })

  it('commits right when dragged past 30%', () => {
    const { swipe, el, onCommit, onTap } = setup()
    swipe.handlers.onPointerdown(pe('pointerdown', 0, 0, 0))
    swipe.handlers.onPointermove(pe('pointermove', 60, 4, 200))
    swipe.handlers.onPointermove(pe('pointermove', 120, 8, 400))
    swipe.handlers.onPointerup(pe('pointerup', 120, 8, 450))
    expect(onCommit).toHaveBeenCalledWith('right')
    expect(onTap).not.toHaveBeenCalled()
    expect(el.style.transform).toContain('translate3d(120px')
  })

  it('commits left on a fast flick', () => {
    const { swipe, onCommit } = setup()
    swipe.handlers.onPointerdown(pe('pointerdown', 200, 0, 0))
    swipe.handlers.onPointermove(pe('pointermove', 170, 0, 30))
    swipe.handlers.onPointermove(pe('pointermove', 140, 0, 60))
    swipe.handlers.onPointerup(pe('pointerup', 140, 0, 70))
    expect(onCommit).toHaveBeenCalledWith('left')
  })

  it('springs back (no commit) when the drag is too short and slow', () => {
    const { swipe, el, onCommit, onRelease } = setup()
    swipe.handlers.onPointerdown(pe('pointerdown', 0, 0, 0))
    swipe.handlers.onPointermove(pe('pointermove', 30, 0, 500))
    swipe.handlers.onPointerup(pe('pointerup', 30, 0, 900))
    expect(onCommit).not.toHaveBeenCalled()
    expect(onRelease).toHaveBeenCalledOnce()
    expect(el.style.transform).toBe('')
  })

  it('does nothing while disabled', () => {
    const el = document.createElement('div')
    const onCommit = vi.fn()
    const swipe = useSwipe({ target: () => el, onCommit, disabled: () => true })
    swipe.handlers.onPointerdown(pe('pointerdown', 0, 0, 0))
    expect(swipe.dragging.value).toBe(false)
  })

  it('flyOut resolves immediately without WAAPI (jsdom)', async () => {
    const { swipe } = setup()
    await expect(swipe.flyOut('right')).resolves.toBeUndefined()
  })
})
