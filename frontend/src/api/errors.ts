// 統一錯誤型別（spec §3.2、§12.7）。http 與 mock 都拋這個類別。
export class ApiError extends Error {
  status: number
  code: string
  detail: string
  errors?: unknown[]

  constructor(status: number, code: string, detail: string, errors?: unknown[]) {
    super(detail)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.detail = detail
    this.errors = errors
  }
}
