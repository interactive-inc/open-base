import { UnavailableError } from "@open-base/core/lib/errors"

/** 添付DEKの破棄を申請・判断・実行できない理由。内部原因はHTTP応答へ渡さない。 */
export class AttachmentErasureError extends Error {
  constructor(
    readonly code:
      | "invalid"
      | "forbidden"
      | "not_found"
      | "already_erased"
      | "preserved"
      | "duplicate"
      | "not_approved"
      | "conflict"
      | "unavailable",
    options?: ErrorOptions,
  ) {
    super(`attachment erasure ${code}`, options)
    this.name = "AttachmentErasureError"
  }
}

/** 掃除で消せない添付が残った失敗。消した添付は戻らず、残った添付は次の掃除が再試行する。 */
export class AttachmentPurgeError extends UnavailableError {
  constructor(
    readonly purgedIds: ReadonlyArray<string>,
    readonly failedIds: ReadonlyArray<string>,
    options?: ErrorOptions,
  ) {
    super(
      `添付を${purgedIds.length}件消し、${failedIds.length}件を消せませんでした: ${failedIds.join(", ")}`,
      "attachment_purge_incomplete",
      options,
    )

    this.name = "AttachmentPurgeError"
  }
}
