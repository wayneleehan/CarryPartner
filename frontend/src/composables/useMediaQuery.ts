import { getCurrentScope, onScopeDispose, readonly, ref, type Ref } from 'vue'

/**
 * 追蹤 media query 是否成立（響應式）。
 * 在元件 setup 內呼叫；元件卸載時自動移除監聽。
 */
export function useMediaQuery(query: string): Readonly<Ref<boolean>> {
  const matches = ref(false)
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return readonly(matches)
  }

  const mql = window.matchMedia(query)
  matches.value = mql.matches

  const onChange = (event: MediaQueryListEvent | MediaQueryList): void => {
    matches.value = event.matches
  }
  mql.addEventListener?.('change', onChange)

  if (getCurrentScope()) {
    onScopeDispose(() => mql.removeEventListener?.('change', onChange))
  }
  return readonly(matches)
}
