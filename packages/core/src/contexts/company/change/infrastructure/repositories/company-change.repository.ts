import type { AccountLinkChangeEntity } from "@open-base/core/company/change/domain/entities/account-link-change.entity"
import type { CompanyProfileChangeEntity } from "@open-base/core/company/change/domain/entities/company-profile-change.entity"
import type { DefinitionChangeEntity } from "@open-base/core/company/change/domain/entities/definition-change.entity"
import type { EmployeeChangeEntity } from "@open-base/core/company/change/domain/entities/employee-change.entity"
import type { EmploymentChangeEntity } from "@open-base/core/company/change/domain/entities/employment-change.entity"
import type { OfficerChangeEntity } from "@open-base/core/company/change/domain/entities/officer-change.entity"
import type { OrganizationChangeEntity } from "@open-base/core/company/change/domain/entities/organization-change.entity"
import type { PersonChangeEntity } from "@open-base/core/company/change/domain/entities/person-change.entity"
import { OpenCompanyRevisions } from "@open-base/core/company/organization/interface/operations/open-company-revisions"
import type { Context } from "@open-base/core/lib/database/execution-context"

type CompanyChange =
  | AccountLinkChangeEntity
  | CompanyProfileChangeEntity
  | DefinitionChangeEntity
  | EmployeeChangeEntity
  | EmploymentChangeEntity
  | OfficerChangeEntity
  | OrganizationChangeEntity
  | PersonChangeEntity

/** 検証した会社の記録の変更を、組織の整合の検査を通して一つの会社版として保存する。 */
export class CompanyChangeRepository {
  constructor(private readonly c: Context) {}

  save(change: CompanyChange) {
    return new OpenCompanyRevisions(this.c).append(change.entry)
  }
}
