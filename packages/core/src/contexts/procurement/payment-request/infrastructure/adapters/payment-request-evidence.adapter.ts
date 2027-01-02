import { ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { PaymentRequestEntity } from "@open-base/core/procurement/payment-request/domain/entities/payment-request.entity"
import { SystemAttachmentEvidence } from "@open-base/core/attachment/attachment/interface/operations/system-attachment-evidence"

/** 支払依頼に新しく足した証憑を、記録する本人のSystemの添付として確かめて紐付ける。 */
export class PaymentRequestEvidenceAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepareLinks(items: PaymentRequestEntity["addedEvidence"]) {
    if (items.length === 0) {
      return []
    }

    const prepared = await new SystemAttachmentEvidence(this.c).prepare({
      attachmentIds: items.map((item) => item.attachment_id),
      ownerAccountId: this.c.var.revisions.access.accountId,
      linkedAttachmentIds: new Set(),
      expected: items.map((item) => ({
        id: item.attachment_id,
        sha256: item.sha256,
        fileName: item.file_name,
        contentType: item.content_type,
        byteSize: item.byte_size,
      })),
      at: this.c.var.revisions.access.now,
    })

    if (prepared instanceof Error) {
      return prepared.kind === "unexpected" || prepared.kind === "unavailable"
        ? new UnavailableError("payment_request_evidence_unavailable", undefined, {
            cause: prepared,
          })
        : new ConflictError("payment_request_evidence_invalid", undefined, { cause: prepared })
    }

    return [...prepared.guards, ...prepared.effects]
  }
}
