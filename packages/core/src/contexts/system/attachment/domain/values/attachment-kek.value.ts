import type { AttachmentBytes } from "@open-base/core/system/attachment/domain/values/attachment-bytes.value"
import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"
import { decodeBase64 } from "@open-base/core/lib/crypto/decode-base64"
import { toBase64 } from "@open-base/core/lib/crypto/to-base64"

type Props = Readonly<{
  version: number
  key: AttachmentBytes
}>

/** 本体の復号に要る鍵の材料と、復号した内容を確かめるための記録。 */
type Material = Readonly<{
  wrappedDek: string
  wrappedDekIv: string
  contentIv: string
  plaintextSha256: string
  byteSize: number
}>

/** AES-GCM の IV 長。全ての添付操作で共有する。 */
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
   * 添付本体を封筒暗号化する。オブジェクトごとの DEK で本体を暗号化し、DEK はこの KEK で包む。
   * object storage には暗号文しか渡らないため、レプリカやバックアップ世代にも平文は残らない。
   */
  async encrypt(plaintext: AttachmentBytes): Promise<
    Readonly<{
      ciphertext: AttachmentBytes
      contentIv: string
      wrappedDek: string
      wrappedDekIv: string
      kekVersion: number
      plaintextSha256: string
    }>
  > {
    const dek = crypto.getRandomValues(new Uint8Array(DEK_BYTE_LENGTH))
    const contentIv = crypto.getRandomValues(new Uint8Array(IV_BYTE_LENGTH))
    const dekIv = crypto.getRandomValues(new Uint8Array(IV_BYTE_LENGTH))
    const contentKey = await this.importKey(dek, "encrypt")

    const ciphertext = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: contentIv },
      contentKey,
      plaintext,
    )

    const wrappingKey = await this.importKey(this.key, "encrypt")
    const wrappedDek = await crypto.subtle.encrypt({ name: "AES-GCM", iv: dekIv }, wrappingKey, dek)

    return {
      ciphertext: new Uint8Array(ciphertext),
      contentIv: toBase64(contentIv),
      wrappedDek: toBase64(new Uint8Array(wrappedDek)),
      wrappedDekIv: toBase64(dekIv),
      kekVersion: this.version,
      plaintextSha256: await this.digest(plaintext),
    }
  }

  /**
   * 暗号文を復号し、預かった時の大きさとハッシュに一致する内容だけを返す。
   * 鍵破棄済み（wrappedDek が無い）ものはここへ来る前に拒否する。
   */
  async decrypt(
    ciphertext: AttachmentBytes,
    material: Material,
  ): Promise<AttachmentBytes | SystemAttachmentError> {
    const dek = await this.unwrap(material)

    if (dek instanceof Error) {
      return dek
    }

    const contentKey = await this.importKey(dek, "decrypt")
    const plaintext = await this.open(contentKey, material.contentIv, ciphertext)

    if (plaintext === null) {
      return new SystemAttachmentError(
        "unprocessable",
        "attachment_decrypt_failed",
        "添付を復号できません",
      )
    }

    if (
      plaintext.byteLength !== material.byteSize ||
      (await this.digest(plaintext)) !== material.plaintextSha256
    ) {
      return new SystemAttachmentError(
        "unprocessable",
        "attachment_integrity_mismatch",
        "添付の内容がメタデータと一致しません",
      )
    }

    return plaintext
  }

  /** 包まれた DEK を取り出す。鍵が違うとき、破棄済みのとき、DEK の長さが違うときは、ここで失敗する。 */
  private async unwrap(material: Material): Promise<AttachmentBytes | SystemAttachmentError> {
    const wrappingKey = await this.importKey(this.key, "decrypt")
    const wrappedDek = decodeBase64(material.wrappedDek)

    const dek =
      wrappedDek === null ? null : await this.open(wrappingKey, material.wrappedDekIv, wrappedDek)

    if (dek === null || dek.byteLength !== DEK_BYTE_LENGTH) {
      return new SystemAttachmentError(
        "unprocessable",
        "attachment_key_unwrap_failed",
        "添付の鍵を復号できません",
      )
    }

    return dek
  }

  /** AES-GCM の暗号文を開く。IV が読めない時と、認証に失敗した時は null。 */
  private async open(
    key: CryptoKey,
    encodedIv: string,
    ciphertext: AttachmentBytes,
  ): Promise<AttachmentBytes | null> {
    const iv = decodeBase64(encodedIv)

    if (iv === null) {
      return null
    }

    try {
      return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext))
    } catch {
      return null
    }
  }

  /** 用途を限定した AES-GCM 鍵として取り込む。 */
  private importKey(raw: AttachmentBytes, usage: "encrypt" | "decrypt"): Promise<CryptoKey> {
    return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, [usage])
  }

  /** 平文の整合性検証に使うダイジェスト。 */
  private async digest(bytes: AttachmentBytes): Promise<string> {
    const digest = await crypto.subtle.digest("SHA-256", bytes)

    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("")
  }
}
