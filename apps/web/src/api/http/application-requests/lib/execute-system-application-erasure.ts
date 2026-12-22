import type { Context } from "@open-base/core/lib/database/execution-context"
import type { Variables } from "@/bindings"
import {
  ApplicationError,
  ForbiddenError,
  NotFoundError,
  UnexpectedError,
} from "@open-base/core/lib/errors"
import { AttachmentErasureError } from "@open-base/core/system/attachment/application/attachments/errors"
import { AttachmentErasureRequestValue } from "@open-base/core/system/attachment/domain/values/attachments/attachment-erasure-request.value"
import { ExecuteAttachmentErasureAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/execute-attachment-erasure.adapter"
import { systemProposalQuery } from "@/api/http/application-requests/lib/system-proposal-query"
import { toErasureApplicationError } from "@/api/http/application-requests/lib/to-erasure-application-error"

/**
 * 承認済みの消去案件を実行する。System operationが人の消去権限・承認済み状態・一回限りの実行許可を
 * 検査し、DEKの破棄と監査を同時に確定する。
 */
export async function executeSystemApplicationErasure(
  c: Context & { readonly var: Pick<Variables, "bearerReadAuthentication" | "session"> },
  number: number,
  executedAt: Date,
): Promise<
  | Readonly<{ kind: "destroyed" | "replayed"; attachmentIds: ReadonlyArray<string> }>
  | ApplicationError
> {
  const authentication = c.var.bearerReadAuthentication
  if (authentication === undefined) {
    return new ForbiddenError("personal data erasure requires a person", "forbidden")
  }
  const proposal = await systemProposalQuery(c).findByNumber(number)
  if (proposal instanceof Error) {
    return new UnexpectedError("failed to find erasure request", { cause: proposal })
  }
  if (
    proposal === null ||
    proposal.completionOperationKey !==
      AttachmentErasureRequestValue.ATTACHMENT_ERASURE_OPERATION_KEY
  ) {
    return new NotFoundError("erasure request not found", "application_not_found")
  }
  const erasure = new ExecuteAttachmentErasureAdapter(c)
  const executed = await erasure.execute({
    authentication,
    proposal,
    executionGuards: [],
    at: executedAt,
  })
  if (executed instanceof AttachmentErasureError) {
    return toErasureApplicationError(executed)
  }
  return { kind: executed.kind, attachmentIds: executed.attachmentIds }
}
