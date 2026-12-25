/**
 * 可替換素材介面（D8）：以邏輯鍵查詢 public/assets/manifest.json。
 * 查不到或載入失敗時回傳 null，由呼叫端改用程式繪製元件；遊戲邏輯不依賴圖片存在。
 */
interface AssetEntry {
  url: string
  fullUrl?: string
}
let entries: Record<string, AssetEntry> = {}
const failed = new Set<string>()

export async function loadAssetManifest(): Promise<void> {
  try {
    const res = await fetch('assets/manifest.json', { cache: 'no-store' })
    if (res.ok) entries = (await res.json()).assets ?? {}
  } catch {
    entries = {}
  }
}

export function assetUrl(key: string): string | null {
  if (failed.has(key)) return null
  return entries[key]?.url ?? null
}

/** 原尺寸版本（運鏡放大時使用）；沒有時回傳一般版本 */
export function assetFullUrl(key: string): string | null {
  if (failed.has(key)) return null
  return entries[key]?.fullUrl ?? entries[key]?.url ?? null
}

export function markAssetFailed(key: string): void {
  failed.add(key)
}

export function assetKeys(): string[] {
  return Object.keys(entries)
}
