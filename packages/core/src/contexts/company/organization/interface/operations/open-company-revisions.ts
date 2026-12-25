import type { Context } from "@open-base/core/lib/database/execution-context"
import type { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { OpenCompanyRevisionRepository } from "@open-base/core/company/revision/interface/operations/open-company-revision-repository"
import { OrganizationRevisionProjectionAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization-revision-projection.adapter"

/** 組織の整合を確かめ、発令の履歴やAccountの表示名と一緒に会社の版を追記する。 */
export class OpenCompanyRevisions {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  append(change: CompanyChangeValue) {
    return new OpenCompanyRevisionRepository(this.c, {
      projection: new OrganizationRevisionProjectionAdapter(this.c),
    }).append(change)
  }
}
