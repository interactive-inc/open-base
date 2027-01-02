import type { AttachmentBytes } from "@open-base/core/attachment/attachment/domain/values/attachment-bytes.value"
import { SystemAttachmentError } from "@open-base/core/attachment/attachment/domain/errors"
import { decodeBase64 } from "@open-base/core/lib/crypto/decode-base64"
import { toBase64 } from "@open-base/core/lib/crypto/to-base64"

type Props = Readonly<{
  version: number
  key: AttachmentBytes
}>

/** AES-GCM の IV 長。 */
const IV_BYTE_LENGTH = 12

/** DEK 長（256bit）。 */
const DEK_BYTE_LENGTH = 32

/** 添付ごとの鍵（DEK）を包む鍵（KEK）。 */
export class AttachmentKekValue {
  readonly version: number
  readonly key: AttachmentBytes

  constructor(props: Props) {
    this.version = props.version
    this.key = props.key

    Object.freeze(this)
  }

  /**
   * 添付を一つ預けるための鍵（DEK）を作り、この KEK で包んで返す。object storage には暗号文しか渡さず、包んだ鍵は行に置くので、
   * レプリカやバックアップ世代にも平文は残らない。
   */
  async issue(): Promise<
    Readonly<{ wrappedDek: string; wrappedDekIv: string; kekVersion: number }>
  > {
    const dek = crypto.getRandomValues(new Uint8Array(DEK_BYTE_LENGTH))
    const iv = crypto.getRandomValues(new Uint8Array(IV_BYTE_LENGTH))
    const wrappingKey = await this.importKey(this.key, ["encrypt"])
    const wrappedDek = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, wrappingKey, dek)

    return {
      wrappedDek: toBase64(new Uint8Array(wrappedDek)),
      wrappedDekIv: toBase64(iv),
      kekVersion: this.version,
    }
  }

  /** 包まれた DEK を取り出す。鍵が違うとき、破棄済みのとき、DEK の長さが違うときは、ここで失敗する。 */
  async unwrap(
    material: Readonly<{ wrappedDek: string; wrappedDekIv: string }>,
  ): Promise<CryptoKey | SystemAttachmentError> {
    // base64 で読めない物は空にして、復号の失敗にそろえる。
    const wrappedDek = decodeBase64(material.wrappedDek) ?? new Uint8Array()
    const iv = decodeBase64(material.wrappedDekIv) ?? new Uint8Array()

    try {
      const wrappingKey = await this.importKey(this.key, ["decrypt"])
      const dek = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, wrappingKey, wrappedDek)

      if (dek.byteLength !== DEK_BYTE_LENGTH) {
        throw new TypeError("鍵の長さが違います")
      }

      return await this.importKey(new Uint8Array(dek), ["encrypt", "decrypt"])
    } catch (cause) {
      return new SystemAttachmentError(
        "unprocessable",
        "attachment_key_unwrap_failed",
        "添付の鍵を復号できません",
        { cause },
      )
    }
  }

  /** 用途を限定した AES-GCM 鍵として取り込む。 */
  private importKey(raw: AttachmentBytes, usages: ("encrypt" | "decrypt")[]): Promise<CryptoKey> {
    return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, usages)
  }
}
