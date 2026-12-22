import type { Context } from "@open-base/core/lib/database/execution-context"
import { OpenCompanyRevisionRepository } from "@open-base/core/company/revision/interface/operations/open-company-revision-repository"
import { OrganizationRevisionProjectionAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/organization-revision-projection.adapter"

export type CompanyRevisionStorage = Omit<
  ConstructorParameters<typeof OpenCompanyRevisionRepository>[1],
  "prepareProjection"
>

export class OpenCompanyRevisions extends OpenCompanyRevisionRepository {
  constructor(c: Context, options: CompanyRevisionStorage = {}) {
    const projection = new OrganizationRevisionProjectionAdapter(c)

    super(c, {
      ...options,
      prepareProjection: projection.prepare.bind(projection),
    })
  }
}
