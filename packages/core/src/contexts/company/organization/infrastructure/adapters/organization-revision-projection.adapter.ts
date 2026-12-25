import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompanyWorkforceResourceProjection } from "@open-base/core/company/workforce/interface/operations/company-workforce-resource-projection"
import { CompanyAccountResourceProjection } from "@open-base/core/company/profile/interface/operations/company-account-resource-projection"
import { CompanyOrganizationResourceProjectionAdapter } from "@open-base/core/company/organization/infrastructure/adapters/company-organization-resource-projection.adapter"
import type { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"

/** 会社の版と同じバッチで、従業員、Accountとの対応、組織の期間を写す文を並べる。 */
export class OrganizationRevisionProjectionAdapter {
  constructor(private readonly c: Context) {}
  async prepare(change: CompanyChangeValue, fingerprint: string) {
    const workforce = await new CompanyWorkforceResourceProjection(this.c).prepare(
      change,
      fingerprint,
    )

    if (workforce instanceof Error) {
      return workforce
    }

    const accounts = new CompanyAccountResourceProjection(this.c).prepare(change)

    if (accounts instanceof Error) {
      return accounts
    }

    const organization = await new CompanyOrganizationResourceProjectionAdapter(this.c).prepare(
      change,
      fingerprint,
    )

    if (organization instanceof Error) {
      return organization
    }

    return [...organization.beforeWorkforce, ...workforce, ...accounts, ...organization.statements]
  }
}
