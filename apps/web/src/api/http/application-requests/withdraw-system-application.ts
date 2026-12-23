import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { resolveActiveCompanyAccountParticipant } from "@/api/http/accounts/resolve-active-company-account-participant"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnexpectedError,
} from "@open-base/core/lib/errors"
import { CancelSystemProcedure } from "@open-base/core/system/workflow/interface/operations/cancel-system-procedure"
import { SystemWorkflow } from "@open-base/core/system/workflow/interface/operations/system-workflow"
import { systemProposalQuery } from "@/api/http/application-requests/system-proposal-query"

export async function withdrawSystemApplication(
  c: Context,
  input: Readonly<{ number: number; applicantId: EmployeeId; withdrawnAt: Date }>,
): Promise<true | ApplicationError> {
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
  // 廃止した記録の保全の申請は専用の経路を持たないため、ここで取り下げる。
  if (
    current.completionOperationKey !== null &&
    current.completionOperationKey !== "system.record.preserve"
  ) {
    return new ConflictError(
      "system application must use its dedicated withdrawal route",
      "system_template_requires_dedicated_route",
    )
  }
  const result = await new CancelSystemProcedure(c, {
    writer: new SystemWorkflow(c).withGuards({}),
  }).execute({
    number: input.number,
    createdByAccountId: current.createdByAccountId,
    cancelledAt: input.withdrawnAt,
  })
  if (result instanceof ApplicationError) {
    return result
  }
  if (isAbortedByGuard(result)) {
    return new ConflictError("application is already decided", "not_pending", { cause: result })
  }
  return result instanceof Error
    ? new UnexpectedError("failed to withdraw application", { cause: result })
    : true
}
