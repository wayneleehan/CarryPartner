/** 使用者輸入的網址只有 http(s) 才能放進 href（擋 javascript:／data: 等）。 */
export function isSafeUrl(url: string | null | undefined): url is string {
  return typeof url === 'string' && /^https?:\/\//i.test(url)
}
