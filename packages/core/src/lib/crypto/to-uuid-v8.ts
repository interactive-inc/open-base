/** 計算済みの16進数の先頭32桁から、版とバリアントだけを固定した UUID を作る。 */
export function toUuidV8(hex: string): string {
  if (!/^[0-9a-fA-F]{32}/.test(hex)) {
    throw new TypeError("UUID の元には16進数の32桁が必要です")
  }

  const variant = ((Number.parseInt(hex.charAt(16), 16) & 0x3) | 0x8).toString(16)
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}
