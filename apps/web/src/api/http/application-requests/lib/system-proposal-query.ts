import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemProposals } from "@open-base/core/system/workflow/interface/queries/system-proposals"
import { AttachmentErasureRequestValue } from "@open-base/core/system/attachment/domain/values/attachments/attachment-erasure-request.value"

export function systemProposalQuery(c: Context) {
  return new SystemProposals(c).withVisibility({
    visibleCompletionOperationKeys: [
      null,
      "company.personnel-action.apply",
      "system.record.preserve",
      AttachmentErasureRequestValue.ATTACHMENT_ERASURE_OPERATION_KEY,
    ],
  })
}
