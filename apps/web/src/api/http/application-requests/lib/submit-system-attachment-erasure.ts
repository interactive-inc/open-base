import { OpenCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import { resolveActiveSystemAccountId } from "@/api/http/accounts/resolve-active-system-account-id"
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
import { loadSystemProcedure } from "@/api/http/application-templates/lib/load-system-procedure"
import { parseSystemProcedurePolicy } from "@/api/http/application-templates/lib/parse-system-procedure-policy"
import { AttachmentErasureError } from "@open-base/core/system/attachment/application/attachments/errors"
import { AttachmentErasureRequestValue } from "@open-base/core/system/attachment/domain/values/attachments/attachment-erasure-request.value"
import { AttachmentErasureRequestAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/attachment-erasure-request.adapter"
import {
  type SystemApplicationResult,
  startSystemApplication,
} from "@/api/http/application-requests/lib/start-system-application"
import { systemProposalQuery } from "@/api/http/application-requests/lib/system-proposal-query"
import { toErasureApplicationError } from "@/api/http/application-requests/lib/to-erasure-application-error"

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
): Promise<SystemApplicationResult | ApplicationError> {
  const definition = await loadSystemProcedure(c, input.templateCode)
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
  const policy = parseSystemProcedurePolicy(definition)
  if (policy instanceof Error) {
    return new UnexpectedError("invalid application template")
  }
  const authentication = c.var.bearerReadAuthentication
  const session = c.var.session
  if (authentication === undefined || session === null) {
    return new ForbiddenError("personal data erasure requires a person", "forbidden")
  }
  const accountId = await resolveActiveSystemAccountId(c, session.accountId)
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
    const applicant = await new OpenCompanyEmployeeDirectory(c).findById(input.applicantId)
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
  const erasureRequest = new AttachmentErasureRequestAdapter(c)
  const prepared = await erasureRequest.build({
    authentication,
    requestId: input.requestId,
    scope: input.scope,
    reason: input.reason,
    at: input.createdAt,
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
    seriesId: prepared.seriesId,
    version: 1,
    supersedesProposalId: null,
    systemBody: true,
    startGuards: prepared.startGuards,
  })
  if (started instanceof ConflictError && started.code === "authority_changed") {
    // 同じ添付への申請が並行して作られた場合も、案件作成の検査がここで止める。
    return new ConflictError("erasure request conflicts", "erasure_duplicate", { cause: started })
  }
  return started
}
