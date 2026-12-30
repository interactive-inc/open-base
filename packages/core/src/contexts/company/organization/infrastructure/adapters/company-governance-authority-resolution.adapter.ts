import { CompanyGovernanceAccountsValue } from "@open-base/core/company/organization/domain/values/company-governance-accounts.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { CompanyGovernanceAuthorityResolution } from "@open-base/core/company/organization/domain/values/company-governance-authority-resolution.value"
import type { CompanyGovernanceScope } from "@open-base/core/company/organization/domain/values/company-governance-scope.value"
import { CompanyGovernanceAuthorityService } from "@open-base/core/company/organization/domain/services/company-governance-authority.service"
import { CompanyGovernanceAuthorityError } from "@open-base/core/company/organization/domain/errors"
import type { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"

type Result =
  | Readonly<{ kind: "resolved"; resolution: CompanyGovernanceAuthorityResolution }>
  | Readonly<{ kind: "invalid"; error: CompanyGovernanceAuthorityError }>
  | Readonly<{ kind: "unavailable"; cause: unknown }>

type AuthoritySources = Readonly<{
  repository: ReadCompanyResources
  readActiveAccountIds: (accountIds: ReadonlyArray<string>) => Promise<ReadonlySet<string> | Error>
}>

/** Company resource snapshotとliveなSystem Accountを合成し、会社上の判断資格を固定する。 */
export class CompanyGovernanceAuthorityResolutionAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async resolve(
    sources: AuthoritySources,
    input: Readonly<{
      organizationId: string
      asOf: CalendarDate
      subjectEmployeeId: string | null
      criteria: ReadonlyArray<
        Readonly<{ responsibilityCode: string; scope: CompanyGovernanceScope | null }>
      >
    }>,
  ): Promise<Result> {
    const read = await sources.repository.findMany({
      organizationId: input.organizationId,
      types: CompanyGovernanceAccountsValue.resourceTypes,
      effectiveOn: input.asOf,
    })

    if (!read.ok) {
      return { kind: "unavailable", cause: read.cause }
    }

    const accounts = CompanyGovernanceAccountsValue.create(read.resources)

    if (accounts === null) {
      return {
        kind: "invalid",
        error: new CompanyGovernanceAuthorityError("governance_authority_account_link_ambiguous"),
      }
    }

    const activeAccountIds = await sources.readActiveAccountIds(accounts.ids)

    if (activeAccountIds instanceof Error) {
      return { kind: "unavailable", cause: activeAccountIds }
    }

    if (!accounts.includesAll(activeAccountIds)) {
      return {
        kind: "unavailable",
        cause: new Error("active Account response contains an unexpected identity"),
      }
    }

    const resolution = new CompanyGovernanceAuthorityService().resolve({
      asOf: input.asOf,
      organizationRevision: read.organizationRevision,
      subjectEmployeeId: input.subjectEmployeeId,
      criteria: input.criteria,
      resources: read.resources,
      activeAccountIds,
    })

    return resolution instanceof CompanyGovernanceAuthorityError
      ? { kind: "invalid", error: resolution }
      : { kind: "resolved", resolution }
  }
}
