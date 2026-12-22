import type { Context } from "@open-base/core/lib/database/execution-context"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import type { RecordPreservationProposalValue } from "@open-base/core/system/record/domain/values/records/record-preservation-proposal.value"
import { CompanyForbiddenError } from "@open-base/core/company/kernel/domain/errors"
import { RevalidateCompanyProcedureExecutionAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/revalidate-company-procedure-execution.adapter"

/** 記録保全の提案に対する会社上の承認資格を再検査する。移管元へのアクセス権は別途検査する。 */
export class RevalidateRecordPreservationExecutionAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(
    input: Readonly<{
      applicationId: number
      caseId: string
      seriesId: string
      proposal: RecordPreservationProposalValue
      executorAccountId: AccountId
      executedAt: Date
    }>,
  ) {
    const finalization = input.proposal.toFinalization({
      uuid: this.c.var.uuid,
      actorAccountId: input.executorAccountId,
      at: input.executedAt,
    })

    if (finalization instanceof Error) {
      return new CompanyForbiddenError("記録保全の実行内容を確認できません", "forbidden", {
        cause: finalization,
      })
    }

    return new RevalidateCompanyProcedureExecutionAdapter(this.c).prepareApprovedEvidence({
      applicationId: input.applicationId,
      expectedCaseId: input.caseId,
      expectedSeriesId: input.seriesId,
      expectedProposalDigest: input.proposal.digest.toString(),
      expectedPayload: JSON.parse(input.proposal.canonical.toString()),
      completionOperationKey: "system.record.preserve",
      subjectEmployeeId: null,
      targetDepartmentCode: null,
      excludedEmployeeIds: new Set(),
      executorAccountId: input.executorAccountId,
      executedAt: input.executedAt,
    })
  }
}
