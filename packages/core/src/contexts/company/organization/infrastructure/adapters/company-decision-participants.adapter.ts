import type { Context } from "@open-base/core/lib/database/execution-context"
import { ResolveLiveEmployeeAccess } from "@open-base/core/company/workforce/interface/queries/resolve-live-employee-access"
import { ReadCompanyAccountEmployeeLinks } from "@open-base/core/company/profile/interface/queries/read-company-account-employee-links"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { CompanyGovernanceAuthorityCandidate } from "@open-base/core/company/organization/domain/services/company-governance-authority.service"
import { restoreOpaqueWorkforceId } from "@open-base/core/company/kernel/lib/opaque-workforce-id"

type Props = Readonly<{
  candidates: ReadonlyArray<CompanyGovernanceAuthorityCandidate>
  asOf: CalendarDate
  resolvedAt: Date
}>

/** 公開候補のAccount対応と在籍を正本の期間台帳と照合する。 */
export class CompanyDecisionParticipantsAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async validate(input: Props): Promise<Error | null> {
    const links = await new ReadCompanyAccountEmployeeLinks(this.c).findMany({
      asOf: input.asOf,
      accountIds: input.candidates.map((candidate) => candidate.accountId),
    })

    if (links instanceof Error) {
      return links
    }

    const linksByAccount = new Map(
      links.map((link) => [String(link.accountId), String(link.employeeId)]),
    )

    const accesses = await new ResolveLiveEmployeeAccess({
      ...this.c,
      var: { ...this.c.var, now: () => input.resolvedAt },
    }).resolveMany(
      input.candidates.map((candidate) =>
        restoreOpaqueWorkforceId("employee", candidate.employeeId),
      ),
      input.asOf,
    )

    if (accesses instanceof Error) {
      return accesses
    }

    for (const candidate of input.candidates) {
      if (linksByAccount.get(candidate.accountId) !== candidate.employeeId) {
        return new Error("public Company authority does not match the canonical Account link")
      }

      const access = accesses.get(restoreOpaqueWorkforceId("employee", candidate.employeeId))

      if (access === undefined || access === null || access.status !== "ACTIVE") {
        return new Error("Company decision participant is inactive")
      }
    }

    return null
  }
}
