import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { CompanyGovernanceAuthorityError } from "@open-base/core/company/organization/domain/errors"
import type { CompanyGovernanceAuthorityResolution } from "@open-base/core/company/organization/domain/values/company-governance-authority-resolution.value"
import type { CompanyGovernanceScope } from "@open-base/core/company/organization/domain/values/company-governance-scope.value"
import { CompanyDecisionHumanAccountsAdapter } from "@open-base/core/company/organization/infrastructure/adapters/company-decision-human-accounts.adapter"
import { CompanyDecisionParticipantsAdapter } from "@open-base/core/company/organization/infrastructure/adapters/company-decision-participants.adapter"
import { CompanyGovernanceAuthorityResolutionAdapter } from "@open-base/core/company/organization/infrastructure/adapters/company-governance-authority-resolution.adapter"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Props = Readonly<{
  organizationId: string
  asOf: CalendarDate
  subjectEmployeeId: string | null
  /** 候補から外す人。在籍も確かめない。 */
  excludedEmployeeIds: ReadonlySet<string>
  criteria: ReadonlyArray<
    Readonly<{ responsibilityCode: string; scope: CompanyGovernanceScope | null }>
  >
  /** 候補のアカウントが、人の有効なアカウントかを確かめる時刻。 */
  resolvedAt: Date
}>

/**
 * ある日の会社の責任の割当から、責任を持つ人とその根拠を答える。候補は、有効なアカウントを持つ在籍中の人だけにする。
 * 割当そのものが決まりに合わなければ `CompanyGovernanceAuthorityError` を返す。
 */
export class ReadCompanyGovernanceAuthority {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<CompanyGovernanceAuthorityResolution | CompanyGovernanceAuthorityError | Error> {
    const accounts = new CompanyDecisionHumanAccountsAdapter(this.c)

    const resolved = await new CompanyGovernanceAuthorityResolutionAdapter(this.c).resolve(
      {
        repository: new ReadCompanyResources(this.c),
        readActiveAccountIds: (accountIds) => accounts.findMany(accountIds, props.resolvedAt),
      },
      props,
    )

    if (resolved.kind === "invalid") {
      return resolved.error
    }

    if (resolved.kind === "unavailable") {
      return new Error("Company governance authority is unavailable", { cause: resolved.cause })
    }

    const candidates = resolved.resolution.candidates.filter(
      (candidate) => !props.excludedEmployeeIds.has(candidate.employeeId),
    )

    const refused = await new CompanyDecisionParticipantsAdapter(this.c).validate({
      candidates,
      asOf: props.asOf,
      resolvedAt: props.resolvedAt,
    })

    return refused ?? { ...resolved.resolution, candidates }
  }
}
