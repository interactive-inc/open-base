import type { AttachmentBytes } from "@open-base/core/attachment/attachment/domain/values/attachment-bytes.value"
import { AttachmentKekValue } from "@open-base/core/attachment/attachment/domain/values/attachment-kek.value"
import { decodeBase64 } from "@open-base/core/lib/crypto/decode-base64"
import { SystemAttachmentError } from "@open-base/core/attachment/attachment/domain/errors"

/** KEK は 256bit。base64 で env に置く。 */
const KEK_BYTE_LENGTH = 32

type Props = Readonly<{ keys: ReadonlyMap<number, AttachmentBytes> }>

/**
 * env の KEK 一覧を読む。`{"1": "<base64 32 bytes>", "2": "..."}` 形式で、
 * 最大の version が現行鍵になる。ローテーション中は旧 version も残しておく。
 *
 * 未設定・不正な形は起動時ではなく利用時に拒否する（添付機能を使わない配備を止めないため）。
 */
export class AttachmentKekRegistryValue {
  private readonly keys: ReadonlyMap<number, AttachmentBytes>

  private constructor(props: Props) {
    this.keys = props.keys

    Object.freeze(this)
  }

  static fromEnv(raw: string | undefined): AttachmentKekRegistryValue | Error {
    if (raw === undefined || raw.trim() === "") {
      return new SystemAttachmentError(
        "unavailable",
        "attachment_storage_unconfigured",
        "添付機能が設定されていません（ATTACHMENT_KEKS 未設定）",
      )
    }

    let parsed: unknown

    try {
      parsed = JSON.parse(raw)
    } catch {
      return new SystemAttachmentError(
        "validation",
        "attachment_kek_invalid",
        "ATTACHMENT_KEKS が JSON ではありません",
      )
    }

    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return new SystemAttachmentError(
        "validation",
        "attachment_kek_invalid",
        "ATTACHMENT_KEKS は version をキーにした object で指定してください",
      )
    }

    const keys = new Map<number, AttachmentBytes>()

    for (const entry of Object.entries(parsed)) {
      const version = Number(entry[0])

      if (!Number.isSafeInteger(version) || version <= 0 || String(version) !== entry[0]) {
        return new SystemAttachmentError(
          "validation",
          "attachment_kek_invalid",
          "ATTACHMENT_KEKS のキーは先頭のゼロを含まない 1 以上の十進の整数にしてください",
        )
      }

      if (typeof entry[1] !== "string") {
        return new SystemAttachmentError(
          "validation",
          "attachment_kek_invalid",
          "ATTACHMENT_KEKS の値は base64 文字列にしてください",
        )
      }

      const decoded = decodeBase64(entry[1])

      if (decoded === null) {
        return new SystemAttachmentError(
          "validation",
          "attachment_kek_invalid",
          "KEK が base64 ではありません",
        )
      }

      if (decoded.length !== KEK_BYTE_LENGTH) {
        return new SystemAttachmentError(
          "validation",
          "attachment_kek_invalid",
          `ATTACHMENT_KEKS の鍵は ${KEK_BYTE_LENGTH} バイトにしてください`,
        )
      }

      keys.set(version, decoded)
    }

    if (keys.size === 0) {
      return new SystemAttachmentError(
        "validation",
        "attachment_kek_invalid",
        "ATTACHMENT_KEKS が空です",
      )
    }

    return new AttachmentKekRegistryValue({ keys })
  }

  /** 新規暗号化に使う現行鍵。 */
  current(): AttachmentKekValue {
    const version = Math.max(...this.keys.keys())

    const key = this.keys.get(version)

    if (key === undefined) {
      throw new Error("現行 KEK の解決に失敗しました")
    }

    return new AttachmentKekValue({ version, key })
  }

  /** 復号に使う鍵。無い version は復号を拒否する（fail-closed）。 */
  resolve(version: number): AttachmentKekValue | Error {
    const key = this.keys.get(version)

    if (key === undefined) {
      return new SystemAttachmentError(
        "unavailable",
        "attachment_kek_version_missing",
        `この添付の KEK version が設定にありません: ${version}`,
      )
    }

    return new AttachmentKekValue({ version, key })
  }
}
