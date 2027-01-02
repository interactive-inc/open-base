import type { Context } from "@open-base/core/lib/database/execution-context"
import type { Variables } from "@/bindings"
import { ApplicationError, NotFoundError, UnexpectedError } from "@open-base/core/lib/errors"
import { AttachmentErasureError } from "@open-base/core/attachment/attachment/application/errors"
import { AttachmentErasureRequestValue } from "@open-base/core/attachment/attachment/domain/values/attachment-erasure-request.value"
import { ExecuteAttachmentErasureAdapter } from "@open-base/core/attachment/attachment/infrastructure/adapters/execute-attachment-erasure.adapter"
import { openAttachmentErasureAccess } from "@/api/http/application-requests/open-attachment-erasure-access"
import { systemProposalQuery } from "@/api/http/application-requests/system-proposal-query"
import { toErasureApplicationError } from "@/api/http/application-requests/to-erasure-application-error"

/**
 * 承認済みの消去案件を実行する。人の消去権限をここで確かめ、承認済みの状態と一回限りの実行許可の検査、DEKの破棄、
 * 監査は、System operationが同時に確定する。
 */
export async function executeSystemApplicationErasure(
  c: Context & { readonly var: Pick<Variables, "bearerReadAuthentication"> },
  number: number,
  executedAt: Date,
): Promise<
  | Readonly<{ kind: "destroyed" | "replayed"; attachmentIds: ReadonlyArray<string> }>
  | ApplicationError
> {
  const access = await openAttachmentErasureAccess(c, executedAt)
  if (access instanceof ApplicationError) {
    return access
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
  const executed = await new ExecuteAttachmentErasureAdapter(access).execute({ proposal })
  return executed instanceof AttachmentErasureError ? toErasureApplicationError(executed) : executed
}
