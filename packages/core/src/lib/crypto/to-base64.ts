/** 標準の変換が無い環境でも、大きな添付を引数に展開せずに扱う。 */
export function toBase64(bytes: Uint8Array & { toBase64?: () => string }): string {
  if (typeof bytes.toBase64 === "function") {
    return bytes.toBase64()
  }

  let binary = ""
  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }

  return btoa(binary)
}
