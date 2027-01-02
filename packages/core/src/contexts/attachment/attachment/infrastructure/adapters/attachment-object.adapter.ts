import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemAttachmentError } from "@open-base/core/attachment/attachment/domain/errors"

/** 配備の添付の保存先。 */
type OperationOptions = Readonly<{ env: Readonly<{ ATTACHMENTS?: R2Bucket }> }>

/** 添付の本体を置く場所。保存先をほかの用途と共用しても、この下のキーだけに触る。 */
const KEY_PREFIX = "att/"

/**
 * 添付本体の保管。暗号文だけを扱い、同じキーへの上書き API を持たない（write-once）。
 * 物理削除は掃除バッチと消去運用からだけ呼ぶ。
 */
export class AttachmentObjectAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  private bucket(options: OperationOptions, objectKey: string): R2Bucket | SystemAttachmentError {
    const bucket = options.env.ATTACHMENTS

    if (bucket === undefined) {
      return new SystemAttachmentError(
        "unavailable",
        "attachment_storage_unconfigured",
        "添付機能が設定されていません（ATTACHMENTS binding 未設定）",
      )
    }

    if (!objectKey.startsWith(KEY_PREFIX)) {
      return new SystemAttachmentError(
        "validation",
        "attachment_object_key_invalid",
        "添付の置き場所ではないキーには触れません",
      )
    }

    return bucket
  }

  /** `ciphertext` は大きさの決まった流れ（`FixedLengthStream`）に限る。途中で切れた本体は残らない。 */
  async put(
    options: OperationOptions,
    objectKey: string,
    ciphertext: ReadableStream,
  ): Promise<void | SystemAttachmentError> {
    const bucket = this.bucket(options, objectKey)

    if (bucket instanceof Error) {
      return bucket
    }

    try {
      const stored = await bucket.put(objectKey, ciphertext, {
        onlyIf: { etagDoesNotMatch: "*" },
      })

      if (stored === null) {
        return new SystemAttachmentError(
          "validation",
          "attachment_object_exists",
          "保存済みの添付は上書きできません",
        )
      }

      return undefined
    } catch (error) {
      return new SystemAttachmentError(
        "unexpected",
        "attachment_store_failed",
        "添付の保存に失敗しました",
        { cause: error },
      )
    }
  }

  /** 本体の一部を読む流れを返す。`size` は、範囲によらず本体の全部の大きさになる。 */
  async get(
    options: OperationOptions,
    objectKey: string,
    range: Readonly<{ offset: number; length: number }>,
  ): Promise<R2ObjectBody | SystemAttachmentError> {
    const bucket = this.bucket(options, objectKey)

    if (bucket instanceof Error) {
      return bucket
    }

    try {
      const object = await bucket.get(objectKey, { range })

      if (object === null) {
        return new SystemAttachmentError(
          "not_found",
          "attachment_object_missing",
          "添付の実体が見つかりません",
        )
      }

      return object
    } catch (error) {
      return new SystemAttachmentError(
        "unexpected",
        "attachment_read_failed",
        "添付の取得に失敗しました",
        { cause: error },
      )
    }
  }

  async exists(
    options: OperationOptions,
    objectKey: string,
  ): Promise<boolean | SystemAttachmentError> {
    const bucket = this.bucket(options, objectKey)

    if (bucket instanceof Error) {
      return bucket
    }

    try {
      return (await bucket.head(objectKey)) !== null
    } catch (error) {
      return new SystemAttachmentError(
        "unexpected",
        "attachment_head_failed",
        "添付の存在確認に失敗しました",
        { cause: error },
      )
    }
  }

  /** 掃除バッチと消去運用専用。通常の業務経路からは呼ばない。 */
  async delete(
    options: OperationOptions,
    objectKey: string,
  ): Promise<void | SystemAttachmentError> {
    const bucket = this.bucket(options, objectKey)

    if (bucket instanceof Error) {
      return bucket
    }

    try {
      await bucket.delete(objectKey)

      return undefined
    } catch (error) {
      return new SystemAttachmentError(
        "unexpected",
        "attachment_delete_failed",
        "添付の削除に失敗しました",
        { cause: error },
      )
    }
  }
}
