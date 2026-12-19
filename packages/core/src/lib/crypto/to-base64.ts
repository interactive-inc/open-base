/** バイト列を base64 にする。D1 へ鍵と IV を載せるために使う。 */
export function toBase64(bytes: Uint8Array<ArrayBuffer>): string {
  let binary = ""

  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }

  return btoa(binary)
}
