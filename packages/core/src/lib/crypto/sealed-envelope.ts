import { decodeBase64 } from "@open-base/core/lib/crypto/decode-base64"

/** AES-GCMのnonce。値ごとに乱数で作る96ビット。 */
export const NONCE_BYTE_LENGTH = 12

/** 封筒の形の版。形を変えるときに上げる。 */
export const ENVELOPE_VERSION = 1

/** 鍵の識別子の上限。D1の整数と比べられる範囲に限る。 */
export const MAX_KEY_ID = 2147483647

/**
 * 暗号化したJSONの値。`kid` は暗号化に使った鍵の識別子、`iv` はnonce、`ct` は認証の符号を含む暗号文で、
 * どちらもbase64。平文の値も、平文の長さ以外の性質も持たない。
 */
export type SealedEnvelope = Readonly<{ v: 1; kid: number; iv: string; ct: string }>

/** 封筒の形を確かめ、nonceと暗号文をバイト列に戻す。形が崩れていれば null。 */
export function parseEnvelope(value: unknown) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null
  }
  const record = value as Record<string, unknown>
  if (Object.keys(record).some((key) => !["v", "kid", "iv", "ct"].includes(key))) {
    return null
  }
  if (record.v !== ENVELOPE_VERSION) {
    return null
  }
  if (
    typeof record.kid !== "number" ||
    !Number.isSafeInteger(record.kid) ||
    record.kid < 1 ||
    record.kid > MAX_KEY_ID
  ) {
    return null
  }
  const iv = typeof record.iv === "string" ? decodeBase64(record.iv) : null
  const ct = typeof record.ct === "string" ? decodeBase64(record.ct) : null
  if (iv === null || iv.length !== NONCE_BYTE_LENGTH || ct === null || ct.length < 16) {
    return null
  }
  return { kid: record.kid, iv, ct }
}
