import { AttachmentScanAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/attachment-scan.adapter"
import type { AttachmentScan } from "@open-base/core/system/attachment/domain/definitions/attachments/attachment-scan.definition"
import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"
import { AttachmentScanPolicy } from "@open-base/core/system/attachment/domain/policies/attachment-scan.policy"
import type {
  AttachmentContentScanInput,
  SystemAttachmentScanContext,
} from "@open-base/core/system/attachment/interface/ports/attachment-content-scanner"
import type { SystemDatabaseContext } from "@open-base/core/lib/database/execution-context"

type Context = SystemDatabaseContext & SystemAttachmentScanContext

/**
 * pending の検査を一つ進める。検査器があれば判定を記録し、実行できなければ failed にする。
 * 検査器が無ければ、検査を構成しない明示があるときだけ unscanned にし、無ければ pending のまま返す。
 */
export async function recordAttachmentScan(
  c: Context,
  pending: AttachmentScan,
  input: AttachmentContentScanInput,
  notConfigured: boolean,
  at: Date,
): Promise<AttachmentScan | SystemAttachmentError> {
  if (pending.state !== "pending")
    return new SystemAttachmentError(
      "validation",
      "attachment_scan_transition_invalid",
      "検査を待つ添付ではありません",
    )
  const scans = new AttachmentScanAdapter(c)
  const scanner = c.var.attachmentScanner
  if (scanner === undefined)
    return notConfigured ? scans.transition(pending, "unscanned", null, at) : pending
  const result = await (async () => {
    try {
      return await scanner.scan(input)
    } catch (cause) {
      return new Error("attachment scanner threw", { cause })
    }
  })()
  if (result instanceof Error || (result.verdict !== "clean" && result.verdict !== "infected"))
    return scans.transition(pending, "failed", "scanner_unavailable", at)
  return scans.transition(
    pending,
    result.verdict,
    AttachmentScanPolicy.normalizeReasonCode(result.reasonCode),
    at,
  )
}
