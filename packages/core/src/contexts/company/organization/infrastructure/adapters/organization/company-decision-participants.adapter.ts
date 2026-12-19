import { openEmployeeAccess } from "@open-base/core/company/workforce/interface/operations/open-employee-access"
import { openCompanyAccountEmployeeLinksRead } from "@open-base/core/company/profile/interface/operations/open-company-account-employee-links-read"
import type { CompanyContext } from "@open-base/core/company/workforce/configuration/company-context"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/definitions/calendar-date.definition"
import type { CompanyGovernanceAuthorityCandidate } from "@open-base/core/company/organization/domain/policies/company-governance-authority.policy"
import { restoreWorkforceId } from "@open-base/core/company/kernel/domain/definitions/restore-workforce-id.definition"

type Context = Readonly<{ env: CompanyContext["env"] }>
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
    const links = await openCompanyAccountEmployeeLinksRead(this.c).findMany({
      asOf: input.asOf,
      accountIds: input.candidates.map((candidate) => candidate.accountId),
    })
    if (links instanceof Error) return links
    const linksByAccount = new Map(
      links.map((link) => [String(link.accountId), String(link.employeeId)]),
    )
    const accesses = await openEmployeeAccess({
      env: {
        DB: this.c.env.DB,
        COMPANY_TIME_ZONE: this.c.env.COMPANY_TIME_ZONE,
        NOW: input.resolvedAt.toISOString(),
      },
    }).resolveMany(
      input.candidates.map((candidate) => restoreWorkforceId("employee", candidate.employeeId)),
      input.asOf,
    )
    if (accesses instanceof Error) return accesses
    for (const candidate of input.candidates) {
      if (linksByAccount.get(candidate.accountId) !== candidate.employeeId) {
        return new Error("public Company authority does not match the canonical Account link")
      }
      const access = accesses.get(restoreWorkforceId("employee", candidate.employeeId))
      if (access === undefined || access === null || access.status !== "ACTIVE")
        return new Error("Company decision participant is inactive")
    }
    return null
  }
}
