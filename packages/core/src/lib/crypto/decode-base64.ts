import { fromBase64 } from "@open-base/core/lib/crypto/from-base64"

/** base64を開く。base64でなければ null。 */
export function decodeBase64(value: string): Uint8Array<ArrayBuffer> | null {
  try {
    return fromBase64(value)
  } catch {
    return null
  }
}
