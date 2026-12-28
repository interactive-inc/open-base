/**
 * UTF-8 の文字列またはバイト列を SHA-256 でハッシュ化し、小文字16進の64文字文字列にする
 */
export async function toSha256Hex(value: string | Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    typeof value === "string" ? new TextEncoder().encode(value) : value,
  )

  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("")
}
