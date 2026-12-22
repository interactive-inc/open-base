import type { Context } from "@open-base/core/lib/database/execution-context"
import { OpenSystemProcedures } from "@open-base/core/system/workflow/interface/operations/open-system-procedures"
import { OpenCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import type { ProcedureKey } from "@open-base/core/system/workflow/lib/cases/procedure-key"
import type { RecordPreservationProposalValue } from "@open-base/core/system/record/domain/values/records/record-preservation-proposal.value"
import { CompanyForbiddenError } from "@open-base/core/company/kernel/domain/errors"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import { ResolveCompanyProcedureTask } from "@open-base/core/company/organization/interface/queries/resolve-company-procedure-task"
import { RecordRetirementProposalValue } from "@open-base/core/system/record/domain/values/records/record-retirement-proposal.value"

type Props = Readonly<{
  procedureKey: ProcedureKey
  proposal: RecordPreservationProposalValue | RecordRetirementProposalValue
  applicantAccountId: AccountId
  at: Date
}>

/** 提案の操作と一致する公開手続きから会社上の判断候補を解決する。認証と原記録の権限は別途検査する。 */
export class ResolveCompanyRecordTask {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    if (!Number.isSafeInteger(props.at.getTime())) {
      return new CompanyForbiddenError("記録手続きの申請時点を確認できません", "forbidden")
    }

    const operation =
      props.proposal instanceof RecordRetirementProposalValue
        ? "system.record.retire"
        : "system.record.preserve"

    const definition = await new OpenSystemProcedures(this.c)
      .withGuards({})
      .find(props.procedureKey)

    if (definition instanceof Error) {
      return definition
    }

    if (definition === null || definition.completionOperationKey !== operation) {
      return new CompanyForbiddenError("対象操作の手続きが公開されていません", "forbidden")
    }

    const policy = CompanyProcedureDecisionValue.parse(JSON.parse(definition.decisionPolicyJson))

    if (policy instanceof Error) {
      return policy
    }

    const applicantGuard = await new CompanyAuthoritySnapshotGuard(this.c).execute({
      accountIds: [props.applicantAccountId],
      employeeCodes: [],
    })

    if (applicantGuard instanceof Error) {
      return applicantGuard
    }

    const applicants = await new OpenCompanyEmployeeDirectory({
      env: this.c.env,
      var: { ...this.c.var, now: () => props.at },
    }).findForAccountIds([props.applicantAccountId])

    if (applicants instanceof Error) {
      return applicants
    }

    const applicant = applicants[0]?.employee

    if (applicant === undefined) {
      return new CompanyForbiddenError("記録手続きの申請者をCompanyで確認できません", "forbidden")
    }

    const resolved = await new ResolveCompanyProcedureTask(this.c).resolveCompanyProcedureTask({
      policy,
      payload: JSON.parse(props.proposal.canonical.toString()),
      applicant: {
        employeeId: applicant.id,
        employeeCode: applicant.employeeCode,
        employmentStatus: applicant.employment?.status ?? null,
        organizationUnitId: applicant.primaryAssignment?.organizationUnitId ?? null,
        organizationUnitCode: applicant.primaryAssignment?.organizationUnitCode ?? null,
        organizationUnitName: applicant.primaryAssignment?.organizationUnitName ?? null,
        positionTitle: applicant.primaryAssignment?.positionTitle ?? null,
      },
      activatedAt: props.at,
      afterTaskKey: null,
      authoritySubjectEmployeeId: null,
      targetDepartmentCode: null,
    })

    if (resolved instanceof Error) {
      return resolved
    }

    if (resolved === null) {
      return new CompanyForbiddenError("記録手続きの判断候補を確認できません", "forbidden")
    }

    return Object.freeze({
      definition,
      applicant,
      resolved: Object.freeze({ ...resolved, guards: [applicantGuard, ...resolved.guards] }),
    })
  }
}
