import { decodeBase64 } from "@open-base/core/lib/crypto/decode-base64"
import { SystemAttachmentError } from "@open-base/core/attachment/attachment/domain/errors"
import type { AttachmentBytes } from "@open-base/core/attachment/attachment/domain/values/attachment-bytes.value"

type Props = Readonly<{
  /** 添付ごとの鍵（DEK）。 */
  key: CryptoKey
  attachmentId: string
  /** 平文の大きさ。 */
  byteSize: number
  /** 本体を丸ごと一度に暗号化していた頃の添付だけが行に持つ IV。かたまりに分けた添付は null。 */
  contentIv: string | null
}>

/** 一つのかたまりの平文の大きさ。預ける間も返す間も、本体をこの単位でしかメモリに載せない。保存した物の形なので変えない。 */
const CHUNK_BYTE_SIZE = 1024 * 1024

const IV_BYTE_LENGTH = 12

const TAG_BYTE_LENGTH = 16

/**
 * 添付の本体を、かたまりごとに AES-256-GCM で暗号化する。保存する形は、どのかたまりも「乱数の IV、暗号文、認証の印」で、
 * これを順に並べる。認証には添付の識別子、全体の大きさ、かたまりの番号も入れるので、別の添付のかたまり、入れ替えた順番、
 * 末尾を切った本体、大きさを書き換えた行は、どれも開けない。丸ごと暗号化した添付は、大きなかたまりが一つある物として開く。
 */
export class AttachmentChunkCipherValue {
  private readonly key: CryptoKey
  private readonly attachmentId: string
  private readonly byteSize: number
  private readonly contentIv: string | null
  /** 平文を切り分ける大きさ。最後のかたまりは、残りの分だけになる。 */
  readonly chunkByteSize: number
  /** 暗号化した本体を切り分ける大きさ。 */
  readonly storedChunkByteSize: number
  /** 暗号化した本体の全部の大きさ。 */
  readonly storedByteSize: number

  constructor(props: Props) {
    this.key = props.key
    this.attachmentId = props.attachmentId
    this.byteSize = props.byteSize
    this.contentIv = props.contentIv

    this.chunkByteSize =
      props.contentIv === null ? Math.min(CHUNK_BYTE_SIZE, props.byteSize) : props.byteSize

    const added = props.contentIv === null ? IV_BYTE_LENGTH + TAG_BYTE_LENGTH : TAG_BYTE_LENGTH

    this.storedChunkByteSize = this.chunkByteSize + added
    this.storedByteSize = props.byteSize + Math.ceil(props.byteSize / this.chunkByteSize) * added

    Object.freeze(this)
  }

  /** 平文の `offset` バイト目が入るかたまりの番号。 */
  indexAt(offset: number): number {
    return Math.floor(offset / this.chunkByteSize)
  }

  /** 平文のかたまりを、保存する形にする。並べる順に、IV と、印の付いた暗号文を返す。 */
  async seal(index: number, chunk: AttachmentBytes): Promise<ReadonlyArray<AttachmentBytes>> {
    const iv = crypto.getRandomValues(new Uint8Array(IV_BYTE_LENGTH))

    const ciphertext = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: this.position(index) },
      this.key,
      chunk,
    )

    return [iv, new Uint8Array(ciphertext)]
  }

  /** 保存した形を平文に戻す。預けた時のままの、この添付の、この番号のかたまりでなければ開けない。 */
  async open(
    index: number,
    stored: AttachmentBytes,
  ): Promise<AttachmentBytes | SystemAttachmentError> {
    try {
      if (this.contentIv !== null) {
        const iv = decodeBase64(this.contentIv) ?? new Uint8Array()

        return new Uint8Array(
          await crypto.subtle.decrypt({ name: "AES-GCM", iv }, this.key, stored),
        )
      }

      return new Uint8Array(
        await crypto.subtle.decrypt(
          {
            name: "AES-GCM",
            iv: stored.subarray(0, IV_BYTE_LENGTH),
            additionalData: this.position(index),
          },
          this.key,
          stored.subarray(IV_BYTE_LENGTH),
        ),
      )
    } catch (cause) {
      return new SystemAttachmentError(
        "unprocessable",
        "attachment_decrypt_failed",
        "添付を復号できません",
        { cause },
      )
    }
  }

  /** 認証に入れる、かたまりの居場所。大きさを入れるので、終わりの位置も一緒に決まる。 */
  private position(index: number): Uint8Array<ArrayBuffer> {
    return new TextEncoder().encode(`${this.attachmentId}:${this.byteSize}:${index}`)
  }
}
