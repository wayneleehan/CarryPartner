// 個人中心各分區共用的載入狀態（載入中／錯誤／資料）。掛載時自動載入；重新整理呼叫 load()。
import { onMounted, ref, shallowRef, type Ref, type ShallowRef } from 'vue'
import { ApiError } from '@/api/errors'

export interface Loader<T> {
  data: ShallowRef<T>
  loading: Ref<boolean>
  error: Ref<string>
  load: () => Promise<void>
}

export function errorMessage(e: unknown, fallback = '載入失敗，請稍後再試'): string {
  return e instanceof ApiError ? e.detail : fallback
}

export function useLoader<T>(fetcher: () => Promise<T>, initial: T): Loader<T> {
  const data = shallowRef<T>(initial)
  const loading = ref(true)
  const error = ref('')
  // 較晚發出的請求優先；舊回應不覆寫新結果
  let seq = 0

  async function load(): Promise<void> {
    seq += 1
    const current = seq
    loading.value = true
    error.value = ''
    try {
      const next = await fetcher()
      if (current === seq) data.value = next
    } catch (e) {
      if (current === seq) error.value = errorMessage(e)
    } finally {
      if (current === seq) loading.value = false
    }
  }

  onMounted(() => void load())

  return { data, loading, error, load }
}
