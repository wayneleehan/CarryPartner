import { beforeEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

// jsdom 沒有的瀏覽器 API 統一在此 stub（spec §14.2）。元件測試不得自行重複 stub。
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  configurable: true,
  value: (query: string): MediaQueryList =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList,
})

class IntersectionObserverStub {
  readonly root = null
  readonly rootMargin = ''
  readonly thresholds: number[] = []
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] {
    return []
  }
}
globalThis.IntersectionObserver = IntersectionObserverStub as unknown as typeof IntersectionObserver

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver

Object.defineProperty(Element.prototype, 'scrollTo', {
  writable: true,
  configurable: true,
  value: () => {},
})

vi.stubEnv('VITE_API_BASE_URL', 'http://test')
// 讓 http.spec.ts、realtime.spec.ts 走真實 http／WebSocket 路徑；mock 測試直接 import handler
vi.stubEnv('VITE_USE_MOCK', 'false')

beforeEach(() => {
  setActivePinia(createPinia())
})
