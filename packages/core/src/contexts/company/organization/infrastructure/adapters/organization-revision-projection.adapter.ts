import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { organizationChanges } from "@open-base/core/database/statements/company/organization"
import { CompanyEmploymentResourceProjection } from "@open-base/core/company/employment/interface/operations/company-employment-resource-projection"
import { CompanyAccountResourceProjection } from "@open-base/core/company/profile/interface/operations/company-account-resource-projection"
import type { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"

/** 会社の版と同じバッチで、雇用の発令の履歴、Accountの表示名、組織の版を進める文を並べる。 */
export class OrganizationRevisionProjectionAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(change: CompanyChangeValue, fingerprint: string) {
    const employments = await new CompanyEmploymentResourceProjection(this.c).prepare(
      change,
      fingerprint,
    )

    if (employments instanceof Error) {
      return employments
    }

    const accounts = new CompanyAccountResourceProjection(this.c).prepare(change)

    if (accounts instanceof Error) {
      return accounts
    }

    return [
      ...employments,
      ...accounts,
      ...(change.affectsOrganization
        ? [
            toD1Statement(
              this.c.env.DB,
              organizationChanges.advanceRevision({ updatedAt: change.recordedAt }),
            ),
          ]
        : []),
    ]
  }
}
