import type { Context } from "@open-base/core/lib/database/execution-context"
import { OpenRevalidateCompanyProcedureExecution } from "@open-base/core/company/organization/interface/operations/open-revalidate-company-procedure-execution"
import type { CompanyPersonnelSession } from "@open-base/core/company/personnel/domain/values/company-personnel-session.value"
import type { PersonnelActionRequestRecord } from "@open-base/core/company/personnel/domain/values/personnel-action-request-record.value"
import type { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"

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
    return new OpenRevalidateCompanyProcedureExecution(this.c).prepare({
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
  }
}
