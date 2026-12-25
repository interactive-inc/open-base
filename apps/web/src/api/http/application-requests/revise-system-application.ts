import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { resolveActiveCompanyAccountParticipant } from "@/api/http/accounts/resolve-active-company-account-participant"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { Variables } from "@/bindings"
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnexpectedError,
} from "@open-base/core/lib/errors"
import { startSystemApplication } from "@/api/http/application-requests/start-system-application"
import { systemProposalQuery } from "@/api/http/application-requests/system-proposal-query"
import { parseSystemProcedurePolicy } from "@/api/http/application-templates/parse-system-procedure-policy"

export async function reviseSystemApplication(
  c: Context & { readonly var: Pick<Variables, "session"> },
  input: Readonly<{
    number: number
    applicantId: EmployeeId
    payload: unknown
    revisedAt: Date
    mode: "edit" | "resubmit"
  }>,
): ReturnType<typeof startSystemApplication> {
  const current = await systemProposalQuery(c).findByNumber(input.number)
  if (current instanceof Error) {
    return new UnexpectedError("failed to find application", { cause: current })
  }
  if (current === null) {
    return new NotFoundError("application not found", "application_not_found")
  }
  const participant = await resolveActiveCompanyAccountParticipant(c, current.createdByAccountId)
  if (participant instanceof Error) {
    return new UnexpectedError("failed to resolve application owner", { cause: participant })
  }
  if (participant === null || participant.employeeId !== input.applicantId) {
    return new ForbiddenError("not the applicant", "not_applicant")
  }
  const policy = parseSystemProcedurePolicy(current.decisionPolicyJson)
  if (policy instanceof Error) {
    return new UnexpectedError("invalid application procedure", { cause: policy })
  }
  if (current.completionOperationKey !== null) {
    return new ConflictError(
      "system application must use its dedicated route",
      "system_template_requires_dedicated_route",
    )
  }
  if (input.mode === "edit") {
    if (current.status !== "pending") {
      return new ConflictError("application is already decided", "not_pending")
    }
    if (policy.workflow !== null) {
      return new ConflictError(
        "workflow application can only be edited when resubmitting a return",
        "workflow_locked",
      )
    }
  } else if (current.status !== "returned" || policy.workflow === null) {
    return new ConflictError("application is not returned", "not_returned")
  }

  // 手続きは今の版を使うので、差し戻した後に手続きを直しても出し直せる。
  return startSystemApplication(c, {
    applicantId: input.applicantId,
    procedureKey: current.procedureKey,
    completionOperationKey: null,
    payload: input.payload,
    createdAt: input.revisedAt,
    previousCaseId: current.caseId,
  })
}
