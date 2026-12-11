import { defineStore } from 'pinia'

export type ToastKind = 'info' | 'success' | 'error'

export interface ToastItem {
  id: number
  text: string
  kind: ToastKind
}

export const TOAST_DURATION_MS = 4000

let seq = 0
const timers = new Map<number, ReturnType<typeof setTimeout>>()

export const useToastStore = defineStore('toast', {
  state: () => ({
    items: [] as ToastItem[],
  }),
  actions: {
    /** 顯示一則通知，TOAST_DURATION_MS 後自動移除。回傳 id。 */
    push(input: { text: string; kind?: ToastKind }): number {
      seq += 1
      const id = seq
      this.items.push({ id, text: input.text, kind: input.kind ?? 'info' })
      timers.set(
        id,
        setTimeout(() => this.dismiss(id), TOAST_DURATION_MS),
      )
      return id
    },
    dismiss(id: number): void {
      const timer = timers.get(id)
      if (timer !== undefined) {
        clearTimeout(timer)
        timers.delete(id)
      }
      this.items = this.items.filter((item) => item.id !== id)
    },
  },
})
