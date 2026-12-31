import { bytesToBase64Url } from "@open-base/core/lib/utils"

/** S256 の照合値。入力は UTF-8、出力は末尾の詰め物のない URL 用の表記。 */
export async function toPkceS256Challenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))
  return bytesToBase64Url(new Uint8Array(digest))
}
