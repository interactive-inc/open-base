import type { Context } from "@open-base/core/lib/database/execution-context"
import { OpenCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import { ResolveCanonicalOrganizationAuthorityAdapter } from "@open-base/core/company/organization/infrastructure/adapters/workforce/resolve-canonical-organization-authority.adapter"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"

type Props = Readonly<{
  accountId: AccountId
  actorEmployeeId: EmployeeId
  subjectEmployeeId: EmployeeId
}>

/** 現在の従業員対応と管理関係を確認し、判断保存までの変更を検知する。 */
export class AuthorizeEmployeeManagement {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const now = this.c.var.now().toISOString()

    const asOf = new ResolveCompanyBusinessDateService().resolve({
      now,
      timeZone: this.c.env.COMPANY_TIME_ZONE,
    })

    if (asOf instanceof Error) {
      return asOf
    }

    if (props.actorEmployeeId === props.subjectEmployeeId) {
      return null
    }

    const guard = await new CompanyAuthoritySnapshotGuard(this.c).execute({
      accountIds: [props.accountId],
      employeeCodes: [],
    })

    if (guard instanceof Error) {
      return guard
    }

    const context = { ...this.c, var: { ...this.c.var, now: () => new Date(now) } }
    const directory = new OpenCompanyEmployeeDirectory(context)
    const actors = await directory.findForAccountIds([props.accountId], asOf)

    if (actors instanceof Error) {
      return actors
    }

    const actor = actors[0]?.employee

    if (actor?.id !== props.actorEmployeeId || actor.employment?.status !== "ACTIVE") {
      return null
    }

    const subject = await directory.findById(props.subjectEmployeeId, asOf)

    if (subject instanceof Error) {
      return subject
    }

    if (
      subject === null ||
      (subject.employment?.status !== "ACTIVE" && subject.employment?.status !== "ON_LEAVE")
    ) {
      return null
    }

    const authority = await new ResolveCanonicalOrganizationAuthorityAdapter(
      context,
    ).resolveCanonicalOrganizationAuthority({
      subjectEmployeeId: subject.id,
      criteria: [{ kind: "management_chain" }, { kind: "department_manager" }],
      employeeRows: [],
      targetDepartmentCode: null,
      asOf,
    })

    if (authority instanceof Error) {
      return authority
    }

    const candidate = authority.candidates.find(
      (entry) => entry.employeeId === actor.id && entry.accountId === props.accountId,
    )

    if (candidate === undefined) {
      return null
    }

    return { guard, snapshot: authority.snapshot, qualification: candidate.qualification }
  }
}
