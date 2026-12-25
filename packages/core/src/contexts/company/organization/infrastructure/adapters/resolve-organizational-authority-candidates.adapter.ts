import {
  CompanyConflictError,
  CompanyOperationError,
  CompanyUnexpectedError,
} from "@open-base/core/company/kernel/domain/errors"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/kernel/domain/services/resolve-company-business-date.service"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { ResolveOrganizationalAuthorityService } from "@open-base/core/company/organization/domain/services/resolve-organizational-authority.service"
import type { ProcedureAuthorityCriterion } from "@open-base/core/company/organization/domain/values/procedure-authority-criterion.value"
import { CanonicalOrganizationAuthorityEvidenceAdapter } from "@open-base/core/company/organization/infrastructure/adapters/canonical-organization-authority-evidence.adapter"
import { ReadWorkforceDay } from "@open-base/core/company/organization/interface/queries/read-workforce-day"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { SystemAccountDirectory } from "@open-base/core/system/identity/interface/queries/system-account-directory"

type ResolutionInput = Readonly<{
  subjectEmployeeId: EmployeeId | null
  criteria: ReadonlyArray<ProcedureAuthorityCriterion>
  resolvedAt: string
  targetDepartmentCode?: string | null
}>

type Resolution = Readonly<{
  /** 候補を選んだ時点の会社。証拠と一緒に残す。 */
  snapshot: Readonly<{ asOf: string; organizationRevision: number; companyRevision: number }>
  candidates: ReadonlyArray<
    Readonly<{
      employeeId: EmployeeId
      accountId: AccountIdValue["value"]
      qualification: Readonly<{
        criterionIndex: number
        evidence: Readonly<Record<string, unknown>>
      }>
    }>
  >
}>

export class ResolveOrganizationalAuthorityCandidatesAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 営業日の会社の状態から、判断の候補と、変更不能な証拠を決める。 */
  async resolveOrganizationalAuthorityCandidates(
    input: ResolutionInput,
  ): Promise<Resolution | CompanyOperationError> {
    const asOf = new ResolveCompanyBusinessDateService().resolve({
      now: input.resolvedAt,
      timeZone: this.c.env.COMPANY_TIME_ZONE,
    })

    if (typeof asOf !== "string") {
      return new CompanyUnexpectedError("判断資格の基準日を解決できません", { cause: asOf })
    }

    const day = await new ReadWorkforceDay(this.c).execute({
      asOf: CalendarDateValue.restore(asOf),
    })

    if (day instanceof CompanyOperationError) {
      return day
    }

    const accounts = await new SystemAccountDirectory(this.c).findMany(
      day.accountLinks.flatMap((link) =>
        AccountIdValue.isValid(link.accountId) ? [link.accountId] : [],
      ),
    )

    if (accounts instanceof Error) {
      return new CompanyUnexpectedError("組織上の判断資格を解決できません", { cause: accounts })
    }

    const candidates = new ResolveOrganizationalAuthorityService().resolve({
      day,
      subjectEmployeeId: input.subjectEmployeeId,
      criteria: input.criteria,
      targetUnitCode: input.targetDepartmentCode ?? null,
      activeAccountIds: new Set(
        accounts.filter((account) => account.status === "active").map((account) => account.id),
      ),
    })

    if (candidates instanceof Error) {
      return new CompanyConflictError(
        "組織投影が不整合なため判断資格を固定できません",
        candidates.code,
        { cause: candidates },
      )
    }

    return {
      snapshot: {
        asOf: day.asOf,
        organizationRevision: day.organizationRevision,
        companyRevision: day.companyRevision,
      },
      candidates: candidates.map((candidate) => ({
        employeeId: candidate.employeeId,
        accountId: new AccountIdValue({ value: candidate.accountId }).value,
        qualification: {
          criterionIndex: candidate.qualification.criterionIndex,
          evidence: {
            ...new CanonicalOrganizationAuthorityEvidenceAdapter(this.c).serialize(
              candidate.qualification.evidence,
              day.asOf,
            ),
            system_account_id: candidate.accountId,
          },
        },
      })),
    }
  }
}
