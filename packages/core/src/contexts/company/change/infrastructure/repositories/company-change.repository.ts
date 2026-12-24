import type { AccountLinkChangeEntity } from "@open-base/core/company/change/domain/entities/account-link-change.entity"
import type { CompanyProfileChangeEntity } from "@open-base/core/company/change/domain/entities/company-profile-change.entity"
import type { DefinitionChangeEntity } from "@open-base/core/company/change/domain/entities/definition-change.entity"
import type { EmployeeChangeEntity } from "@open-base/core/company/change/domain/entities/employee-change.entity"
import type { EmploymentChangeEntity } from "@open-base/core/company/change/domain/entities/employment-change.entity"
import type { OfficerChangeEntity } from "@open-base/core/company/change/domain/entities/officer-change.entity"
import type { OrganizationChangeEntity } from "@open-base/core/company/change/domain/entities/organization-change.entity"
import type { PersonChangeEntity } from "@open-base/core/company/change/domain/entities/person-change.entity"
import type { PersonExternalAccountChangeEntity } from "@open-base/core/company/change/domain/entities/person-external-account-change.entity"
import { OpenCompanyRevisions } from "@open-base/core/company/organization/interface/operations/open-company-revisions"
import { CompanyEffectiveResourceRevisionSql } from "@open-base/core/company/revision/interface/queries/company-effective-resource-revision-sql"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"

type CompanyChange =
  | AccountLinkChangeEntity
  | CompanyProfileChangeEntity
  | DefinitionChangeEntity
  | EmployeeChangeEntity
  | EmploymentChangeEntity
  | OfficerChangeEntity
  | OrganizationChangeEntity
  | PersonChangeEntity
  | PersonExternalAccountChangeEntity

/** 検証した会社の記録の変更を、組織の整合の検査を通して一つの会社版として保存する。 */
export class CompanyChangeRepository {
  constructor(private readonly c: Context) {}

  save(change: CompanyChange) {
    return new OpenCompanyRevisions(this.c).append(change.entry)
  }

  /**
   * 取り消されて有効な版が残っていない人、従業員、雇用に、次の版を足す変更か。
   * 一部の期間だけを取り消した記録は、有効な版が残るので当てはまらない。確定済みの変更の再送も、版が進んでいるので当てはまらない。
   */
  async restoresVoided(change: CompanyChange): Promise<boolean> {
    const next = change.entry.resources.map((resource) => [
      resource.type,
      resource.id,
      resource.revision,
    ])

    const restored = await toD1Statement(
      this.c.env.DB,
      sql`SELECT 1 AS present FROM company_resource_heads AS head
        JOIN json_each(${JSON.stringify(next)}) AS next
          ON head.resource_type = json_extract(next.value, '$[0]')
          AND head.resource_id = json_extract(next.value, '$[1]')
          AND head.revision + 1 = json_extract(next.value, '$[2]')
        WHERE head.organization_id = ${change.organizationId}
          AND head.resource_type IN ('person', 'employee', 'employment')
          AND NOT EXISTS (
            SELECT 1 FROM company_resource_revisions AS resource
            WHERE resource.organization_id = head.organization_id
              AND resource.resource_type = head.resource_type
              AND resource.resource_id = head.resource_id
              AND resource.state = 'active'
              AND ${sql.raw(new CompanyEffectiveResourceRevisionSql().execute({ alias: "resource" }))}
          )
        LIMIT 1`,
    ).first()

    return restored !== null
  }
}
