import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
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
  private static readonly authorityResourceTypes: ReadonlyArray<ResourceRevisionValue["type"]> = [
    "legal-entity",
    "site",
    "workplace",
    "employee",
    "employment",
    "organization-unit",
    "organizational-office",
    "office-assignment",
    "responsibility",
    "authority-scope",
    "responsibility-assignment",
    "collective-body",
    "collective-body-membership",
    "account-employee-link",
  ]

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
      types: CompanyGovernanceAuthorityResolutionAdapter.authorityResourceTypes,
      effectiveOn: input.asOf,
    })

    if (!read.ok) {
      return { kind: "unavailable", cause: read.cause }
    }

    const accountIds = new Set<string>()

    for (const resource of read.resources) {
      if (resource.type !== "account-employee-link") {
        continue
      }

      const accountId = resource.readText("accountId")

      if (accountId === null) {
        return {
          kind: "invalid",
          error: new CompanyGovernanceAuthorityError("governance_authority_account_link_ambiguous"),
        }
      }

      accountIds.add(accountId)
    }

    const activeAccountIds = await sources.readActiveAccountIds([...accountIds].toSorted())

    if (activeAccountIds instanceof Error) {
      return { kind: "unavailable", cause: activeAccountIds }
    }

    if ([...activeAccountIds].some((accountId) => !accountIds.has(accountId))) {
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
