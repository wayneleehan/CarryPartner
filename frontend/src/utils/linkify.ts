// 把純文字中的 http(s) URL 轉成 <a target="_blank" rel="noopener">，其餘文字一律 HTML escape（spec §12.7）。

const URL_RE = /https?:\/\/[^\s<>"']+/g
const TRAILING_PUNCT_RE = /[.,;:!?)）」』\]]+$/

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * 回傳可直接以 v-html 輸出的安全字串。
 * URL 片段與非 URL 片段都先經 escapeHtml 處理，因此不會產生可注入的標籤或屬性。
 */
export function linkify(text: string): string {
  let out = ''
  let last = 0
  for (const m of text.matchAll(URL_RE)) {
    const start = m.index ?? 0
    const url = m[0].replace(TRAILING_PUNCT_RE, '')
    out += escapeHtml(text.slice(last, start))
    const safe = escapeHtml(url)
    out += `<a href="${safe}" target="_blank" rel="noopener">${safe}</a>`
    last = start + url.length
  }
  out += escapeHtml(text.slice(last))
  return out
}
