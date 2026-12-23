import { decodeBase64 } from "@open-base/core/lib/crypto/decode-base64"

type Props = Readonly<{ kid: number; iv: string; ct: string }>

/**
 * 暗号化したJSONの値。`v` は封筒の形の版で、形を変えるときに上げる。`kid` は暗号化に使った鍵の識別子、`iv` はnonce、
 * `ct` は認証の符号を含む暗号文で、どちらもbase64。平文の値も、平文の長さ以外の性質も持たない。項目の順は保存する
 * JSONの順になる。
 */
export class SealedEnvelope {
  /** AES-GCMのnonce。値ごとに乱数で作る96ビット。 */
  static readonly NONCE_BYTE_LENGTH = 12

  /** 鍵の識別子の上限。D1の整数と比べられる範囲に限る。 */
  static readonly MAX_KEY_ID = 2147483647

  readonly v = 1
  readonly kid: number
  readonly iv: string
  readonly ct: string

  constructor(props: Props) {
    this.kid = props.kid
    this.iv = props.iv
    this.ct = props.ct

    Object.freeze(this)
  }

  /** 保存した値を封筒として読む。形が崩れていれば null。 */
  static parse(value: unknown) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return null
    }

    const record = value as Record<string, unknown>

    if (Object.keys(record).some((key) => !["v", "kid", "iv", "ct"].includes(key))) {
      return null
    }

    if (record.v !== 1) {
      return null
    }

    if (
      typeof record.kid !== "number" ||
      !Number.isSafeInteger(record.kid) ||
      record.kid < 1 ||
      record.kid > SealedEnvelope.MAX_KEY_ID
    ) {
      return null
    }

    if (typeof record.iv !== "string" || typeof record.ct !== "string") {
      return null
    }

    const envelope = new SealedEnvelope({ kid: record.kid, iv: record.iv, ct: record.ct })

    return envelope.bytes() === null ? null : envelope
  }

  /** nonceと暗号文をバイト列に戻す。base64か長さが崩れていれば null。 */
  bytes() {
    const nonce = decodeBase64(this.iv)
    const ciphertext = decodeBase64(this.ct)

    if (
      nonce === null ||
      nonce.length !== SealedEnvelope.NONCE_BYTE_LENGTH ||
      ciphertext === null ||
      ciphertext.length < 16
    ) {
      return null
    }

    return { nonce, ciphertext }
  }
}
