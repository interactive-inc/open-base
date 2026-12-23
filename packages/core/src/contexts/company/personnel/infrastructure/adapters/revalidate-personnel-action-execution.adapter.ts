import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevalidateCompanyProcedureExecution } from "@open-base/core/company/organization/interface/operations/revalidate-company-procedure-execution"
import type { CompanyPersonnelSession } from "@open-base/core/company/personnel/domain/values/company-personnel-session.value"
import type { PersonnelActionRequestRecord } from "@open-base/core/company/personnel/domain/values/personnel-action-request-record.value"
import { PersonnelActionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action.adapter"
import {
  CompanyConflictError,
  CompanyForbiddenError,
  CompanyOperationError,
} from "@open-base/core/company/kernel/domain/errors"

type Input = Readonly<{
  request: PersonnelActionRequestRecord
  session: CompanyPersonnelSession
  executedAt: Date
}>

/** 発令の対象者・申請者と承認された内容を、実行時の会社資格へ結び付ける。 */
export class RevalidatePersonnelActionExecutionAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(input: Input): Promise<ReadonlyArray<D1PreparedStatement> | CompanyOperationError> {
    const guards = await new RevalidateCompanyProcedureExecution(this.c).prepare({
      applicationId: input.request.applicationId,
      expectedCaseId: input.request.systemCaseId,
      expectedSeriesId: input.request.systemProposalSeriesId,
      expectedProposalDigest: input.request.proposalDigest,
      expectedPayload: input.request.action,
      completionOperationKey: "company.personnel-action.apply",
      subjectEmployeeId: input.request.targetEmployeeId,
      targetDepartmentCode: input.request.targetDepartmentCode,
      excludedEmployeeIds: new Set(
        input.request.targetEmployeeId === null
          ? [input.request.requestedByEmployeeId]
          : [input.request.requestedByEmployeeId, input.request.targetEmployeeId],
      ),
      executorAccountId: input.session.accountId,
      executorEmployeeId: input.session.employeeId,
      executedAt: input.executedAt,
    })

    if (!(guards instanceof CompanyForbiddenError)) {
      return guards
    }

    // 確かめる途中で組織の版が進んだだけで、権限の不足ではない。
    if (
      guards.cause instanceof CompanyConflictError &&
      guards.cause.code === "organization_revision_conflict"
    ) {
      return guards.cause
    }

    // 同時の実行が先に確定すると、案件と組織の版が進み、この実行の資格は確かめられなくなる。
    const executed = await new PersonnelActionAdapter(this.c).findByOperationId(
      `application:${input.request.applicationId}`,
    )

    if (
      executed instanceof CompanyOperationError ||
      executed?.sourceApplicationId !== input.request.applicationId
    ) {
      return guards
    }

    return new CompanyConflictError("申請はすでに人事発令へ反映されています", "already_decided", {
      cause: guards,
    })
  }
}
