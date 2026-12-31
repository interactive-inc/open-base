/** バイト列に戻す。読めない値では atob の例外を呼び出し側に返す。 */
export function fromBase64(
  value: string,
  alphabet: "base64" | "base64url" = "base64",
): Uint8Array<ArrayBuffer> {
  const binary = atob(
    alphabet === "base64url" ? value.replaceAll("-", "+").replaceAll("_", "/") : value,
  )
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}
