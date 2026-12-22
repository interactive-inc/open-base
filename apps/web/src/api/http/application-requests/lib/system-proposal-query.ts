import type { Context } from "@open-base/core/lib/database/execution-context"
import { OpenSystemProposals } from "@open-base/core/system/workflow/interface/operations/open-system-proposals"
import { AttachmentErasureRequestValue } from "@open-base/core/system/attachment/domain/values/attachments/attachment-erasure-request.value"

export function systemProposalQuery(c: Context) {
  return new OpenSystemProposals(c).withVisibility({
    visibleCompletionOperationKeys: [
      null,
      "company.personnel-action.apply",
      "system.record.preserve",
      AttachmentErasureRequestValue.ATTACHMENT_ERASURE_OPERATION_KEY,
    ],
  })
}
