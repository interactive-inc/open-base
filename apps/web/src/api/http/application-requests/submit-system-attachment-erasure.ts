import { SubmitApplication } from "@open-base/core/company/procedure/application/submit-application"
import { ApplicationWorkflowAdapter } from "@open-base/core/company/procedure/infrastructure/adapters/application-workflow.adapter"
import type { CompanySessionValue } from "@open-base/core/company/workforce/domain/values/company-session.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import type { Variables } from "@/bindings"
import {
  ApplicationError,
  ConflictError,
  NotFoundError,
  UnexpectedError,
  UnprocessableError,
} from "@open-base/core/lib/errors"
import { ReadSystemProcedure } from "@open-base/core/approval/workflow/interface/queries/read-system-procedure"
import { AttachmentErasureError } from "@open-base/core/attachment/attachment/application/errors"
import { AttachmentErasureRequestValue } from "@open-base/core/attachment/attachment/domain/values/attachment-erasure-request.value"
import { AttachmentErasureRequestAdapter } from "@open-base/core/attachment/attachment/infrastructure/adapters/attachment-erasure-request.adapter"
import { openAttachmentErasureAccess } from "@/api/http/application-requests/open-attachment-erasure-access"
import { toErasureApplicationError } from "@/api/http/application-requests/to-erasure-application-error"

/** 消去の申請の対象を今の添付から固定し、重なりの確かめと一緒に、会社の手続きの申請として出す。 */
export async function submitSystemAttachmentErasure(
  c: Context & { readonly var: Pick<Variables, "bearerReadAuthentication"> },
  input: Readonly<{
    applicant: CompanySessionValue
    templateCode: string
    requestId: string
    scope: unknown
    reason: string
    createdAt: Date
  }>,
): ReturnType<SubmitApplication["execute"]> {
  const definition = await new ReadSystemProcedure(c).execute({ key: input.templateCode })
  if (definition instanceof Error) {
    return new UnexpectedError("failed to find application template", { cause: definition })
  }
  if (definition === null) {
    return new NotFoundError("template not found", "template_not_found")
  }
  if (
    definition.completionOperationKey !==
    AttachmentErasureRequestValue.ATTACHMENT_ERASURE_OPERATION_KEY
  ) {
    return new UnprocessableError(
      "template is not a personal data erasure template",
      "erasure_template_required",
    )
  }
  // 先の申請があると、同じ対象の本文はもう作れない。だから、送り直しは本文を作る前に見分ける。
  const replayed = await new ApplicationWorkflowAdapter(c).findSubmitted({
    seriesId: input.requestId,
    version: 1,
    accountId: input.applicant.accountId,
  })
  if (replayed instanceof ApplicationError) {
    return replayed
  }
  if (replayed !== null) {
    return replayed.proposal.completionOperationKey ===
      AttachmentErasureRequestValue.ATTACHMENT_ERASURE_OPERATION_KEY
      ? replayed
      : new ConflictError("request id is already used", "erasure_request_id_conflict")
  }
  const access = await openAttachmentErasureAccess(c, input.createdAt)
  if (access instanceof ApplicationError) {
    return access
  }
  const prepared = await new AttachmentErasureRequestAdapter(access).build({
    requestId: input.requestId,
    scope: input.scope,
    reason: input.reason,
  })
  if (prepared instanceof AttachmentErasureError) {
    return toErasureApplicationError(prepared)
  }
  const guarded = withRevisionAccess(access, {
    ...access.var.revisions.access,
    guards: prepared.startGuards,
  })
  const applications = new ApplicationWorkflowAdapter(guarded)
  const submitApplication = new SubmitApplication(guarded, { applications })
  const submitted = await submitApplication.execute({
    procedureKey: input.templateCode,
    completionOperationKey: AttachmentErasureRequestValue.ATTACHMENT_ERASURE_OPERATION_KEY,
    payload: prepared.body,
    applicant: { accountId: input.applicant.accountId, employeeId: input.applicant.employeeId },
    seriesId: input.requestId,
    submittedAt: input.createdAt,
  })
  // 同じ添付への申請が並行して保存されると、バッチの中の確かめがこの理由で止める。
  return submitted instanceof UnexpectedError &&
    isAbortedByGuard(submitted.cause, "attachment_erasure_duplicate")
    ? new ConflictError("erasure request conflicts", "erasure_duplicate", { cause: submitted })
    : submitted
}
