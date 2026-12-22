import type { Context } from "@open-base/core/lib/database/execution-context"
import { OpenCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import type { RecordProcedureDecisionContext } from "@open-base/core/system/record/interface/ports/record-procedure-decision-context"
import {
  CompanyConflictError,
  CompanyForbiddenError,
  CompanyUnexpectedError,
} from "@open-base/core/company/kernel/domain/errors"
import { AuthorizeCompanyProcedureDecision } from "@open-base/core/company/organization/interface/queries/authorize-company-procedure-decision"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"

type Props = Parameters<RecordProcedureDecisionContext["prepareDecision"]>[0]

/** 記録の手続きを判断する人間のAccount対応と会社資格を固定する。 */
export class AuthorizeCompanyRecordDecision {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): ReturnType<RecordProcedureDecisionContext["prepareDecision"]> {
    const at = props.decidedAt

    const accountGuard = await new CompanyAuthoritySnapshotGuard(this.c).execute({
      accountIds: [props.actorAccountId],
      employeeCodes: [],
    })

    if (accountGuard instanceof Error) {
      return new CompanyUnexpectedError("判断資格を取得できません")
    }

    const employees = await new OpenCompanyEmployeeDirectory({
      env: this.c.env,
      var: { ...this.c.var, now: () => at },
    }).findForAccountIds([props.actorAccountId])

    if (employees instanceof Error) {
      return new CompanyUnexpectedError("判断資格を取得できません")
    }

    const employee = employees[0]?.employee

    if (employee === undefined) {
      return new CompanyForbiddenError("判断資格がありません")
    }

    const decision = await new AuthorizeCompanyProcedureDecision(this.c).execute({
      proposal: props.proposal,
      decisionTarget: {
        proposalVersion: props.decisionTarget.proposalVersion,
        proposalDigest: props.decisionTarget.proposalDigest,
        taskKey: props.decisionTarget.taskKey,
        taskRound: props.decisionTarget.taskRound,
      },
      actorAccountId: props.actorAccountId,
      actorEmployeeId: employee.id,
      subjectEmployeeId: null,
      targetDepartmentCode: null,
      excludedEmployeeIds: new Set(),
      action: props.action,
      decidedAt: at,
    })

    if (decision instanceof CompanyConflictError) {
      return decision
    }

    if (decision instanceof Error) {
      return new CompanyForbiddenError("判断資格がありません")
    }

    const action = decision.action

    if (action !== "approve" && action !== "reject" && action !== "return") {
      return new CompanyUnexpectedError("判断操作を確認できません")
    }

    return { ...decision, action, guards: [accountGuard, ...decision.guards] }
  }
}
