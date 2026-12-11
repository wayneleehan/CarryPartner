import { nextTick, onBeforeUnmount, watch, type Ref } from 'vue'

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

/** 容器內可聚焦的元素（依 DOM 順序）。 */
export function getFocusable(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hidden && el.getAttribute('aria-hidden') !== 'true',
  )
}

export interface FocusTrapOptions {
  /** 按下 Esc 時呼叫（浮層用來關閉自己）。 */
  onEscape?: () => void
}

interface TrapEntry {
  container: Ref<HTMLElement | null>
  onEscape?: () => void
}

/**
 * 目前開啟中的焦點陷阱，後開者在後。疊層時只有最上層處理 Esc／Tab，
 * 避免一次 Esc 把下層浮層一起關掉，Tab 也不會跳到下層。
 */
const trapStack: TrapEntry[] = []

function topTrap(): TrapEntry | undefined {
  for (let i = trapStack.length - 1; i >= 0; i -= 1) {
    const entry = trapStack[i]!
    if (entry.container.value) return entry
  }
  return undefined
}

function onDocumentKeydown(event: KeyboardEvent): void {
  const top = topTrap()
  const root = top?.container.value
  if (!top || !root) return

  if (event.key === 'Escape') {
    // 輸入法組字中按 Esc 是取消組字，不關閉浮層（zh-TW IME）
    if (event.isComposing) return
    event.preventDefault()
    top.onEscape?.()
    return
  }
  if (event.key !== 'Tab') return

  const items = getFocusable(root)
  if (items.length === 0) {
    event.preventDefault()
    root.focus()
    return
  }
  const first = items[0]!
  const last = items[items.length - 1]!
  const current = document.activeElement
  const inside = current instanceof HTMLElement && root.contains(current)

  if (event.shiftKey) {
    if (!inside || current === first || current === root) {
      event.preventDefault()
      last.focus()
    }
  } else if (!inside || current === last) {
    event.preventDefault()
    first.focus()
  }
}

function pushTrap(entry: TrapEntry): void {
  if (trapStack.length === 0) document.addEventListener('keydown', onDocumentKeydown)
  trapStack.push(entry)
}

function removeTrap(entry: TrapEntry): void {
  const index = trapStack.indexOf(entry)
  if (index === -1) return
  trapStack.splice(index, 1)
  if (trapStack.length === 0) document.removeEventListener('keydown', onDocumentKeydown)
}

/**
 * 浮層的焦點管理：開啟時把焦點移入容器（優先 `data-autofocus`），Tab／Shift+Tab 在最上層容器內循環，
 * Esc 呼叫最上層的 onEscape，關閉時把焦點還給開啟前的元素。容器元素需設定 `tabindex="-1"`。
 */
export function useFocusTrap(
  container: Ref<HTMLElement | null>,
  active: Readonly<Ref<boolean>>,
  options: FocusTrapOptions = {},
): void {
  const entry: TrapEntry = { container, onEscape: options.onEscape }
  let registered = false
  let previous: HTMLElement | null = null

  function activate(): void {
    if (registered) return
    registered = true
    previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    pushTrap(entry)
    void nextTick(() => {
      const root = container.value
      if (!root || !registered) return
      const target =
        root.querySelector<HTMLElement>('[data-autofocus]') ?? getFocusable(root)[0] ?? root
      target.focus()
    })
  }

  function deactivate(): void {
    if (!registered) return
    registered = false
    removeTrap(entry)
    const back = previous
    previous = null
    back?.focus?.()
  }

  watch(
    active,
    (on) => {
      if (on) activate()
      else deactivate()
    },
    { immediate: true },
  )

  onBeforeUnmount(deactivate)
}

let scrollLockCount = 0
let savedBodyOverflow = ''

/** 鎖定 body 捲動（可重入：多個浮層同時開啟時只在最後一個關閉時還原）。回傳解鎖函式。 */
export function lockBodyScroll(): () => void {
  if (scrollLockCount === 0) {
    savedBodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
  scrollLockCount += 1
  let released = false
  return () => {
    if (released) return
    released = true
    scrollLockCount -= 1
    if (scrollLockCount === 0) {
      document.body.style.overflow = savedBodyOverflow
    }
  }
}

/** 浮層開啟時自動鎖定 body 捲動，關閉或卸載時解除。 */
export function useBodyScrollLock(active: Readonly<Ref<boolean>>): void {
  let release: (() => void) | null = null

  watch(
    active,
    (on) => {
      if (on && !release) {
        release = lockBodyScroll()
      } else if (!on && release) {
        release()
        release = null
      }
    },
    { immediate: true },
  )

  onBeforeUnmount(() => {
    release?.()
    release = null
  })
}

/**
 * 點遮罩關閉的判定：只有按下（pointerdown）與放開（pointerup）都落在遮罩本身才關閉。
 * 避免文字選取拖曳、或從面板拖到遮罩時誤關。
 */
export function useBackdropDismiss(onDismiss: () => void): {
  onPointerdown: (event: PointerEvent) => void
  onPointerup: (event: PointerEvent) => void
  onClick: (event: MouseEvent) => void
} {
  let downOnBackdrop = false
  let upOnBackdrop = false
  return {
    onPointerdown(event) {
      downOnBackdrop = event.target === event.currentTarget
      upOnBackdrop = false
    },
    onPointerup(event) {
      upOnBackdrop = event.target === event.currentTarget
    },
    onClick(event) {
      const dismiss =
        downOnBackdrop && upOnBackdrop && event.target === event.currentTarget
      downOnBackdrop = false
      upOnBackdrop = false
      if (dismiss) onDismiss()
    },
  }
}
