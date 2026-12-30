/** 渡された範囲のバイト列を小文字の16進にする。 */
export function toHex(value: ArrayBuffer | Uint8Array): string {
  const bytes = ArrayBuffer.isView(value) ? value : new Uint8Array(value)
  if ("toHex" in bytes && typeof bytes.toHex === "function") {
    return bytes.toHex()
  }

  let result = ""
  for (const byte of bytes) {
    result += byte.toString(16).padStart(2, "0")
  }
  return result
}
