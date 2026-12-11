// 圖片路徑解析（spec §7.13）。與 components/ui/Avatar.vue 內的私有函式採同一規則。

const PASSTHROUGH_PREFIXES = ['http://', 'https://', 'data:', 'blob:', '/demo/']

/**
 * null → null；http(s)://、data:、blob:、/demo/ 開頭原樣回傳；
 * 其他相對路徑（例如 /uploads/…）前綴 VITE_API_BASE_URL。
 */
export function assetUrl(url: string | null): string | null {
  if (url === null) return null
  // public/ 底下的 demo 圖要跟著部署的 base path（例如 GitHub Pages 的 /CarryPartner/）
  if (url.startsWith('/demo/')) return `${import.meta.env.BASE_URL}${url.slice(1)}`
  if (PASSTHROUGH_PREFIXES.some((p) => url.startsWith(p))) return url
  const base = import.meta.env.VITE_API_BASE_URL ?? ''
  return `${base}${url}`
}
