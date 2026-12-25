import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { RequireActiveAccount } from "@open-base/core/system/identity/interface/queries/require-active-account"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { Variables } from "@/bindings"
import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnexpectedError,
  UnprocessableError,
} from "@open-base/core/lib/errors"
import { ReadSystemProcedure } from "@open-base/core/system/workflow/interface/queries/read-system-procedure"
import { parseSystemProcedurePolicy } from "@/api/http/application-templates/parse-system-procedure-policy"
import { AttachmentErasureError } from "@open-base/core/system/attachment/application/errors"
import { AttachmentErasureRequestValue } from "@open-base/core/system/attachment/domain/values/attachment-erasure-request.value"
import { AttachmentErasureRequestAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-erasure-request.adapter"
import { openAttachmentErasureAccess } from "@/api/http/application-requests/open-attachment-erasure-access"
import { startSystemApplication } from "@/api/http/application-requests/start-system-application"
import { systemProposalQuery } from "@/api/http/application-requests/system-proposal-query"
import { toErasureApplicationError } from "@/api/http/application-requests/to-erasure-application-error"

/** 消去申請テンプレートで、System operationが固定した対象と申請監査を承認手続へ提出する。 */
export async function submitSystemAttachmentErasure(
  c: Context & { readonly var: Pick<Variables, "bearerReadAuthentication" | "session"> },
  input: Readonly<{
    applicantId: EmployeeId
    templateCode: string
    requestId: string
    scope: unknown
    reason: string
    createdAt: Date
  }>,
): ReturnType<typeof startSystemApplication> {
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
  const policy = parseSystemProcedurePolicy(definition.decisionPolicyJson)
  if (policy instanceof Error) {
    return new UnexpectedError("invalid application template")
  }
  const session = c.var.session
  if (session === null) {
    return new ForbiddenError("personal data erasure requires a person", "forbidden")
  }
  const accountId = await new RequireActiveAccount(c).execute({ accountId: session.accountId })
  if (accountId instanceof Error) {
    return new UnexpectedError("failed to resolve canonical applicant", { cause: accountId })
  }
  const query = systemProposalQuery(c)
  const replayed = await query.findBySeriesVersion({
    seriesId: input.requestId,
    version: 1,
    creatorAccountId: accountId,
  })
  if (replayed instanceof Error) {
    return new UnexpectedError("failed to find erasure request", { cause: replayed })
  }
  if (replayed !== null) {
    if (
      replayed.completionOperationKey !==
      AttachmentErasureRequestValue.ATTACHMENT_ERASURE_OPERATION_KEY
    ) {
      return new ConflictError("request id is already used", "erasure_request_id_conflict")
    }
    const applicant = await new CompanyEmployeeDirectory(c).findById(input.applicantId)
    if (applicant instanceof Error || applicant === null) {
      return new UnexpectedError("failed to find applicant", {
        cause: applicant instanceof Error ? applicant : undefined,
      })
    }
    return {
      proposal: replayed,
      applicantName: applicant.officialName,
      approverRoles: policy.approverRoles,
    }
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
  const started = await startSystemApplication(c, {
    applicantId: input.applicantId,
    schema: null,
    policy,
    procedureKey: definition.key,
    procedureRevision: definition.revision,
    payload: prepared.body,
    createdAt: input.createdAt,
    seriesId: input.requestId,
    systemBody: true,
    startGuards: prepared.startGuards,
  })
  // 同じ添付への申請が並行して作られると、案件作成の検査がこの語で止める。
  if (
    started instanceof UnexpectedError &&
    started.cause instanceof Error &&
    started.cause.message.includes("attachment_erasure_duplicate")
  ) {
    return new ConflictError("erasure request conflicts", "erasure_duplicate", { cause: started })
  }
  return started
}
